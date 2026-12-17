import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import app from "../src/index.js";
import { SERVICES, TOTAL_TOOLS_HINT } from "../src/registry.js";
import { HUB_SKILL_URI, SKILL_MD, getHubSkillIntegrity } from "../src/skill.js";
import type { Env, ServiceDef } from "../src/types.js";
import { clearUpstreamCaches } from "../src/upstream.js";

const FRONTMATTER_STYLE_SLUGS = new Set([
  "shukujitsu",
  "youbi",
  "hourei",
  "hanrei",
  "kokkai",
  "tenki",
  "x-mcp",
]);

interface MockOptions {
  failSlugs?: Set<string>;
  failHealthSlugs?: Set<string>;
  failToolCalls?: Set<string>; // "slug.tool"
  callLog?: Array<{ slug: string; method: string; params?: unknown }>;
}

function createMockFetcher(service: ServiceDef, opts: MockOptions = {}): Fetcher {
  const skillMarkdown = `---\nname: ${service.skillName}\ndescription: Mock skill for ${service.slug}\n---\n# ${service.skillName}\nMock guide for ${service.slug}.\n`;
  const digest = `sha256:${createHash("sha256").update(skillMarkdown).digest("hex")}`;
  const byteLength = Buffer.byteLength(skillMarkdown, "utf8");

  const toolDefs = service.tools.map((toolName) => ({
    name: toolName,
    description: `Mock ${service.slug} tool ${toolName} (${service.titleJa})`,
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: `Query for ${toolName}` },
        limit: { type: "number", description: "Max items", default: 10 },
      },
      required: ["query"],
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  }));

  const fetcher = {
    async fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
      const req = input instanceof Request ? input : new Request(input, init);
      const url = new URL(req.url);

      if (url.pathname === "/health") {
        if (opts.failHealthSlugs?.has(service.slug)) {
          return Response.json({ ok: false }, { status: 503 });
        }
        return Response.json({ ok: true, service: service.slug });
      }

      if (url.pathname === "/skill.md") {
        if (opts.failSlugs?.has(service.slug)) {
          return new Response("upstream error", { status: 502 });
        }
        return new Response(skillMarkdown, {
          status: 200,
          headers: { "content-type": "text/markdown; charset=utf-8" },
        });
      }

      if (url.pathname === "/mcp" && req.method === "POST") {
        if (opts.failSlugs?.has(service.slug)) {
          return new Response("service unavailable", { status: 503 });
        }
        const rpc = (await req.json()) as {
          id?: string | number | null;
          method: string;
          params?: Record<string, unknown>;
        };
        opts.callLog?.push({
          slug: service.slug,
          method: rpc.method,
          params: rpc.params,
        });

        switch (rpc.method) {
          case "tools/list":
            return Response.json({
              jsonrpc: "2.0",
              id: rpc.id ?? 1,
              result: { tools: toolDefs },
            });

          case "tools/call": {
            const name = String(rpc.params?.name ?? "");
            if (opts.failToolCalls?.has(`${service.slug}.${name}`)) {
              return Response.json({
                jsonrpc: "2.0",
                id: rpc.id ?? 1,
                result: {
                  content: [{ type: "text", text: `Simulated error in ${service.slug}.${name}` }],
                  isError: true,
                },
              });
            }
            return Response.json({
              jsonrpc: "2.0",
              id: rpc.id ?? 1,
              result: {
                content: [
                  {
                    type: "text",
                    text: `OK:${service.slug}:${name}:${JSON.stringify(rpc.params?.arguments ?? {})}`,
                  },
                ],
              },
            });
          }

          case "skills/list": {
            if (FRONTMATTER_STYLE_SLUGS.has(service.slug)) {
              return Response.json({
                jsonrpc: "2.0",
                id: rpc.id ?? 1,
                result: {
                  resultType: "complete",
                  skills: [
                    {
                      uri: service.skillUri,
                      frontmatter: {
                        name: service.skillName,
                        description: service.summaryEn,
                        license: "MIT",
                        metadata: { version: "1.0.0", author: "Kan Ninomiya / kandotrun" },
                      },
                      resources: [
                        {
                          uri: service.skillUri,
                          digest,
                          size: byteLength,
                        },
                      ],
                    },
                  ],
                },
              });
            }
            return Response.json({
              jsonrpc: "2.0",
              id: rpc.id ?? 1,
              result: {
                resultType: "complete",
                skills: [
                  {
                    name: service.skillName,
                    description: service.summaryEn,
                    uri: service.skillUri,
                    version: "1.0.0",
                    license: "MIT",
                    digest,
                    byteLength,
                  },
                ],
              },
            });
          }

          case "skills/get": {
            if (FRONTMATTER_STYLE_SLUGS.has(service.slug)) {
              // Simulate shukujitsu / x-mcp requiring uri & omitting inline content
              if (typeof rpc.params?.uri !== "string") {
                return Response.json({
                  jsonrpc: "2.0",
                  id: rpc.id ?? 1,
                  error: { code: -32602, message: 'Invalid params: "uri" must be a non-empty string.' },
                });
              }
              return Response.json({
                jsonrpc: "2.0",
                id: rpc.id ?? 1,
                result: {
                  resultType: "complete",
                  skill: {
                    uri: service.skillUri,
                    frontmatter: {
                      name: service.skillName,
                      description: service.summaryEn,
                      license: "MIT",
                      metadata: { version: "1.0.0" },
                    },
                    resources: [{ uri: service.skillUri, digest, size: byteLength }],
                  },
                },
              });
            }
            return Response.json({
              jsonrpc: "2.0",
              id: rpc.id ?? 1,
              result: {
                resultType: "complete",
                skill: {
                  name: service.skillName,
                  description: service.summaryEn,
                  uri: service.skillUri,
                  version: "1.0.0",
                  license: "MIT",
                  digest,
                  byteLength,
                  content: skillMarkdown,
                },
              },
            });
          }

          case "resources/read":
            return Response.json({
              jsonrpc: "2.0",
              id: rpc.id ?? 1,
              result: {
                contents: [
                  {
                    uri: service.skillUri,
                    mimeType: "text/markdown",
                    text: skillMarkdown,
                  },
                ],
              },
            });

          default:
            return Response.json({
              jsonrpc: "2.0",
              id: rpc.id ?? 1,
              error: { code: -32601, message: `Method not found: ${rpc.method}` },
            });
        }
      }

      return new Response("Not Found", { status: 404 });
    },
  };

  return fetcher as unknown as Fetcher;
}

