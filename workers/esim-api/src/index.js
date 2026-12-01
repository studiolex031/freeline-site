const API = 'https://simtasy.com/api/v1';

const DEMO_PRODUCTS = [
  { id: 'demo-jp-1gb', name: 'Japan · 1 GB', country_name: 'Japan', country_code: 'JP', data_mb: 1024, unlimited: false, validity_days: 7, retail_price: null, currency: 'USD', livemode: false },
  { id: 'demo-jp-3gb', name: 'Japan · 3 GB', country_name: 'Japan', country_code: 'JP', data_mb: 3072, unlimited: false, validity_days: 15, retail_price: null, currency: 'USD', livemode: false },
  { id: 'demo-se-3gb', name: 'Sverige · 3 GB', country_name: 'Sweden', country_code: 'SE', data_mb: 3072, unlimited: false, validity_days: 15, retail_price: null, currency: 'USD', livemode: false },
  { id: 'demo-us-5gb', name: 'USA · 5 GB', country_name: 'United States', country_code: 'US', data_mb: 5120, unlimited: false, validity_days: 30, retail_price: null, currency: 'USD', livemode: false },
  { id: 'demo-eu-5gb', name: 'Europa · 5 GB', country_name: 'Europe', country_code: null, data_mb: 5120, unlimited: false, validity_days: 30, retail_price: null, currency: 'USD', livemode: false },
  { id: 'demo-th-10gb', name: 'Thailand · 10 GB', country_name: 'Thailand', country_code: 'TH', data_mb: 10240, unlimited: false, validity_days: 30, retail_price: null, currency: 'USD', livemode: false }
];

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers }
});

function cors(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = (env.ALLOWED_ORIGINS || 'https://freeline.se,http://localhost:8787').split(',').map(x => x.trim());
  if (!origin || allowed.includes(origin)) {
    return {
      'access-control-allow-origin': origin || '*',
      'access-control-allow-methods': 'GET,POST,OPTIONS',
      'access-control-allow-headers': 'Content-Type,Idempotency-Key',
      'vary': 'Origin'
    };
  }
  return null;
}

async function simtasyFetch(path, env, init = {}) {
  const key = env.SIMTASY_API_KEY;
  if (!key || !key.startsWith('sk_test_')) throw new Error('Test-only API key missing or invalid');
  const response = await fetch(API + path, {
    ...init,
    headers: {
      authorization: 'Bearer ' + key,
      accept: 'application/json',
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      ...init.headers
    }
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.error || 'Simtasy API error');
    error.status = response.status;
    throw error;
  }
  return body;
}

async function verifyTestAccount(env) {
  const account = await simtasyFetch('/me', env);
  if (account.livemode !== false || account.api_key?.mode !== 'test') {
    throw new Error('Refusing non-test Simtasy account');
  }
  return account;
}

export default {
  async fetch(request, env) {
    const headers = cors(request, env);
    if (!headers) return json({ error: 'Origin not allowed' }, 403);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/$/, '') || '/';

    try {
      if (path === '/api/health' && request.method === 'GET') {
        return json({ ok: true, mode: env.SIMTASY_API_KEY ? 'simtasy-test' : 'demo', live_enabled: false }, 200, headers);
      }

      if (path === '/api/catalog' && request.method === 'GET') {
        if (!env.SIMTASY_API_KEY) return json({ mode: 'demo', data: DEMO_PRODUCTS }, 200, headers);
        await verifyTestAccount(env);
        const products = [];
        let cursor = null;
        let hasMore = false;
        for (let page = 0; page < 20; page += 1) {
          const query = new URLSearchParams({ limit: '100' });
          if (cursor) query.set('cursor', cursor);
          const result = await simtasyFetch('/products?' + query.toString(), env);
          products.push(...(result.data || []).map(p => ({ ...p, livemode: false })));
          hasMore = Boolean(result.has_more);
          cursor = result.next_cursor || null;
          if (!hasMore || !cursor) break;
        }
        return json({ mode: 'simtasy-test', data: products, has_more: hasMore }, 200, headers);
      }

      if (path === '/api/orders' && request.method === 'POST') {
        const body = await request.json().catch(() => null);
        if (!body || typeof body.product_id !== 'string' || body.product_id.length > 100) {
          return json({ error: 'product_id is required' }, 400, headers);
        }
        if (!env.SIMTASY_API_KEY) {
          if (!DEMO_PRODUCTS.some(p => p.id === body.product_id)) return json({ error: 'Unknown demo product' }, 404, headers);
          return json({
            mode: 'demo',
            livemode: false,
            status: 'simulated',
            message: 'Demo only. No eSIM has been purchased or provisioned.',
            order: { id: 'demo_' + crypto.randomUUID(), product_id: body.product_id },
            esim: { iccid: '89000000000000000000', status: 'ready', smdp_address: 'smdp.test.invalid', matching_id: 'DEMO-NOT-A-REAL-ACTIVATION-CODE', lpa_string: 'LPA:1$smdp.test.invalid$DEMO-NOT-A-REAL-ACTIVATION-CODE' }
          }, 200, headers);
        }
        await verifyTestAccount(env);
        const idempotencyKey = request.headers.get('Idempotency-Key') || crypto.randomUUID();
        if (!/^[\x21-\x7E]{8,128}$/.test(idempotencyKey)) return json({ error: 'Invalid Idempotency-Key' }, 400, headers);
        const result = await simtasyFetch('/orders', env, {
          method: 'POST',
          headers: { 'Idempotency-Key': idempotencyKey },
          body: JSON.stringify({ product_id: body.product_id, test_scenario: 'success', metadata: { source: 'freeline-esim-test' } })
        });
        if (result.data?.livemode !== false || result.data?.esim?.livemode === true) {
          return json({ error: 'Unexpected live-mode response blocked' }, 502, headers);
        }
        return json({ mode: 'simtasy-test', livemode: false, data: result.data }, 200, headers);
      }

      return json({ error: 'Not found' }, 404, headers);
    } catch (error) {
      const status = Number.isInteger(error.status) ? error.status : 502;
      return json({ error: error.message || 'Internal error' }, status, headers);
    }
  }
};