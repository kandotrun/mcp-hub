import { describe, expect, it } from "vitest";
import app from "../src/index.js";
import { SERVICES } from "../src/registry.js";
import type { Env } from "../src/types.js";

function createStrictSkillEnv(recorded: Array<{ slug: string; method: string; uri: unknown }>): Env {
  const env: Partial<Env> = {};
  for (const service of SERVICES) {
    const markdown = `# ${service.skillName}\n`;
    const fetcher = {
      async fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
        const req = input instanceof Request ? input : new Request(input, init);
        const rpc = (await req.json()) as {
          id?: string | number | null;
          method: string;
          params?: Record<string, unknown>;
        };
        recorded.push({ slug: service.slug, method: rpc.method, uri: rpc.params?.uri });

        if (rpc.method === "skills/get") {
          if (typeof rpc.params?.uri !== "string") {
            return Response.json({
              jsonrpc: "2.0",
              id: rpc.id ?? 1,
              error: { code: -32602, message: 'Invalid params: "uri" must be a non-empty string.' },
            });
          }
          if (rpc.params.uri !== service.skillUri) {
            return Response.json({
              jsonrpc: "2.0",
              id: rpc.id ?? 1,
              error: { code: -32002, message: `Skill not found: ${rpc.params.uri}` },
            });
          }
          return Response.json({
            jsonrpc: "2.0",
            id: rpc.id ?? 1,
            result: {
              resultType: "complete",
              skill: {
                uri: service.skillUri,
                frontmatter: { name: service.skillName, description: service.summaryEn },
              },
            },
          });
        }

        if (rpc.method === "resources/read") {
          if (rpc.params?.uri !== service.skillUri) {
            return Response.json({
              jsonrpc: "2.0",
              id: rpc.id ?? 1,
              error: { code: -32002, message: `Resource not found: ${rpc.params?.uri}` },
            });
          }
          return Response.json({
            jsonrpc: "2.0",
            id: rpc.id ?? 1,
            result: {
              contents: [{ uri: service.skillUri, mimeType: "text/markdown", text: markdown }],
            },
          });
        }

        return Response.json({
          jsonrpc: "2.0",
          id: rpc.id ?? 1,
          error: { code: -32601, message: `Method not found: ${rpc.method}` },
        });
      },
    };
    env[service.bindingName] = fetcher as unknown as Fetcher;
  }
  return env as Env;
}

async function postMcp(env: Env, path: string, body: unknown): Promise<Response> {
  return app.fetch(
    new Request(`https://mcp-hub.2-38.com${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(body),
    }),
    env
  );
}

describe("canonical upstream skill URIs", () => {
  it("forwards canonical skillUri to strict upstreams for skills/get alias and case variants", async () => {
    const recorded: Array<{ slug: string; method: string; uri: unknown }> = [];
    const env = createStrictSkillEnv(recorded);

    for (const [uri, expectedName, expectedUri] of [
      ["skill://shukujitsu/SKILL.md", "shukujitsu-mcp", "skill://shukujitsu-mcp/SKILL.md"],
      ["skill://shukujitsu-mcp/skill.md", "shukujitsu-mcp", "skill://shukujitsu-mcp/SKILL.md"],
      ["SKILL://X/SKILL.MD", "x-mcp", "skill://x-mcp/SKILL.md"],
    ] as const) {
      const res = await postMcp(env, "/mcp", {
        jsonrpc: "2.0",
        id: 1,
        method: "skills/get",
        params: { uri },
      });
      const json = (await res.json()) as {
        result?: { skill: { name: string; uri: string; content: string } };
        error?: { code: number; message: string };
      };
      expect(json.error).toBeUndefined();
      expect(json.result?.skill.name).toBe(expectedName);
      expect(json.result?.skill.uri).toBe(expectedUri);
      expect(json.result?.skill.content).toBe(`# ${expectedName}\n`);
    }

    expect(recorded.every((entry) => entry.uri === "skill://shukujitsu-mcp/SKILL.md" || entry.uri === "skill://x-mcp/SKILL.md")).toBe(true);
  });

  it("forwards canonical skillUri to strict upstreams for resources/read alias and case variants", async () => {
    const recorded: Array<{ slug: string; method: string; uri: unknown }> = [];
    const env = createStrictSkillEnv(recorded);

    for (const [uri, expectedName, expectedUri] of [
      ["skill://shukujitsu/SKILL.md", "shukujitsu-mcp", "skill://shukujitsu-mcp/SKILL.md"],
      ["SKILL://SHUKUJITSU-MCP/skill.md", "shukujitsu-mcp", "skill://shukujitsu-mcp/SKILL.md"],
      ["skill://twitter/SKILL.md", "x-mcp", "skill://x-mcp/SKILL.md"],
    ] as const) {
      const res = await postMcp(env, "/mcp", {
        jsonrpc: "2.0",
        id: 2,
        method: "resources/read",
        params: { uri },
      });
      const json = (await res.json()) as {
        result?: { contents: Array<{ uri: string; text: string }> };
        error?: { code: number; message: string };
      };
      expect(json.error).toBeUndefined();
      expect(json.result?.contents[0]?.uri).toBe(expectedUri);
      expect(json.result?.contents[0]?.text).toBe(`# ${expectedName}\n`);
    }

    expect(recorded.map((entry) => entry.uri)).toEqual([
      "skill://shukujitsu-mcp/SKILL.md",
      "skill://shukujitsu-mcp/SKILL.md",
      "skill://x-mcp/SKILL.md",
    ]);
  });

  it("still rejects out-of-scope, bare, and non-SKILL.md resource URIs", async () => {
    const recorded: Array<{ slug: string; method: string; uri: unknown }> = [];
    const env = createStrictSkillEnv(recorded);

    for (const [path, method, params] of [
      ["/mcp/legal", "skills/get", { uri: "skill://shukujitsu/SKILL.md" }],
      ["/mcp/legal", "resources/read", { uri: "skill://shukujitsu/SKILL.md" }],
      ["/mcp", "resources/read", { uri: "shukujitsu-mcp" }],
      ["/mcp", "resources/read", { uri: "skill://shukujitsu-mcp/other.md" }],
    ] as const) {
      const res = await postMcp(env, path, { jsonrpc: "2.0", id: 3, method, params });
      const json = (await res.json()) as { error?: { code: number } };
      expect(json.error?.code).toBe(-32002);
    }

    expect(recorded).toHaveLength(0);
  });
});
