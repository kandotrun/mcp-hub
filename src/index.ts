import { Hono } from "hono";
import { cors } from "hono/cors";
import { ROUTER_TOOLS, handleMcpRequest } from "./mcp.js";
import { renderPortalHtml } from "./portal.js";
import {
  CATEGORIES,
  HUB_NAME,
  HUB_ORIGIN,
  HUB_REPO_URL,
  HUB_VERSION,
  InvalidScopeError,
  MCP_PROTOCOL_VERSION,
  PRESETS,
  SEP_SKILLS_EXTENSION,
  SERVICES,
  TOTAL_TOOLS_HINT,
  getServiceBySlug,
  resolveScope,
} from "./registry.js";
import { HUB_SKILL_NAME, HUB_SKILL_URI, SKILL_MD } from "./skill.js";
import type { Env, JsonRpcRequest, JsonRpcResponse } from "./types.js";
import {
  fetchUpstreamHealth,
  fetchUpstreamSkillMarkdown,
} from "./upstream.js";

const app = new Hono<{ Bindings: Env }>();

app.use(
  "*",
  cors({
    origin: "*",
    allowMethods: ["GET", "POST", "HEAD", "OPTIONS", "DELETE"],
    allowHeaders: [
      "Content-Type",
      "Accept",
      "Mcp-Session-Id",
      "MCP-Protocol-Version",
    ],
    exposeHeaders: ["Mcp-Session-Id", "MCP-Protocol-Version"],
    maxAge: 86400,
  })
);

function wantsJson(acceptHeader: string | undefined): boolean {
  if (!acceptHeader) return false;
  const lower = acceptHeader.toLowerCase();
  return lower.includes("application/json") && !lower.includes("text/html");
}

function wantsMarkdown(
  formatParam: string | undefined,
  acceptHeader: string | undefined
): boolean {
  if (formatParam?.toLowerCase() === "md" || formatParam?.toLowerCase() === "markdown") {
    return true;
  }
  if (!acceptHeader) return false;
  const lower = acceptHeader.toLowerCase();
  return lower.includes("text/markdown") && !lower.includes("application/json");
}

function buildDirectoryJson() {
  return {
    name: HUB_NAME,
    version: HUB_VERSION,
    description:
      "Public, auth-free, token-efficient Unified MCP Hub & Portal aggregating all 11 *.2-38.com SEP-2640 MCP servers.",
    endpoint: `${HUB_ORIGIN}/mcp`,
    transport: "streamable-http",
    auth: "none",
    readOnly: true,
    servicesCount: SERVICES.length,
    totalToolsHint: TOTAL_TOOLS_HINT,
    routes: {
      mcp: "/mcp",
      mcpPreset: "/mcp/:preset",
      wellKnown: "/.well-known/mcp.json",
      services: "/v1/services",
      presets: "/v1/presets",
      health: "/health",
      deepHealth: "/v1/health?deep=true",
      skill: "/skill.md",
      upstreamSkill: "/skills/:slug.md",
    },
    presets: PRESETS.map((p) => ({
      id: p.id,
      endpoint: `${HUB_ORIGIN}/mcp/${p.id}`,
      services: p.services,
    })),
    repository: HUB_REPO_URL,
  };
}

app.get("/", (c) => {
  if (wantsJson(c.req.header("accept"))) {
    return c.json(buildDirectoryJson());
  }
  return c.html(renderPortalHtml());
});

