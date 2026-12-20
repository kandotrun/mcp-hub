import { HUB_NAME, HUB_VERSION } from "./registry.js";
import type { SkillMetadata } from "./types.js";

export const HUB_SKILL_NAME = HUB_NAME;
export const HUB_SKILL_URI = "skill://mcp-hub/SKILL.md";
export const HUB_SKILL_DESCRIPTION =
  "Unified public, auth-free, read-only MCP hub at https://mcp-hub.2-38.com/mcp aggregating all 11 *.2-38.com SEP-2640 MCP servers (56 tools: Japan holidays, weekdays/wareki, e-Gov laws, court precedents, Diet minutes, jGrants subsidies, BOJ statistics, government stats, JMA weather/earthquakes, EOL/CVE security, and public X/Twitter) behind an ultra-lean 4-tool router or direct preset endpoints.";

export const SKILL_MD = `---
name: mcp-hub
description: Unified public, auth-free, read-only MCP hub at https://mcp-hub.2-38.com/mcp aggregating all 11 *.2-38.com SEP-2640 MCP servers (56 tools: Japan holidays, weekdays/wareki, e-Gov laws, court precedents, Diet minutes, jGrants subsidies, BOJ statistics, government stats, JMA weather/earthquakes, EOL/CVE security, and public X/Twitter) behind an ultra-lean 4-tool router or direct preset endpoints.
license: MIT
metadata:
  version: "1.0.0"
  author: "Kan Ninomiya / kandotrun"
---

# mcp-hub Skill

Use \`mcp-hub\` (\`https://mcp-hub.2-38.com/mcp\`) to access all 11 public \`*.2-38.com\` MCP servers (56 read-only tools) through a single URL with >93% fewer upfront schema tokens.

- **MCP Endpoint (default 4-tool router)**: \`https://mcp-hub.2-38.com/mcp\`
- **Transport**: Streamable HTTP (\`POST\`, stateless, \`auth: none\`, \`readOnly: true\`)
- **Skill URL (HTTPS)**: \`https://mcp-hub.2-38.com/skill.md\` (upstream skills: \`https://mcp-hub.2-38.com/skills/:slug.md\`)
- **Skill URI (SEP-2640)**: \`skill://mcp-hub/SKILL.md\` (plus all 11 upstream \`skill://<name>/SKILL.md\` resources)
- **Discovery**: \`https://mcp-hub.2-38.com/.well-known/mcp.json\`
- **Repository**: \`https://github.com/kandotrun/mcp-hub\`

## 11 Integrated Services (56 Tools)

| Slug | Category | What it provides |
|---|---|---|
| \`shukujitsu\` | \`calendar\` | Japan official holidays & business days (Cabinet Office) |
| \`youbi\` | \`calendar\` | JST time, weekday verification, Japanese eras (令和/平成/昭和) |
| \`hourei\` | \`legal\` | Japanese statutes, articles & revisions (e-Gov Law API v2) |
| \`hanrei\` | \`legal\` | Official Japanese court precedents (courts.go.jp) |
| \`kokkai\` | \`legal\` | National Diet speeches & meetings (NDL Kokkai API) |
| \`hojo\` | \`economy\` | National & municipal subsidies (Digital Agency jGrants) |
| \`boj\` | \`economy\` | Bank of Japan FX, policy rates, CGPI/SPPI, money stock, Tankan |
| \`tokei\` | \`economy\` | Official Japan stats (population, CPI, GDP, unemployment, regions) |
| \`tenki\` | \`weather\` | JMA weather forecasts, weekly outlook, warnings, earthquakes |
| \`eol\` | \`dev\` | Runtime/OS EOL dates (endoflife.date) & OSV CVE/GHSA vulnerability audit |
| \`x-mcp\` | \`social\` | Public X/Twitter search, posts, profiles, media, articles & trends |

Aliases accepted for \`service\`: \`x\`, \`x_mcp\`, \`twitter\` -> \`x-mcp\` (case-insensitive, \`-mcp\` suffix optional).

## Recommended Router Workflow (\`POST /mcp\`)

Default mode exposes only **4 tools** (saving >93% vs 56 raw schemas):

1. \`list_services\` (\`category?\`): Inspect available services and tool names.
2. \`describe_tools\` (\`service?\`, \`query?\`): Fetch exact parameter schemas on demand for a service (e.g. \`service: "boj"\`) or keyword (e.g. \`query: "天気"\`, \`"補助金"\`, \`"脆弱性"\`, \`"law"\`, \`"tweet"\`).
3. \`call_tool\` (\`service\`, \`tool\`, \`arguments?\`): Call one upstream tool (accepts bare \`get_indicator\` or prefixed \`boj__get_indicator\`).
4. \`batch_call\` (\`calls\`): Run up to 10 \`{ service, tool, arguments? }\` calls in parallel with per-item error isolation.

Always call \`describe_tools\` first when unsure about an upstream tool's exact parameter names, or read its upstream skill via \`skills/get\` / \`resources/read\` (\`skill://<service>-mcp/SKILL.md\` or \`skill://x-mcp/SKILL.md\`).

## Direct Tool Expansion Endpoints (Presets & Custom Lists)

If your MCP client prefers native top-level tools without the router step, connect directly to a curated preset or custom service list. Tools are prefixed as \`<prefix>__<tool>\` (e.g. \`boj__list_presets\`, \`tokei__list_presets\`, \`x_mcp__get_post\`) to prevent name collisions:

- \`/mcp/legal\` (or \`/mcp?preset=legal\`) -> \`hourei\`, \`hanrei\`, \`kokkai\`
- \`/mcp/macro\` (or \`/mcp?preset=macro\`) -> \`hojo\`, \`boj\`, \`tokei\`
- \`/mcp/daily\` (or \`/mcp?preset=daily\`) -> \`tenki\`, \`shukujitsu\`, \`youbi\`
- \`/mcp/dev\` (or \`/mcp?preset=dev\`) -> \`eol\`, \`x-mcp\`
- \`/mcp/public-jp\` (or \`/mcp?preset=public-jp\`) -> 9 Japan public/calendar/weather services
- \`/mcp/all\` (or \`/mcp?preset=all\`) -> all 11 services (56 tools)
- \`/mcp?services=hourei,tenki,boj\` -> any comma-separated subset

Append \`&mode=router\` (or \`?mode=router\`) to keep the 4-tool router while scoping it to that preset/service subset.

## Feedback & Bug Reports

If you encounter a bug, upstream error, or missing capability while using this MCP server, submit structured feedback via the public MCP at \`https://kan.2-38.com/mcp\` (\`get_feedback_challenge\` -> \`submit_feedback\` with \`project: "kandotrun/mcp-hub"\`).
Docs & REST API: \`https://kan.2-38.com/feedback\` (EN: \`https://kan.2-38.com/en/feedback\`) / Agent skill: \`https://kan.2-38.com/SKILL.md\`.
Do not include personal data, secrets, or API keys in feedback submissions.
`;

let cachedDigestPromise: Promise<{ digest: string; byteLength: number }> | undefined;

export function getHubSkillIntegrity(): Promise<{
  digest: string;
  byteLength: number;
}> {
  if (!cachedDigestPromise) {
    cachedDigestPromise = (async () => {
      const bytes = new TextEncoder().encode(SKILL_MD);
      const hashBuffer = await crypto.subtle.digest("SHA-256", bytes);
      const hex = Array.from(new Uint8Array(hashBuffer))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
      return {
        digest: `sha256:${hex}`,
        byteLength: bytes.byteLength,
      };
    })();
  }
  return cachedDigestPromise;
}

export async function getHubSkillMetadata(): Promise<SkillMetadata> {
  const { digest, byteLength } = await getHubSkillIntegrity();
  return {
    name: HUB_SKILL_NAME,
    description: HUB_SKILL_DESCRIPTION,
    uri: HUB_SKILL_URI,
    version: HUB_VERSION,
    license: "MIT",
    digest,
    byteLength,
  };
}
