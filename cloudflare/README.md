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
# No APP_PASSWORD / SESSION_SECRET needed: app opens directly, no password gate (Zawar order 2026-12-28).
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
- `POST /api/contacts` (public business email + source URL only; marketplace/social domains blocked)
- `POST /api/contact-finder` `{urls:[...max 5], signalId?}` Public Business Contact Finder: business's own site only (home, /contact, /contact-us), robots.txt respected, marketplace/social domains + private IPs blocked (SSRF guard), 8s timeout, 1MB cap, no guessing/deobfuscation, junk filtered, opt-out suppression checked, saved to contacts with source_url (+ signal_id link when signalId given). Returns per-site found/blocked/errors.
- Bot sync signal fields include `buyerProfileUrl` / `sellerProfileUrl` (public Fiverr profile links; invalid values sanitized to the known username). Contact button on every lead card/detail shows public links only: buyer profile, seller profile, seller gig, saved public business contact + source, or "No public contact found" with a Find public contact button. No buyer email/phone harvesting, no pitch automation.
- Migration `0004_contact_finder.sql`: `signals.seller_profile_url`, `contacts.signal_id` + profile backfill. Worker also runs pre-0004 (fallbacks), apply remote with `npm run db:migrate:remote`.
- `POST /api/profile-finder` `{username}` Public Profile Finder (Sherlock-style, manual button per lead in the contact panel): checks the same username on a fixed allowlist of 20 public sites (GitHub, GitLab, X, Instagram, Facebook, YouTube, TikTok, Pinterest, Reddit, Medium, DEV, Behance, Dribbble, Product Hunt, Twitch, Spotify, SoundCloud, about.me, Linktree, Fiverr). HEAD/GET status only, 5s timeout each, concurrency 5, redirects never followed, username `^[A-Za-z0-9_.-]{2,40}$`, allowlist hostnames only (SSRF guard), CSRF + rate limit 10/min per IP+session. Returns `found` / `not_found` / `unknown` per site. Possible matches only: the same username does not prove it is the same person, confirm manually. False positives are expected; sites that block bots return `unknown`. LinkedIn is never fetched, manual public search link only. No login, no content scraping, no email/phone.
- `POST /api/saved-filters` `/api/settings` `/api/sync` (UI bridge)

## Tests

```bash
npm test   # 21 tests: seed, price, dedupe, contacts, security, contact finder (blocked/SSRF/fixture/junk/robots/suppression), profile urls, public profile finder (sanitize/allowlist/mock fetch/LinkedIn never fetched/CSRF)
```

## Sach / limits

- Free tier: Workers + D1 free limits ke andar hai is scale par.
- Public link hai: jo link kholega woh leads dekh sakega aur tick bhi kar sakega.
  Private karna ho to Cloudflare Access lagana hoga (baad ka step).
- Sample signals `is_sample=1` labelled hain, Settings se hide ho sakte hain.
- Real pfp: `buyerAvatarUrl` mile to tasveer, warna initials. URL invent nahi hota.
- Price range `$200-$400` waisa hi dikhta hai, `$200,400` nahi banta.

## Cookies, CSRF, data conflicts
- No password gate: dashboard opens directly. `cr_session`: anonymous session cookie, HttpOnly + Secure + SameSite=Lax, 30 days.
- `cr_csrf`: double-submit CSRF token cookie (Secure + SameSite=Lax); state-changing API calls must send `x-csrf-token`. Bot-token routes exempt. Cross-origin requests blocked.
- `cr_prefs`: non-sensitive preferences only (theme, accent, view, filters), Secure + SameSite=Lax, 1 year. No password/token/lead data in prefs.
- `cr_consent`: cookie notice acknowledgement, 1 year. No tracking cookies.
- Data isolation: signals/contacts/saved filters keyed by `owner_id`, settings key `app:owner`.
- Optimistic concurrency: every signal has `version`; tick/untick/follow-up/note/stage/sync accept `expectedVersion` (or per-signal `version` in sync). Stale write returns HTTP 409 with the current signal instead of overwriting. Migration: `migrations/0003_cookies_conflicts.sql` (apply remote before deploy: `npm run db:migrate:remote`).
