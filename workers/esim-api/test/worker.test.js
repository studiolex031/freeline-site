import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';

const env = { ALLOWED_ORIGINS: 'https://freeline.se,http://localhost:8787' };
const request = (path, method = 'GET', body) => new Request('https://api.example.test' + path, {
  method,
  headers: { origin: 'https://freeline.se', ...(body ? { 'content-type': 'application/json' } : {}) },
  body: body ? JSON.stringify(body) : undefined
});

test('health defaults to demo mode and never enables live', async () => {
  const response = await worker.fetch(request('/api/health'), env);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.mode, 'demo');
  assert.equal(body.live_enabled, false);
});

test('catalog returns clearly synthetic demo products without provider key', async () => {
  const response = await worker.fetch(request('/api/catalog'), env);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.mode, 'demo');
  assert.ok(body.data.length > 0);
  assert.ok(body.data.every(p => p.id.startsWith('demo-') && p.retail_price === null));
});

test('demo order is explicitly simulated and uses non-installable activation domain', async () => {
  const response = await worker.fetch(request('/api/orders', 'POST', { product_id: 'demo-jp-1gb' }), env);
  const body = await response.json();
  assert.equal(response.status, 200);
  assert.equal(body.livemode, false);
  assert.equal(body.status, 'simulated');
  assert.match(body.esim.smdp_address, /test\.invalid$/);
});

test('unknown demo product cannot be ordered', async () => {
  const response = await worker.fetch(request('/api/orders', 'POST', { product_id: 'random' }), env);
  assert.equal(response.status, 404);
});

test('disallowed origins are rejected', async () => {
  const req = new Request('https://api.example.test/api/health', { headers: { origin: 'https://evil.example' } });
  const response = await worker.fetch(req, env);
  assert.equal(response.status, 403);
});

test('live-looking provider key is refused before any upstream call', async () => {
  const response = await worker.fetch(request('/api/catalog'), { ...env, SIMTASY_API_KEY: 'sk_live_not-allowed' });
  assert.equal(response.status, 502);
});