function createMockEnv(opts: MockOptions = {}): Env {
  const env: Partial<Env> = {};
  for (const svc of SERVICES) {
    env[svc.bindingName] = createMockFetcher(svc, opts);
  }
  return env as Env;
}

async function postMcp(
  env: Env,
  path: string,
  body: unknown,
  accept = "application/json, text/event-stream"
): Promise<Response> {
  return app.fetch(
    new Request(`https://mcp-hub.2-38.com${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept,
      },
      body: JSON.stringify(body),
    }),
    env
  );
}

beforeEach(() => {
  clearUpstreamCaches();
});

describe("SKILL.md integrity & sync", () => {
  it("matches skills/mcp-hub/SKILL.md byte-for-byte with src/skill.ts", () => {
    const filePath = resolve(process.cwd(), "skills/mcp-hub/SKILL.md");
    const diskBytes = readFileSync(filePath, "utf8");
    expect(SKILL_MD).toBe(diskBytes);
  });

  it("computes accurate SHA-256 digest and UTF-8 byteLength", async () => {
    const expectedHash = createHash("sha256").update(SKILL_MD, "utf8").digest("hex");
    const expectedBytes = Buffer.byteLength(SKILL_MD, "utf8");
    const integrity = await getHubSkillIntegrity();
    expect(integrity.digest).toBe(`sha256:${expectedHash}`);
    expect(integrity.byteLength).toBe(expectedBytes);
  });
});

describe("Default ultra-lean 4-tool router mode (POST /mcp)", () => {
  it("exposes exactly 4 read-only tools within <= 1,700 chars", async () => {
    const env = createMockEnv();
    const res = await postMcp(env, "/mcp", {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");

    const rawText = await res.text();
    const json = JSON.parse(rawText) as {
      result: { tools: Array<{ name: string; annotations?: Record<string, boolean> }> };
    };
    expect(json.result.tools.map((t) => t.name)).toEqual([
      "list_services",
      "describe_tools",
      "call_tool",
      "batch_call",
    ]);
    for (const tool of json.result.tools) {
      expect(tool.annotations?.readOnlyHint).toBe(true);
      expect(tool.annotations?.openWorldHint).toBe(true);
    }
    expect(JSON.stringify(json.result).length).toBeLessThanOrEqual(1700);
    expect(rawText.length).toBeLessThanOrEqual(1700);
  });

  it("accepts both application/json and text/event-stream Accept headers and handles notifications", async () => {
    const env = createMockEnv();
    const resJson = await postMcp(
      env,
      "/mcp",
      { jsonrpc: "2.0", id: 1, method: "initialize", params: {} },
      "application/json"
    );
    expect(resJson.status).toBe(200);
    const init = (await resJson.json()) as {
      result: {
        capabilities: { extensions: Record<string, unknown> };
        instructions: string;
      };
    };
    expect(init.result.capabilities.extensions["io.modelcontextprotocol/skills"]).toEqual({});
    expect(init.result.instructions).toContain(HUB_SKILL_URI);

    const notif = await postMcp(env, "/mcp", {
      jsonrpc: "2.0",
      method: "notifications/initialized",
    });
    expect(notif.status).toBe(202);
  });

  it("supports list_services (all + category filter)", async () => {
    const env = createMockEnv();
    const allRes = await postMcp(env, "/mcp", {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/call",
      params: { name: "list_services", arguments: {} },
    });
    const allJson = (await allRes.json()) as {
      result: { content: Array<{ text: string }> };
    };
    const allText = allJson.result.content[0]!.text;
    expect(allText).toContain("Services (11)");
    expect(allText).toContain("`shukujitsu`");
    expect(allText).toContain("`x-mcp`");

    const legalRes = await postMcp(env, "/mcp", {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "list_services", arguments: { category: "legal" } },
    });
    const legalJson = (await legalRes.json()) as {
      result: { content: Array<{ text: string }> };
    };
    const legalText = legalJson.result.content[0]!.text;
    expect(legalText).toContain("Services (3)");
    expect(legalText).toContain("`hourei`");
    expect(legalText).toContain("`hanrei`");
    expect(legalText).toContain("`kokkai`");
    expect(legalText).not.toContain("`tenki`");
  });

  it("supports describe_tools by service slug/alias and by Japanese/English keywords", async () => {
    const env = createMockEnv();

    const bySvc = await postMcp(env, "/mcp", {
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: { name: "describe_tools", arguments: { service: "x_mcp" } },
    });
    const bySvcText = (
      (await bySvc.json()) as { result: { content: Array<{ text: string }> } }
    ).result.content[0]!.text;
    expect(bySvcText).toContain("### x-mcp");
    expect(bySvcText).toContain("`get_post`");
    expect(bySvcText).toContain("| Param | Type | Req | Notes |");

    for (const [kw, expectedSlug] of [
      ["天気", "tenki"],
      ["補助金", "hojo"],
      ["脆弱性", "eol"],
      ["law", "hourei"],
      ["tweet", "x-mcp"],
    ] as const) {
      const res = await postMcp(env, "/mcp", {
        jsonrpc: "2.0",
        id: 5,
        method: "tools/call",
        params: { name: "describe_tools", arguments: { query: kw } },
      });
      const text = (
        (await res.json()) as { result: { content: Array<{ text: string }> } }
      ).result.content[0]!.text;
      expect(text).toContain(`### ${expectedSlug}`);
    }
  });

  it("supports call_tool with bare name, prefixed name, and service slug aliases", async () => {
    const callLog: Array<{ slug: string; method: string; params?: unknown }> = [];
    const env = createMockEnv({ callLog });

    const bare = await postMcp(env, "/mcp", {
      jsonrpc: "2.0",
      id: 6,
      method: "tools/call",
      params: {
        name: "call_tool",
        arguments: {
          service: "boj",
          tool: "get_indicator",
          arguments: { query: "usdjpy" },
        },
      },
    });
    expect(
      ((await bare.json()) as { result: { content: Array<{ text: string }> } }).result
        .content[0]!.text
    ).toBe('OK:boj:get_indicator:{"query":"usdjpy"}');

    const prefixed = await postMcp(env, "/mcp", {
      jsonrpc: "2.0",
      id: 7,
      method: "tools/call",
      params: {
        name: "call_tool",
        arguments: {
          service: "BOJ",
          tool: "boj__get_indicator",
          arguments: { query: "cgpi" },
        },
      },
    });
    expect(
      ((await prefixed.json()) as { result: { content: Array<{ text: string }> } }).result
        .content[0]!.text
    ).toBe('OK:boj:get_indicator:{"query":"cgpi"}');

    const aliased = await postMcp(env, "/mcp", {
      jsonrpc: "2.0",
      id: 8,
      method: "tools/call",
      params: {
        name: "call_tool",
        arguments: {
          service: "x_mcp",
          tool: "x_mcp__get_post",
          arguments: { query: "12345" },
        },
      },
    });
    expect(
      ((await aliased.json()) as { result: { content: Array<{ text: string }> } }).result
        .content[0]!.text
    ).toBe('OK:x-mcp:get_post:{"query":"12345"}');

    expect(callLog.map((e) => e.slug)).toEqual(["boj", "boj", "x-mcp"]);
  });

  it("supports batch_call in parallel with per-item error isolation and max-10 guard", async () => {
    const env = createMockEnv({
      failToolCalls: new Set(["tenki.get_forecast"]),
    });

    const batchRes = await postMcp(env, "/mcp", {
      jsonrpc: "2.0",
      id: 9,
      method: "tools/call",
      params: {
        name: "batch_call",
        arguments: {
          calls: [
            { service: "boj", tool: "get_indicator", arguments: { query: "usdjpy" } },
            { service: "tenki", tool: "get_forecast", arguments: { query: "tokyo" } },
            { service: "x", tool: "get_trends", arguments: { query: "jp" } },
          ],
        },
      },
    });
    const batchJson = (await batchRes.json()) as {
      result: { content: Array<{ text: string }>; isError?: boolean };
    };
    const text = batchJson.result.content[0]!.text;
    expect(batchJson.result.isError).toBeUndefined();
    expect(text).toContain("3 total: 2 ok, 1 error");
    expect(text).toContain("## [1] boj.get_indicator");
    expect(text).toContain('OK:boj:get_indicator:{"query":"usdjpy"}');
    expect(text).toContain("## [2] tenki.get_forecast [ERROR]");
    expect(text).toContain("Simulated error in tenki.get_forecast");
    expect(text).toContain("## [3] x-mcp.get_trends");

    // Max-10 guard
    const eleven = Array.from({ length: 11 }, () => ({
      service: "boj",
      tool: "list_presets",
    }));
    const tooManyRes = await postMcp(env, "/mcp", {
      jsonrpc: "2.0",
      id: 10,
      method: "tools/call",
      params: { name: "batch_call", arguments: { calls: eleven } },
    });
    const tooManyJson = (await tooManyRes.json()) as {
      result: { isError?: boolean; content: Array<{ text: string }> };
    };
    expect(tooManyJson.result.isError).toBe(true);
    expect(tooManyJson.result.content[0]!.text).toContain("at most 10");
  });
});

