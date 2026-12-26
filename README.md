# mcp-hub (`mcp-hub.2-38.com`)

2-38.com の公開 SEP-2640 MCP サーバー全11本（計 56 ツール）を **1 URL** に統合する、認証不要・読み取り専用・超省トークン設計の **Unified MCP Hub & Portal** です。Cloudflare Workers + Hono + **Cloudflare Service Bindings** でゼロレイテンシ Worker 間 RPC を実現しています。

- **MCP エンドポイント（既定：超省トークン4ツール・ルーター）**: `https://mcp-hub.2-38.com/mcp`
- **ポータル**: `https://mcp-hub.2-38.com/`
- **Discovery**: `https://mcp-hub.2-38.com/.well-known/mcp.json`
- **Skill (SEP-2640 / HTTPS)**: `https://mcp-hub.2-38.com/skill.md` / `https://mcp-hub.2-38.com/skills/:slug.md`
- **認証 / 性質**: 認証不要 (`auth: none`) / 完全読み取り専用 (`readOnly: true`) / Streamable HTTP

## なぜルーター＋プリセットのデュアルモードなのか

全11サーバー・56ツールの生スキーマをそのまま結合すると、毎ターンの `tools/list` だけで約 25,000〜26,000 文字（約 7,000〜7,500 トークン）を消費します。`mcp-hub` はこれを 2 つのモードで解決します。

1. **既定モード：超省トークン 4 ツール・ルーター (`POST /mcp`)**
   - `tools/list` 全体で **1,700 文字以下**（生結合比 **93%以上削減**）
   - `list_services` → `describe_tools`（サービス名または日本語/英語キーワード検索でオンデマンド取得）→ `call_tool` / `batch_call`（最大10並列・個別エラー分離）
2. **ネイティブ直接展開モード (`POST /mcp/:preset` / `?preset=` / `?services=`)**
   - 特定用途のサブセットをネイティブなトップレベルツールとして直接展開
   - ツール名を `<prefix>__<tool>`（例：`boj__list_presets`、`tokei__list_presets`、`x_mcp__get_post`）に自動名前空間化し、ツール名衝突をゼロ化
   - `?mode=router` を付けると、対象をプリセット/サービスに絞ったまま 4 ツール・ルーターを維持可能

## プリセット & URL 一覧

| エンドポイント | モード | 含まれるサービス | 用途 |
|---|---|---|---|
| `POST /mcp` | Router (4ツール) | 全11サービス | 汎用エージェント向け既定（最小トークン消費） |
| `POST /mcp/legal` (`?preset=legal`) | Direct (13ツール) | `hourei`, `hanrei`, `kokkai` | 法令・裁判例・国会会議録 3点セット |
| `POST /mcp/macro` (`?preset=macro`) | Direct (11ツール) | `hojo`, `boj`, `tokei` | 補助金・日銀統計・政府公的統計 |
| `POST /mcp/daily` (`?preset=daily`) | Direct (16ツール) | `tenki`, `shukujitsu`, `youbi` | 天気/地震・祝日/営業日・曜日/和暦検算 |
| `POST /mcp/dev` (`?preset=dev`) | Direct (16ツール) | `eol`, `x-mcp` | EOL/CVE脆弱性監査・X公開投稿/トレンド |
| `POST /mcp/public-jp` (`?preset=public-jp`) | Direct (40ツール) | `shukujitsu` 〜 `tenki` の9本 | 日本の公的データ・暦・気象まとめ |
| `POST /mcp/all` (`?preset=all`) | Direct (56ツール) | 全11サービス | 全ツール直接展開 |
| `POST /mcp?services=hourei,tenki,boj` | Direct (カスタム) | カンマ区切りで任意指定 | 必要なサービスだけ柔軟に組み合わせ |

## 統合済み 11 サービス一覧（計 56 ツール）

