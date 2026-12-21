import { beforeEach, describe, expect, it } from "vitest";
import app from "../src/index.js";
import { SERVICES } from "../src/registry.js";
import type { Env, McpToolDef } from "../src/types.js";
import { clearUpstreamCaches } from "../src/upstream.js";

function createSchemaEnv(slug: string, tools: McpToolDef[]): Env {
  const service = SERVICES.find((s) => s.slug === slug);
  if (!service) throw new Error(`Unknown test service: ${slug}`);
  const fetcher = {
    async fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
      const req = input instanceof Request ? input : new Request(input, init);
      const rpc = (await req.json()) as { id?: string | number | null; method: string };
      if (rpc.method === "tools/list") {
        return Response.json({
          jsonrpc: "2.0",
          id: rpc.id ?? 1,
          result: { tools },
        });
      }
      return Response.json({
        jsonrpc: "2.0",
        id: rpc.id ?? 1,
        error: { code: -32601, message: `Method not found: ${rpc.method}` },
      });
    },
  };
  return { [service.bindingName]: fetcher as unknown as Fetcher };
}

function countUnescapedPipes(line: string): number {
  let count = 0;
  for (let i = 0; i < line.length; i++) {
    if (line[i] === "|" && line[i - 1] !== "\\") {
      count++;
    }
  }
  return count;
}

describe("describe_tools schema formatting", () => {
  beforeEach(() => {
    clearUpstreamCaches();
  });

  it("renders oneOf, anyOf, const, and nested array union types instead of collapsing to any", async () => {
    const env = createSchemaEnv("youbi", [
      {
        name: "verify_weekdays",
        description: "Verify weekdays in text or items.",
        inputSchema: {
          type: "object",
          properties: {
            items: {
              type: "array",
              items: { oneOf: [{ type: "string" }, { type: "object" }] },
              description: "Items to check",
            },
            nth: {
              oneOf: [{ type: "integer" }, { type: "string" }],
              description: "1..5,-1,last",
            },
            mode: {
              anyOf: [{ type: "string" }, { type: "null" }],
              description: "Optional mode",
            },
            format: {
              const: "compact",
              description: "Fixed format",
            },
            signed_nonzero: {
              type: "integer",
              oneOf: [{ maximum: -1 }, { minimum: 1 }],
              description: "Enclosing type with constraint-only oneOf branches",
            },
          },
          required: ["items"],
        },
      },
    ]);

    const res = await app.fetch(
      new Request("https://mcp-hub.2-38.com/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "describe_tools", arguments: { service: "youbi" } },
        }),
      }),
      env
    );

    const json = (await res.json()) as {
      result: { content: Array<{ text: string }>; isError?: boolean };
    };
    expect(json.result.isError).toBeUndefined();
    const text = json.result.content[0]!.text;

    expect(text).toContain("| `items` | `(string\\|object)[]` | yes |");
    expect(text).toContain("| `nth` | `integer\\|string` | no |");
    expect(text).toContain("| `mode` | `string\\|null` | no |");
    expect(text).toContain('| `format` | `"compact"` | no |');
    expect(text).toContain("| `signed_nonzero` | `integer` | no |");
  });

  it("escapes pipe separators in enum and union types while preserving literal whitespace in values", async () => {
    const env = createSchemaEnv("tenki", [
      {
        name: "get_forecast",
        description: "Get forecast",
        inputSchema: {
          type: "object",
          properties: {
            days: {
              type: "string",
              enum: ["short", "weekly", "all"],
              description: "Forecast range",
            },
            min_scale: {
              oneOf: [{ type: "number", minimum: 0, maximum: 7 }, { type: "string" }],
              description: "Min intensity",
            },
            delimiter: {
              type: "string",
              enum: ["  ", "a|b"],
              default: "  ",
              description: "Literal whitespace delimiter",
            },
          },
          required: ["days"],
        },
      },
    ]);

    const res = await app.fetch(
      new Request("https://mcp-hub.2-38.com/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: { name: "describe_tools", arguments: { service: "tenki" } },
        }),
      }),
      env
    );

    const text = (
      (await res.json()) as { result: { content: Array<{ text: string }> } }
    ).result.content[0]!.text;

    const tableRows = text
      .split("\n")
      .filter((line) => line.startsWith("| ") && !line.startsWith("| Param "));
    expect(tableRows.length).toBe(3);
    for (const row of tableRows) {
      // A 4-column GFM row has exactly 5 unescaped pipe delimiters.
      expect(countUnescapedPipes(row)).toBe(5);
    }
    expect(text).toContain('| `days` | `"short"\\|"weekly"\\|"all"` | yes |');
    expect(text).toContain("| `min_scale` | `number\\|string` | no |");
    expect(text).toContain('| `delimiter` | `"  "\\|"a\\|b"` | no | Literal whitespace delimiter default="  " |');
  });
});
