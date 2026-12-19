import type {
  HubMode,
  PresetDef,
  ResolvedScope,
  ServiceCategory,
  ServiceDef,
} from "./types.js";

export const HUB_NAME = "mcp-hub";
export const HUB_VERSION = "1.0.0";
export const HUB_ORIGIN = "https://mcp-hub.2-38.com";
export const HUB_REPO_URL = "https://github.com/kandotrun/mcp-hub";
export const MCP_PROTOCOL_VERSION = "2025-03-26";
export const SEP_SKILLS_EXTENSION = "io.modelcontextprotocol/skills";

export const CATEGORIES: readonly ServiceCategory[] = [
  "calendar",
  "legal",
  "economy",
  "weather",
  "dev",
  "social",
] as const;

export const CATEGORY_LABELS: Record<
  ServiceCategory,
  { ja: string; en: string }
> = {
  calendar: { ja: "暦・祝日・曜日", en: "Calendar & Holidays" },
  legal: { ja: "法令・判例・国会", en: "Law, Courts & Diet" },
  economy: { ja: "補助金・金融・統計", en: "Subsidies, Finance & Stats" },
  weather: { ja: "気象・防災", en: "Weather & Earthquakes" },
  dev: { ja: "開発・EOL・脆弱性", en: "Developer & Security" },
  social: { ja: "SNS・X公開情報", en: "Social & Public X" },
};

