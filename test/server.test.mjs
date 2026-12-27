import { test } from 'node:test';
import assert from 'node:assert/strict';
import { request } from 'node:http';
import { fileURLToPath } from 'node:url';
import { createApp } from '../lib/server.mjs';

const web = fileURLToPath(new URL('../web', import.meta.url));
async function serve(options, use) {
  const server = createApp({ web, ...options });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const get = (path, host = 'localhost') => new Promise((resolve, reject) => {
    request({ port: server.address().port, host: '127.0.0.1', path, headers: { host } }, (res) => { let body = ''; res.on('data', (d) => (body += d)); res.on('end', () => resolve({ status: res.statusCode, body, headers: res.headers })); }).on('error', reject).end();
  });
  try { await use(get); } finally { server.close(); }
}

test('serves the page with a policy that blocks other hosts', () => serve({}, async (get) => {
  const r = await get('/');
  assert.equal(r.status, 200);
  assert.match(r.headers['content-security-policy'], /default-src 'self'/);
}));

test('never leaves the web folder', () => serve({}, async (get) => {
  for (const p of ['/../package.json', '/%2e%2e/package.json', '/..%2fpackage.json', '/js/%00', '/%']) assert.ok((await get(p)).status >= 400, p);
}));

test('refuses other host names, so no website can read the notes', () => serve({}, async (get) => {
  assert.equal((await get('/data/brains.json', 'evil.example')).status, 403);
  assert.equal((await get('/data/brains.json', '192.168.1.5:4174')).status, 403);
}));

test('serves the map you asked for instead of the demo', () => serve({ map: fileURLToPath(new URL('./reference-geometry.json', import.meta.url)), lan: true }, async (get) => {
  assert.ok(JSON.parse((await get('/data/brains.json', '192.168.1.5:4174')).body).sky);
}));
