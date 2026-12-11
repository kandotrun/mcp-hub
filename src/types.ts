export type ServiceCategory =
  | "calendar"
  | "legal"
  | "economy"
  | "weather"
  | "dev"
  | "social";

export type ServiceBindingName =
  | "SVC_SHUKUJITSU"
  | "SVC_YOUBI"
  | "SVC_HOUREI"
  | "SVC_HANREI"
  | "SVC_KOKKAI"
  | "SVC_HOJO"
  | "SVC_BOJ"
  | "SVC_TOKEI"
  | "SVC_TENKI"
  | "SVC_EOL"
  | "SVC_X_MCP";

export interface Env {
  SVC_SHUKUJITSU?: Fetcher;
  SVC_YOUBI?: Fetcher;
  SVC_HOUREI?: Fetcher;
  SVC_HANREI?: Fetcher;
  SVC_KOKKAI?: Fetcher;
  SVC_HOJO?: Fetcher;
  SVC_BOJ?: Fetcher;
  SVC_TOKEI?: Fetcher;
  SVC_TENKI?: Fetcher;
  SVC_EOL?: Fetcher;
  SVC_X_MCP?: Fetcher;
}

export interface ServiceDef {
  slug: string;
  prefix: string;
  bindingName: ServiceBindingName;
  workerName: string;
  baseUrl: string;
  repoUrl: string;
  skillName: string;
  skillUri: string;
  category: ServiceCategory;
  titleJa: string;
  titleEn: string;
  summaryJa: string;
  summaryEn: string;
  keywords: readonly string[];
  tools: readonly string[];
}

export interface PresetDef {
  id: string;
  titleJa: string;
  titleEn: string;
  descriptionJa: string;
  descriptionEn: string;
  services: readonly string[];
}

export interface McpToolAnnotations {
  readOnlyHint?: boolean;
  destructiveHint?: boolean;
  idempotentHint?: boolean;
  openWorldHint?: boolean;
  title?: string;
}

export interface McpToolDef {
  name: string;
  description?: string;
  inputSchema: Record<string, unknown>;
  annotations?: McpToolAnnotations;
}

export interface McpContentItem {
  type: string;
  text?: string;
  [key: string]: unknown;
}

export interface McpToolCallResult {
  content: McpContentItem[];
  isError?: boolean;
  structuredContent?: unknown;
}

export interface SkillMetadata {
  name: string;
  description: string;
  uri: string;
  version: string;
  license: string;
  digest?: string;
  byteLength?: number;
}

export interface SkillDetail extends SkillMetadata {
  content: string;
}

export interface McpResourceItem {
  uri: string;
  name: string;
  description?: string;
  mimeType: string;
}

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcError {
  code: number;
  message: string;
  data?: unknown;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: JsonRpcError;
}

export type HubMode = "router" | "direct";

export interface ResolvedScope {
  mode: HubMode;
  preset?: string;
  services: readonly ServiceDef[];
  customServices?: readonly string[];
}

export interface UpstreamHealthResult {
  slug: string;
  baseUrl: string;
  ok: boolean;
  status: number;
  latencyMs: number;
  viaBinding: boolean;
  error?: string;
}