app.get("/.well-known/mcp.json", (c) => {
  return c.json(
    {
      name: HUB_NAME,
      version: HUB_VERSION,
      protocolVersion: MCP_PROTOCOL_VERSION,
      endpoint: `${HUB_ORIGIN}/mcp`,
      transport: "streamable-http",
      auth: "none",
      readOnly: true,
      extensions: [SEP_SKILLS_EXTENSION],
      repository: HUB_REPO_URL,
      feedback: {
        url: "https://kan.2-38.com/feedback",
        skillUrl: "https://kan.2-38.com/SKILL.md",
        mcpEndpoint: "https://kan.2-38.com/mcp",
        project: "kandotrun/mcp-hub",
      },
      presets: PRESETS.map((p) => ({
        id: p.id,
        endpoint: `${HUB_ORIGIN}/mcp/${p.id}`,
        queryEndpoint: `${HUB_ORIGIN}/mcp?preset=${p.id}`,
        titleJa: p.titleJa,
        titleEn: p.titleEn,
        services: p.services,
      })),
      services: SERVICES.map((s) => ({
        slug: s.slug,
        prefix: s.prefix,
        category: s.category,
        baseUrl: s.baseUrl,
        mcpEndpoint: `${s.baseUrl}/mcp`,
        skillUrl: `${HUB_ORIGIN}/skills/${s.slug}.md`,
        repository: s.repoUrl,
        tools: s.tools,
      })),
      skills: [
        {
          name: HUB_SKILL_NAME,
          uri: HUB_SKILL_URI,
          url: `${HUB_ORIGIN}/skill.md`,
        },
        ...SERVICES.map((s) => ({
          name: s.skillName,
          uri: s.skillUri,
          url: `${HUB_ORIGIN}/skills/${s.slug}.md`,
        })),
      ],
      tools: ROUTER_TOOLS.map((t) => ({
        name: t.name,
        description: t.description,
      })),
    },
    200,
    { "cache-control": "public, max-age=300, s-maxage=3600" }
  );
});