| Slug | Service Binding | Category | 公開 URL | ツール数 | リポジトリ |
|---|---|---|---|---:|---|
| `shukujitsu` | `SVC_SHUKUJITSU` | `calendar` | https://shukujitsu.2-38.com | 5 | [kandotrun/shukujitsu](https://github.com/kandotrun/shukujitsu) |
| `youbi` | `SVC_YOUBI` | `calendar` | https://youbi.2-38.com | 6 | [kandotrun/youbi](https://github.com/kandotrun/youbi) |
| `hourei` | `SVC_HOUREI` | `legal` | https://hourei.2-38.com | 6 | [kandotrun/hourei](https://github.com/kandotrun/hourei) |
| `hanrei` | `SVC_HANREI` | `legal` | https://hanrei.2-38.com | 3 | [kandotrun/hanrei](https://github.com/kandotrun/hanrei) |
| `kokkai` | `SVC_KOKKAI` | `legal` | https://kokkai.2-38.com | 4 | [kandotrun/kokkai](https://github.com/kandotrun/kokkai) |
| `hojo` | `SVC_HOJO` | `economy` | https://hojo.2-38.com | 3 | [kandotrun/hojo](https://github.com/kandotrun/hojo) |
| `boj` | `SVC_BOJ` | `economy` | https://boj.2-38.com | 4 | [kandotrun/boj](https://github.com/kandotrun/boj) |
| `tokei` | `SVC_TOKEI` | `economy` | https://tokei.2-38.com | 4 | [kandotrun/tokei](https://github.com/kandotrun/tokei) |
| `tenki` | `SVC_TENKI` | `weather` | https://tenki.2-38.com | 5 | [kandotrun/tenki](https://github.com/kandotrun/tenki) |
| `eol` | `SVC_EOL` | `dev` | https://eol.2-38.com | 4 | [kandotrun/eol](https://github.com/kandotrun/eol) |
| `x-mcp` | `SVC_X_MCP` | `social` | https://x.mcp.2-38.com | 12 | [kandotrun/x-mcp](https://github.com/kandotrun/x-mcp) |

> `service` 引数はエイリアスに柔軟対応しています（例: `x` / `x_mcp` / `twitter` → `x-mcp`、大文字小文字無視、`-mcp` 接尾辞省略可）。ローカル開発やオフラインテスト時は Service Binding 未設定なら自動的に `globalThis.fetch` へフォールバックします。

## Skills over MCP (SEP-2640) — 全12スキル統合配信

- `initialize` で `extensions: { "io.modelcontextprotocol/skills": {} }` を宣言
- `skills/list` / `resources/list` / `server/discover` でハブ自身の `mcp-hub` スキル（SHA-256 ダイジェスト付き）＋上流 11 スキル（計 **12 スキル**）を並列集約
- `skills/get` / `resources/read` で `skill://mcp-hub/SKILL.md` および各上流 `skill://<service>-mcp/SKILL.md` / `skill://x-mcp/SKILL.md` を透過配信
- HTTPS 配信：
  - `GET /skill.md` / `GET /SKILL.md`（[`skills/mcp-hub/SKILL.md`](skills/mcp-hub/SKILL.md) とバイト完全一致）
  - `GET /skills/:slug.md`（例: `/skills/boj.md`, `/skills/boj-mcp.md`, `/skills/x-mcp.md`、Edge Cache `s-maxage=3600`）
- CLI インストール：`npx skills add kandotrun/mcp-hub`

## クライアント設定例

```bash
# Claude Code
claude mcp add --transport http mcp-hub https://mcp-hub.2-38.com/mcp

# OpenAI Codex CLI
codex mcp add mcp-hub --url https://mcp-hub.2-38.com/mcp
```

```json
{
  "mcpServers": {
    "mcp-hub": {
      "type": "http",
      "url": "https://mcp-hub.2-38.com/mcp"
    }
  }
}
```

### AIエージェントにそのまま貼る導入プロンプト

```text
公開 MCP ハブ https://mcp-hub.2-38.com/mcp（Streamable HTTP・認証不要・読み取り専用・SEP-2640対応）を MCP サーバーとして追加してください。接続後は skill://mcp-hub/SKILL.md を参照し、list_services → describe_tools → call_tool / batch_call で日本の祝日・曜日・法令・判例・国会・補助金・日銀・公的統計・天気/地震・EOL/CVE・公開X投稿の11サービスを活用してください。
```

## REST エンドポイント

- `GET /` — 日本語ポータル HTML（`Accept: application/json` で API ディレクトリ JSON）
- `GET /.well-known/mcp.json` — MCP Discovery JSON
- `GET /v1/services` — 全11サービス一覧（`?category=...`, `?format=md` / `Accept: text/markdown` 対応）
- `GET /v1/presets` — プリセット定義一覧（`?format=md` 対応）
- `GET /health` / `GET /v1/health` — ヘルスチェック（`?deep=true` で全11 Service Binding へ並列 `/health` チェック＋レイテンシ計測）

## ローカル開発 & 検証

```bash
npm ci
npm run typecheck
npm test
npx wrangler deploy --dry-run
```

## Feedback / 要望・不具合報告

不具合報告や機能要望は、人間・AI エージェントのどちらからでも統一窓口へ送れます（個人情報や API キーなどの秘密情報は含めないでください）。

- 仕様・Web 案内: https://kan.2-38.com/feedback
- AI エージェント向けスキル: https://kan.2-38.com/SKILL.md
- 公開 MCP: `https://kan.2-38.com/mcp`（`get_feedback_challenge` → `submit_feedback`、`project: "kandotrun/mcp-hub"`）

## License

[MIT](LICENSE)