describe("Direct tool expansion mode (/mcp/:preset, ?preset=, ?services=, ?mode=router)", () => {
  it("expands /mcp/legal with prefixed tool names and [slug] descriptions", async () => {
    const env = createMockEnv();
    const res = await postMcp(env, "/mcp/legal", {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
    });
    const json = (await res.json()) as {
      result: { tools: Array<{ name: string; description: string; inputSchema: unknown }> };
    };
    const names = json.result.tools.map((t) => t.name);
    expect(names).toHaveLength(13); // 6 + 3 + 4
    expect(names).toContain("hourei__search_laws");
    expect(names).toContain("hanrei__search_cases");
    expect(names).toContain("kokkai__search_speeches");
    expect(json.result.tools[0]!.description.startsWith("[hourei] ")).toBe(true);
  });

  it("expands /mcp?preset=macro with ZERO collision between boj__list_presets and tokei__list_presets", async () => {
    const env = createMockEnv();
    const res = await postMcp(env, "/mcp?preset=macro", {
      jsonrpc: "2.0",
      id: 2,
      method: "tools/list",
    });
    const json = (await res.json()) as {
      result: { tools: Array<{ name: string }> };
    };
    const names = json.result.tools.map((t) => t.name);
    expect(names).toContain("boj__list_presets");
    expect(names).toContain("tokei__list_presets");
    expect(new Set(names).size).toBe(names.length);

    // Call both and confirm distinct routing
    const callBoj = await postMcp(env, "/mcp?preset=macro", {
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "boj__list_presets", arguments: {} },
    });
    expect(
      ((await callBoj.json()) as { result: { content: Array<{ text: string }> } }).result
        .content[0]!.text
    ).toBe("OK:boj:list_presets:{}");

    const callTokei = await postMcp(env, "/mcp?preset=macro", {
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: { name: "tokei__list_presets", arguments: {} },
    });
    expect(
      ((await callTokei.json()) as { result: { content: Array<{ text: string }> } }).result
        .content[0]!.text
    ).toBe("OK:tokei:list_presets:{}");
  });

  it("expands /mcp?services=tenki,eol and routes direct tools/call with prefix stripping", async () => {
    const env = createMockEnv();
    const listRes = await postMcp(env, "/mcp?services=tenki,eol", {
      jsonrpc: "2.0",
      id: 5,
      method: "tools/list",
    });
    const names = (
      (await listRes.json()) as { result: { tools: Array<{ name: string }> } }
    ).result.tools.map((t) => t.name);
    expect(names).toHaveLength(9); // 5 + 4
    expect(names).toContain("tenki__get_forecast");
    expect(names).toContain("eol__audit_stack");

    const callRes = await postMcp(env, "/mcp?services=tenki,eol", {
      jsonrpc: "2.0",
      id: 6,
      method: "tools/call",
      params: {
        name: "eol__check_eol",
        arguments: { query: "nodejs" },
      },
    });
    expect(
      ((await callRes.json()) as { result: { content: Array<{ text: string }> } }).result
        .content[0]!.text
    ).toBe('OK:eol:check_eol:{"query":"nodejs"}');
  });

  it("expands /mcp/all to all 56 unique tools and tolerates 1 upstream failure", async () => {
    const env = createMockEnv();
    const res = await postMcp(env, "/mcp/all", {
      jsonrpc: "2.0",
      id: 7,
      method: "tools/list",
    });
    const names = (
      (await res.json()) as { result: { tools: Array<{ name: string }> } }
    ).result.tools.map((t) => t.name);
    expect(names).toHaveLength(TOTAL_TOOLS_HINT);
    expect(new Set(names).size).toBe(TOTAL_TOOLS_HINT);
    expect(names).toContain("x_mcp__get_post");

    clearUpstreamCaches();
    const partialEnv = createMockEnv({ failSlugs: new Set(["hanrei"]) });
    const partialRes = await postMcp(partialEnv, "/mcp/legal", {
      jsonrpc: "2.0",
      id: 8,
      method: "tools/list",
    });
    const partialNames = (
      (await partialRes.json()) as { result: { tools: Array<{ name: string }> } }
    ).result.tools.map((t) => t.name);
    expect(partialNames).toHaveLength(10); // hourei (6) + kokkai (4), hanrei skipped gracefully
  });

  it("supports ?mode=router scoped to a preset and returns -32602 for invalid preset/services", async () => {
    const env = createMockEnv();
    const scopedList = await postMcp(env, "/mcp/legal?mode=router", {
      jsonrpc: "2.0",
      id: 9,
      method: "tools/list",
    });
    const scopedTools = (
      (await scopedList.json()) as { result: { tools: Array<{ name: string }> } }
    ).result.tools.map((t) => t.name);
    expect(scopedTools).toEqual([
      "list_services",
      "describe_tools",
      "call_tool",
      "batch_call",
    ]);

    const outOfScope = await postMcp(env, "/mcp/legal?mode=router", {
      jsonrpc: "2.0",
      id: 10,
      method: "tools/call",
      params: {
        name: "call_tool",
        arguments: { service: "boj", tool: "list_presets" },
      },
    });
    expect(
      ((await outOfScope.json()) as { result: { isError?: boolean } }).result.isError
    ).toBe(true);

    const badPreset = await postMcp(env, "/mcp/does-not-exist", {
      jsonrpc: "2.0",
      id: 11,
      method: "tools/list",
    });
    const badPresetJson = (await badPreset.json()) as {
      id: number;
      error: { code: number; message: string };
    };
    expect(badPresetJson.id).toBe(11);
    expect(badPresetJson.error.code).toBe(-32602);

    const badService = await postMcp(env, "/mcp?services=boj,invalid_svc", {
      jsonrpc: "2.0",
      id: 12,
      method: "tools/list",
    });
    const badServiceJson = (await badService.json()) as {
      error: { code: number; message: string };
    };
    expect(badServiceJson.error.code).toBe(-32602);
  });
});

