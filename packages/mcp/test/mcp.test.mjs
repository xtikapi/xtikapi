import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));

test('@xtikapi/mcp --help prints usage cleanly', () => {
  const out = execFileSync(process.execPath, [join(__dirname, '..', 'dist', 'index.js'), '--help'], {
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  assert.equal(typeof out, 'string');
});

test('@xtikapi/mcp returns clear JSON-RPC error when XTIKAPI_API_KEY is missing', async () => {
  const { forwardMessage } = await import('../dist/index.js');
  const res = await forwardMessage(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }));
  assert.equal(res.length, 1);
  const parsed = JSON.parse(res[0]);
  assert.equal(parsed.id, 1);
  assert.equal(parsed.error.code, -32001);
  assert.match(parsed.error.message, /XTIKAPI_API_KEY/);
});