export const SERVICES: readonly ServiceDef[] = [
  {
    slug: "shukujitsu",
    prefix: "shukujitsu",
    bindingName: "SVC_SHUKUJITSU",
    workerName: "shukujitsu",
    baseUrl: "https://shukujitsu.2-38.com",
    repoUrl: "https://github.com/kandotrun/shukujitsu",
    skillName: "shukujitsu-mcp",
    skillUri: "skill://shukujitsu-mcp/SKILL.md",
    category: "calendar",
    titleJa: "日本の祝日・営業日",
    titleEn: "Japanese Holidays & Business Days",
    summaryJa: "内閣府公式データに基づく日本の祝日判定・営業日計算",
    summaryEn: "Official Japan Cabinet Office holidays and business-day calculation",
    keywords: [
      "祝日",
      "休日",
      "営業日",
      "振替休日",
      "カレンダー",
      "holiday",
      "holidays",
      "business day",
      "calendar",
      "japan",
    ],
    tools: [
      "list_holidays",
      "check_date",
      "next_holiday",
      "add_business_days",
      "get_holiday_meta",
    ],
  },
  {
    slug: "youbi",
    prefix: "youbi",
    bindingName: "SVC_YOUBI",
    workerName: "youbi",
    baseUrl: "https://youbi.2-38.com",
    repoUrl: "https://github.com/kandotrun/youbi",
    skillName: "youbi-mcp",
    skillUri: "skill://youbi-mcp/SKILL.md",
    category: "calendar",
    titleJa: "曜日・和暦・日時検算",
    titleEn: "Weekday, Japanese Era & JST Verification",
    summaryJa: "JST現在時刻・曜日検算・和暦(令和/平成/昭和)変換・月間カレンダー",
    summaryEn: "JST current time, weekday verification, Japanese eras (wareki), and calendars",
    keywords: [
      "曜日",
      "和暦",
      "令和",
      "平成",
      "昭和",
      "現在時刻",
      "日時",
      "カレンダー",
      "weekday",
      "date",
      "jst",
      "era",
      "wareki",
    ],
    tools: [
      "get_now_jst",
      "get_day_info",
      "verify_weekdays",
      "get_month_calendar",
      "get_date_range",
      "find_weekday",
    ],
  },
  {
    slug: "hourei",
    prefix: "hourei",
    bindingName: "SVC_HOUREI",
    workerName: "hourei",
    baseUrl: "https://hourei.2-38.com",
    repoUrl: "https://github.com/kandotrun/hourei",
    skillName: "hourei-mcp",
    skillUri: "skill://hourei-mcp/SKILL.md",
    category: "legal",
    titleJa: "日本の法令 (e-Gov法令API v2)",
    titleEn: "Japanese Statutes (e-Gov Law API v2)",
    summaryJa: "日本の法律・政令・省令の検索、目次・条文・改正履歴取得",
    summaryEn: "Search Japanese statutes, tables of contents, articles, and revision histories",
    keywords: [
      "法令",
      "法律",
      "条文",
      "民法",
      "刑法",
      "憲法",
      "会社法",
      "労働基準法",
      "政令",
      "省令",
      "law",
      "statute",
      "article",
      "legal",
      "e-gov",
    ],
    tools: [
      "search_laws",
      "search_law_text",
      "get_law_toc",
      "get_law_article",
      "get_law_markdown",
      "get_law_revisions",
    ],
  },
  {
    slug: "hanrei",
    prefix: "hanrei",
    bindingName: "SVC_HANREI",
    workerName: "hanrei",
    baseUrl: "https://hanrei.2-38.com",
    repoUrl: "https://github.com/kandotrun/hanrei",
    skillName: "hanrei-mcp",
    skillUri: "skill://hanrei-mcp/SKILL.md",
    category: "legal",
    titleJa: "裁判例・判例 (裁判所公式)",
    titleEn: "Japanese Court Precedents",
    summaryJa: "最高裁・高裁・地裁などの公式裁判例検索と詳細閲覧",
    summaryEn: "Search and inspect official Japanese court precedents from courts.go.jp",
    keywords: [
      "判例",
      "裁判例",
      "最高裁",
      "判決",
      "裁判所",
      "訴訟",
      "case",
      "precedent",
      "court",
      "judgment",
      "legal",
    ],
    tools: ["search_cases", "get_recent_cases", "get_case_detail"],
  },
  {
    slug: "kokkai",
    prefix: "kokkai",
    bindingName: "SVC_KOKKAI",
    workerName: "kokkai",
    baseUrl: "https://kokkai.2-38.com",
    repoUrl: "https://github.com/kandotrun/kokkai",
    skillName: "kokkai-mcp",
    skillUri: "skill://kokkai-mcp/SKILL.md",
    category: "legal",
    titleJa: "国会会議録 (国立国会図書館)",
    titleEn: "National Diet Minutes (NDL)",
    summaryJa: "衆議院・参議院の国会会議録・発言・審議記録の検索と閲覧",
    summaryEn: "Search and read Japanese National Diet speeches and meeting records",
    keywords: [
      "国会",
      "議事録",
      "会議録",
      "発言",
      "衆議院",
      "参議院",
      "委員会",
      "法案",
      "diet",
      "parliament",
      "speech",
      "meeting",
      "ndl",
    ],
    tools: ["search_speeches", "get_speech", "search_meetings", "get_meeting"],
  },
  {
    slug: "hojo",
    prefix: "hojo",
    bindingName: "SVC_HOJO",
    workerName: "hojo",
    baseUrl: "https://hojo.2-38.com",
    repoUrl: "https://github.com/kandotrun/hojo",
    skillName: "hojo-mcp",
    skillUri: "skill://hojo-mcp/SKILL.md",
    category: "economy",
    titleJa: "補助金・助成金 (jGrants)",
    titleEn: "Japanese Subsidies & Grants (jGrants)",
    summaryJa: "デジタル庁 jGrants の国・自治体補助金検索と締切間近一覧",
    summaryEn: "Search Japanese national and municipal subsidies via Digital Agency jGrants",
    keywords: [
      "補助金",
      "助成金",
      "給付金",
      "公募",
      "締切",
      "中小企業",
      "jgrants",
      "subsidy",
      "subsidies",
      "grant",
      "funding",
    ],
    tools: ["search_subsidies", "get_subsidy", "list_closing_soon"],
  },
  {
    slug: "boj",
    prefix: "boj",
    bindingName: "SVC_BOJ",
    workerName: "boj",
    baseUrl: "https://boj.2-38.com",
    repoUrl: "https://github.com/kandotrun/boj",
    skillName: "boj-mcp",
    skillUri: "skill://boj-mcp/SKILL.md",
    category: "economy",
    titleJa: "日本銀行 時系列統計",
    titleEn: "Bank of Japan Time-Series Statistics",
    summaryJa: "為替(ドル円)・政策金利・物価指数(CGPI/SPPI)・マネーストック・短観",
    summaryEn: "BOJ FX rates, policy/call rates, CGPI/SPPI prices, money stock, and Tankan",
    keywords: [
      "日銀",
      "日本銀行",
      "為替",
      "ドル円",
      "金利",
      "政策金利",
      "物価",
      "短観",
      "マネーストック",
      "金融",
      "boj",
      "fx",
      "usdjpy",
      "interest rate",
      "tankan",
      "cgpi",
      "macro",
    ],
    tools: ["get_indicator", "list_presets", "search_series", "get_series"],
  },
  {
    slug: "tokei",
    prefix: "tokei",
    bindingName: "SVC_TOKEI",
    workerName: "tokei",
    baseUrl: "https://tokei.2-38.com",
    repoUrl: "https://github.com/kandotrun/tokei",
    skillName: "tokei-mcp",
    skillUri: "skill://tokei-mcp/SKILL.md",
    category: "economy",
    titleJa: "日本の公的統計 (統計ダッシュボード)",
    titleEn: "Japanese Government Statistics",
    summaryJa: "人口・CPI・GDP・失業率・賃金など政府公的統計と都道府県比較",
    summaryEn: "Official Japan statistics (population, CPI, GDP, unemployment) and regional comparison",
    keywords: [
      "統計",
      "公的統計",
      "人口",
      "物価",
      "消費者物価",
      "失業率",
      "賃金",
      "都道府県",
      "経済",
      "stat",
      "statistics",
      "cpi",
      "gdp",
      "population",
      "unemployment",
      "region",
      "prefecture",
    ],
    tools: ["get_stat", "compare_regions", "search_indicators", "list_presets"],
  },
  {
    slug: "tenki",
    prefix: "tenki",
    bindingName: "SVC_TENKI",
    workerName: "tenki",
    baseUrl: "https://tenki.2-38.com",
    repoUrl: "https://github.com/kandotrun/tenki",
    skillName: "tenki-mcp",
    skillUri: "skill://tenki-mcp/SKILL.md",
    category: "weather",
    titleJa: "日本の天気・警報・地震 (気象庁)",
    titleEn: "Japan Weather, Warnings & Earthquakes (JMA)",
    summaryJa: "気象庁公式の天気予報・週間予報・天気概況・警報注意報・地震情報",
    summaryEn: "JMA forecasts, weekly outlook, weather warnings, and earthquake reports",
    keywords: [
      "天気",
      "天気予報",
      "気象",
      "気象庁",
      "警報",
      "注意報",
      "地震",
      "台風",
      "雨",
      "weather",
      "forecast",
      "warning",
      "earthquake",
      "jma",
    ],
    tools: [
      "get_forecast",
      "get_warnings",
      "get_overview",
      "get_earthquakes",
      "list_areas",
    ],
  },
  {
    slug: "eol",
    prefix: "eol",
    bindingName: "SVC_EOL",
    workerName: "eol",
    baseUrl: "https://eol.2-38.com",
    repoUrl: "https://github.com/kandotrun/eol",
    skillName: "eol-mcp",
    skillUri: "skill://eol-mcp/SKILL.md",
    category: "dev",
    titleJa: "EOL・サポート期限・脆弱性監査",
    titleEn: "Runtime/OS EOL & Package Vulnerability Audit",
    summaryJa: "endoflife.date のサポート期限確認と OSV によるパッケージ CVE/GHSA 脆弱性監査",
    summaryEn: "Check runtime/framework/OS EOL dates and OSV package CVE/GHSA vulnerabilities",
    keywords: [
      "脆弱性",
      "セキュリティ",
      "サポート期限",
      "依存関係",
      "バージョン",
      "監査",
      "eol",
      "cve",
      "ghsa",
      "vuln",
      "vulnerability",
      "security",
      "osv",
      "audit",
      "nodejs",
      "python",
    ],
    tools: ["check_eol", "search_products", "check_vulns", "audit_stack"],
  },
  {
    slug: "x-mcp",
    prefix: "x_mcp",
    bindingName: "SVC_X_MCP",
    workerName: "x-mcp",
    baseUrl: "https://x.mcp.2-38.com",
    repoUrl: "https://github.com/kandotrun/x-mcp",
    skillName: "x-mcp",
    skillUri: "skill://x-mcp/SKILL.md",
    category: "social",
    titleJa: "X / Twitter 公開投稿・プロフィール・トレンド",
    titleEn: "Public X / Twitter Posts, Profiles & Trends",
    summaryJa: "公開X投稿の検索・取得、プロフィール・タイムライン・トレンド・フォロワー閲覧",
    summaryEn: "Read-only public X/Twitter search, posts, profiles, media, articles, and trends",
    keywords: [
      "x",
      "twitter",
      "tweet",
      "post",
      "posts",
      "profile",
      "trend",
      "trends",
      "follower",
      "social",
      "ツイート",
      "ポスト",
      "トレンド",
      "プロフィール",
      "投稿",
      "sns",
    ],
    tools: [
      "search_posts",
      "get_post",
      "get_profile",
      "get_profile_statuses",
      "get_profile_media",
      "get_trends",
      "typeahead",
      "get_openapi",
      "get_profile_articles",
      "get_profile_followers",
      "get_profile_following",
      "get_post_reposts",
    ],
  },
] as const;

