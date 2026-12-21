import {
  CATEGORIES,
  HUB_NAME,
  HUB_VERSION,
  MCP_PROTOCOL_VERSION,
  SEP_SKILLS_EXTENSION,
  SERVICES,
  getServiceByPrefix,
  getServiceBySlug,
  resolveServiceBySkillRef,
} from "./registry.js";
import {
  HUB_SKILL_NAME,
  HUB_SKILL_URI,
  SKILL_MD,
  getHubSkillMetadata,
} from "./skill.js";
import type {
  Env,
  JsonRpcRequest,
  JsonRpcResponse,
  McpResourceItem,
  McpToolCallResult,
  McpToolDef,
  ResolvedScope,
  ServiceCategory,
  ServiceDef,
  SkillMetadata,
} from "./types.js";
import {
  UpstreamRpcError,
  callUpstreamTool,
  fetchUpstreamResource,
  fetchUpstreamSkillDetail,
  fetchUpstreamSkills,
  fetchUpstreamTools,
} from "./upstream.js";

export const ROUTER_TOOLS: readonly McpToolDef[] = [
  {
    name: "list_services",
    description: "List integrated *.2-38.com MCP services and tool names.",
    inputSchema: {
      type: "object",
      properties: {
        category: {
          type: "string",
          enum: [...CATEGORIES],
          description: "Optional category filter.",
        },
      },
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: "describe_tools",
    description: "Get parameter schemas for a service slug or keyword query.",
    inputSchema: {
      type: "object",
      properties: {
        service: {
          type: "string",
          description: "Service slug (e.g. boj, tenki, x-mcp).",
        },
        query: {
          type: "string",
          description: "Keyword (e.g. 天気, 補助金, 脆弱性, law, tweet).",
        },
      },
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: "call_tool",
    description: "Invoke one upstream tool on a service.",
    inputSchema: {
      type: "object",
      properties: {
        service: {
          type: "string",
          description: "Service slug (e.g. boj, x-mcp).",
        },
        tool: {
          type: "string",
          description: "Tool name (bare or prefix__tool).",
        },
        arguments: {
          type: "object",
          description: "Tool arguments.",
        },
      },
      required: ["service", "tool"],
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
  {
    name: "batch_call",
    description: "Invoke up to 10 upstream tools in parallel.",
    inputSchema: {
      type: "object",
      properties: {
        calls: {
          type: "array",
          maxItems: 10,
          items: {
            type: "object",
            properties: {
              service: { type: "string" },
              tool: { type: "string" },
              arguments: { type: "object" },
            },
            required: ["service", "tool"],
          },
        },
      },
      required: ["calls"],
    },
    annotations: { readOnlyHint: true, openWorldHint: true },
  },
] as const;

function rpcOk(id: string | number | null, result: unknown): JsonRpcResponse {
  return { jsonrpc: "2.0", id, result };
}

function rpcError(
  id: string | number | null,
  code: number,
  message: string,
  data?: unknown
): JsonRpcResponse {
  return {
    jsonrpc: "2.0",
    id,
    error: data !== undefined ? { code, message, data } : { code, message },
  };
}

function textResult(text: string, isError = false): McpToolCallResult {
  return {
    content: [{ type: "text", text }],
    ...(isError ? { isError: true } : {}),
  };
}

function buildInstructions(scope: ResolvedScope): string {
  if (scope.mode === "router") {
    const scopeHint = scope.preset
      ? ` (router scoped to preset "${scope.preset}")`
      : scope.customServices
        ? ` (router scoped to ${scope.customServices.join(",")})`
        : " (4-tool router over all 11 *.2-38.com services)";
    return `Read ${HUB_SKILL_URI} for service guide${scopeHint}; use list_services -> describe_tools -> call_tool/batch_call.`;
  }
  const label = scope.preset
    ? `preset "${scope.preset}"`
    : scope.customServices
      ? `services [${scope.customServices.join(",")}]`
      : "all 11 services";
  return `Read ${HUB_SKILL_URI} for hub guide (direct expansion mode: ${label}); tools are prefixed <service>__<tool>.`;
}

function stripToolPrefix(toolName: string, service: ServiceDef): string {
  const trimmed = toolName.trim();
  const prefixes = [
    `${service.prefix}__`,
    `${service.slug}__`,
    `${service.slug.replace(/-/g, "_")}__`,
  ];
  const lower = trimmed.toLowerCase();
  for (const p of prefixes) {
    if (lower.startsWith(p.toLowerCase())) {
      return trimmed.slice(p.length);
    }
  }
  return trimmed;
}

function safeJsonLiteral(value: unknown, maxLen = 512): string | null {
  try {
    const serialized = JSON.stringify(value);
    if (serialized === undefined) return null;
    return serialized.length > maxLen ? `${serialized.slice(0, maxLen)}…` : serialized;
  } catch {
    return null;
  }
}

function extractSchemaTypes(rawType: unknown): string[] | null {
  if (typeof rawType === "string") return [rawType];
  if (Array.isArray(rawType)) {
    const types = rawType.filter((t): t is string => typeof t === "string");
    return types.length > 0 ? types : null;
  }
  return null;
}

function valueMatchesSchemaTypes(value: unknown, allowed: readonly string[]): boolean {
  if (value === null) return allowed.includes("null");
  if (typeof value === "boolean") return allowed.includes("boolean");
  if (typeof value === "string") return allowed.includes("string");
  if (typeof value === "number") {
    return allowed.includes("number") || (Number.isInteger(value) && allowed.includes("integer"));
  }
  if (Array.isArray(value)) return allowed.includes("array");
  if (typeof value === "object") return allowed.includes("object");
  return false;
}

function intersectSchemaTypes(
  childTypes: readonly string[],
  parentTypes: readonly string[]
): string[] {
  const out: string[] = [];
  const push = (t: string) => {
    if (!out.includes(t)) out.push(t);
  };
  for (const ct of childTypes) {
    if (parentTypes.includes(ct)) {
      push(ct);
    } else if (ct === "integer" && parentTypes.includes("number")) {
      push("integer");
    } else if (ct === "number" && parentTypes.includes("integer")) {
      push("integer");
    }
  }
  return out;
}

function narrowUnionVariant(
  variantObj: Record<string, unknown>,
  parent: Record<string, unknown>,
  depth = 0
): Record<string, unknown> | null {
  const next: Record<string, unknown> = { ...variantObj };
  if (parent.items !== undefined) {
    if (next.items === undefined || next.items === true) {
      next.items = parent.items;
    } else if (
      depth < 4 &&
      parent.items &&
      typeof parent.items === "object" &&
      !Array.isArray(parent.items) &&
      next.items &&
      typeof next.items === "object" &&
      !Array.isArray(next.items)
    ) {
      const mergedItems = narrowUnionVariant(
        next.items as Record<string, unknown>,
        parent.items as Record<string, unknown>,
        depth + 1
      );
      next.items = mergedItems ?? parent.items;
    }
  }
  const hasOwnShape =
    next.type !== undefined ||
    next.const !== undefined ||
    next.enum !== undefined ||
    next.oneOf !== undefined ||
    next.anyOf !== undefined;
  if (depth > 0 && !hasOwnShape) {
    if (parent.const !== undefined) next.const = parent.const;
    else if (parent.enum !== undefined) next.enum = parent.enum;
    else if (parent.oneOf !== undefined) next.oneOf = parent.oneOf;
    else if (parent.anyOf !== undefined) next.anyOf = parent.anyOf;
  }
  const parentTypes = extractSchemaTypes(parent.type);
  if (!parentTypes) return next;

  if (next.const !== undefined && !valueMatchesSchemaTypes(next.const, parentTypes)) {
    return null;
  }
  if (Array.isArray(next.enum)) {
    const filtered = next.enum.filter((v) => valueMatchesSchemaTypes(v, parentTypes));
    if (filtered.length === 0) return null;
    next.enum = filtered;
  }
  const childTypes = extractSchemaTypes(next.type);
  if (childTypes) {
    const narrowed = intersectSchemaTypes(childTypes, parentTypes);
    if (narrowed.length === 0) return null;
    next.type = narrowed.length === 1 ? narrowed[0] : narrowed;
  } else if (next.const === undefined && next.enum === undefined) {
    next.type = parent.type;
  }
  return next;
}

function formatSchemaType(prop: Record<string, unknown>, depth = 0): string {
  if (depth > 4 || !prop || typeof prop !== "object" || Array.isArray(prop)) return "any";
  if (prop.const !== undefined) {
    const literal = safeJsonLiteral(prop.const);
    if (literal !== null) return literal;
    return extractSchemaTypes(prop.type)?.join("|") ?? "any";
  }
  if (Array.isArray(prop.enum) && prop.enum.length > 0) {
    const vals = prop.enum
      .slice(0, 6)
      .map((v) => safeJsonLiteral(v) ?? "any")
      .join("|");
    return prop.enum.length > 6 ? `${vals}|…` : vals;
  }
  const union = Array.isArray(prop.oneOf)
    ? prop.oneOf
    : Array.isArray(prop.anyOf)
      ? prop.anyOf
      : undefined;
  if (union && union.length > 0) {
    const parts: string[] = [];
    for (const variant of union) {
      if (variant === false) continue;
      let variantObj: Record<string, unknown>;
      if (variant === true) {
        variantObj = {};
      } else if (variant && typeof variant === "object" && !Array.isArray(variant)) {
        variantObj = variant as Record<string, unknown>;
      } else {
        continue;
      }
      const effectiveVariant = narrowUnionVariant(variantObj, prop);
      if (!effectiveVariant) continue;
      const formatted = formatSchemaType(effectiveVariant, depth + 1);
      if (!parts.includes(formatted)) {
        parts.push(formatted);
      }
    }
    if (parts.length > 0) {
      const shown = parts.slice(0, 6).join("|");
      return parts.length > 6 ? `${shown}|…` : shown;
    }
  }
  if (prop.type === "array") {
    if (prop.items && typeof prop.items === "object" && !Array.isArray(prop.items)) {
      const itemType = formatSchemaType(prop.items as Record<string, unknown>, depth + 1);
      return itemType.includes("|") ? `(${itemType})[]` : `${itemType}[]`;
    }
    return "any[]";
  }
  if (Array.isArray(prop.type)) {
    const types = prop.type.filter((t): t is string => typeof t === "string");
    return types.length > 0 ? types.join("|") : "any";
  }
  return typeof prop.type === "string" ? prop.type : "any";
}

function escapeMarkdownTableCode(text: string): string {
  return text.replace(/\r\n?|\n/g, " ").replace(/\|/g, "\\|");
}

function formatMarkdownTableCodeSpan(text: string): string {
  const escaped = escapeMarkdownTableCode(text);
  let maxRun = 0;
  let run = 0;
  for (let i = 0; i < escaped.length; i++) {
    if (escaped[i] === "`") {
      run++;
      if (run > maxRun) maxRun = run;
    } else {
      run = 0;
    }
  }
  const fence = "`".repeat(maxRun + 1);
  const needsPad =
    escaped.startsWith("`") ||
    escaped.endsWith("`") ||
    (escaped.startsWith(" ") && escaped.endsWith(" ") && escaped.trim().length > 0);
  return needsPad ? `${fence} ${escaped} ${fence}` : `${fence}${escaped}${fence}`;
}

function formatToolMarkdown(tool: McpToolDef): string {
  const lines: string[] = [];
  lines.push(`#### \`${tool.name}\``);
  if (tool.description) {
    lines.push(tool.description.trim());
  }

  const schema = tool.inputSchema ?? {};
  const properties =
    schema.properties && typeof schema.properties === "object"
      ? (schema.properties as Record<string, Record<string, unknown>>)
      : {};
  const requiredSet = new Set<string>(
    Array.isArray(schema.required)
      ? schema.required.filter((r): r is string => typeof r === "string")
      : []
  );

  const entries = Object.entries(properties);
  if (entries.length === 0) {
    lines.push("_No parameters._");
  } else {
    lines.push("| Param | Type | Req | Notes |");
    lines.push("|---|---|---|---|");
    for (const [name, prop] of entries) {
      const typeCode = formatMarkdownTableCodeSpan(formatSchemaType(prop ?? {}));
      const reqStr = requiredSet.has(name) ? "yes" : "no";
      const notesParts: string[] = [];
      if (typeof prop?.description === "string" && prop.description.trim()) {
        notesParts.push(prop.description.trim().replace(/\s+/g, " ").replace(/\|/g, "\\|"));
      }
      if (prop?.default !== undefined) {
        const defaultLiteral = safeJsonLiteral(prop.default);
        if (defaultLiteral !== null) {
          notesParts.push(`default=${escapeMarkdownTableCode(defaultLiteral)}`);
        }
      }
      lines.push(
        `| ${formatMarkdownTableCodeSpan(name)} | ${typeCode} | ${reqStr} | ${notesParts.join(" ")} |`
      );
    }
  }
  return lines.join("\n");
}

function serviceMatchesQuery(service: ServiceDef, tokens: string[]): boolean {
  const haystack = [
    service.slug,
    service.prefix,
    service.category,
    service.titleJa,
    service.titleEn,
    service.summaryJa,
    service.summaryEn,
    ...service.keywords,
    ...service.tools,
  ]
    .join(" ")
    .toLowerCase();
  return tokens.every((tok) => haystack.includes(tok));
}

function toolMatchesQuery(tool: McpToolDef, tokens: string[]): boolean {
  const props =
    tool.inputSchema?.properties && typeof tool.inputSchema.properties === "object"
      ? Object.entries(
          tool.inputSchema.properties as Record<string, Record<string, unknown>>
        )
          .map(
            ([k, v]) =>
              `${k} ${typeof v?.description === "string" ? v.description : ""}`
          )
          .join(" ")
      : "";
  const haystack = `${tool.name} ${tool.description ?? ""} ${props}`.toLowerCase();
  return tokens.every((tok) => haystack.includes(tok));
}

function renderServicesMarkdown(
  services: readonly ServiceDef[],
  category?: string
): string {
  const filtered = category
    ? services.filter((s) => s.category === category)
    : services;
  if (filtered.length === 0) {
    return `No services found for category "${category}". Valid categories: ${CATEGORIES.join(", ")}.`;
  }
  const lines: string[] = [
    `# 2-38 Public MCP Hub Services (${filtered.length})`,
    "",
    "| Slug | Category | Summary | Tools |",
    "|---|---|---|---|",
  ];
  for (const s of filtered) {
    lines.push(
      `| \`${s.slug}\` | \`${s.category}\` | ${s.titleJa} — ${s.summaryEn} | ${s.tools.map((t) => `\`${t}\``).join(", ")} |`
    );
  }
  lines.push(
    "",
    "Next: call `describe_tools(service=\"<slug>\")` or `describe_tools(query=\"<keyword>\")` for parameter schemas, then `call_tool` or `batch_call`."
  );
  return lines.join("\n");
}

async function handleRouterListServices(
  scope: ResolvedScope,
  args: Record<string, unknown>
): Promise<McpToolCallResult> {
  const rawCat =
    typeof args.category === "string" ? args.category.trim().toLowerCase() : "";
  if (rawCat && !CATEGORIES.includes(rawCat as ServiceCategory)) {
    return textResult(
      `Invalid category "${args.category}". Allowed: ${CATEGORIES.join(", ")}.`,
      true
    );
  }
  return textResult(renderServicesMarkdown(scope.services, rawCat || undefined));
}

async function handleRouterDescribeTools(
  env: Env,
  scope: ResolvedScope,
  args: Record<string, unknown>
): Promise<McpToolCallResult> {
  const rawService =
    typeof args.service === "string" ? args.service.trim() : "";
  const rawQuery = typeof args.query === "string" ? args.query.trim() : "";

  if (!rawService && !rawQuery) {
    return textResult(
      `Provide \`service\` (one of: ${scope.services.map((s) => s.slug).join(", ")}) or \`query\` (e.g. "天気", "補助金", "脆弱性", "law", "tweet").`,
      true
    );
  }

  const tokens = rawQuery
    ? rawQuery
        .toLowerCase()
        .split(/\s+/)
        .filter(Boolean)
    : [];

  let targetServices: ServiceDef[] = [];
  let matchedByMetadata = false;

  if (rawService) {
    const resolved = getServiceBySlug(rawService);
    const inScope = resolved
      ? scope.services.find((s) => s.slug === resolved.slug)
      : undefined;
    if (!inScope) {
      return textResult(
        `Unknown or out-of-scope service "${rawService}". Active services: ${scope.services.map((s) => s.slug).join(", ")}.`,
        true
      );
    }
    targetServices = [inScope];
  } else {
    const byMeta = scope.services.filter((s) => serviceMatchesQuery(s, tokens));
    if (byMeta.length > 0) {
      targetServices = [...byMeta];
      matchedByMetadata = true;
    } else {
      targetServices = [...scope.services];
    }
  }

  const settled = await Promise.allSettled(
    targetServices.map(async (service) => ({
      service,
      tools: await fetchUpstreamTools(env, service),
    }))
  );

  const sections: string[] = [];
  const errors: string[] = [];

  for (let i = 0; i < settled.length; i++) {
    const item = settled[i]!;
    const svc = targetServices[i]!;
    if (item.status === "rejected") {
      errors.push(
        `- \`${svc.slug}\`: ${item.reason instanceof Error ? item.reason.message : String(item.reason)}`
      );
      continue;
    }
    let tools = item.value.tools;
    if (tokens.length > 0) {
      const directMatches = tools.filter((t) => toolMatchesQuery(t, tokens));
      if (directMatches.length > 0) {
        tools = directMatches;
      } else if (!matchedByMetadata && !rawService) {
        tools = [];
      } else if (rawService && directMatches.length === 0) {
        tools = [];
      }
    }
    if (tools.length === 0) continue;

    try {
      const header = `### ${svc.slug} — ${svc.titleJa}\nCall: \`call_tool(service="${svc.slug}", tool="<name>", arguments={...})\``;
      const body = tools.map(formatToolMarkdown).join("\n\n");
      sections.push(`${header}\n\n${body}`);
    } catch (err) {
      errors.push(
        `- \`${svc.slug}\`: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  if (sections.length === 0) {
    const errNote = errors.length > 0 ? `\n\nUpstream errors:\n${errors.join("\n")}` : "";
    return textResult(
      `No matching tools found for ${rawService ? `service="${rawService}"` : ""}${rawService && rawQuery ? " " : ""}${rawQuery ? `query="${rawQuery}"` : ""}.${errNote}`,
      errors.length > 0
    );
  }

  const errFooter =
    errors.length > 0 ? `\n\n> Partial upstream errors:\n${errors.join("\n")}` : "";
  return textResult(`${sections.join("\n\n---\n\n")}${errFooter}`);
}

async function handleRouterCallTool(
  env: Env,
  scope: ResolvedScope,
  args: Record<string, unknown>
): Promise<McpToolCallResult> {
  const rawService =
    typeof args.service === "string" ? args.service.trim() : "";
  const rawTool = typeof args.tool === "string" ? args.tool.trim() : "";
  const toolArgs =
    args.arguments && typeof args.arguments === "object" && !Array.isArray(args.arguments)
      ? (args.arguments as Record<string, unknown>)
      : {};

  if (!rawService || !rawTool) {
    return textResult(
      'Both "service" and "tool" are required strings for call_tool.',
      true
    );
  }

  const resolved = getServiceBySlug(rawService);
  const service = resolved
    ? scope.services.find((s) => s.slug === resolved.slug)
    : undefined;
  if (!service) {
    return textResult(
      `Unknown or out-of-scope service "${rawService}". Active services: ${scope.services.map((s) => s.slug).join(", ")}.`,
      true
    );
  }

  const bareTool = stripToolPrefix(rawTool, service);
  try {
    return await callUpstreamTool(env, service, bareTool, toolArgs);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return textResult(
      `Error calling ${service.slug}.${bareTool}: ${msg}`,
      true
    );
  }
}

function extractResultText(res: McpToolCallResult): string {
  const texts = res.content
    .map((c) => (typeof c.text === "string" ? c.text : JSON.stringify(c)))
    .filter(Boolean);
  return texts.join("\n\n") || "(empty response)";
}

async function handleRouterBatchCall(
  env: Env,
  scope: ResolvedScope,
  args: Record<string, unknown>
): Promise<McpToolCallResult> {
  if (!Array.isArray(args.calls) || args.calls.length === 0) {
    return textResult(
      '"calls" must be a non-empty array of { service, tool, arguments? } (max 10).',
      true
    );
  }
  if (args.calls.length > 10) {
    return textResult(
      `batch_call accepts at most 10 calls per request (received ${args.calls.length}).`,
      true
    );
  }

  const calls = args.calls as Array<Record<string, unknown>>;
  const settled = await Promise.allSettled(
    calls.map(async (item) => {
      const rawService =
        typeof item?.service === "string" ? item.service.trim() : "";
      const rawTool = typeof item?.tool === "string" ? item.tool.trim() : "";
      const itemArgs =
        item?.arguments &&
        typeof item.arguments === "object" &&
        !Array.isArray(item.arguments)
          ? (item.arguments as Record<string, unknown>)
          : {};

      if (!rawService || !rawTool) {
        throw new Error('Each batch item requires "service" and "tool".');
      }
      const resolved = getServiceBySlug(rawService);
      const service = resolved
        ? scope.services.find((s) => s.slug === resolved.slug)
        : undefined;
      if (!service) {
        throw new Error(`Unknown or out-of-scope service "${rawService}".`);
      }
      const bareTool = stripToolPrefix(rawTool, service);
      const result = await callUpstreamTool(env, service, bareTool, itemArgs);
      return {
        label: `${service.slug}.${bareTool}`,
        result,
      };
    })
  );

  let okCount = 0;
  let errCount = 0;
  const blocks: string[] = [];

  for (let i = 0; i < settled.length; i++) {
    const entry = settled[i]!;
    const rawItem = calls[i] ?? {};
    const fallbackLabel = `${String(rawItem.service ?? "?")}.${String(rawItem.tool ?? "?")}`;

    if (entry.status === "fulfilled") {
      const { label, result } = entry.value;
      const body = extractResultText(result);
      if (result.isError) {
        errCount++;
        blocks.push(`## [${i + 1}] ${label} [ERROR]\n\n${body}`);
      } else {
        okCount++;
        blocks.push(`## [${i + 1}] ${label}\n\n${body}`);
      }
    } else {
      errCount++;
      const msg =
        entry.reason instanceof Error
          ? entry.reason.message
          : String(entry.reason);
      blocks.push(`## [${i + 1}] ${fallbackLabel} [ERROR]\n\n${msg}`);
    }
  }

  const header = `# Batch Call Results (${calls.length} total: ${okCount} ok, ${errCount} error)`;
  return textResult(
    `${header}\n\n${blocks.join("\n\n---\n\n")}`,
    okCount === 0 && errCount > 0
  );
}

async function listDirectTools(
  env: Env,
  scope: ResolvedScope
): Promise<McpToolDef[]> {
  const settled = await Promise.allSettled(
    scope.services.map(async (service) => ({
      service,
      tools: await fetchUpstreamTools(env, service),
    }))
  );

  const combined: McpToolDef[] = [];
  for (const item of settled) {
    if (item.status !== "fulfilled") continue;
    const { service, tools } = item.value;
    for (const tool of tools) {
      combined.push({
        name: `${service.prefix}__${tool.name}`,
        description: `[${service.slug}] ${tool.description ?? ""}`.trim(),
        inputSchema: tool.inputSchema,
        ...(tool.annotations ? { annotations: tool.annotations } : {}),
      });
    }
  }
  return combined;
}

async function aggregateSkills(
  env: Env,
  services: readonly ServiceDef[]
): Promise<SkillMetadata[]> {
  const [hubSkill, ...upstreamResults] = await Promise.all([
    getHubSkillMetadata(),
    ...services.map((svc) =>
      fetchUpstreamSkills(env, svc).catch((): SkillMetadata[] => [
        {
          name: svc.skillName,
          description: svc.summaryEn,
          uri: svc.skillUri,
          version: "1.0.0",
          license: "MIT",
        },
      ])
    ),
  ]);

  const seen = new Set<string>([hubSkill.name]);
  const list: SkillMetadata[] = [hubSkill];
  for (const group of upstreamResults) {
    for (const skill of group) {
      if (!seen.has(skill.name)) {
        seen.add(skill.name);
        list.push(skill);
      }
    }
  }
  return list;
}

function isHubSkillRef(ref: string): boolean {
  const lower = ref.trim().toLowerCase();
  return (
    lower === HUB_SKILL_NAME ||
    lower === HUB_SKILL_URI.toLowerCase() ||
    lower === "mcp-hub-mcp"
  );
}

export async function handleMcpRequest(
  env: Env,
  scope: ResolvedScope,
  req: JsonRpcRequest
): Promise<JsonRpcResponse | null> {
  if (req?.id != null && typeof req.id !== "string" && typeof req.id !== "number") {
    return rpcError(null, -32600, "Invalid Request: invalid id");
  }
  const id = req.id ?? null;
  const method = req.method;
  const params =
    req.params && typeof req.params === "object" ? req.params : {};

  // JSON-RPC notifications (no id or notifications/*) produce no response payload
  if (method.startsWith("notifications/") || req.id === undefined) {
    return null;
  }

  switch (method) {
    case "ping":
      return rpcOk(id, {});

    case "initialize": {
      return rpcOk(id, {
        protocolVersion: MCP_PROTOCOL_VERSION,
        capabilities: {
          tools: {},
          resources: {},
          extensions: {
            [SEP_SKILLS_EXTENSION]: {},
          },
        },
        serverInfo: {
          name: HUB_NAME,
          version: HUB_VERSION,
        },
        instructions: buildInstructions(scope),
      });
    }

    case "server/discover": {
      const skills = await aggregateSkills(env, scope.services);
      return rpcOk(id, {
        protocolVersion: MCP_PROTOCOL_VERSION,
        serverInfo: {
          name: HUB_NAME,
          version: HUB_VERSION,
        },
        capabilities: {
          tools: {},
          resources: {},
          extensions: {
            [SEP_SKILLS_EXTENSION]: {},
          },
        },
        extensions: [SEP_SKILLS_EXTENSION],
        instructions: buildInstructions(scope),
        mode: scope.mode,
        ...(scope.preset ? { preset: scope.preset } : {}),
        services: scope.services.map((s) => s.slug),
        skills,
      });
    }

    case "tools/list": {
      if (scope.mode === "router") {
        return rpcOk(id, { tools: ROUTER_TOOLS });
      }
      const tools = await listDirectTools(env, scope);
      return rpcOk(id, { tools });
    }

    case "tools/call": {
      const name = typeof params.name === "string" ? params.name.trim() : "";
      const args =
        params.arguments &&
        typeof params.arguments === "object" &&
        !Array.isArray(params.arguments)
          ? (params.arguments as Record<string, unknown>)
          : {};

      if (!name) {
        return rpcError(id, -32602, 'Invalid params: "name" must be a non-empty string.');
      }

      if (scope.mode === "router") {
        switch (name) {
          case "list_services":
            return rpcOk(id, await handleRouterListServices(scope, args));
          case "describe_tools":
            return rpcOk(id, await handleRouterDescribeTools(env, scope, args));
          case "call_tool":
            return rpcOk(id, await handleRouterCallTool(env, scope, args));
          case "batch_call":
            return rpcOk(id, await handleRouterBatchCall(env, scope, args));
          default:
            return rpcError(
              id,
              -32602,
              `Unknown router tool "${name}". Available: list_services, describe_tools, call_tool, batch_call.`
            );
        }
      }

      // Direct expansion mode: <prefix>__<tool>
      const sepIdx = name.indexOf("__");
      if (sepIdx <= 0 || sepIdx === name.length - 2) {
        return rpcError(
          id,
          -32602,
          `Invalid direct tool name "${name}". Expected "<prefix>__<tool>" (e.g. "boj__get_indicator").`
        );
      }
      const prefix = name.slice(0, sepIdx);
      const bareTool = name.slice(sepIdx + 2);
      const service =
        getServiceByPrefix(prefix) ?? getServiceBySlug(prefix);
      const inScope = service
        ? scope.services.find((s) => s.slug === service.slug)
        : undefined;
      if (!inScope) {
        return rpcError(
          id,
          -32602,
          `Service prefix "${prefix}" is not active in this endpoint scope. Active services: ${scope.services.map((s) => s.slug).join(", ")}.`
        );
      }

      try {
        const result = await callUpstreamTool(env, inScope, bareTool, args);
        return rpcOk(id, result);
      } catch (err) {
        if (err instanceof UpstreamRpcError) {
          return rpcOk(id, textResult(err.message, true));
        }
        return rpcOk(
          id,
          textResult(err instanceof Error ? err.message : String(err), true)
        );
      }
    }

    case "skills/list": {
      const skills = await aggregateSkills(env, scope.services);
      return rpcOk(id, {
        resultType: "complete",
        ttlMs: 600_000,
        cacheScope: "public",
        skills,
      });
    }

    case "skills/get": {
      const ref =
        (typeof params.uri === "string" && params.uri.trim()) ||
        (typeof params.name === "string" && params.name.trim()) ||
        "";
      if (!ref) {
        return rpcError(
          id,
          -32602,
          'Invalid params: provide "name" or "uri" for skills/get.'
        );
      }

      if (isHubSkillRef(ref)) {
        const meta = await getHubSkillMetadata();
        return rpcOk(id, {
          resultType: "complete",
          skill: {
            ...meta,
            content: SKILL_MD,
          },
        });
      }

      const resolvedSvc = resolveServiceBySkillRef(ref);
      const svc = resolvedSvc
        ? scope.services.find((s) => s.slug === resolvedSvc.slug)
        : undefined;
      if (!svc) {
        return rpcError(id, -32002, `Skill not found: "${ref}".`);
      }

      try {
        const skill = await fetchUpstreamSkillDetail(env, svc, svc.skillUri);
        return rpcOk(id, {
          resultType: "complete",
          skill,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return rpcError(id, -32002, `Failed to load skill "${ref}": ${msg}`);
      }
    }

    case "resources/list": {
      const skills = await aggregateSkills(env, scope.services);
      const resources: McpResourceItem[] = skills.map((s) => ({
        uri: s.uri,
        name: s.name,
        description: s.description,
        mimeType: "text/markdown",
      }));
      return rpcOk(id, { resources });
    }

    case "resources/read": {
      const uri = typeof params.uri === "string" ? params.uri.trim() : "";
      if (!uri) {
        return rpcError(
          id,
          -32602,
          'Invalid params: "uri" must be a non-empty string.'
        );
      }

      if (uri.toLowerCase() === HUB_SKILL_URI.toLowerCase()) {
        return rpcOk(id, {
          contents: [
            {
              uri: HUB_SKILL_URI,
              mimeType: "text/markdown",
              text: SKILL_MD,
            },
          ],
        });
      }

      const resolvedSvc = resolveServiceBySkillRef(uri);
      const svc = resolvedSvc
        ? scope.services.find((s) => s.slug === resolvedSvc.slug)
        : undefined;
      if (!svc || !uri.toLowerCase().startsWith("skill://")) {
        return rpcError(id, -32002, `Resource not found: "${uri}".`);
      }

      try {
        const resource = await fetchUpstreamResource(env, svc, svc.skillUri);
        if (resource.contents.length === 0) {
          return rpcError(id, -32002, `Resource not found: "${uri}".`);
        }
        return rpcOk(id, resource);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        return rpcError(id, -32002, `Failed to read resource "${uri}": ${msg}`);
      }
    }

    default:
      return rpcError(id, -32601, `Method not found: "${method}".`);
  }
}

export function getAllServicesCatalog(): readonly ServiceDef[] {
  return SERVICES;
}
