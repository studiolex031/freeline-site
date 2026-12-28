# FreeLine eSIM API (Cloudflare Worker)

Safe, test-first API adapter for the FreeLine eSIM storefront.

## Modes

- **Demo mode (default):** no provider secret configured. Returns synthetic products with no retail prices and simulated order responses. No external API calls, payments, wallet debits, or real eSIMs.
- **Simtasy test mode:** configure an encrypted Worker secret named `SIMTASY_API_KEY` containing a Simtasy `sk_test_` key. The Worker verifies `GET /me` reports `livemode: false` and `api_key.mode: test` before catalog or order operations. It sends only test orders and explicitly sets `test_scenario: success`.
- **Live mode is not implemented.** Keys beginning `sk_live_` are rejected. There are no payment, wallet-deposit, top-up, or live-order routes.

## Routes

- `GET /api/health` — reports demo or Simtasy test mode; always `live_enabled: false`.
- `GET /api/catalog` — synthetic demo catalog or provider test catalog.
- `POST /api/orders` — demo simulation or provider test order. Accepts only `product_id`; no customer email/name is collected or sent.

## Local development

Requirements: Node.js 20+.

```powershell
cd workers/esim-api
npm install
npm test
npm run dev
```

Run the Worker and static storefront in two terminals:

```powershell
# Terminal 1
cd workers/esim-api
npm install
npm run dev

# Terminal 2 (from repository root)
python -m http.server 8000 --directory site
```

Open `http://localhost:8787/api/health` to confirm the API is in demo mode. Open `http://localhost:8000/esim/` for the storefront. To connect the local page to the local Worker, temporarily set the `esim-api-base` meta tag in `site/esim/index.html` to `http://localhost:8787`. Leave it blank for the standalone local demo. The local static server and Worker origins are allowed in the default CORS list.

## Test-mode provider setup (optional, no payment)

1. Create a Simtasy account if business eligibility requirements are met.
2. Dashboard → Developers → API keys → Test. Create a key with `sk_test_` prefix.
3. Set it locally using `npx wrangler secret put SIMTASY_API_KEY`; never commit it.
4. Start the Worker. It checks `/me` and rejects any account/key not in test mode.
5. The Simtasy API docs state test orders are simulated, do not reach the eSIM network and do not touch the wallet. Verify the current provider terms before use.

## Safety constraints

- Do not configure `sk_live_` keys.
- Do not add checkout/payment, wallet deposit or live provisioning routes without a separate approved change.
- Do not expose provider keys to browser code.
- Do not log LPA strings, matching IDs, QR URLs, ICCIDs or customer data.
- Restrict `ALLOWED_ORIGINS` to the exact production and preview domains before deployment.
- No deployment is performed by this repository change.

Provider documentation: https://simtasy.com/docs
