import {
  CATEGORY_LABELS,
  HUB_ORIGIN,
  HUB_REPO_URL,
  PRESETS,
  SERVICES,
  TOTAL_TOOLS_HINT,
} from "./registry.js";

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const SNIPPET_CLAUDE_CODE = `claude mcp add --transport http mcp-hub ${HUB_ORIGIN}/mcp`;

const SNIPPET_CODEX = `codex mcp add mcp-hub --url ${HUB_ORIGIN}/mcp`;

const SNIPPET_GEMINI_CLI = `{
  "mcpServers": {
    "mcp-hub": {
      "httpUrl": "${HUB_ORIGIN}/mcp"
    }
  }
}`;

const SNIPPET_ORCA = `{
  "mcpServers": {
    "mcp-hub": {
      "type": "http",
      "url": "${HUB_ORIGIN}/mcp"
    }
  }
}`;

const SNIPPET_EXECUTOR = `{
  "servers": {
    "mcp-hub": {
      "transport": "streamable-http",
      "url": "${HUB_ORIGIN}/mcp"
    }
  }
}`;

const AI_INSTALL_PROMPT = `以下の公開 MCP ハブ（認証不要・読み取り専用・SEP-2640 Skills over MCP 対応）をあなたの MCP サーバー設定に追加し、利用可能にしてください。

- 名前: mcp-hub
- エンドポイント (デフォルト超省トークン4ツールルーター): ${HUB_ORIGIN}/mcp
- トランスポート: Streamable HTTP (POST)
- 認証: 不要 (auth: none)
- スキル定義 (SEP-2640 / HTTPS): ${HUB_ORIGIN}/skill.md

接続後はまず skill://mcp-hub/SKILL.md を読み、list_services → describe_tools → call_tool / batch_call の手順で日本の祝日・曜日・e-Gov法令・裁判例・国会会議録・jGrants補助金・日銀統計・公的統計・気象庁天気/地震・EOL/CVE脆弱性・公開X投稿の11サービス(全56ツール)を活用してください。
特定領域だけ直接ツール展開したい場合は ${HUB_ORIGIN}/mcp/legal, /mcp/macro, /mcp/daily, /mcp/dev, /mcp/public-jp や /mcp?services=hourei,tenki,boj も使えます。`;

