# Fiverr Unhappy Repeat Buyer Finder

Finds customers who are **unhappy in public Fiverr reviews but still keep buying**
(repeat orders, monthly subscriptions, milestones), separated by category,
with the review comment excerpt, saved in a free SQLite database.
Research and reporting only. The Cloudflare app's Contacts view includes a Public Business Contact Finder and a Website Intelligence tool: they read only information a business publishes on its own website (email, phone, WhatsApp, social links, company details and a limited set of common technology signals).

**Roman Urdu summary:** Ye bot Fiverr ki **tamam categories** mein woh buyers
dhoondta hai jo review mein naraz hain lekin phir bhi usi seller se service le
rahe hain, unke comment ke sath. Sab data free SQLite database
(`data/finder.db`) mein save hota hai, dobara run par sirf naye signals aate
hain. **Jab tak tum tick nahi karoge, purana signal pending list mein rahega,
hate ga nahi; naye phir bhi aate rahenge.** Har signal ki poori detail milti
hai: comment kya kiya, kab kiya, kisko (seller) kiya, gig, price, rating,
complaint, repeat ka saboot, link. `watch` mode har kuch ghante khud cycle
chalata hai. Andar legal email tool bhi hai jo sirf woh email leta hai jo
business ne apni website par khud publish kiya ho. Kisi Fiverr buyer ko message,
email ya pitch nahi karta. Account use nahi karta.

## Categories — tamam, koi miss nahi (159 entries, 14 main)
Graphics & Design (20), Digital Marketing (16), Writing & Translation (14),
Video & Animation (14), Music & Audio (10), Programming & Tech (21), Data (8),
Business (14), Lifestyle (8), AI Services (9), Consulting (8), Photography (6),
Finance (5), Personal Growth (6). Har entry `categories.json` mein main
category + subcategory + search query ke sath hai. Purane slugs (seo, ai-agents,
ai-calling-agents, web-design, wordpress, shopify, logo-design, data-entry,
virtual-assistant, waghera) waisay hi chalte hain.
Poori list: `python3 finder.py categories`

## Tick system (pending / done)
Naya signal hamesha **pending** aata hai. Pending kabhi khud nahi hatta.
Tick kar do to **done** mein chala jata hai, database se delete nahi hota.
Dobara wahi signal aye to tick reset nahi hota, duplicate bhi nahi banta.
```bash
python3 finder.py pending                 # unticked, full detail, oldest first
python3 finder.py pending --category seo  # sirf ek category
python3 finder.py pending --sample        # sample signals bhi dikhao
python3 finder.py tick 3 5 9              # ID tick karo -> done
python3 finder.py tick --all-category seo # poori category tick
python3 finder.py untick 3                # wapas pending
python3 finder.py done                    # ticked list, full detail
```

## Run
```bash
# continuous mode: cycle every 6 hours, only NEW signals reported (Ctrl+C stops)
python3 finder.py watch --interval-hours 6

# one-shot cycle (cron friendly), one category
python3 finder.py watch --cycles 1 --category seo

# offline mode with exported public reviews (CSV or JSON)
python3 finder.py --input examples/sample-reviews-2026-12-28.json --all
python3 finder.py --category seo --input reviews.csv

# drop review files in data/inbox/ - watch mode imports them each cycle
# and moves them to data/processed/

# database stats and export
python3 finder.py --stats
python3 finder.py --export md        # or csv / json, --no-sample to exclude sample
python3 finder.py seed-sample        # load the 11 labelled sample signals

# embedded legal email tool (public business emails only, saved to DB)
python3 finder.py contacts --url https://somebusiness.com
python3 finder.py contacts sites.txt
```
Common flags: `--db path` (default `data/finder.db`), `--out dir`,
`--delay seconds` between live requests.

Input columns: `category, seller, gig, price, buyer, rating, date, text, gig_url`.

