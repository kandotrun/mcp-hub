import type {
  Env,
  McpToolCallResult,
  McpToolDef,
  ServiceDef,
  SkillDetail,
  SkillMetadata,
  UpstreamHealthResult,
} from "./types.js";

const TOOLS_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const SKILLS_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const UPSTREAM_TIMEOUT_MS = 20_000;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const toolsCache = new Map<string, CacheEntry<McpToolDef[]>>();
const skillsCache = new Map<string, CacheEntry<SkillMetadata[]>>();

export function clearUpstreamCaches(): void {
  toolsCache.clear();
  skillsCache.clear();
}

export function getBinding(env: Env, service: ServiceDef): Fetcher | undefined {
  return env[service.bindingName];
}

export async function upstreamFetch(
  env: Env,
  service: ServiceDef,
  path: string,
  init?: RequestInit
): Promise<Response> {
  const url = `${service.baseUrl}${path.startsWith("/") ? path : `/${path}`}`;
  const binding = getBinding(env, service);

  const signal =
    init?.signal ??
    (typeof AbortSignal !== "undefined" && "timeout" in AbortSignal
      ? AbortSignal.timeout(UPSTREAM_TIMEOUT_MS)
      : undefined);

  const req = new Request(url, {
    ...init,
    signal,
  });

  if (binding) {
    return binding.fetch(req);
  }
  return globalThis.fetch(req);
}

interface RawJsonRpcEnvelope {
  jsonrpc?: string;
  id?: string | number | null;
  result?: unknown;
  error?: { code?: number; message?: string; data?: unknown };
}

const RPC_REQUEST_ID = 1;

function isRpcReply(reply: RawJsonRpcEnvelope | null | undefined): reply is RawJsonRpcEnvelope {
  return reply?.id === RPC_REQUEST_ID && ("result" in reply || "error" in reply);
}

function parseSseJson(text: string): RawJsonRpcEnvelope | undefined {
  let dataLines: string[] = [];
  // Flush the last event even if the upstream closes without a blank line.
  for (const line of [...text.split(/\r?\n/), ""]) {
    if (line.startsWith("data:")) {
      dataLines.push(line.slice(5).trimStart());
      continue;
    }
    if (line.trim() !== "" || dataLines.length === 0) continue;
    const payload = dataLines.join("\n").trim();
    dataLines = [];
    if (!payload || payload === "[DONE]") continue;
    try {
      const reply = JSON.parse(payload) as RawJsonRpcEnvelope | null;
      // Progress notifications and replies to other requests may share this stream.
      if (isRpcReply(reply)) {
        return reply;
      }
    } catch {
      // Ignore non-JSON events.
    }
  }
  return undefined;
}

export class UpstreamRpcError extends Error {
  readonly code: number;
  readonly service: string;
  constructor(service: string, message: string, code = -32000) {
    super(message);
    this.name = "UpstreamRpcError";
    this.service = service;
    this.code = code;
  }
}

export async function upstreamMcpRpc<T = unknown>(
  env: Env,
  service: ServiceDef,
  method: string,
  params?: Record<string, unknown>
): Promise<T> {
  const res = await upstreamFetch(env, service, "/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: RPC_REQUEST_ID,
      method,
      ...(params !== undefined ? { params } : {}),
    }),
  });

  const text = await res.text();
  if (!res.ok) {
    throw new UpstreamRpcError(
      service.slug,
      `Upstream "${service.slug}" HTTP ${res.status}: ${text.slice(0, 200)}`,
      -32000
    );
  }

  const contentType = res.headers.get("content-type") ?? "";
  let envelope: RawJsonRpcEnvelope | undefined;
  if (contentType.includes("text/event-stream")) {
    envelope = parseSseJson(text);
  } else {
    try {
      envelope = JSON.parse(text) as RawJsonRpcEnvelope;
    } catch {
      envelope = parseSseJson(text);
    }
  }

  if (!isRpcReply(envelope)) {
    throw new UpstreamRpcError(
      service.slug,
      `Upstream "${service.slug}" returned invalid JSON-RPC payload.`
    );
  }
  if (envelope.error) {
    throw new UpstreamRpcError(
      service.slug,
      envelope.error.message ?? `Upstream "${service.slug}" returned RPC error.`,
      typeof envelope.error.code === "number" ? envelope.error.code : -32000
    );
  }
  return envelope.result as T;
}

async function readEdgeCacheJson<T>(cacheKeyUrl: string): Promise<T | undefined> {
  try {
    const cache =
      typeof caches !== "undefined" && "default" in caches
        ? (caches as unknown as { default: Cache }).default
        : undefined;
    if (!cache) return undefined;
    const hit = await cache.match(new Request(cacheKeyUrl));
    if (!hit) return undefined;
    return (await hit.json()) as T;
  } catch {
    return undefined;
  }
}