export const TOTAL_TOOLS_HINT = SERVICES.reduce(
  (sum, svc) => sum + svc.tools.length,
  0
);

export const PRESETS: readonly PresetDef[] = [
  {
    id: "legal",
    titleJa: "法令・判例・国会 (3本)",
    titleEn: "Legal Research (3 services)",
    descriptionJa: "日本の法令 (e-Gov)・裁判例・国会会議録をまとめて直接展開",
    descriptionEn: "Direct tools for Japanese statutes, court precedents, and Diet minutes",
    services: ["hourei", "hanrei", "kokkai"],
  },
  {
    id: "macro",
    titleJa: "補助金・日銀・公的統計 (3本)",
    titleEn: "Economy & Macro (3 services)",
    descriptionJa: "jGrants補助金・日銀時系列統計・政府公的統計をまとめて直接展開",
    descriptionEn: "Direct tools for subsidies, BOJ financial series, and official statistics",
    services: ["hojo", "boj", "tokei"],
  },
  {
    id: "daily",
    titleJa: "天気・祝日・曜日検算 (3本)",
    titleEn: "Daily Utilities (3 services)",
    descriptionJa: "気象庁天気/地震・日本の祝日/営業日・曜日/和暦検算を直接展開",
    descriptionEn: "Direct tools for JMA weather/earthquakes, holidays, and weekday/era checks",
    services: ["tenki", "shukujitsu", "youbi"],
  },
  {
    id: "dev",
    titleJa: "EOL/脆弱性・X公開投稿 (2本)",
    titleEn: "Developer & Social (2 services)",
    descriptionJa: "ランタイムEOL/CVE脆弱性監査とX公開投稿・トレンド取得を直接展開",
    descriptionEn: "Direct tools for EOL/vulnerability audits and public X/Twitter data",
    services: ["eol", "x-mcp"],
  },
  {
    id: "public-jp",
    titleJa: "日本の公的・暦・気象 (9本)",
    titleEn: "Japan Public Data Bundle (9 services)",
    descriptionJa: "日本の公的データ・法令・統計・暦・気象サーバー9本を一括直接展開",
    descriptionEn: "All 9 Japanese public, legal, economic, calendar, and weather MCP servers",
    services: [
      "shukujitsu",
      "youbi",
      "hourei",
      "hanrei",
      "kokkai",
      "hojo",
      "boj",
      "tokei",
      "tenki",
    ],
  },
  {
    id: "all",
    titleJa: "全11サービス直接展開 (56ツール)",
    titleEn: "All 11 Services Direct (56 tools)",
    descriptionJa: "全11サーバー・56ツールを衝突回避プレフィックス付きで直接展開",
    descriptionEn: "All 11 servers / 56 tools expanded directly with collision-free prefixes",
    services: SERVICES.map((s) => s.slug),
  },
] as const;

