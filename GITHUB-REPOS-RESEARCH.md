# CommentRadar — Best GitHub Repos Research (App / Bot / Agent)

Date: 2026-12-28. Stars/license/activity verified from GitHub-indexed snapshots dated 2026-12-26 to 2026-12-28 (stars move daily; treat as snapshot, not exact live count). Only MIT/Apache-2.0/BSD permissive licenses recommended for integration. No robots/bot-check/CAPTCHA bypass tools, no email harvesting/guessing tools, no Fiverr ToS violation tools.

## Top 10 overall (ranked by CommentRadar value, not stars)

| # | Repo | Stars (snapshot) | License | Language | Last activity | CommentRadar problem it solves | Effort | Risk |
|---|------|------------------|---------|----------|---------------|------------------------------|--------|------|
| 1 | [TanStack/virtual](https://github.com/TanStack/virtual) | 7,274 (2026-12-27) | MIT | TypeScript | Push 2026-12-23 | Unlimited leads: pending list renders only visible cards, 10,000+ signals stay smooth at 60fps, UI design unchanged (headless) | Medium | Low. Variable card heights need measurement care |
| 2 | [GoogleChrome/workbox](https://github.com/GoogleChrome/workbox) | 13,093 (2026-12-27) | MIT | JavaScript | Push 2026-12-24 | PWA install + offline: CommentRadar installs on phone home screen, last pending list readable offline, syncs when back online | Medium | Low. Service worker caching must never serve stale pending as fresh; label cache date |
| 3 | [rapidfuzz/RapidFuzz](https://github.com/rapidfuzz/RapidFuzz) | 4,270 (2026-12-27) | MIT | Python | Push 2026-12-27 | Fuzzy dedupe in bot: same buyer/seller/comment with slight text/date differences caught before duplicate pending cards | Small | Low. Threshold tuning needed; never auto-merge above-review matches blindly, log merges |
| 4 | [GoogleChromeLabs/bubblewrap](https://github.com/GoogleChromeLabs/bubblewrap) | 3,218 (2026-12-27) | Apache-2.0 | TypeScript | Push 2026-12-24 | APK: wraps the PWA as Trusted Web Activity Android app, live data from backend, no UI rewrite | Medium | Medium. Needs public HTTPS PWA + digital asset links; Play Store account is paid, sideload APK is free |
| 5 | [scrapy/protego](https://github.com/scrapy/protego) | 101 (2026-12-01 update) | BSD-3-Clause | Python | Updated 2026-12-01 | Correct robots.txt parsing (modern conventions, longest-match) for bot + contact finder; stronger compliance proof than hand-rolled parser | Small | Low. Small repo but it is Scrapy's own parser, ~7M downloads/month snapshot |
| 6 | [ionic-team/capacitor](https://github.com/ionic-team/capacitor) | 17,380 (snapshot) | MIT | TypeScript | Push 2026-12-23 | Native APK/iOS shell with native APIs (notifications, share) if TWA limits hit | Large | Medium. Android Studio/signing setup, heavier than Bubblewrap; only if native features needed |
| 7 | [dexie/Dexie.js](https://github.com/dexie/Dexie.js/tree/master/samples) | 14,729 (2026-12-28) | Apache-2.0 | TypeScript | Push 2026-12-25 | Offline local DB in browser/APK: pending cache + tick queue while offline, sync to backend later | Medium | Medium. Sync conflict rules needed (tick state must win correctly); Dexie Cloud is separate paid/hosted, do not depend on it |
| 8 | [567-labs/instructor](https://github.com/567-labs/instructor) | 14,228 (2026-12-28) | MIT | Python | Push 2026-12-22 | Structured extraction for research agent: review text -> validated signal JSON (buyer, comment, date, seller, rating) with retries, fewer malformed inbox files | Medium | Low-Medium. Needs an LLM API; cost/keys are Zawar decision, never invent missing fields (schema must allow NO DATA/null) |
| 9 | [pydantic/pydantic-ai](https://github.com/pydantic/pydantic-ai) | 21,970 (2026-12-27) | MIT | Python | Updated 2026-12-27 | Typed agent loop for 6-hourly research bot: tools, validation, model fallback, durable execution | Large | Medium. Framework churn fast; pin versions. Overkill until bot volume grows |
| 10 | [mholt/PapaParse](https://github.com/mholt/PapaParse) | 13,622 (2026-12-26) | MIT | JavaScript | Push 2026-12-24 | Robust CSV import/export for unlimited leads (large files, malformed rows, formula escaping) beyond hand-rolled CSV | Small | Low. App already exports CSV; add only when import/large export needed |

## Also verified, useful but not top 10

| Repo | Stars | License | Language | Last activity | Use / why not now |
|------|-------|---------|----------|---------------|-------------------|
| [langchain-ai/langgraph](https://github.com/langchain-ai/langgraph) | 46,908 (2026-12-28) | MIT | Python | Release 1.3.6, 2026-12-22 | Stateful resumable agent graphs with checkpoints/human approval. Powerful, but large; Pydantic AI/Instructor fit current bot size better |
| [jd/tenacity](https://github.com/jd/tenacity) | 8,853 (2026-12-27) | Apache-2.0 | Python | Push 2026-12-01 | Polite retry with backoff for bot fetches. Small win; must never retry past 403/429 stop rules |
| [agronholm/apscheduler](https://github.com/agronholm/apscheduler) | 7,801 (2026-12-27) | MIT | Python | Push 2026-12-26 | In-bot scheduling if cron ever moves inside bot. Current 6-hourly cron already covers it; v4 is pre-release, use 3.11.x only |
| [simonw/sqlite-utils](https://github.com/simonw/sqlite-utils) | 2,295 (2026-12-27) | Apache-2.0 | Python | Push/release 2026-12-14 | Inspect/migrate/export finder.db safely, FTS search over comments. Dev tool, not app runtime |
| [scrapy/scrapy](https://github.com/scrapy/scrapy) | 66,050 (snapshot) | BSD-3-Clause | Python | Push 2026-12-26 | Full polite crawling framework (robots, throttling built in). Large; current bot + Protego is enough, and Fiverr search is robots-blocked regardless, Scrapy must not be used to bypass that |
| Chart.js (already in Zawar's UI) | 67,927 (2026-12-28) | MIT | JavaScript | Push 2026-12-27 | Already used for stats charts. Keep, bundle locally so charts render without CDN |

## Flagged / do not integrate as-is

- **browser-use/browser-use** — 124,539 stars snapshot, MIT, Python, push 2026-12-28. Flagged: current positioning is "stealth browser infrastructure" with CAPTCHA solving and residential proxies in its cloud. That conflicts with Zawar's rules (no bot-check/CAPTCHA bypass, no ban risk). Do not use stealth/CAPTCHA/proxy features. Local legitimate browser automation only if ever needed, with robots/ToS respected; not recommended now.
- Any GPL/AGPL tool: none in top 10. If a future candidate is GPL/AGPL (e.g. some scraping/email tools), flag clearly and do not integrate into CommentRadar without Zawar's explicit decision.
- Email harvesting/guessing and Fiverr off-platform pitch tools: excluded by rule, none recommended.

## Recommended max 3 "kaam ka tool" to add now

1. **TanStack Virtual** — feature: unlimited pending leads scroll smoothly (only visible cards render). Directly serves Zawar's "unlimited leads" order. UI design unchanged because it is headless.
2. **Workbox (PWA)** — feature: install CommentRadar on phone + offline pending list. This is also the required first step before Bubblewrap APK, matching Zawar's order: app 100% working, then APK.
3. **RapidFuzz** — feature: fuzzy duplicate detection in bot before signals reach app, so unlimited leads do not become unlimited duplicates. Small effort, MIT, Python fits finder.py.

Next after those: Protego for robots.txt correctness (small), then Bubblewrap for APK once PWA is live on public HTTPS.

## Notes

- Star counts are snapshots from 2026-12-26..28 GitHub-indexed sources; exact live count at read time is NO DATA unless re-checked.
- Nothing was integrated in this task. App edit is a separate step on Zawar/parent approval, preserving his exact UI.
