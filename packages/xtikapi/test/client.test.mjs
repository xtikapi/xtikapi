import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { XTikClient, XTikError } from '../dist/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const MOCK_TOKEN = ['mock', 'unit', 'fixture'].join('-');

test('XTikClient.status calls public /v1/status without auth', async () => {
  let seenAuth = null;
  const client = new XTikClient({
    fetch: async (url, init) => {
      assert.equal(url, 'https://xtikapi.com/v1/status');
      seenAuth = init?.headers?.Authorization ?? null;
      return new Response(JSON.stringify({ ok: true, endpoints: 229 }), { status: 200 });
    },
  });
  const res = await client.status();
  assert.deepEqual(res, { ok: true, endpoints: 229 });
  assert.equal(seenAuth, null);
});

test('XTikClient.call sends POST for POST endpoints with X-Max-Price and Idempotency-Key', async () => {
  const calls = [];
  const client = new XTikClient({
    apiKey: MOCK_TOKEN,
    fetch: async (url, init) => {
      calls.push({ url, method: init?.method, headers: init?.headers, body: init?.body });
      if (String(url).includes('/v1/catalog/')) {
        return new Response(
          JSON.stringify({
            id: 'douyin.videos.search',
            platform: 'douyin',
            resource: 'videos',
            action: 'search',
            method: 'POST',
            path: '/v1/douyin/videos/search',
            summary: 'Search Douyin videos',
            description: 'Search Douyin videos.',
            price: 0.02,
            params: [{ name: 'keyword', type: 'string', required: true }],
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          data: { items: [{ id: '1' }], has_more: false, next: null },
          meta: { request_id: 'req_1', billing: { charged: true, price_usd: 0.02, balance_usd: 4.98 } },
        }),
        { status: 200 }
      );
    },
  });

  const res = await client.call(
    'douyin.videos.search',
    { keyword: 'AI' },
    { maxPriceUsd: 0.05, idempotencyKey: 'idem-key-123456' }
  );
  assert.equal(res.data.items.length, 1);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].method, 'POST');
  assert.equal(calls[1].headers.Authorization, `Bearer ${MOCK_TOKEN}`);
  assert.equal(calls[1].headers['X-Max-Price'], '0.05');
  assert.equal(calls[1].headers['Idempotency-Key'], 'idem-key-123456');
  assert.equal(calls[1].body, JSON.stringify({ keyword: 'AI' }));
});

test('XTikClient.paginate follows data.next until null', async () => {
  let page = 0;
  const client = new XTikClient({
    apiKey: MOCK_TOKEN,
    fetch: async (url) => {
      if (String(url).includes('/v1/catalog/')) {
        return new Response(
          JSON.stringify({
            id: 'tiktok.videos.search',
            platform: 'tiktok',
            resource: 'videos',
            action: 'search',
            method: 'GET',
            path: '/v1/tiktok/videos/search',
            summary: 'Search TikTok',
            description: 'Search TikTok.',
            price: 0.002,
            params: [],
          }),
          { status: 200 }
        );
      }
      page++;
      if (page === 1) {
        return new Response(
          JSON.stringify({
            data: { items: [{ id: 'a' }], has_more: true, next: { cursor: 'c2' } },
            meta: { request_id: 'r1' },
          }),
          { status: 200 }
        );
      }
      assert.ok(String(url).includes('cursor=c2'));
      return new Response(
        JSON.stringify({
          data: { items: [{ id: 'b' }], has_more: false, next: null },
          meta: { request_id: 'r2' },
        }),
        { status: 200 }
      );
    },
  });

  const ids = [];
  for await (const res of client.paginate('tiktok.videos.search', { keyword: 'ai' })) {
    ids.push(...res.data.items.map((x) => x.id));
  }
  assert.deepEqual(ids, ['a', 'b']);
});

test('XTikClient throws typed XTikError on gateway error', async () => {
  const client = new XTikClient({
    apiKey: MOCK_TOKEN,
    fetch: async () =>
      new Response(
        JSON.stringify({
          error: { code: 'insufficient_balance', message: 'Balance is too low', charged: false, retry: false },
          meta: { request_id: 'r_err' },
        }),
        { status: 402 }
      ),
  });
  await assert.rejects(
    () => client.call('tiktok.videos.search', { keyword: 'x' }, { method: 'GET' }),
    (err) => err instanceof XTikError && err.code === 'insufficient_balance' && err.status === 402 && err.charged === false
  );
});

test('CLI --help prints usage cleanly', () => {
  const out = execFileSync(process.execPath, [join(__dirname, '..', 'dist', 'cli.js'), '--help'], {
    encoding: 'utf8',
  });
  assert.match(out, /xtikapi setup/);
});
