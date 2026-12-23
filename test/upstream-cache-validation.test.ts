import { afterEach, beforeEach, describe, expect, it } from "vitest";
import app from "../src/index.js";
import { SERVICES } from "../src/registry.js";
import type { Env, ServiceDef } from "../src/types.js";
import {
  UpstreamRpcError,
  clearUpstreamCaches,
  fetchUpstreamSkills,
  fetchUpstreamTools,
} from "../src/upstream.js";

function createFakeCache() {
  const store = new Map<string, Response>();
  let putCalls = 0;
  const cache = {
    async match(req: Request): Promise<Response | undefined> {
      const hit = store.get(req.url);
      return hit ? hit.clone() : undefined;
    },
    async put(req: Request, res: Response): Promise<void> {
      putCalls++;
      store.set(req.url, res.clone());
    },
  };
  return { cache, store, getPutCalls: () => putCalls };
}

function makeRpcEnv(
  service: ServiceDef,
  handler: (rpc: { id?: string | number | null; method: string; params?: Record<string, unknown> }) => unknown
): Env {
  const fetcher = {
    async fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
      const req = input instanceof Request ? input : new Request(input, init);
      const rpc = (await req.json()) as {
        id?: string | number | null;
        method: string;
        params?: Record<string, unknown>;
      };
      return Response.json({
        jsonrpc: "2.0",
        id: rpc.id ?? 1,
        result: handler(rpc),
      });
    },
  };
  return { [service.bindingName]: fetcher as unknown as Fetcher };
}

describe("upstream tools/list and skills/list cache poisoning protection", () => {
  const originalCaches = (globalThis as unknown as { caches?: unknown }).caches;
  const boj = SERVICES.find((s) => s.slug === "boj")!;

  beforeEach(() => {
    clearUpstreamCaches();
  });

  afterEach(() => {
    (globalThis as unknown as { caches?: unknown }).caches = originalCaches;
  });

  it("rejects empty or malformed tools/list payloads without poisoning memory or Edge cache", async () => {
    const fake = createFakeCache();
    (globalThis as unknown as { caches?: unknown }).caches = { default: fake.cache };

    const badPayloads = [
      {},
      { tools: null },
      { tools: [] },
      { tools: [null] },
      { tools: [{ name: "   ", inputSchema: { type: "object" } }] },
      { tools: [{ name: "get_indicator" }] },
      { tools: [{ name: "get_indicator", inputSchema: "not-an-object" }] },
      { tools: [{ name: "get_indicator", inputSchema: { type: "object" }, annotations: "bad" }] },
      { tools: [{ name: "get_indicator", inputSchema: { type: "object" }, annotations: [] }] },
    ];

    for (const payload of badPayloads) {
      const env = makeRpcEnv(boj, () => payload);
      await expect(fetchUpstreamTools(env, boj)).rejects.toThrow(UpstreamRpcError);
    }
    expect(fake.getPutCalls()).toBe(0);

    // Subsequent healthy response must succeed immediately (not served a cached empty list).
    const healthyEnv = makeRpcEnv(boj, () => ({
      tools: [
        {
          name: "get_indicator",
          description: "Get indicator",
          inputSchema: { type: "object", properties: {} },
        },
      ],
    }));
    const tools = await fetchUpstreamTools(healthyEnv, boj);
    expect(tools).toHaveLength(1);
    expect(tools[0]?.name).toBe("get_indicator");
  });

  it("ignores poisoned Edge cache entries for tools/list and refreshes from upstream", async () => {
    const fake = createFakeCache();
    (globalThis as unknown as { caches?: unknown }).caches = { default: fake.cache };
    const edgeKey = `https://mcp-hub.internal/cache/tools/${boj.slug}`;

    for (const poisoned of [[], [null], [{ description: "missing name" }]]) {
      clearUpstreamCaches();
      fake.store.set(
        edgeKey,
        new Response(JSON.stringify(poisoned), {
          headers: { "content-type": "application/json; charset=utf-8" },
        })
      );

      let calls = 0;
      const env = makeRpcEnv(boj, () => {
        calls++;
        return {
          tools: [
            {
              name: "list_presets",
              description: "List presets",
              inputSchema: { type: "object", properties: {} },
            },
          ],
        };
      });

      const tools = await fetchUpstreamTools(env, boj);
      expect(calls).toBe(1);
      expect(tools.map((t) => t.name)).toEqual(["list_presets"]);
    }
  });

  it("rejects empty or malformed skills/list payloads so skills/list falls back instead of vanishing", async () => {
    for (const badPayload of [
      {},
      { skills: [] },
      { skills: [null] },
      { skills: ["bad"] },
      { skills: [{ name: 42, uri: "skill://x/SKILL.md" }] },
      { skills: [{ description: 123 }] },
      { skills: [{ uri: ["bad"] }] },
      { skills: [{ frontmatter: { name: 99 } }] },
      { skills: [{ resources: "bad" }] },
    ]) {
      clearUpstreamCaches();
      const badEnv = makeRpcEnv(boj, () => badPayload);
      await expect(fetchUpstreamSkills(badEnv, boj)).rejects.toThrow(UpstreamRpcError);
    }

    // Explicit null on optional string fields remains accepted so normalizeUpstreamSkill can apply defaults.
    clearUpstreamCaches();
    const nullableEnv = makeRpcEnv(boj, () => ({
      skills: [
        {
          name: null,
          description: null,
          uri: boj.skillUri,
          version: null,
          license: null,
        },
      ],
    }));
    const normalizedNullable = await fetchUpstreamSkills(nullableEnv, boj);
    expect(normalizedNullable).toHaveLength(1);
    expect(normalizedNullable[0]?.name).toBe(boj.skillName);
    expect(normalizedNullable[0]?.description).toBe(boj.summaryEn);

    // End-to-end: when upstream returns empty skills[], hub must fall back to static registry metadata
    // instead of caching [] and dropping boj-mcp from skills/list.
    clearUpstreamCaches();
    let callCount = 0;
    const env = makeRpcEnv(boj, () => {
      callCount++;
      if (callCount === 1) {
        return { skills: [] };
      }
      return {
        skills: [
          {
            name: boj.skillName,
            description: "Fresh upstream skill description",
            uri: boj.skillUri,
            version: "1.2.3",
            license: "MIT",
          },
        ],
      };
    });

    const firstRes = await app.fetch(
      new Request("https://mcp-hub.2-38.com/mcp?services=boj", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "skills/list" }),
      }),
      env
    );
    const firstJson = (await firstRes.json()) as {
      result: { skills: Array<{ name: string; version: string }> };
    };
    expect(firstJson.result.skills.map((s) => s.name)).toContain("boj-mcp");

    // Second request must re-query upstream (not poisoned by empty cache) and pick up fresh metadata.
    const secondRes = await app.fetch(
      new Request("https://mcp-hub.2-38.com/mcp?services=boj", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "skills/list" }),
      }),
      env
    );
    const secondJson = (await secondRes.json()) as {
      result: { skills: Array<{ name: string; version: string }> };
    };
    expect(secondJson.result.skills.find((s) => s.name === "boj-mcp")?.version).toBe("1.2.3");
  });
});
