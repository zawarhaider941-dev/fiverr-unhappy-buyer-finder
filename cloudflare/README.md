# CommentRadar on Cloudflare (free tier, phone-ready)

Renamed from SignalDesk on 2026-12-28 (Zawar decision). New Worker URL: https://commentradar.zawarhaider941.workers.dev — the old signaldesk Worker/URL may remain until deleted in the Cloudflare dashboard. D1 database name stays `signaldesk-db` (existing database, same ID).

Working public app: Zawar's exact CommentRadar UI + Cloudflare Worker API + D1 database.
Live leads, tick save, bulk tick, follow-up, notes, lead stage, seller watchlist,
price calculator, saved filters, contacts, stats, activity. PWA install on phone.

## Deploy — exact steps (only login is Zawar's)

```bash
cd cloudflare
npm install
npx wrangler login            # <-- Zawar: browser opens, sign in / create free Cloudflare account, Allow
npx wrangler d1 create signaldesk-db
# copy the database_id it prints into wrangler.toml (replace REPLACE_WITH_D1_DATABASE_ID)
npm run db:migrate:remote     # schema + seed: 7 real pending + 11 labelled sample + 9 runs
npx wrangler secret put BOT_TOKEN   # paste a long random token; keep it private, bot sync uses it
npm run deploy
```

Expected URL format: `https://commentradar.zawarhaider941.workers.dev`
(first deploy may ask to register a workers.dev subdomain — pick any available name.)

Phone: open the URL in Chrome → menu → **Add to Home screen / Install app**.
CommentRadar icon ban jayega, app ki tarah chalega.

## Bot sync (live leads)

```bash
COMMENTRADAR_URL=https://commentradar.zawarhaider941.workers.dev BOT_TOKEN=<same token> node scripts/sync-bot.mjs
```

Or POST directly: `POST /api/signals` with `Authorization: Bearer <BOT_TOKEN>`,
body `{ "signals": [ {buyer, seller, comment, reviewDate, botCategory, gig, gigUrl, price, rating, complaint, repeatEvidence, score, buyerAvatarUrl} ], "run": {...} }`.
Dedupe exact + fuzzy, tick kabhi reset nahi hota, unlimited leads.

## API

- `GET /api/state` full state + stats · `GET /api/stats` · `GET /api/health`
- `POST /api/signals` (bot token) · `POST /api/runs` (bot token)
- `POST /api/tick` `/api/untick` `/api/bulk-tick` `/api/bulk-untick`
- `POST /api/followup` `/api/note` `/api/lead-stage`
- `POST /api/contacts` (public business email + source URL only; marketplace domains blocked)
- `POST /api/saved-filters` `/api/settings` `/api/sync` (UI bridge)

## Tests

```bash
npm test   # 6 tests: seed counts, price ranges, token+dedupe+fuzzy+tick, bulk/followup, contacts block, health
```

## Sach / limits

- Free tier: Workers + D1 free limits ke andar hai is scale par.
- Public link hai: jo link kholega woh leads dekh sakega aur tick bhi kar sakega.
  Private karna ho to Cloudflare Access lagana hoga (baad ka step).
- Sample signals `is_sample=1` labelled hain, Settings se hide ho sakte hain.
- Real pfp: `buyerAvatarUrl` mile to tasveer, warna initials. URL invent nahi hota.
- Price range `$200-$400` waisa hi dikhta hai, `$200,400` nahi banta.
