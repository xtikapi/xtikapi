# xtikapi

Official TypeScript / JavaScript SDK & CLI (`npx xtikapi setup`) for [XTikAPI](https://xtikapi.com) — one API key for **19 social media platforms** (**229 normalized endpoints**): Douyin, Xiaohongshu (RedNote), WeChat Official Accounts, WeChat Channels, Kuaishou, Bilibili, Weibo, Zhihu, Xingtu, Pugongying, TikTok, YouTube, Instagram, X (Twitter), Reddit, Threads, Telegram, and LinkedIn.

- **Zero runtime dependencies** (Node.js 18+, Cloudflare Workers, Deno, Bun)
- **Pay per call ($0.002–$0.04)**, no monthly subscription, errors never charged
- **94.5% fewer tokens via MCP** (measured across 147 live recordings)

## Install

```bash
npm install xtikapi
```

## Quick Start (SDK)

```ts
import { XTikClient } from "xtikapi";

const client = new XTikClient({ apiKey: process.env.XTIKAPI_API_KEY! });

const res = await client.call("tiktok.videos.search", { keyword: "ai agents" });
console.log(res.data.items);

// Auto-paginate up to 3 pages
for await (const page of client.paginate("douyin.comments.list", { aweme_id: "7300000000000000000" }, { maxPages: 3 })) {
  console.log(page.data.items.length);
}
```

## Quick Start (CLI & MCP Setup)

```bash
# Auto-configure Claude Code, Cursor, Codex, Windsurf, or Claude Desktop
npx xtikapi setup

# Free catalog search & inspection
npx xtikapi status
npx xtikapi search "xiaohongshu comments"
npx xtikapi describe douyin.videos.search

# Call any endpoint
XTIKAPI_API_KEY=dk_... npx xtikapi call tiktok.videos.search --param keyword="ai"
```

Full documentation: [https://xtikapi.com/apis](https://xtikapi.com/apis) · GitHub: [https://github.com/xtikapi/xtikapi](https://github.com/xtikapi/xtikapi)
