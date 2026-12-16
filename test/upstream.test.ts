import { describe, expect, it } from "vitest";
import { SERVICES } from "../src/registry.js";
import type { Env } from "../src/types.js";
import { upstreamMcpRpc } from "../src/upstream.js";

function request(events: string[]) {
  const service = SERVICES[0]!;
  const env: Env = {
    [service.bindingName]: {
      async fetch() {
        return new Response(events.join("\r\n\r\n"), {
          headers: { "content-type": "text/event-stream" },
        });
      },
    },
  };
  return upstreamMcpRpc(env, service, "tools/list");
}

describe("upstream JSON replies", () => {
  it.each([{ id: 2, result: { tools: [] } }, { id: 1 }, { method: "notifications/progress" }])(
    "rejects a payload that cannot answer tools/list: %j",
    async (reply) => {
      const service = SERVICES[0]!;
      const env: Env = {
        [service.bindingName]: {
          async fetch() {
            return Response.json({ jsonrpc: "2.0", ...reply });
          },
        },
      };
      await expect(upstreamMcpRpc(env, service, "tools/list"))
        .rejects.toThrow("invalid JSON-RPC payload");
    }
  );
});

describe("upstream SSE replies", () => {
  const progress = 'data: {"jsonrpc":"2.0","method":"notifications/progress"}';
  const unrelated = 'data: {"jsonrpc":"2.0","id":2,"result":{"tools":[]}}';

  it("keeps the matching result across notifications and other replies", async () => {
    const result = 'data: {"jsonrpc":"2.0","id":1,\r\ndata: "result":{"tools":[{"name":"lookup"}]}}';
    await expect(request([progress, result, unrelated, progress, "data: [DONE]"]))
      .resolves.toEqual({ tools: [{ name: "lookup" }] });
  });

  it("rejects a stream with no matching reply", async () => {
    await expect(request([progress, unrelated])).rejects.toThrow("invalid JSON-RPC payload");
  });

  it("reads a matching error at EOF after malformed events", async () => {
    const error = 'data: {"jsonrpc":"2.0","id":1,"error":{"code":-32601,"message":"Unknown tool"}}';
    await expect(request(["data: {", "data: null", error]))
      .rejects.toMatchObject({ code: -32601, message: "Unknown tool" });
  });
});

it("rejects an HTTP failure even if the body contains a matching tool list", async () => {
  const service = SERVICES[0]!;
  const env: Env = {
    [service.bindingName]: {
      async fetch() {
        return Response.json({ jsonrpc: "2.0", id: 1, result: { tools: [] } }, { status: 503 });
      },
    },
  };
  await expect(upstreamMcpRpc(env, service, "tools/list")).rejects.toThrow("HTTP 503");
});
