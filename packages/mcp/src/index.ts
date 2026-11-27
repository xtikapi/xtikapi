#!/usr/bin/env node
/**
 * @xtikapi/mcp — Zero-dependency stdio-to-Streamable-HTTP bridge for XTikAPI MCP.
 *
 * Reads newline-delimited JSON-RPC 2.0 messages from stdin, forwards them to
 * https://xtikapi.com/v1/mcp with Authorization: Bearer <XTIKAPI_API_KEY>,
 * and writes JSON-RPC responses back to stdout.
 */
import { createInterface } from 'node:readline';

const MCP_ENDPOINT = (process.env.XTIKAPI_MCP_URL ?? 'https://xtikapi.com/v1/mcp').trim();
const API_KEY = (process.env.XTIKAPI_API_KEY ?? '').trim();

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  process.stderr.write(`@xtikapi/mcp — Stdio MCP server for XTikAPI (19 platforms, 229 endpoints)

Usage:
  XTIKAPI_API_KEY=dk_your_key npx -y @xtikapi/mcp

Environment variables:
  XTIKAPI_API_KEY   Required. API key from https://xtikapi.com/settings/apikeys
  XTIKAPI_MCP_URL   Optional. Defaults to https://xtikapi.com/v1/mcp
`);
  process.exit(0);
}

let sessionId: string | null = null;

function writeLine(payload: unknown): void {
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}

function extractSseData(body: string): string[] {
  const events: string[] = [];
  let dataLines: string[] = [];
  for (const rawLine of body.split(/\r?\n/)) {
    if (rawLine.startsWith('data:')) {
      dataLines.push(rawLine.slice(5).trimStart());
    } else if (rawLine === '' && dataLines.length > 0) {
      const joined = dataLines.join('\n').trim();
      if (joined && joined !== '[DONE]') events.push(joined);
      dataLines = [];
    }
  }
  if (dataLines.length > 0) {
    const joined = dataLines.join('\n').trim();
    if (joined && joined !== '[DONE]') events.push(joined);
  }
  return events;
}

export async function forwardMessage(rawLine: string, fetchImpl = globalThis.fetch): Promise<string[]> {
  let msg: Record<string, unknown>;
  try {
    msg = JSON.parse(rawLine);
  } catch {
    return [
      JSON.stringify({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error: invalid JSON' },
      }),
    ];
  }

  const hasId = Object.prototype.hasOwnProperty.call(msg, 'id') && msg.id !== undefined;

  if (!API_KEY) {
    if (!hasId) return [];
    return [
      JSON.stringify({
        jsonrpc: '2.0',
        id: msg.id,
        error: {
          code: -32001,
          message:
            'XTIKAPI_API_KEY is not set. Get an API key (with free trial credit) at https://xtikapi.com/settings/apikeys',
        },
      }),
    ];
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/event-stream',
    Authorization: `Bearer ${API_KEY}`,
    'User-Agent': 'xtikapi-mcp/0.1.0',
  };
  if (sessionId) headers['Mcp-Session-Id'] = sessionId;

  try {
    const response = await fetchImpl(MCP_ENDPOINT, {
      method: 'POST',
      headers,
      body: rawLine,
    });
    const nextSession = response.headers.get('mcp-session-id');
    if (nextSession) sessionId = nextSession;

    if (response.status === 202 || response.status === 204) {
      return [];
    }

    const contentType = response.headers.get('content-type') ?? '';
    const text = await response.text();

    if (contentType.includes('text/event-stream')) {
      return extractSseData(text);
    }

    if (text.trim()) {
      try {
        JSON.parse(text);
        return [text.trim()];
      } catch {
        // fall through to structured error
      }
    }

    if (!response.ok && hasId) {
      return [
        JSON.stringify({
          jsonrpc: '2.0',
          id: msg.id,
          error: {
            code: -32000,
            message: `XTikAPI MCP returned HTTP ${response.status}: ${text || response.statusText}`,
          },
        }),
      ];
    }
    return [];
  } catch (err) {
    if (!hasId) return [];
    return [
      JSON.stringify({
        jsonrpc: '2.0',
        id: msg.id,
        error: {
          code: -32603,
          message: `Failed to reach ${MCP_ENDPOINT}: ${err instanceof Error ? err.message : String(err)}`,
        },
      }),
    ];
  }
}

const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith('index.js') || process.argv[1].endsWith('xtikapi-mcp'));

if (isDirectRun) {
  const rl = createInterface({ input: process.stdin, crlfDelay: Infinity });
  rl.on('line', (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    void forwardMessage(trimmed).then((responses) => {
      for (const out of responses) {
        try {
          writeLine(JSON.parse(out));
        } catch {
          process.stdout.write(`${out}\n`);
        }
      }
    });
  });
}