const SERVICE_BY_SLUG = new Map<string, ServiceDef>(
  SERVICES.map((s) => [s.slug, s])
);
const SERVICE_BY_PREFIX = new Map<string, ServiceDef>(
  SERVICES.map((s) => [s.prefix, s])
);
const SERVICE_BY_SKILL = new Map<string, ServiceDef>(
  SERVICES.map((s) => [s.skillName, s])
);
const PRESET_BY_ID = new Map<string, PresetDef>(
  PRESETS.map((p) => [p.id, p])
);

const SLUG_ALIASES: Record<string, string> = {
  x: "x-mcp",
  twitter: "x-mcp",
  "x-mcp": "x-mcp",
  x_mcp: "x-mcp",
  xmcp: "x-mcp",
  "twitter-mcp": "x-mcp",
  jgrants: "hojo",
  "e-gov": "hourei",
  egov: "hourei",
  jma: "tenki",
  ndl: "kokkai",
};

export function normalizeServiceSlug(raw: string): string | undefined {
  const cleaned = raw.trim().toLowerCase().replace(/\.md$/i, "");
  if (!cleaned) return undefined;

  const hyphenated = cleaned.replace(/_/g, "-");
  if (SERVICE_BY_SLUG.has(hyphenated)) return hyphenated;

  const alias = SLUG_ALIASES[cleaned] ?? SLUG_ALIASES[hyphenated];
  if (alias) return alias;

  if (hyphenated.endsWith("-mcp")) {
    const stripped = hyphenated.slice(0, -4);
    if (SERVICE_BY_SLUG.has(stripped)) return stripped;
    const strippedAlias = SLUG_ALIASES[stripped];
    if (strippedAlias) return strippedAlias;
  }

  return undefined;
}