describe("Unified SEP-2640 Skills over MCP (12 skills)", () => {
  it("aggregates mcp-hub + all 11 upstream skills in skills/list, server/discover, and resources/list", async () => {
    const env = createMockEnv();
    const slRes = await postMcp(env, "/mcp", {
      jsonrpc: "2.0",
      id: 1,
      method: "skills/list",
    });
    const slJson = (await slRes.json()) as {
      result: {
        resultType: string;
        skills: Array<{
          name: string;
          uri: string;
          digest?: string;
          byteLength?: number;
        }>;
      };
    };
    expect(slJson.result.resultType).toBe("complete");
    expect(slJson.result.skills).toHaveLength(12);
    expect(slJson.result.skills[0]!.name).toBe("mcp-hub");
    expect(slJson.result.skills[0]!.digest).toMatch(/^sha256:[a-f0-9]{64}$/);
    expect(slJson.result.skills.map((s) => s.name)).toContain("boj-mcp");
    expect(slJson.result.skills.map((s) => s.name)).toContain("shukujitsu-mcp");
    expect(slJson.result.skills.map((s) => s.name)).toContain("x-mcp");

    const discoverRes = await postMcp(env, "/mcp", {
      jsonrpc: "2.0",
      id: 2,
      method: "server/discover",
    });
    const discoverJson = (await discoverRes.json()) as {
      result: { extensions: string[]; skills: unknown[]; services: string[] };
    };
    expect(discoverJson.result.extensions).toContain("io.modelcontextprotocol/skills");
    expect(discoverJson.result.skills).toHaveLength(12);
    expect(discoverJson.result.services).toHaveLength(11);

    const rlRes = await postMcp(env, "/mcp", {
      jsonrpc: "2.0",
      id: 3,
      method: "resources/list",
    });
    const rlJson = (await rlRes.json()) as {
      result: { resources: Array<{ uri: string; mimeType: string }> };
    };
    expect(rlJson.result.resources).toHaveLength(12);
    expect(rlJson.result.resources[0]!.uri).toBe(HUB_SKILL_URI);
  });

  it("resolves skills/get and resources/read for local mcp-hub and both upstream styles, returning -32002 for unknown", async () => {
    const env = createMockEnv();

    // Local hub skill
    const hubGet = await postMcp(env, "/mcp", {
      jsonrpc: "2.0",
      id: 1,
      method: "skills/get",
      params: { name: "mcp-hub" },
    });
    const hubGetJson = (await hubGet.json()) as {
      result: { skill: { name: string; content: string; digest: string } };
    };
    expect(hubGetJson.result.skill.name).toBe("mcp-hub");
    expect(hubGetJson.result.skill.content).toBe(SKILL_MD);

    // Flat upstream skill (boj-mcp)
    const bojGet = await postMcp(env, "/mcp", {
      jsonrpc: "2.0",
      id: 2,
      method: "skills/get",
      params: { name: "boj-mcp" },
    });
    const bojGetJson = (await bojGet.json()) as {
      result: { skill: { name: string; content: string } };
    };
    expect(bojGetJson.result.skill.name).toBe("boj-mcp");
    expect(bojGetJson.result.skill.content).toContain("# boj-mcp");

    // Frontmatter upstream skill without inline content (shukujitsu-mcp)
    const shukuGet = await postMcp(env, "/mcp", {
      jsonrpc: "2.0",
      id: 3,
      method: "skills/get",
      params: { uri: "skill://shukujitsu-mcp/SKILL.md" },
    });
    const shukuGetJson = (await shukuGet.json()) as {
      result: { skill: { name: string; content: string } };
    };
    expect(shukuGetJson.result.skill.name).toBe("shukujitsu-mcp");
    expect(shukuGetJson.result.skill.content).toContain("# shukujitsu-mcp");

    // resources/read local + upstream
    const hubRead = await postMcp(env, "/mcp", {
      jsonrpc: "2.0",
      id: 4,
      method: "resources/read",
      params: { uri: HUB_SKILL_URI },
    });
    expect(
      ((await hubRead.json()) as { result: { contents: Array<{ text: string }> } })
        .result.contents[0]!.text
    ).toBe(SKILL_MD);

    const bojRead = await postMcp(env, "/mcp", {
      jsonrpc: "2.0",
      id: 5,
      method: "resources/read",
      params: { uri: "skill://boj-mcp/SKILL.md" },
    });
    expect(
      ((await bojRead.json()) as { result: { contents: Array<{ text: string }> } })
        .result.contents[0]!.text
    ).toContain("# boj-mcp");

    // Unknown skill / resource -> -32002
    const badSkill = await postMcp(env, "/mcp", {
      jsonrpc: "2.0",
      id: 6,
      method: "skills/get",
      params: { name: "nonexistent-mcp" },
    });
    expect(
      ((await badSkill.json()) as { error: { code: number } }).error.code
    ).toBe(-32002);

    const badRes = await postMcp(env, "/mcp", {
      jsonrpc: "2.0",
      id: 7,
      method: "resources/read",
      params: { uri: "skill://unknown/SKILL.md" },
    });
    expect(
      ((await badRes.json()) as { error: { code: number } }).error.code
    ).toBe(-32002);
  });

  it("enforces endpoint scope on skills/get and resources/read while still allowing mcp-hub", async () => {
    const env = createMockEnv();

    // Out-of-scope service skill/resource on /mcp/legal must return -32002
    const outOfScopeSkill = await postMcp(env, "/mcp/legal", {
      jsonrpc: "2.0",
      id: 20,
      method: "skills/get",
      params: { name: "boj-mcp" },
    });
    expect(
      ((await outOfScopeSkill.json()) as { error: { code: number } }).error.code
    ).toBe(-32002);

    const outOfScopeRes = await postMcp(env, "/mcp/legal", {
      jsonrpc: "2.0",
      id: 21,
      method: "resources/read",
      params: { uri: "skill://boj-mcp/SKILL.md" },
    });
    expect(
      ((await outOfScopeRes.json()) as { error: { code: number } }).error.code
    ).toBe(-32002);

    // In-scope service and hub skill remain accessible
    const inScopeSkill = await postMcp(env, "/mcp/legal", {
      jsonrpc: "2.0",
      id: 22,
      method: "skills/get",
      params: { name: "hourei-mcp" },
    });
    expect(
      ((await inScopeSkill.json()) as { result: { skill: { name: string } } }).result.skill.name
    ).toBe("hourei-mcp");

    const hubSkill = await postMcp(env, "/mcp/legal", {
      jsonrpc: "2.0",
      id: 23,
      method: "resources/read",
      params: { uri: HUB_SKILL_URI },
    });
    expect(
      ((await hubSkill.json()) as { result: { contents: Array<{ text: string }> } }).result
        .contents[0]!.text
    ).toBe(SKILL_MD);
  });
});