## Database (free, SQLite)
`data/finder.db`, created automatically. Tables:
- `signals` — category, seller, gig, price, buyer, rating, review_date,
  complaint_theme, comment_excerpt (max ~280 chars), repeat_evidence, gig_url,
  score, strength (solid/weak), first_seen, last_seen, source, is_sample,
  status (pending/done), ticked_at.
  Unique constraint dedupes: repeat runs insert only new signals and update
  `last_seen` (tick kabhi reset nahi hota). Sample rows (`is_sample=1`) never
  block or pollute real data. `--stats` pending/done/new-today/category-wise
  pending counts deta hai. `--export md` pending pehle full detail, done alag.
- `runs` — every cycle/run: started, finished, category, new_count, status
  (ok/blocked/error), note. Blocked live access is logged honestly.
- `contacts` — domain, email, source_url, date_found, page_type from the
  embedded email tool.

## Continuous mode
`watch` repeats cycles with polite delays, one category at a time, logs each
run to the DB, and reports only new signals per cycle. Fiverr's robots.txt
currently disallows its search pages, so the live check logs `blocked` and
does not bypass anything; meanwhile any review files dropped into
`data/inbox/*.json|csv` are auto-imported each cycle and moved to
`data/processed/`. For cron, use `--cycles 1`.

## Solid vs weak
- **Solid:** complaint (1-4 stars / complaint text) **and** repeat evidence
  (same buyer reviewed seller 2+ times, subscription/monthly, second/third
  order, milestones, renewals).
- **Weak:** complaint with only a hint of repeat.
- Happy repeat buyers and unhappy one-time buyers are excluded.

## Score (0-100)
Complaint severity (lower stars = higher, max 48) + repeat strength
(more evidence = higher, max 40) + recency (newer = higher, max 12).

## Cloudflare Website Intelligence

The Cloudflare app's Contacts view includes a Website Intelligence scan for an
official business website. It returns public email addresses, telephone and
WhatsApp links, social links (including LinkedIn when the business itself links
to its company/profile page), organization details, and 17 common technology
signals, each with source URLs. The scan follows the app's robots.txt and
same-site restrictions. Fiverr, LinkedIn and other marketplace/social profile
URLs are blocked as scan targets. It does not resolve a Fiverr username into a
person's private phone number or email. This is a Cloudflare-compatible,
limited OpenTechalyzer-inspired subset, not the full OpenTechalyzer CLI/MCP or
its complete technology fingerprint database. The live Worker requires
migration `cloudflare/migrations/0006_website_intelligence.sql`.

## Embedded email tool rules
`finder.py contacts` is the Public Business Contact Finder, embedded.
Only emails a business itself publicly publishes on its own website
(homepage/contact/about), each with its source URL. No guessing, no
de-obfuscation. Platform blocklist (fiverr.com, upwork.com, freelancer.com,
peopleperhour.com, guru.com, linkedin.com, facebook.com, instagram.com,
x.com, twitter.com) is refused — it can never be used on Fiverr buyers.
robots.txt respected, polite delay, stops on 403/429, `suppression.txt`
opt-out list excluded. Results save into the same DB `contacts` table.

## Compliance rules (enforced in code)
- Public data only, signed out. **Never** uses your Fiverr account, never logs in.
- **No Fiverr buyer email/contact harvesting, no messaging or pitching.**
  Pitching Fiverr buyers off-platform can get an account banned.
- Polite rate limiting, 24h cache, respects robots.txt, stops on 403/429/bot
  check. No proxies, no CAPTCHA solving, no bypassing protections.
- If live access is blocked, the bot logs it honestly and still works fully
  on imported/inbox CSV/JSON review data.
- Never invents signals. Sample data in `examples/` is the real 2026-12-28
  research (8 SEO + 3 AI solid signals), labelled sample, not live output.

## Tests
```bash
python3 -m unittest discover tests -v
```

## Deploy / GitHub Pages

GitHub Pages serves `index.html` at the repo root as a **static UI preview**
of CommentRadar. The live bot data and backend (pending/tick persistence,
6-hourly auto research, unlimited leads) run in the Muse CommentRadar app;
the static Pages copy uses its built-in sample/local data only and does not
show live leads.