async function writeEdgeCacheJson(
  cacheKeyUrl: string,
  data: unknown,
  maxAgeSeconds: number
): Promise<void> {
  try {
    const cache =
      typeof caches !== "undefined" && "default" in caches
        ? (caches as unknown as { default: Cache }).default
        : undefined;
    if (!cache) return;
    const res = new Response(JSON.stringify(data), {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": `public, max-age=${maxAgeSeconds}`,
      },
    });
    await cache.put(new Request(cacheKeyUrl), res);
  } catch {
    // ignore cache errors in tests or restricted environments
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOptionalString(value: unknown): boolean {
  return value === undefined || value === null || typeof value === "string";
}

function isValidUpstreamTool(value: unknown): value is McpToolDef {
  if (!isPlainObject(value)) return false;
  if (typeof value.name !== "string" || value.name.trim().length === 0) {
    return false;
  }
  if (value.description !== undefined && typeof value.description !== "string") {
    return false;
  }
  if (!isPlainObject(value.inputSchema)) {
    return false;
  }
  if (value.annotations !== undefined && !isPlainObject(value.annotations)) {
    return false;
  }
  return true;
}

function isValidUpstreamToolList(value: unknown): value is McpToolDef[] {
  return Array.isArray(value) && value.length > 0 && value.every(isValidUpstreamTool);
}

function isValidRawSkill(value: unknown): value is RawUpstreamSkill {
  if (!isPlainObject(value)) return false;
  if (
    !["name", "description", "uri", "version", "license", "digest"].every((key) =>
      isOptionalString(value[key])
    )
  ) {
    return false;
  }
  if (value.frontmatter !== undefined && value.frontmatter !== null) {
    const fm = value.frontmatter;
    if (!isPlainObject(fm)) return false;
    if (
      !["name", "description", "license", "version"].every((key) =>
        isOptionalString(fm[key])
      )
    ) {
      return false;
    }
    if (fm.metadata !== undefined && fm.metadata !== null) {
      const metadata = fm.metadata;
      if (!isPlainObject(metadata)) return false;
      if (!isOptionalString(metadata.version)) return false;
    }
  }
  if (value.resources !== undefined && value.resources !== null) {
    if (!Array.isArray(value.resources)) return false;
    const first = value.resources[0];
    if (first !== undefined && first !== null) {
      if (!isPlainObject(first)) return false;
      if (!isOptionalString(first.digest)) return false;
    }
  }
  return true;
}

function isValidRawSkillList(value: unknown): value is RawUpstreamSkill[] {
  return Array.isArray(value) && value.length > 0 && value.every(isValidRawSkill);
}

export async function fetchUpstreamTools(
  env: Env,
  service: ServiceDef,
  options?: { bypassCache?: boolean }
): Promise<McpToolDef[]> {
  const now = Date.now();
  const memHit = !options?.bypassCache ? toolsCache.get(service.slug) : undefined;
  if (memHit && memHit.expiresAt > now) {
    return memHit.value;
  }

  const edgeKey = `https://mcp-hub.internal/cache/tools/${service.slug}`;
  if (!options?.bypassCache) {
    const edgeHit = await readEdgeCacheJson<unknown>(edgeKey);
    if (isValidUpstreamToolList(edgeHit)) {
      toolsCache.set(service.slug, {
        value: edgeHit,
        expiresAt: now + TOOLS_CACHE_TTL_MS,
      });
      return edgeHit;
    }
  }

  const result = await upstreamMcpRpc<{ tools?: unknown }>(
    env,
    service,
    "tools/list"
  );
  if (!isValidUpstreamToolList(result?.tools)) {
    throw new UpstreamRpcError(
      service.slug,
      `Upstream "${service.slug}" returned empty or invalid tools/list payload.`
    );
  }
  const tools = result.tools;

  toolsCache.set(service.slug, {
    value: tools,
    expiresAt: now + TOOLS_CACHE_TTL_MS,
  });
  void writeEdgeCacheJson(edgeKey, tools, Math.floor(TOOLS_CACHE_TTL_MS / 1000));
  return tools;
}

export async function callUpstreamTool(
  env: Env,
  service: ServiceDef,
  toolName: string,
  args: Record<string, unknown> = {}
): Promise<McpToolCallResult> {
  const result = await upstreamMcpRpc<McpToolCallResult>(
    env,
    service,
    "tools/call",
    {
      name: toolName,
      arguments: args,
    }
  );
  if (result && Array.isArray(result.content)) {
    return result;
  }
  return {
    content: [{ type: "text", text: JSON.stringify(result ?? null) }],
  };
}

interface RawUpstreamSkill {
  name?: string;
  description?: string;
  uri?: string;
  version?: string;
  license?: string;
  digest?: string;
  byteLength?: number;
  content?: string;
  frontmatter?: {
    name?: string;
    description?: string;
    license?: string;
    version?: string;
    metadata?: { version?: string; author?: string };
  };
  resources?: Array<{
    uri?: string;
    digest?: string;
    size?: number;
    byteLength?: number;
  }>;
}

export function normalizeUpstreamSkill(
  raw: RawUpstreamSkill,
  service: ServiceDef
): SkillMetadata {
  const name = raw.name ?? raw.frontmatter?.name ?? service.skillName;
  const description =
    raw.description ?? raw.frontmatter?.description ?? service.summaryEn;
  const uri = raw.uri ?? `skill://${name}/SKILL.md`;
  const version =
    raw.version ??
    raw.frontmatter?.version ??
    raw.frontmatter?.metadata?.version ??
    "1.0.0";
  const license = raw.license ?? raw.frontmatter?.license ?? "MIT";
  const firstRes = raw.resources?.[0];
  const digest = raw.digest ?? firstRes?.digest;
  const byteLength =
    raw.byteLength ?? firstRes?.byteLength ?? firstRes?.size;

  return {
    name,
    description,
    uri,
    version,
    license,
    ...(digest ? { digest } : {}),
    ...(typeof byteLength === "number" ? { byteLength } : {}),
  };
}

export async function fetchUpstreamSkills(
  env: Env,
  service: ServiceDef,
  options?: { bypassCache?: boolean }
): Promise<SkillMetadata[]> {
  const now = Date.now();
  const memHit = !options?.bypassCache ? skillsCache.get(service.slug) : undefined;
  if (memHit && memHit.expiresAt > now) {
    return memHit.value;
  }

  const result = await upstreamMcpRpc<{ skills?: unknown }>(
    env,
    service,
    "skills/list"
  );
  if (!isValidRawSkillList(result?.skills)) {
    throw new UpstreamRpcError(
      service.slug,
      `Upstream "${service.slug}" returned empty or invalid skills/list payload.`
    );
  }
  const normalized = result.skills.map((s) => normalizeUpstreamSkill(s, service));

  skillsCache.set(service.slug, {
    value: normalized,
    expiresAt: now + SKILLS_CACHE_TTL_MS,
  });
  return normalized;
}

export async function fetchUpstreamResource(
  env: Env,
  service: ServiceDef,
  uri: string
): Promise<{
  contents: Array<{ uri: string; mimeType?: string; text?: string }>;
}> {
  const result = await upstreamMcpRpc<{
    contents?: Array<{ uri: string; mimeType?: string; text?: string }>;
  }>(env, service, "resources/read", { uri });

  return {
    contents: Array.isArray(result?.contents) ? result.contents : [],
  };
}

export async function fetchUpstreamSkillDetail(
  env: Env,
  service: ServiceDef,
  uri?: string
): Promise<SkillDetail> {
  const targetUri = uri ?? service.skillUri;
  let rawSkill: RawUpstreamSkill | undefined;

  try {
    const res = await upstreamMcpRpc<{ skill?: RawUpstreamSkill }>(
      env,
      service,
      "skills/get",
      { uri: targetUri }
    );
    rawSkill = res?.skill;
  } catch {
    // Fallback: some implementations may expect { name }
    const res = await upstreamMcpRpc<{ skill?: RawUpstreamSkill }>(
      env,
      service,
      "skills/get",
      { name: service.skillName }
    );
    rawSkill = res?.skill;
  }

  const meta = normalizeUpstreamSkill(rawSkill ?? {}, service);
  let content = rawSkill?.content;

  if (typeof content !== "string") {
    const resource = await fetchUpstreamResource(env, service, meta.uri);
    content = resource.contents[0]?.text ?? "";
  }

  return {
    ...meta,
    byteLength:
      meta.byteLength ?? new TextEncoder().encode(content).byteLength,
    content,
  };
}

export async function fetchUpstreamSkillMarkdown(
  env: Env,
  service: ServiceDef
): Promise<{ ok: boolean; status: number; text: string }> {
  const res = await upstreamFetch(env, service, "/skill.md", {
    method: "GET",
    headers: { accept: "text/markdown, text/plain;q=0.9, */*;q=0.5" },
  });
  const text = await res.text();
  return { ok: res.ok, status: res.status, text };
}

export async function fetchUpstreamHealth(
  env: Env,
  service: ServiceDef
): Promise<UpstreamHealthResult> {
  const started = Date.now();
  const viaBinding = Boolean(getBinding(env, service));
  try {
    const res = await upstreamFetch(env, service, "/health", {
      method: "GET",
      headers: { accept: "application/json" },
    });
    const latencyMs = Date.now() - started;
    return {
      slug: service.slug,
      baseUrl: service.baseUrl,
      ok: res.ok,
      status: res.status,
      latencyMs,
      viaBinding,
    };
  } catch (err) {
    return {
      slug: service.slug,
      baseUrl: service.baseUrl,
      ok: false,
      status: 0,
      latencyMs: Date.now() - started,
      viaBinding,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
