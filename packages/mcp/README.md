# @xtikapi/mcp

Official stdio MCP server for [XTikAPI](https://xtikapi.com/mcp) — connect Claude Desktop, Claude Code, Cursor, Codex, Windsurf, or any MCP client to **19 social media platforms** (**229 normalized endpoints**).

- **94.5% fewer tokens** vs raw platform JSON (measured across 147 live recordings: Douyin 97.5%, TikTok 97.1%, WeChat MP 96.3%)
- **4 clean MCP tools:** `find` (free), `describe` (free), `call` ($0.002–$0.04 per call), `account` (free)
- **Zero dependencies**, instant boot via `npx`

## Usage (Stdio)

```json
{
  "mcpServers": {
    "xtikapi": {
      "command": "npx",
      "args": ["-y", "@xtikapi/mcp"],
      "env": {
        "XTIKAPI_API_KEY": "dk_your_api_key"
      }
    }
  }
}
```

## Hosted Streamable HTTP Alternative (Supports OAuth 2.1)

If your client supports Streamable HTTP MCP (ChatGPT, Claude.ai, Claude Code, Cursor, Codex), connect directly with zero local process:

```
https://xtikapi.com/v1/mcp
```

Get a free trial API key (no card required) at [https://xtikapi.com/settings/apikeys](https://xtikapi.com/settings/apikeys).