describe("HTTP REST, Portal, Skills proxy, Discovery & CORS", () => {
  it("serves Portal HTML and JSON directory via Accept negotiation on GET /", async () => {
    const env = createMockEnv();
    const htmlRes = await app.fetch(
      new Request("https://mcp-hub.2-38.com/", { headers: { accept: "text/html" } }),
      env
    );
    expect(htmlRes.status).toBe(200);
    expect(htmlRes.headers.get("content-type")).toContain("text/html");
    const html = await htmlRes.text();
    expect(html).toContain("2-38 Public MCP Hub");
    expect(html).toContain("Claude Code");
    expect(html).toContain("AIエージェントにそのまま貼る導入プロンプト");
    expect(html).toContain("npx skills add kandotrun/mcp-hub");

    const jsonRes = await app.fetch(
      new Request("https://mcp-hub.2-38.com/", {
        headers: { accept: "application/json" },
      }),
      env
    );
    expect(jsonRes.status).toBe(200);
    const dir = (await jsonRes.json()) as { servicesCount: number; totalToolsHint: number };
    expect(dir.servicesCount).toBe(11);
    expect(dir.totalToolsHint).toBe(56);
  });

  it("serves /v1/services, /v1/presets, /health, and /health?deep=true", async () => {
    const env = createMockEnv();

    const svcsRes = await app.fetch(
      new Request("https://mcp-hub.2-38.com/v1/services"),
      env
    );
    const svcs = (await svcsRes.json()) as { count: number; totalToolsHint: number };
    expect(svcs.count).toBe(11);
    expect(svcs.totalToolsHint).toBe(56);

    const svcsMdRes = await app.fetch(
      new Request("https://mcp-hub.2-38.com/v1/services?category=economy&format=md"),
      env
    );
    expect(svcsMdRes.headers.get("content-type")).toContain("text/markdown");
    const svcsMd = await svcsMdRes.text();
    expect(svcsMd).toContain("`boj`");
    expect(svcsMd).toContain("`tokei`");
    expect(svcsMd).toContain("`hojo`");

    const presetsRes = await app.fetch(
      new Request("https://mcp-hub.2-38.com/v1/presets"),
      env
    );
    const presets = (await presetsRes.json()) as { count: number };
    expect(presets.count).toBe(6);

    const healthRes = await app.fetch(
      new Request("https://mcp-hub.2-38.com/health"),
      env
    );
    expect(await healthRes.json()).toEqual({
      ok: true,
      service: "mcp-hub.2-38.com",
      servicesCount: 11,
      totalToolsHint: 56,
    });

    const deepRes = await app.fetch(
      new Request("https://mcp-hub.2-38.com/health?deep=true"),
      env
    );
    expect(deepRes.status).toBe(200);
    const deep = (await deepRes.json()) as {
      ok: boolean;
      healthyCount: number;
      services: Array<{ slug: string; ok: boolean; viaBinding: boolean }>;
    };
    expect(deep.ok).toBe(true);
    expect(deep.healthyCount).toBe(11);
    expect(deep.services.every((s) => s.ok && s.viaBinding)).toBe(true);
  });

  it("serves /skill.md, /SKILL.md, /skills/:slug.md, /.well-known/mcp.json, and CORS headers", async () => {
    const env = createMockEnv();

    const skillRes = await app.fetch(
      new Request("https://mcp-hub.2-38.com/skill.md"),
      env
    );
    expect(skillRes.status).toBe(200);
    expect(skillRes.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    expect(skillRes.headers.get("access-control-allow-origin")).toBe("*");
    expect(await skillRes.text()).toBe(SKILL_MD);

    const upperSkillRes = await app.fetch(
      new Request("https://mcp-hub.2-38.com/SKILL.md"),
      env
    );
    expect(await upperSkillRes.text()).toBe(SKILL_MD);

    for (const path of ["/skills/boj.md", "/skills/boj-mcp.md", "/skills/x-mcp.md"]) {
      const r = await app.fetch(new Request(`https://mcp-hub.2-38.com${path}`), env);
      expect(r.status).toBe(200);
      expect(r.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
      expect(r.headers.get("cache-control")).toContain("s-maxage=3600");
      expect(await r.text()).toContain("Mock guide");
    }

    const notFoundSkill = await app.fetch(
      new Request("https://mcp-hub.2-38.com/skills/unknown.md"),
      env
    );
    expect(notFoundSkill.status).toBe(404);

    const wkRes = await app.fetch(
      new Request("https://mcp-hub.2-38.com/.well-known/mcp.json"),
      env
    );
    expect(wkRes.status).toBe(200);
    expect(wkRes.headers.get("access-control-allow-origin")).toBe("*");
    const wk = (await wkRes.json()) as {
      endpoint: string;
      auth: string;
      readOnly: boolean;
      extensions: string[];
      skills: unknown[];
      services: unknown[];
      presets: unknown[];
      repository: string;
    };
    expect(wk.endpoint).toBe("https://mcp-hub.2-38.com/mcp");
    expect(wk.auth).toBe("none");
    expect(wk.readOnly).toBe(true);
    expect(wk.extensions).toContain("io.modelcontextprotocol/skills");
    expect(wk.skills).toHaveLength(12);
    expect(wk.services).toHaveLength(11);
    expect(wk.presets).toHaveLength(6);
    expect(wk.repository).toBe("https://github.com/kandotrun/mcp-hub");

    // CORS preflight on /mcp
    const preflight = await app.fetch(
      new Request("https://mcp-hub.2-38.com/mcp", {
        method: "OPTIONS",
        headers: {
          origin: "https://example.com",
          "access-control-request-method": "POST",
          "access-control-request-headers": "content-type, mcp-protocol-version",
        },
      }),
      env
    );
    expect(preflight.status).toBe(204);
    expect(preflight.headers.get("access-control-allow-origin")).toBe("*");
    expect(preflight.headers.get("access-control-allow-methods")).toContain("POST");
  });
});