export function getServiceBySlug(raw: string): ServiceDef | undefined {
  const trimmed = raw.trim();
  if (/^https:\/\//i.test(trimmed)) {
    let endpoint: string;
    try {
      endpoint = new URL(trimmed).href.replace(/\/$/, "");
    } catch {
      return undefined;
    }
    return SERVICES.find((service) => endpoint === `${service.baseUrl}/mcp`);
  }
  const slug = normalizeServiceSlug(raw);
  return slug ? SERVICE_BY_SLUG.get(slug) : undefined;
}

export function getServiceByPrefix(prefix: string): ServiceDef | undefined {
  const normalized = prefix.trim().toLowerCase().replace(/-/g, "_");
  return SERVICE_BY_PREFIX.get(normalized);
}

export function getPresetById(raw: string): PresetDef | undefined {
  const id = raw.trim().toLowerCase().replace(/_/g, "-");
  return PRESET_BY_ID.get(id);
}

export function resolveServiceBySkillRef(ref: string): ServiceDef | undefined {
  const trimmed = ref.trim();
  const uriMatch = /^skill:\/\/([^/]+)\/SKILL\.md$/i.exec(trimmed);
  const token = (uriMatch?.[1] ?? trimmed).toLowerCase();
  const direct = SERVICE_BY_SKILL.get(token);
  if (direct) return direct;
  return getServiceBySlug(token);
}

export class InvalidScopeError extends Error {
  readonly code = -32602;
  constructor(message: string) {
    super(message);
    this.name = "InvalidScopeError";
  }
}

export interface ScopeParams {
  pathPreset?: string;
  queryPreset?: string;
  queryServices?: string;
  queryMode?: string;
}

export function resolveScope(params: ScopeParams): ResolvedScope {
  const rawMode = params.queryMode?.trim().toLowerCase();
  if (rawMode && rawMode !== "router" && rawMode !== "direct") {
    throw new InvalidScopeError(
      `Invalid mode "${params.queryMode}". Allowed values: router, direct.`
    );
  }

  const presetInput = params.pathPreset?.trim() || params.queryPreset?.trim();
  const servicesInput = params.queryServices?.trim();

  if (presetInput && servicesInput) {
    throw new InvalidScopeError(
      `Specify either preset ("${presetInput}") or services ("${servicesInput}"), not both.`
    );
  }

  if (presetInput) {
    const preset = getPresetById(presetInput);
    if (!preset) {
      const valid = PRESETS.map((p) => p.id).join(", ");
      throw new InvalidScopeError(
        `Unknown preset "${presetInput}". Valid presets: ${valid}.`
      );
    }
    const services = preset.services
      .map((slug) => SERVICE_BY_SLUG.get(slug))
      .filter((s): s is ServiceDef => Boolean(s));
    const mode: HubMode = rawMode === "router" ? "router" : "direct";
    return { mode, preset: preset.id, services };
  }

  if (servicesInput) {
    const tokens = servicesInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (tokens.length === 0) {
      throw new InvalidScopeError(
        `Empty "services" parameter. Valid services: ${SERVICES.map((s) => s.slug).join(", ")}.`
      );
    }
    const seen = new Set<string>();
    const resolved: ServiceDef[] = [];
    const unknown: string[] = [];
    for (const token of tokens) {
      const svc = getServiceBySlug(token);
      if (!svc) {
        unknown.push(token);
      } else if (!seen.has(svc.slug)) {
        seen.add(svc.slug);
        resolved.push(svc);
      }
    }
    if (unknown.length > 0) {
      const valid = SERVICES.map((s) => s.slug).join(", ");
      throw new InvalidScopeError(
        `Unknown service(s): ${unknown.join(", ")}. Valid services: ${valid}.`
      );
    }
    const mode: HubMode = rawMode === "router" ? "router" : "direct";
    return {
      mode,
      services: resolved,
      customServices: resolved.map((s) => s.slug),
    };
  }

  const mode: HubMode = rawMode === "direct" ? "direct" : "router";
  return { mode, services: SERVICES };
}