export function renderPortalHtml(): string {
  const presetRows = [
    {
      url: "/mcp",
      mode: "4ツール・ルーター (既定)",
      services: "全11サービス (オンデマンド展開)",
      note: "tools/list ≤ 1,700文字 (>93%削減)。汎用エージェント向け最推奨",
    },
    ...PRESETS.map((p) => ({
      url: `/mcp/${p.id}`,
      mode: "直接展開 (Direct)",
      services: p.services.join(", "),
      note: p.descriptionJa,
    })),
    {
      url: "/mcp?services=hourei,tenki,boj",
      mode: "カスタム直接展開",
      services: "任意のスラッグをカンマ区切り指定",
      note: "&mode=router を付けると対象を絞ったルーターモードに変更可能",
    },
  ]
    .map(
      (row) => `<tr>
        <td><code>${escapeHtml(row.url)}</code></td>
        <td><span class="badge">${escapeHtml(row.mode)}</span></td>
        <td><code>${escapeHtml(row.services)}</code></td>
        <td>${escapeHtml(row.note)}</td>
      </tr>`
    )
    .join("\n");

  const serviceCards = SERVICES.map((svc) => {
    const cat = CATEGORY_LABELS[svc.category];
    const toolsList = svc.tools
      .map((t) => `<span class="tool-chip">${escapeHtml(t)}</span>`)
      .join("");
    return `<article class="card">
      <div class="card-head">
        <div>
          <span class="cat-badge cat-${escapeHtml(svc.category)}">${escapeHtml(cat.ja)}</span>
          <h3><code>${escapeHtml(svc.slug)}</code> — ${escapeHtml(svc.titleJa)}</h3>
        </div>
        <span class="tool-count">${svc.tools.length} tools</span>
      </div>
      <p class="card-desc">${escapeHtml(svc.summaryJa)}</p>
      <p class="card-sub">${escapeHtml(svc.summaryEn)}</p>
      <div class="tools-wrap">${toolsList}</div>
      <div class="card-links">
        <a href="${escapeHtml(svc.baseUrl)}" target="_blank" rel="noopener">Docs / Portal</a>
        <a href="/skills/${escapeHtml(svc.slug)}.md">/skills/${escapeHtml(svc.slug)}.md</a>
        <a href="${escapeHtml(svc.baseUrl)}/skill.md" target="_blank" rel="noopener">Upstream SKILL</a>
        <a href="${escapeHtml(svc.repoUrl)}" target="_blank" rel="noopener">GitHub</a>
      </div>
    </article>`;
  }).join("\n");

  return `<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>2-38 Public MCP Hub — 全11公開MCPサーバー統合ハブ (mcp-hub.2-38.com)</title>
  <meta name="description" content="2-38.com の公開 SEP-2640 MCP サーバー全11本・56ツールを 1 URL・93%以上トークン削減ルーター＆プリセット直接展開＋Service Bindings で束ねる認証不要の公開 MCP ハブ。" />
  <style>
    :root {
      color-scheme: light dark;
      --bg: #f8fafc;
      --surface: #ffffff;
      --surface-2: #f1f5f9;
      --border: #e2e8f0;
      --text: #0f172a;
      --muted: #475569;
      --accent: #2563eb;
      --accent-soft: rgba(37, 99, 235, 0.1);
      --ok: #059669;
      --code-bg: #0f172a;
      --code-text: #e2e8f0;
      --radius: 12px;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #0b1120;
        --surface: #111827;
        --surface-2: #1e293b;
        --border: #1f2937;
        --text: #f1f5f9;
        --muted: #94a3b8;
        --accent: #60a5fa;
        --accent-soft: rgba(96, 165, 250, 0.14);
        --ok: #34d399;
        --code-bg: #020617;
        --code-text: #e2e8f0;
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "Hiragino Sans", "Noto Sans JP", sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.6;
    }
    .container {
      max-width: 1120px;
      margin: 0 auto;
      padding: 2rem 1.25rem 4rem;
    }
    header.hero {
      background: linear-gradient(135deg, var(--surface) 0%, var(--surface-2) 100%);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 2rem;
      margin-bottom: 2rem;
    }
    .eyebrow {
      display: inline-flex;
      gap: 0.5rem;
      flex-wrap: wrap;
      margin-bottom: 0.75rem;
    }
    .pill {
      font-size: 0.78rem;
      font-weight: 600;
      padding: 0.2rem 0.6rem;
      border-radius: 999px;
      background: var(--accent-soft);
      color: var(--accent);
      border: 1px solid color-mix(in srgb, var(--accent) 25%, transparent);
    }
    .pill.ok {
      background: color-mix(in srgb, var(--ok) 14%, transparent);
      color: var(--ok);
      border-color: color-mix(in srgb, var(--ok) 30%, transparent);
    }
    h1 {
      margin: 0 0 0.5rem;
      font-size: clamp(1.75rem, 3.2vw, 2.5rem);
      letter-spacing: -0.02em;
    }
    .lead {
      color: var(--muted);
      font-size: 1.05rem;
      margin: 0 0 1.25rem;
      max-width: 78ch;
    }
    .endpoint-bar {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      flex-wrap: wrap;
      background: var(--code-bg);
      color: var(--code-text);
      padding: 0.85rem 1rem;
      border-radius: 10px;
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 0.95rem;
    }
    .endpoint-bar code {
      flex: 1;
      color: inherit;
      background: none;
      padding: 0;
      word-break: break-all;
    }
    .stats {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
      gap: 0.75rem;
      margin-top: 1.25rem;
    }
    .stat {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 0.85rem 1rem;
    }
    .stat strong {
      display: block;
      font-size: 1.35rem;
      color: var(--accent);
    }
    .stat span {
      font-size: 0.82rem;
      color: var(--muted);
    }
    section {
      margin-bottom: 2.5rem;
    }
    h2 {
      font-size: 1.35rem;
      margin: 0 0 0.75rem;
      padding-bottom: 0.35rem;
      border-bottom: 1px solid var(--border);
    }
    h3 {
      margin: 0.25rem 0 0.35rem;
      font-size: 1.02rem;
    }
    code {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 0.88em;
      background: var(--surface-2);
      padding: 0.12rem 0.35rem;
      border-radius: 5px;
    }
    pre {
      position: relative;
      background: var(--code-bg);
      color: var(--code-text);
      padding: 1rem;
      border-radius: 10px;
      overflow-x: auto;
      font-size: 0.86rem;
      line-height: 1.5;
      margin: 0.5rem 0 0;
    }
    pre code {
      background: none;
      padding: 0;
      color: inherit;
      font-size: inherit;
    }
    .btn-copy {
      appearance: none;
      border: 1px solid color-mix(in srgb, var(--accent) 45%, transparent);
      background: var(--accent);
      color: #fff;
      font-size: 0.78rem;
      font-weight: 600;
      padding: 0.35rem 0.7rem;
      border-radius: 7px;
      cursor: pointer;
      white-space: nowrap;
    }
    .btn-copy:hover { opacity: 0.9; }
    .snippets-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(310px, 1fr));
      gap: 1rem;
    }
    .snippet-box {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 1rem;
      display: flex;
      flex-direction: column;
    }
    .snippet-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 0.5rem;
      margin-bottom: 0.4rem;
    }
    .snippet-head strong { font-size: 0.95rem; }
    .table-wrap {
      overflow-x: auto;
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.9rem;
    }
    th, td {
      padding: 0.7rem 0.85rem;
      border-bottom: 1px solid var(--border);
      text-align: left;
      vertical-align: top;
    }
    th {
      background: var(--surface-2);
      font-weight: 600;
      font-size: 0.82rem;
      text-transform: uppercase;
      letter-spacing: 0.03em;
      color: var(--muted);
    }
    tr:last-child td { border-bottom: none; }
    .badge {
      display: inline-block;
      font-size: 0.75rem;
      font-weight: 600;
      padding: 0.15rem 0.5rem;
      border-radius: 6px;
      background: var(--surface-2);
      border: 1px solid var(--border);
      white-space: nowrap;
    }
    .cards-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
      gap: 1rem;
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 1.1rem;
      display: flex;
      flex-direction: column;
      gap: 0.45rem;
    }
    .card-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 0.5rem;
    }
    .cat-badge {
      display: inline-block;
      font-size: 0.72rem;
      font-weight: 600;
      padding: 0.12rem 0.48rem;
      border-radius: 999px;
      background: var(--accent-soft);
      color: var(--accent);
      margin-bottom: 0.25rem;
    }
    .tool-count {
      font-size: 0.76rem;
      color: var(--muted);
      white-space: nowrap;
      font-weight: 600;
    }
    .card-desc { margin: 0; font-size: 0.92rem; }
    .card-sub { margin: 0; font-size: 0.8rem; color: var(--muted); }
    .tools-wrap {
      display: flex;
      flex-wrap: wrap;
      gap: 0.3rem;
      margin-top: 0.2rem;
    }
    .tool-chip {
      font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      font-size: 0.74rem;
      background: var(--surface-2);
      border: 1px solid var(--border);
      padding: 0.1rem 0.4rem;
      border-radius: 5px;
    }
    .card-links {
      display: flex;
      flex-wrap: wrap;
      gap: 0.75rem;
      margin-top: auto;
      padding-top: 0.5rem;
      border-top: 1px solid var(--border);
      font-size: 0.82rem;
    }
    a { color: var(--accent); text-decoration: none; }
    a:hover { text-decoration: underline; }
    .panel {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 1.25rem;
    }
    footer {
      margin-top: 3rem;
      padding-top: 1.25rem;
      border-top: 1px solid var(--border);
      color: var(--muted);
      font-size: 0.85rem;
      display: flex;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 0.75rem;
    }
  </style>
</head>
<body>
  <div class="container">
    <header class="hero">
      <div class="eyebrow">
        <span class="pill ok">Public &amp; Auth-Free</span>
        <span class="pill">Read-Only Streamable HTTP</span>
        <span class="pill">Cloudflare Service Bindings</span>
        <span class="pill">SEP-2640 Skills over MCP (12 Skills)</span>
      </div>
      <h1>2-38 Public MCP Hub</h1>
      <p class="lead">
        全11本の公開 <code>*.2-38.com</code> MCP サーバー（計 ${TOTAL_TOOLS_HINT} ツール）を <strong>1つのURL</strong> に統合。
        既定の<strong>超省トークン4ツール・ルーター</strong>で初回スキーマ消費を <strong>93%以上削減</strong>しつつ、
        用途別プリセット URL でのネイティブ直接ツール展開と、全12スキルの統一 SEP-2640 配信に対応します。
      </p>
      <div class="endpoint-bar">
        <code id="hub-url">${HUB_ORIGIN}/mcp</code>
        <button class="btn-copy" data-copy-target="hub-url">Copy URL</button>
      </div>
      <div class="stats">
        <div class="stat"><strong>11 Services</strong><span>Service Bindings 直結</span></div>
        <div class="stat"><strong>${TOTAL_TOOLS_HINT} Tools</strong><span>全ツール読み取り専用</span></div>
        <div class="stat"><strong>&gt;93% Saved</strong><span>Router tools/list ≤ 1,700字</span></div>
        <div class="stat"><strong>12 Skills</strong><span>SEP-2640 統合スキル配信</span></div>
      </div>
    </header>

    <section id="setup">
      <h2>MCP クライアント設定スニペット</h2>
      <div class="snippets-grid">
        <div class="snippet-box">
          <div class="snippet-head">
            <strong>Claude Code</strong>
            <button class="btn-copy" data-copy-target="snip-claude">Copy</button>
          </div>
          <pre><code id="snip-claude">${escapeHtml(SNIPPET_CLAUDE_CODE)}</code></pre>
        </div>
        <div class="snippet-box">
          <div class="snippet-head">
            <strong>OpenAI Codex CLI</strong>
            <button class="btn-copy" data-copy-target="snip-codex">Copy</button>
          </div>
          <pre><code id="snip-codex">${escapeHtml(SNIPPET_CODEX)}</code></pre>
        </div>
        <div class="snippet-box">
          <div class="snippet-head">
            <strong>Gemini CLI (<code>~/.gemini/settings.json</code>)</strong>
            <button class="btn-copy" data-copy-target="snip-gemini">Copy</button>
          </div>
          <pre><code id="snip-gemini">${escapeHtml(SNIPPET_GEMINI_CLI)}</code></pre>
        </div>
        <div class="snippet-box">
          <div class="snippet-head">
            <strong>Orca</strong>
            <button class="btn-copy" data-copy-target="snip-orca">Copy</button>
          </div>
          <pre><code id="snip-orca">${escapeHtml(SNIPPET_ORCA)}</code></pre>
        </div>
        <div class="snippet-box">
          <div class="snippet-head">
            <strong>Executor</strong>
            <button class="btn-copy" data-copy-target="snip-executor">Copy</button>
          </div>
          <pre><code id="snip-executor">${escapeHtml(SNIPPET_EXECUTOR)}</code></pre>
        </div>
      </div>
    </section>

    <section id="presets">
      <h2>ルーティングモード &amp; プリセット URL 一覧</h2>
      <p style="color: var(--muted); margin-top: 0;">
        直接展開モードではツール名が <code>&lt;prefix&gt;__&lt;tool&gt;</code>（例: <code>boj__list_presets</code>, <code>tokei__list_presets</code>, <code>x_mcp__get_post</code>）に名前空間化され、名前の衝突は一切起きません。
      </p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Endpoint</th>
              <th>Mode</th>
              <th>Included Services</th>
              <th>Description</th>
            </tr>
          </thead>
          <tbody>
            ${presetRows}
          </tbody>
        </table>
      </div>
    </section>

    <section id="services">
      <h2>統合済み 11 サービス一覧 (${TOTAL_TOOLS_HINT} Tools)</h2>
      <div class="cards-grid">
        ${serviceCards}
      </div>
    </section>

    <section id="skills">
      <h2>Skills over MCP (SEP-2640 / <code>io.modelcontextprotocol/skills</code>)</h2>
      <div class="panel">
        <p style="margin-top: 0;">
          <code>POST /mcp</code> の <code>skills/list</code>・<code>skills/get</code>・<code>resources/list</code>・<code>resources/read</code> は、ハブ自身の <code>mcp-hub</code> スキルに加えて全11上流サーバーのスキル（計12スキル）を並列集約して返します。HTTPS でも直接取得できます。
        </p>
        <ul>
          <li>ハブ本体スキル: <a href="/skill.md"><code>GET /skill.md</code></a> / <a href="/SKILL.md"><code>GET /SKILL.md</code></a></li>
          <li>各上流スキルプロキシ (Edge Cache): <code>GET /skills/:slug.md</code>（例: <a href="/skills/boj.md">/skills/boj.md</a>, <a href="/skills/hourei.md">/skills/hourei.md</a>, <a href="/skills/x-mcp.md">/skills/x-mcp.md</a>）</li>
          <li>CLI インストール: <code>npx skills add kandotrun/mcp-hub</code></li>
        </ul>
      </div>
    </section>

    <section id="prompt">
      <h2>AIエージェントにそのまま貼る導入プロンプト</h2>
      <div class="snippet-box">
        <div class="snippet-head">
          <strong>Claude / ChatGPT / Gemini / Codex / Orca 向け</strong>
          <button class="btn-copy" data-copy-target="ai-prompt">Copy Prompt</button>
        </div>
        <pre><code id="ai-prompt">${escapeHtml(AI_INSTALL_PROMPT)}</code></pre>
      </div>
    </section>

    <section id="rest">
      <h2>REST &amp; Discovery エンドポイント</h2>
      <div class="panel">
        <ul style="margin: 0;">
          <li><a href="/.well-known/mcp.json"><code>GET /.well-known/mcp.json</code></a> — MCP Discovery JSON</li>
          <li><a href="/v1/services"><code>GET /v1/services</code></a> — 統合11サービス一覧 (<code>?category=...</code>, <code>?format=md</code> 対応)</li>
          <li><a href="/v1/presets"><code>GET /v1/presets</code></a> — プリセット定義一覧 (<code>?format=md</code> 対応)</li>
          <li><a href="/health"><code>GET /health</code></a> / <a href="/v1/health?deep=true"><code>GET /v1/health?deep=true</code></a> — ヘルスチェック（<code>deep=true</code> で全11上流を並列計測）</li>
        </ul>
      </div>
    </section>

    <footer>
      <div>2-38 Public MCP Hub — <a href="${HUB_REPO_URL}" target="_blank" rel="noopener">github.com/kandotrun/mcp-hub</a> (MIT License) · <a href="https://kan.2-38.com/feedback" target="_blank" rel="noopener">Feedback / 要望・不具合報告</a></div>
      <div>Powered by Cloudflare Workers + Hono + Service Bindings</div>
    </footer>
  </div>
  <script>
    document.querySelectorAll('.btn-copy').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var target = document.getElementById(btn.getAttribute('data-copy-target'));
        if (!target) return;
        navigator.clipboard.writeText(target.textContent || '').then(function () {
          var prev = btn.textContent;
          btn.textContent = 'Copied!';
          setTimeout(function () { btn.textContent = prev; }, 1500);
        });
      });
    });
  </script>
</body>
</html>`;
}