app.get("/v1/services", (c) => {
  const category = c.req.query("category")?.trim().toLowerCase();
  if (category && !CATEGORIES.includes(category as (typeof CATEGORIES)[number])) {
    return c.json(
      {
        error: `Invalid category "${category}". Allowed: ${CATEGORIES.join(", ")}.`,
      },
      400
    );
  }
  const filtered = category
    ? SERVICES.filter((s) => s.category === category)
    : SERVICES;

  if (wantsMarkdown(c.req.query("format"), c.req.header("accept"))) {
    const lines = [
      `# 2-38 Public MCP Hub Services (${filtered.length})`,
      "",
      "| Slug | Category | Summary | Tools | Endpoint |",
      "|---|---|---|---|---|",
      ...filtered.map(
        (s) =>
          `| \`${s.slug}\` | \`${s.category}\` | ${s.titleJa} — ${s.summaryEn} | ${s.tools.map((t) => `\`${t}\``).join(", ")} | ${s.baseUrl}/mcp |`
      ),
    ];
    return c.text(lines.join("\n"), 200, {
      "content-type": "text/markdown; charset=utf-8",
    });
  }

  return c.json({
    count: filtered.length,
    totalToolsHint: filtered.reduce((n, s) => n + s.tools.length, 0),
    categories: CATEGORIES,
    services: filtered.map((s) => ({
      slug: s.slug,
      prefix: s.prefix,
      category: s.category,
      titleJa: s.titleJa,
      titleEn: s.titleEn,
      summaryJa: s.summaryJa,
      summaryEn: s.summaryEn,
      baseUrl: s.baseUrl,
      mcpEndpoint: `${s.baseUrl}/mcp`,
      skillName: s.skillName,
      skillUri: s.skillUri,
      skillUrl: `${HUB_ORIGIN}/skills/${s.slug}.md`,
      repository: s.repoUrl,
      toolsCount: s.tools.length,
      tools: s.tools,
    })),
  });
});

app.get("/v1/presets", (c) => {
  if (wantsMarkdown(c.req.query("format"), c.req.header("accept"))) {
    const lines = [
      "# 2-38 Public MCP Hub Presets",
      "",
      "| Preset | Endpoint | Services | Description |",
      "|---|---|---|---|",
      ...PRESETS.map(
        (p) =>
          `| \`${p.id}\` | \`/mcp/${p.id}\` | ${p.services.map((s) => `\`${s}\``).join(", ")} | ${p.descriptionJa} |`
      ),
    ];
    return c.text(lines.join("\n"), 200, {
      "content-type": "text/markdown; charset=utf-8",
    });
  }

  return c.json({
    count: PRESETS.length,
    defaultMode: "router",
    customEndpointTemplate: `${HUB_ORIGIN}/mcp?services=<slug1,slug2>`,
    presets: PRESETS.map((p) => ({
      id: p.id,
      endpoint: `${HUB_ORIGIN}/mcp/${p.id}`,
      queryEndpoint: `${HUB_ORIGIN}/mcp?preset=${p.id}`,
      titleJa: p.titleJa,
      titleEn: p.titleEn,
      descriptionJa: p.descriptionJa,
      descriptionEn: p.descriptionEn,
      services: p.services,
    })),
  });
});

async function handleHealth(
  env: Env,
  deepParam: string | undefined
) {
  const base = {
    ok: true,
    service: "mcp-hub.2-38.com",
    servicesCount: SERVICES.length,
    totalToolsHint: TOTAL_TOOLS_HINT,
  };
  if (deepParam !== "true" && deepParam !== "1") {
    return base;
  }

  const results = await Promise.all(
    SERVICES.map((svc) => fetchUpstreamHealth(env, svc))
  );
  const healthyCount = results.filter((r) => r.ok).length;
  return {
    ...base,
    ok: healthyCount === SERVICES.length,
    healthyCount,
    checkedAt: new Date().toISOString(),
    services: results,
  };
}

app.get("/health", async (c) => {
  const payload = await handleHealth(c.env, c.req.query("deep"));
  return c.json(payload, payload.ok ? 200 : 503);
});

app.get("/v1/health", async (c) => {
  const payload = await handleHealth(c.env, c.req.query("deep"));
  return c.json(payload, payload.ok ? 200 : 503);
});

function serveHubSkillMarkdown() {
  return new Response(SKILL_MD, {
    status: 200,
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "cache-control": "public, max-age=300, s-maxage=3600",
    },
  });
}

app.get("/skill.md", () => serveHubSkillMarkdown());
app.get("/SKILL.md", () => serveHubSkillMarkdown());

app.get("/skills/:slug", async (c) => {
  const rawSlug = c.req.param("slug").trim();
  const normalizedRaw = rawSlug.toLowerCase().replace(/\.md$/i, "");

  if (normalizedRaw === "mcp-hub" || normalizedRaw === "hub") {
    return serveHubSkillMarkdown();
  }

  const service = getServiceBySlug(rawSlug);
  if (!service) {
    return c.json(
      {
        error: `Unknown skill slug "${rawSlug}". Available: mcp-hub, ${SERVICES.map((s) => s.slug).join(", ")}.`,
      },
      404
    );
  }

  const cacheKey = new Request(`${HUB_ORIGIN}/skills/${service.slug}.md`);
  let edgeCache: Cache | undefined;
  try {
    if (typeof caches !== "undefined" && "default" in caches) {
      edgeCache = (caches as unknown as { default: Cache }).default;
      const hit = await edgeCache.match(cacheKey);
      if (hit) {
        return new Response(hit.body, {
          status: hit.status,
          headers: hit.headers,
        });
      }
    }
  } catch {
    // ignore edge cache errors in tests
  }

  try {
    const upstream = await fetchUpstreamSkillMarkdown(c.env, service);
    if (!upstream.ok) {
      return c.json(
        {
          error: `Upstream skill fetch failed for "${service.slug}" (HTTP ${upstream.status}).`,
        },
        502
      );
    }
    const response = new Response(upstream.text, {
      status: 200,
      headers: {
        "content-type": "text/markdown; charset=utf-8",
        "cache-control": "public, max-age=300, s-maxage=3600",
      },
    });
    if (edgeCache) {
      try {
        await edgeCache.put(cacheKey, response.clone());
      } catch {
        // ignore cache write errors
      }
    }
    return response;
  } catch (err) {
    return c.json(
      {
        error: `Failed to fetch skill for "${service.slug}": ${err instanceof Error ? err.message : String(err)}`,
      },
      502
    );
  }
});

async function handleMcpHttp(
  c: { env: Env; req: { raw: Request }; body: (data: null, status?: 202) => Response; json: (data: unknown, status?: 200) => Response },
  pathPreset?: string
): Promise<Response> {
  const req = c.req.raw;
  const url = new URL(req.url);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return c.json(
      {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32700, message: "Parse error: invalid JSON body." },
      },
      200
    );
  }

  const reqId =
    body &&
    typeof body === "object" &&
    !Array.isArray(body) &&
    ("id" in body) &&
    (typeof (body as { id?: unknown }).id === "string" ||
      typeof (body as { id?: unknown }).id === "number" ||
      (body as { id?: unknown }).id === null)
      ? ((body as { id: string | number | null }).id)
      : null;

  let scope;
  try {
    scope = resolveScope({
      pathPreset,
      queryPreset: url.searchParams.get("preset") ?? undefined,
      queryServices: url.searchParams.get("services") ?? undefined,
      queryMode: url.searchParams.get("mode") ?? undefined,
    });
  } catch (err) {
    if (err instanceof InvalidScopeError) {
      return c.json(
        {
          jsonrpc: "2.0",
          id: reqId,
          error: { code: err.code, message: err.message },
        },
        200
      );
    }
    throw err;
  }

  if (Array.isArray(body)) {
    if (body.length === 0) {
      return c.json(
        {
          jsonrpc: "2.0",
          id: null,
          error: { code: -32600, message: "Invalid Request: empty batch." },
        },
        200
      );
    }
    const responses: JsonRpcResponse[] = [];
    for (const item of body) {
      if (!item || typeof item !== "object" || typeof (item as JsonRpcRequest).method !== "string") {
        responses.push({
          jsonrpc: "2.0",
          id: null,
          error: { code: -32600, message: "Invalid Request." },
        });
        continue;
      }
      const res = await handleMcpRequest(c.env, scope, item as JsonRpcRequest);
      if (res !== null) responses.push(res);
    }
    if (responses.length === 0) {
      return c.body(null, 202);
    }
    return c.json(responses, 200);
  }

  if (!body || typeof body !== "object" || typeof (body as JsonRpcRequest).method !== "string") {
    return c.json(
      {
        jsonrpc: "2.0",
        id: reqId,
        error: { code: -32600, message: "Invalid Request: missing method." },
      },
      200
    );
  }

  const rpcResponse = await handleMcpRequest(c.env, scope, body as JsonRpcRequest);
  if (rpcResponse === null) {
    return c.body(null, 202);
  }
  return c.json(rpcResponse, 200);
}

app.post("/mcp", (c) => handleMcpHttp(c));
app.post("/mcp/:preset", (c) => handleMcpHttp(c, c.req.param("preset")));

app.get("/mcp", (c) =>
  c.json(
    {
      error: "Use POST /mcp with JSON-RPC 2.0 (Streamable HTTP, stateless).",
      endpoint: `${HUB_ORIGIN}/mcp`,
    },
    405,
    { allow: "POST, OPTIONS, DELETE" }
  )
);
app.get("/mcp/:preset", (c) =>
  c.json(
    {
      error: `Use POST /mcp/${c.req.param("preset")} with JSON-RPC 2.0 (Streamable HTTP, stateless).`,
      endpoint: `${HUB_ORIGIN}/mcp/${c.req.param("preset")}`,
    },
    405,
    { allow: "POST, OPTIONS, DELETE" }
  )
);

app.delete("/mcp", () => new Response(null, { status: 204 }));
app.delete("/mcp/:preset", () => new Response(null, { status: 204 }));

export default app;
