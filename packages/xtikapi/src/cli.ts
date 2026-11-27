#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';

import { XTikClient, XTikError } from './index.js';

const VERSION = '0.1.0';
const MCP_URL = 'https://xtikapi.com/v1/mcp';

function printHelp(): void {
  console.log(`xtikapi v${VERSION} — Social media data CLI & MCP setup (19 platforms, 229 endpoints)

Usage:
  xtikapi setup [--key <dk_...>] [--target claude-code|cursor|codex|windsurf|claude-desktop|all] [--stdio]
  xtikapi status
  xtikapi search <query> [--platform <name>] [--limit <n>]
  xtikapi describe <endpoint_id>
  xtikapi call <endpoint_id> [--param key=value ...] [--max-price <usd>] [--idempotency-key <key>] [--key <dk_...>]

Examples:
  npx xtikapi setup
  npx xtikapi search "douyin video comments"
  npx xtikapi describe xiaohongshu.notes.search
  XTIKAPI_API_KEY=dk_... npx xtikapi call tiktok.videos.search --param keyword="ai agents"

Docs: https://xtikapi.com/llms.txt | Keys: https://xtikapi.com/settings/apikeys`);
}

function parseFlags(args: string[]): { positionals: string[]; flags: Record<string, string[]> } {
  const positionals: string[] = [];
  const flags: Record<string, string[]> = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith('--')) {
      const eq = arg.indexOf('=');
      if (eq !== -1) {
        const k = arg.slice(2, eq);
        const v = arg.slice(eq + 1);
        (flags[k] ??= []).push(v);
      } else {
        const k = arg.slice(2);
        const next = args[i + 1];
        if (next && !next.startsWith('--')) {
          (flags[k] ??= []).push(next);
          i++;
        } else {
          (flags[k] ??= []).push('true');
        }
      }
    } else {
      positionals.push(arg);
    }
  }
  return { positionals, flags };
}

