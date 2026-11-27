# XTikAPI — Agents Onboarding (`agents.md`)

> Machine-readable quickstart for AI coding agents (Claude Code, Cursor, Codex, Windsurf, OpenClaw, Devin) integrating or querying XTikAPI.

## 1. Endpoints & Authentication

- **Base URL:** `https://xtikapi.com`
- **Hosted MCP (Streamable HTTP):** `https://xtikapi.com/v1/mcp`
- **Auth header:** `Authorization: Bearer <XTIKAPI_API_KEY>` (keys start with `dk_`, issued at `https://xtikapi.com/settings/apikeys`)
- **Free public discovery endpoints (no auth):**
  - `GET https://xtikapi.com/v1/status` — gateway health + live endpoint count
  - `GET https://xtikapi.com/v1/catalog` — full JSON spec of all 229 endpoints (`id`, `platform`, `method`, `path`, `price`, `params`)
  - `GET https://xtikapi.com/v1/catalog/{id}` — single endpoint schema
  - `GET https://xtikapi.com/llms.txt` — compact agent summary (or `/zh/llms.txt`)
  - `GET https://xtikapi.com/llms-{platform}.txt` — full endpoint list for one platform

## 2. Recommended MCP Workflow (4 Tools)

Always follow this order when calling `https://xtikapi.com/v1/mcp`:

1. `find(query, platform?)` — **Free.** Natural-language search across all 229 endpoints (supports English & Chinese, e.g. `"xiaohongshu note comments"` or `"抖音 视频 搜索"`).
2. `describe(ids)` — **Free.** Returns exact parameter types, required flags, price in USD, billing rule, paging rule, and a compact example item.
3. `call(id, params, max_price_usd?, idempotency_key?)` — **Paid per successful call ($0.002–$0.04).** Upstream errors and timeouts are never charged.
4. `account()` — **Free.** Check remaining USD balance and per-key spend limit.

## 3. Pagination & Safety Rules

- **Pagination:** Every list endpoint returns `{ data: { items, has_more, next }, meta }`. To fetch the next page, merge all keys from `data.next` into your next `params` object and stop when `data.next === null`.
- **Budget guard:** Pass `X-Max-Price: 0.05` (REST) or `max_price_usd: 0.05` (MCP) to reject unexpectedly expensive endpoints before execution.
- **Safe retries:** Pass `Idempotency-Key` (8–128 chars) so retries within 24 hours replay the original response without double-charging.
- **Rate limits:** 10 req/s per API key, 20 req/s per account.

## 4. Token Savings (Measured 2026-11-18)

Across 147 live upstream recordings:
- Raw platform JSON: **~4.71M tokens (18.9 MB)**
- XTikAPI REST normalized: **~427k tokens (90.9% fewer)**
- XTikAPI MCP compact output: **~258k tokens (94.5% fewer)** — Douyin 97.5%, TikTok 97.1%, WeChat MP 96.3%, Kuaishou 96.3%, Weibo 95.3%, Reddit 91.4%.

## 5. Fast Setup Commands

```bash
# Auto-configure Claude Code / Cursor / Codex MCP + optional skill
npx xtikapi setup

# TypeScript / Node SDK
npm install xtikapi

# Stdio MCP wrapper
XTIKAPI_API_KEY=dk_... npx -y @xtikapi/mcp

# Python SDK
pip install xtikapi
```
