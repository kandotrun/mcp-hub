import { expect, it } from "vitest";
import { getServiceBySlug } from "../src/registry.js";

it("resolve registered MCP endpoint URLs as service selectors", () => {
  expect(getServiceBySlug("https://boj.2-38.com/mcp")?.slug).toBe("boj");
  expect(getServiceBySlug("https://x.mcp.2-38.com/mcp/")?.slug).toBe("x-mcp");
  expect(getServiceBySlug("https://example.org/mcp")).toBeUndefined();
  expect(getServiceBySlug("boj")?.slug).toBe("boj");
});