function readJsonSafe(filePath: string): Record<string, any> {
  if (!existsSync(filePath)) return {};
  const raw = readFileSync(filePath, 'utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

function writeJsonServer(filePath: string, serverEntry: Record<string, unknown>): void {
  mkdirSync(dirname(filePath), { recursive: true });
  const data = readJsonSafe(filePath);
  if (!data.mcpServers || typeof data.mcpServers !== 'object') {
    data.mcpServers = {};
  }
  data.mcpServers.xtikapi = serverEntry;
  writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

function writeCodexToml(filePath: string, apiKey?: string): void {
  mkdirSync(dirname(filePath), { recursive: true });
  const existing = existsSync(filePath) ? readFileSync(filePath, 'utf8') : '';
  const cleaned = existing
    .replace(/\n?\[mcp_servers\.xtikapi\][\s\S]*?(?=\n\[|$)/g, '')
    .trimEnd();
  const blockLines = [
    '[mcp_servers.xtikapi]',
    `url = "${MCP_URL}"`,
  ];
  if (apiKey) {
    blockLines.push(`http_headers = { Authorization = "Bearer ${apiKey}" }`);
  }
  const next = `${cleaned ? `${cleaned}\n\n` : ''}${blockLines.join('\n')}\n`;
  writeFileSync(filePath, next, 'utf8');
}

async function runSetup(flags: Record<string, string[]>): Promise<void> {
  const home = homedir();
  let apiKey = flags.key?.[0] ?? process.env.XTIKAPI_API_KEY ?? '';
  const useStdio = Boolean(flags.stdio);
  const targetArg = flags.target?.[0];

  if (!apiKey && stdin.isTTY && !flags['non-interactive']) {
    const rl = createInterface({ input: stdin, output: stdout });
    try {
      console.log('\nXTikAPI MCP Setup (https://xtikapi.com/settings/apikeys)');
      console.log('Leave blank to use OAuth 2.1 interactive sign-in where supported.\n');
      apiKey = (await rl.question('XTikAPI API Key (dk_..., optional): ')).trim();
    } finally {
      rl.close();
    }
  }

  const httpEntry: Record<string, unknown> = apiKey
    ? { type: 'http', url: MCP_URL, headers: { Authorization: `Bearer ${apiKey}` } }
    : { type: 'http', url: MCP_URL };

  const stdioEntry: Record<string, unknown> = {
    command: 'npx',
    args: ['-y', '@xtikapi/mcp'],
    env: { XTIKAPI_API_KEY: apiKey || 'dk_replace_with_your_key' },
  };

  const entry = useStdio ? stdioEntry : httpEntry;
  const targets: { id: string; label: string; path: string; kind: 'json' | 'toml'; detect: () => boolean }[] = [
    {
      id: 'claude-code',
      label: 'Claude Code',
      path: join(home, '.claude.json'),
      kind: 'json',
      detect: () => existsSync(join(home, '.claude.json')) || existsSync(join(home, '.claude')),
    },
    {
      id: 'cursor',
      label: 'Cursor',
      path: join(home, '.cursor', 'mcp.json'),
      kind: 'json',
      detect: () => existsSync(join(home, '.cursor')),
    },
    {
      id: 'codex',
      label: 'Codex CLI',
      path: join(home, '.codex', 'config.toml'),
      kind: 'toml',
      detect: () => existsSync(join(home, '.codex')),
    },
    {
      id: 'windsurf',
      label: 'Windsurf',
      path: join(home, '.codeium', 'windsurf', 'mcp_config.json'),
      kind: 'json',
      detect: () => existsSync(join(home, '.codeium', 'windsurf')),
    },
    {
      id: 'claude-desktop',
      label: 'Claude Desktop',
      path:
        process.platform === 'darwin'
          ? join(home, 'Library', 'Application Support', 'Claude', 'claude_desktop_config.json')
          : process.platform === 'win32'
            ? join(process.env.APPDATA ?? join(home, 'AppData', 'Roaming'), 'Claude', 'claude_desktop_config.json')
            : join(home, '.config', 'Claude', 'claude_desktop_config.json'),
      kind: 'json',
      detect: () => false,
    },
  ];

  const selected = targetArg
    ? targetArg === 'all'
      ? targets
      : targets.filter((t) => t.id === targetArg)
    : targets.filter((t) => t.detect());

  if (selected.length === 0) {
    console.log('No supported MCP client config folder detected automatically.');
    console.log('Re-run with --target claude-code | cursor | codex | windsurf | claude-desktop, or add manually:\n');
    console.log(JSON.stringify({ mcpServers: { xtikapi: entry } }, null, 2));
    return;
  }

  for (const t of selected) {
    if (t.kind === 'toml') {
      writeCodexToml(t.path, apiKey || undefined);
    } else {
      const perTargetEntry = t.id === 'claude-desktop' ? stdioEntry : entry;
      writeJsonServer(t.path, perTargetEntry);
    }
    console.log(`Configured ${t.label}: ${t.path}`);
  }
  console.log('\nDone! Restart your AI client to use XTikAPI MCP tools (find, describe, call, account).');
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.length === 0 || args.includes('--help') || args.includes('-h')) {
    printHelp();
    return;
  }
  if (args.includes('--version') || args.includes('-v')) {
    console.log(VERSION);
    return;
  }

  const [command, ...rest] = args;
  const { positionals, flags } = parseFlags(rest);
  const client = new XTikClient({
    apiKey: flags.key?.[0] ?? process.env.XTIKAPI_API_KEY,
    baseUrl: flags['base-url']?.[0],
  });

  if (command === 'setup') {
    await runSetup(flags);
    return;
  }

  if (command === 'status') {
    const res = await client.status();
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  if (command === 'search') {
    const query = positionals.join(' ');
    const platform = flags.platform?.[0];
    const limit = flags.limit?.[0] ? Number(flags.limit[0]) : 10;
    const matches = await client.searchCatalog(query, platform, limit);
    if (!matches.length) {
      console.log('No matching endpoints found.');
      return;
    }
    for (const ep of matches) {
      const reqParams = ep.params.filter((p) => p.required).map((p) => p.name).join(', ');
      console.log(`${ep.id.padEnd(36)} ${ep.method.padEnd(4)} $${String(ep.price).padEnd(6)} ${ep.summary}${reqParams ? ` [required: ${reqParams}]` : ''}`);
    }
    return;
  }

  if (command === 'describe') {
    const id = positionals[0];
    if (!id) {
      console.error('Usage: xtikapi describe <endpoint_id>');
      process.exit(1);
    }
    const spec = await client.endpoint(id);
    console.log(JSON.stringify(spec, null, 2));
    return;
  }

  if (command === 'call') {
    const id = positionals[0];
    if (!id) {
      console.error('Usage: xtikapi call <endpoint_id> [--param key=value ...]');
      process.exit(1);
    }
    const params: Record<string, string | number> = {};
    for (const raw of flags.param ?? []) {
      const idx = raw.indexOf('=');
      if (idx === -1) {
        console.error(`Invalid --param "${raw}". Expected key=value.`);
        process.exit(1);
      }
      const k = raw.slice(0, idx);
      const v = raw.slice(idx + 1);
      params[k] = /^-?\d+(\.\d+)?$/.test(v) && v.length < 15 ? Number(v) : v;
    }
    const maxPriceUsd = flags['max-price']?.[0] ? Number(flags['max-price'][0]) : undefined;
    const idempotencyKey = flags['idempotency-key']?.[0];
    const res = await client.call(id, params, { maxPriceUsd, idempotencyKey });
    console.log(JSON.stringify(res, null, 2));
    return;
  }

  console.error(`Unknown command: ${command}`);
  printHelp();
  process.exit(1);
}

main().catch((err) => {
  if (err instanceof XTikError) {
    console.error(`XTikAPI Error [${err.code}] (HTTP ${err.status}, charged=${err.charged}): ${err.message}`);
  } else {
    console.error(err instanceof Error ? err.message : String(err));
  }
  process.exit(1);
});
