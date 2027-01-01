---
name: xtikapi
description: Query public social media data across 21 platforms (257 endpoints: Douyin, Xiaohongshu, WeChat Official Accounts, WeChat Channels, Kuaishou, Bilibili, Weibo, Zhihu, Toutiao, Xingtu, Pugongying, TikTok, YouTube, Instagram, X, Reddit, Threads, Telegram, LinkedIn, Lemon8) via XTikAPI REST or MCP. Use whenever the user asks to search videos/notes/posts, read comments, fetch profiles, inspect trending topics, or export WeChat articles.
---

# XTikAPI Agent Skill

Use XTikAPI to fetch structured, normalized public social media data across 21 platforms (257 endpoints) with a single API key (`Authorization: Bearer $XTIKAPI_API_KEY`) or the hosted MCP server (`https://xtikapi.com/v1/mcp`).

## Preferred Order

1. **If MCP is connected (`xtikapi` server):**
   - Call `find(query, platform?)` (free) to locate the exact endpoint ID and price.
   - Call `describe(ids)` (free) to inspect required parameters and example fields.
   - Call `call(id, params, max_price_usd?)` to execute.
   - Use `account()` (free) if you need to check remaining balance before a multi-page job.

2. **If using CLI (`npx xtikapi`) or REST (`https://xtikapi.com/v1/...`):**
   - Discover free: `npx xtikapi search "douyin video comments"` or `GET https://xtikapi.com/v1/catalog`
   - Call: `npx xtikapi call douyin.videos.search --param keyword="AI"`
   - Pass `X-Max-Price` to cap spend per call and `Idempotency-Key` when retrying.

## Pagination Rule

All list endpoints return:
```json
{
  "data": {
    "items": [...],
    "has_more": true,
    "next": { "cursor": "..." }
  },
  "meta": {
    "request_id": "...",
    "unavailable": [],
    "billing": { "charged": true, "price_usd": 0.002, "balance_usd": 4.998 }
  }
}
```
Merge every key in `data.next` into the next request's params until `data.next` is `null`. Tell the user the estimated cost before fetching more than 5 pages.

## Common Flagship Endpoints

- Douyin: `douyin.videos.search` (POST), `douyin.videos.detail`, `douyin.comments.list`, `douyin.accounts.detail`, `douyin.trends.hot`
- Xiaohongshu: `xiaohongshu.notes.search`, `xiaohongshu.notes.detail`, `xiaohongshu.comments.list`, `xiaohongshu.accounts.detail`
- WeChat MP: `wechat_mp.accounts.detail` (POST), `wechat_mp.posts.list` (POST), `wechat_mp.posts.detail` (POST), `wechat_mp.posts.metrics` (POST)
- TikTok: `tiktok.videos.search`, `tiktok.videos.detail`, `tiktok.comments.list`, `tiktok.accounts.detail`
- YouTube: `youtube.videos.search`, `youtube.videos.detail`, `youtube.comments.list`, `youtube.accounts.detail`
- X / Twitter: `x.posts.search`, `x.posts.detail`, `x.comments.list`, `x.accounts.detail`
- Reddit: `reddit.posts.search`, `reddit.posts.detail`, `reddit.comments.list`
- Instagram: `instagram.accounts.search`, `instagram.posts.detail`, `instagram.accounts.detail`

Docs: `https://xtikapi.com/llms.txt` · API keys: `https://xtikapi.com/settings/apikeys`
