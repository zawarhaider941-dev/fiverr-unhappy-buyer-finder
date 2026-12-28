#!/usr/bin/env python3
"""Fiverr Unhappy Repeat Buyer Finder.

Research/report only. Public data, signed out. Never logs in, never harvests
emails/contacts, never messages or pitches anyone. See README.md.
"""
import argparse, csv, hashlib, json, os, re, shutil, sqlite3, sys, time
import urllib.request, urllib.error, urllib.parse, urllib.robotparser
from collections import Counter, defaultdict
from dataclasses import dataclass, field, asdict
from datetime import date, datetime

try:  # RapidFuzz (MIT) when installed; difflib fallback keeps zero-dep runs working.
    from rapidfuzz import fuzz as _rf_fuzz
except Exception:  # pragma: no cover - depends on environment
    _rf_fuzz = None
import difflib

BASE = os.path.dirname(os.path.abspath(__file__))
UA = "FiverrUnhappyBuyerFinder/1.0 (public review research; polite; contact: repo owner)"

COMPLAINT_THEMES = {
    "slow / late delivery": ["slow", "late", "delay", "weeks behind", "took forever", "waiting"],
    "poor communication / reporting": ["communication", "no reply", "not respond", "reporting", "stale report", "no update"],
    "no results / ROI unclear": ["no results", "still waiting for results", "roi", "no traffic", "no sales", "not ranking", "declining"],
    "irrelevant / low quality work": ["irrelevant", "low quality", "poor quality", "spam", "risky", "suspicious", "redone", "redo", "mistakes"],
    "unfinished / incomplete": ["unfinished", "incomplete", "not delivered", "adhoora", "less than"],
    "money lost / overcharged": ["lost", "waste of money", "overcharged", "refund"],
    "technical issues unresolved": ["technical", "bug", "broken", "not working", "unresolved"],
}
REPEAT_STRONG = ["subscription", "monthly", "second order", "third order", "2nd order", "3rd order",
                 "milestone", "renew", "ongoing", "months", "month commitment", "for a year", "years",
                 "repeat buyer", "ordered again", "again ordered", "coming months", "next month"]
REPEAT_HINT = ["again", "another", "continue", "still", "quote for"]

@dataclass
class Review:
    category: str = ""
    seller: str = ""
    gig: str = ""
    price: str = ""
    buyer: str = ""
    rating: float = 0.0
    date: str = ""
    text: str = ""
    gig_url: str = ""
    buyer_avatar_url: str = ""  # real public PFP only; empty = NO DATA / initial avatar

@dataclass
class Signal:
    category: str; seller: str; gig: str; price: str; buyer: str
    rating: float; date: str; complaint_theme: str; repeat_evidence: str
    gig_url: str; strength: str; score: float; comment_excerpt: str = ""
    buyer_avatar_url: str = ""
    def signature(self):
        raw = f"{self.category}|{self.seller}|{self.buyer}|{self.date}|{self.rating}"
        return hashlib.sha256(raw.encode()).hexdigest()[:16]

def _norm_fuzzy(text):
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9\s]", " ", (text or "").lower())).strip()

def fuzzy_ratio(a, b):
    """0-100 comment similarity. RapidFuzz token-set ratio when available,
    else difflib ratio + token overlap (same threshold semantics)."""
    na, nb = _norm_fuzzy(a), _norm_fuzzy(b)
    if not na or not nb:
        return 0.0
    if na == nb:
        return 100.0
    if _rf_fuzz is not None:
        return float(_rf_fuzz.token_set_ratio(na, nb))
    ratio = difflib.SequenceMatcher(None, na, nb).ratio() * 100
    ta, tb = set(na.split()), set(nb.split())
    token = (len(ta & tb) / max(len(ta), len(tb))) * 100 if ta and tb else 0.0
    return max(ratio, token)

FUZZY_DUP_THRESHOLD = 92.0

def is_fuzzy_duplicate(buyer, seller, comment, existing_rows):
    """True when an existing row is the same buyer+seller with a
    near-identical comment (re-scrape wording/punctuation drift)."""
    for row in existing_rows:
        if (row.get("buyer", "").lower() == (buyer or "").lower()
                and row.get("seller", "").lower().lstrip("@") == (seller or "").lower().lstrip("@")
                and fuzzy_ratio(row.get("comment_excerpt", ""), comment) >= FUZZY_DUP_THRESHOLD):
            return True
    return False

def comment_excerpt(text, limit=280):
    """Short excerpt of the public review comment, whitespace normalised."""
    t = re.sub(r"\s+", " ", (text or "")).strip()
    if len(t) <= limit:
        return t
    return t[:limit - 1].rstrip() + "…"

def complaint_theme(text, rating):
    t = (text or "").lower()
    hits = [theme for theme, words in COMPLAINT_THEMES.items() if any(w in t for w in words)]
    if hits:
        return "; ".join(hits)
    if rating and rating <= 3.5:
        return "low rating, no clear complaint text"
    return ""

def is_unhappy(r):
    if r.rating and r.rating <= 4:
        return bool(complaint_theme(r.text, r.rating)) or r.rating <= 3.5
    return bool(complaint_theme(r.text, r.rating))

def repeat_evidence(r, buyer_seller_count):
    t = (r.text or "").lower()
    strong, hint = [], []
    if buyer_seller_count >= 2:
        strong.append(f"same buyer reviewed this seller {buyer_seller_count} times")
    for w in REPEAT_STRONG:
        if w in t:
            strong.append(f"text mentions '{w}'")
    for w in REPEAT_HINT:
        if w in t:
            hint.append(f"text hints '{w}'")
    return strong, hint

def score(r, strong_count, today=None):
    today = today or date.today()
    severity = max(0.0, (5 - (r.rating or 5))) * 12          # 0..48
    repeat = min(40.0, strong_count * 14)                      # 0..40
    recency = 0.0
    try:
        d = datetime.strptime(r.date[:10], "%Y-%m-%d").date()
        age = max(0, (today - d).days)
        recency = max(0.0, 12 - age / 60.0)                    # 0..12
    except Exception:
        pass
    return round(severity + repeat + recency, 1)

def analyse(reviews, today=None):
    counts = Counter((r.seller.lower(), r.buyer.lower()) for r in reviews if r.buyer)
    signals = []
    for r in reviews:
        unhappy = is_unhappy(r)
        strong, hint = repeat_evidence(r, counts.get((r.seller.lower(), r.buyer.lower()), 1))
        if unhappy and strong:
            strength = "solid"
        elif unhappy and hint:
            strength = "weak"          # complaint + only a hint of repeat
        elif strong and r.rating and r.rating <= 4 and complaint_theme(r.text, r.rating):
            strength = "weak"
        else:
            continue                   # happy repeat, or unhappy one-time: excluded
        signals.append(Signal(
            category=r.category or "uncategorised", seller=r.seller, gig=r.gig,
            price=str(r.price), buyer=r.buyer, rating=r.rating, date=r.date,
            complaint_theme=complaint_theme(r.text, r.rating) or "mixed review",
            repeat_evidence="; ".join(strong + hint), gig_url=r.gig_url,
            strength=strength, score=score(r, len(strong), today),
            comment_excerpt=comment_excerpt(r.text),
            buyer_avatar_url=(r.buyer_avatar_url or "").strip()))
    # dedupe identical signals, keep highest score; then fuzzy-dedupe
    # same buyer+seller near-identical comments (RapidFuzz, threshold 92)
    best = {}
    for s in signals:
        k = s.signature()
        if k not in best or s.score > best[k].score:
            best[k] = s
    kept = []
    for s in sorted(best.values(), key=lambda x: -x.score):
        rows = [{"buyer": k.buyer, "seller": k.seller,
                 "comment_excerpt": k.comment_excerpt} for k in kept]
        if not is_fuzzy_duplicate(s.buyer, s.seller, s.comment_excerpt, rows):
            kept.append(s)
    return sorted(kept, key=lambda s: (s.category, -s.score))

# ---------- free database (SQLite, stdlib) ----------
DEFAULT_DB = os.path.join(BASE, "data", "finder.db")

SCHEMA = """
CREATE TABLE IF NOT EXISTS signals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    signature TEXT NOT NULL,
    category TEXT, seller TEXT, gig TEXT, price TEXT, buyer TEXT,
    rating REAL, review_date TEXT, complaint_theme TEXT,
    comment_excerpt TEXT, repeat_evidence TEXT, gig_url TEXT,
    score REAL, strength TEXT,
    first_seen TEXT, last_seen TEXT, source TEXT,
    is_sample INTEGER NOT NULL DEFAULT 0,
    buyer_avatar_url TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    ticked_at TEXT,
    UNIQUE(signature, is_sample)
);
CREATE TABLE IF NOT EXISTS runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    started TEXT, finished TEXT, category TEXT,
    new_count INTEGER DEFAULT 0, status TEXT, note TEXT
);
CREATE TABLE IF NOT EXISTS contacts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    domain TEXT, email TEXT, source_url TEXT, date_found TEXT, page_type TEXT,
    UNIQUE(domain, email)
);
"""

def connect_db(db_path=DEFAULT_DB):
    if db_path != ":memory:":
        os.makedirs(os.path.dirname(os.path.abspath(db_path)), exist_ok=True)
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    conn.executescript(SCHEMA)
    # migration for DBs created before the tick system
    cols = {r["name"] for r in conn.execute("PRAGMA table_info(signals)")}
    if "status" not in cols:
        conn.execute("ALTER TABLE signals ADD COLUMN status TEXT NOT NULL DEFAULT 'pending'")
    if "ticked_at" not in cols:
        conn.execute("ALTER TABLE signals ADD COLUMN ticked_at TEXT")
    if "buyer_avatar_url" not in cols:
        conn.execute("ALTER TABLE signals ADD COLUMN buyer_avatar_url TEXT")
    conn.commit()
    return conn

def _now():
    return datetime.now().isoformat(timespec="seconds")

def store_signals(conn, signals, source="input", is_sample=0):
    """Insert only new signals; update last_seen for known ones.
    Returns (new_signals_list, updated_count)."""
    new, updated = [], 0
    now = _now()
    existing = [dict(r) for r in conn.execute(
        "SELECT buyer, seller, comment_excerpt FROM signals WHERE is_sample=?",
        (int(is_sample),))]
    for s in signals:
        if is_fuzzy_duplicate(s.buyer, s.seller, s.comment_excerpt, existing):
            conn.execute(
                "UPDATE signals SET last_seen=?, "
                "buyer_avatar_url=CASE WHEN ?<>'' THEN ? ELSE buyer_avatar_url END "
                "WHERE lower(buyer)=lower(?) "
                "AND lower(seller)=lower(?) AND is_sample=?",
                (now, s.buyer_avatar_url, s.buyer_avatar_url,
                 s.buyer, s.seller, int(is_sample)))
            updated += 1
            continue
        cur = conn.execute(
            """INSERT OR IGNORE INTO signals
               (signature, category, seller, gig, price, buyer, rating,
                review_date, complaint_theme, comment_excerpt, repeat_evidence,
                gig_url, score, strength, first_seen, last_seen, source, is_sample,
                buyer_avatar_url)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (s.signature(), s.category, s.seller, s.gig, s.price, s.buyer,
             s.rating, s.date, s.complaint_theme, s.comment_excerpt,
             s.repeat_evidence, s.gig_url, s.score, s.strength,
             now, now, source, int(is_sample), s.buyer_avatar_url or None))
        if cur.rowcount:
            new.append(s)
            existing.append({"buyer": s.buyer, "seller": s.seller,
                             "comment_excerpt": s.comment_excerpt})
        else:
            conn.execute(
                "UPDATE signals SET last_seen=?, "
                "buyer_avatar_url=CASE WHEN ?<>'' THEN ? ELSE buyer_avatar_url END "
                "WHERE signature=? AND is_sample=?",
                (now, s.buyer_avatar_url, s.buyer_avatar_url,
                 s.signature(), int(is_sample)))
            updated += 1
    conn.commit()
    return new, updated

def log_run(conn, started, category, new_count, status, note=""):
    conn.execute(
        "INSERT INTO runs (started, finished, category, new_count, status, note)"
        " VALUES (?,?,?,?,?,?)",
        (started, _now(), category, new_count, status, note))
    conn.commit()

def save_contacts(conn, rows):
    """Save embedded email-tool rows. Returns count of new contacts."""
    added = 0
    for r in rows:
        cur = conn.execute(
            "INSERT OR IGNORE INTO contacts"
            " (domain, email, source_url, date_found, page_type) VALUES (?,?,?,?,?)",
            (r["domain"], r["email"], r["source_url"], r["date_found"], r["page_type"]))
        added += cur.rowcount
    conn.commit()
    return added

# ---------- tick system: pending until Zawar ticks ----------
def _nd(v):
    return "NO DATA" if v in (None, "") else str(v)

def list_signals(conn, status="pending", include_sample=False):
    """Signals by tick status, oldest first. Pending never auto-expires."""
    q = "SELECT * FROM signals WHERE status=?"
    if not include_sample:
        q += " AND is_sample=0"
    q += " ORDER BY first_seen ASC, id ASC"
    return [dict(r) for r in conn.execute(q, (status,))]

def format_signal_detail(r):
    """Full overall detail: comment kya, kab, kisko, sab kuch."""
    return "\n".join([
        f"[{r['id']}] {_nd(r['category'])} | score {_nd(r['score'])} | {_nd(r['strength'])}"
        f" | status {_nd(r.get('status'))}" + (" | SAMPLE" if r.get("is_sample") else ""),
        f"    Buyer (kis ne): {_nd(r['buyer'])}",
        f"    Buyer PFP: {_nd(r.get('buyer_avatar_url'))}",
        f"    Comment (kya kaha): {_nd(r['comment_excerpt'])}",
        f"    Kab (review date): {_nd(r['review_date'])}",
        f"    Kisko (seller): {_nd(r['seller'])}",
        f"    Gig: {_nd(r['gig'])} | Price: {_nd(r['price'])} | Rating: {_nd(r['rating'])}",
        f"    Complaint: {_nd(r['complaint_theme'])}",
        f"    Repeat evidence: {_nd(r['repeat_evidence'])}",
        f"    URL: {_nd(r['gig_url'])}",
        f"    First seen: {_nd(r['first_seen'])} | Last seen: {_nd(r['last_seen'])}"
        + (f" | Ticked at: {r['ticked_at']}" if r.get("ticked_at") else ""),
    ])

def tick_signals(conn, ids):
    """Mark ids done. Returns count actually ticked."""
    n = 0
    for i in ids:
        cur = conn.execute(
            "UPDATE signals SET status='done', ticked_at=? WHERE id=? AND status='pending'",
            (_now(), int(i)))
        n += cur.rowcount
    conn.commit()
    return n

def untick_signals(conn, ids):
    n = 0
    for i in ids:
        cur = conn.execute(
            "UPDATE signals SET status='pending', ticked_at=NULL WHERE id=? AND status='done'",
            (int(i),))
        n += cur.rowcount
    conn.commit()
    return n

def tick_category(conn, category, include_sample=False):
    q = "UPDATE signals SET status='done', ticked_at=? WHERE category=? AND status='pending'"
    if not include_sample:
        q += " AND is_sample=0"
    cur = conn.execute(q, (_now(), category))
    conn.commit()
    return cur.rowcount

def db_stats(conn):
    lines = []
    total = conn.execute("SELECT COUNT(*) c FROM signals").fetchone()["c"]
    sample = conn.execute(
        "SELECT COUNT(*) c FROM signals WHERE is_sample=1").fetchone()["c"]
    lines.append(f"Signals in DB: {total} (real: {total - sample}, sample: {sample})")
    for st in ("pending", "done"):
        c = conn.execute(
            "SELECT COUNT(*) c FROM signals WHERE status=? AND is_sample=0",
            (st,)).fetchone()["c"]
        lines.append(f"{st.capitalize()} (real, {'unticked' if st == 'pending' else 'ticked'}): {c}")
    today = date.today().isoformat()
    new_today = conn.execute(
        "SELECT COUNT(*) c FROM signals WHERE is_sample=0 AND substr(first_seen,1,10)=?",
        (today,)).fetchone()["c"]
    lines.append(f"New today (real): {new_today}")
    pend_cat = conn.execute(
        """SELECT category, COUNT(*) c FROM signals
           WHERE status='pending' AND is_sample=0
           GROUP BY category ORDER BY c DESC, category""").fetchall()
    if pend_cat:
        lines.append("Pending per category (real): " +
                     ", ".join(f"{r['category']}={r['c']}" for r in pend_cat))
    for row in conn.execute(
            """SELECT category, strength, is_sample, COUNT(*) c FROM signals
               GROUP BY category, strength, is_sample
               ORDER BY category, is_sample, strength"""):
        tag = "sample" if row["is_sample"] else "real"
        lines.append(f"  {row['category']}: {row['c']} {row['strength']} ({tag})")
    contacts = conn.execute("SELECT COUNT(*) c FROM contacts").fetchone()["c"]
    lines.append(f"Contacts in DB: {contacts}")
    runs = conn.execute("SELECT COUNT(*) c FROM runs").fetchone()["c"]
    last = conn.execute(
        "SELECT * FROM runs ORDER BY id DESC LIMIT 1").fetchone()
    lines.append(f"Runs logged: {runs}")
    if last:
        lines.append(f"  last run: {last['finished']} category={last['category']} "
                     f"status={last['status']} new={last['new_count']} {last['note']}")
    return "\n".join(lines)

def export_from_db(conn, fmt, out_dir, include_sample=True):
    q = "SELECT * FROM signals"
    if not include_sample:
        q += " WHERE is_sample=0"
    q += " ORDER BY category, score DESC"
    rows = [dict(r) for r in conn.execute(q)]
    os.makedirs(out_dir, exist_ok=True)
    if fmt == "json":
        path = os.path.join(out_dir, "report.json")
        json.dump(rows, open(path, "w", encoding="utf-8"), indent=2)
    elif fmt == "csv":
        path = os.path.join(out_dir, "report.csv")
        fields = list(rows[0].keys()) if rows else ["category", "seller", "buyer"]
        with open(path, "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=fields); w.writeheader(); w.writerows(rows)
    else:  # md: pending (unticked) first with full detail, done separate
        path = os.path.join(out_dir, "report.md")
        lines = ["# Fiverr Unhappy Repeat Buyers Report (from database)", "",
                 f"Generated: {date.today().isoformat()}  |  Research only, nobody contacted.", ""]
        for status, title in (("pending", "Pending (unticked, purana bhi rahega jab tak tick na karo)"),
                              ("done", "Done (ticked)")):
            group = [r for r in rows if (r.get("status") or "pending") == status]
            group.sort(key=lambda r: (r["first_seen"] or "", r["id"]))
            lines += [f"## {title}: {len(group)}", ""]
            for r in group:
                lines += ["```", format_signal_detail(r), "```", ""]
        open(path, "w", encoding="utf-8").write("\n".join(lines))
    return path, len(rows)

# ---------- input ----------
def load_input(path):
    reviews = []
    if path.endswith(".json"):
        data = json.load(open(path, encoding="utf-8"))
        rows = data if isinstance(data, list) else data.get("reviews", [])
    else:
        rows = list(csv.DictReader(open(path, encoding="utf-8-sig")))
    for row in rows:
        def g(*names):
            for n in names:
                if row.get(n) not in (None, ""):
                    return row[n]
            return ""
        try:
            rating = float(g("rating", "stars") or 0)
        except ValueError:
            rating = 0.0
        reviews.append(Review(
            category=str(g("category")), seller=str(g("seller")), gig=str(g("gig", "gig_title")),
            price=str(g("price")), buyer=str(g("buyer", "buyer_username")), rating=rating,
            date=str(g("date", "review_date")), text=str(g("text", "review_text", "complaint")),
            gig_url=str(g("gig_url", "url")),
            buyer_avatar_url=str(g("buyer_avatar_url", "avatar_url", "buyer_pfp"))))
    return reviews

# ---------- live public fetch (polite, signed out) ----------
class Blocked(Exception):
    pass

def fetch(url, cache_dir, delay=3.0):
    os.makedirs(cache_dir, exist_ok=True)
    key = hashlib.sha256(url.encode()).hexdigest()[:20]
    cache = os.path.join(cache_dir, key + ".html")
    if os.path.exists(cache) and time.time() - os.path.getmtime(cache) < 86400:
        return open(cache, encoding="utf-8", errors="ignore").read(), True
    rp = urllib.robotparser.RobotFileParser()
    try:
        rp.set_url("https://www.fiverr.com/robots.txt"); rp.read()
        if not rp.can_fetch(UA, url):
            raise Blocked(f"robots.txt disallows {url}")
    except Blocked:
        raise
    except Exception:
        pass  # robots unreadable: stay polite, single request, stop on any block
    time.sleep(delay)
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=20) as resp:
            html = resp.read().decode("utf-8", "ignore")
    except urllib.error.HTTPError as e:
        if e.code in (403, 429):
            raise Blocked(f"Fiverr returned HTTP {e.code} (blocked/rate-limited). Stopping, no bypass.")
        raise Blocked(f"Fiverr returned HTTP {e.code} for {url}")
    except Exception as e:
        raise Blocked(f"Could not fetch {url}: {e}")
    if "captcha" in html.lower() or "are you a robot" in html.lower():
        raise Blocked("Bot check detected. Stopping, no CAPTCHA solving.")
    open(cache, "w", encoding="utf-8").write(html)
    return html, False

def extract_reviews_from_html(html, category):
    """Best-effort: pull review-like objects from embedded JSON. Never invents."""
    reviews = []
    for blob in re.findall(r'\{[^{}]*"rating"\s*:\s*[0-9.]+[^{}]*\}', html):
        try:
            obj = json.loads(blob)
        except Exception:
            continue
        text = obj.get("comment") or obj.get("text") or obj.get("review") or ""
        buyer = obj.get("username") or obj.get("buyer") or ""
        if not text or not buyer:
            continue
        reviews.append(Review(category=category, seller=obj.get("seller", ""),
                              buyer=buyer, rating=float(obj.get("rating", 0)),
                              date=str(obj.get("createdAt", obj.get("date", "")))[:10],
                              text=text, gig_url=obj.get("url", "")))
    return reviews

def live_reviews(categories, max_sellers=5, delay=3.0):
    reviews, notes = [], []
    for slug, cfg in categories.items():
        q = urllib.parse.quote(cfg["query"])
        url = f"https://www.fiverr.com/search/gigs?query={q}"
        html, cached = fetch(url, os.path.join(BASE, ".cache"), delay)
        found = extract_reviews_from_html(html, slug)
        notes.append(f"{slug}: fetched search page ({'cache' if cached else 'live'}), "
                     f"{len(found)} public reviews extractable from page data")
        reviews.extend(found)
    return reviews, notes

# ---------- output ----------
def write_outputs(signals, out_dir, notes):
    os.makedirs(out_dir, exist_ok=True)
    by_cat = defaultdict(list)
    for s in signals:
        by_cat[s.category].append(s)
    lines = ["# Fiverr Unhappy Repeat Buyers Report", "",
             f"Generated: {date.today().isoformat()}  |  Research only, nobody contacted.", ""]
    for n in notes:
        lines.append(f"- {n}")
    if notes:
        lines.append("")
    for cat in sorted(by_cat):
        rows = by_cat[cat]
        solid = [s for s in rows if s.strength == "solid"]
        weak = [s for s in rows if s.strength == "weak"]
        lines += [f"## {cat}: {len(solid)} solid, {len(weak)} weak", ""]
        for label, group in (("Solid", solid), ("Weak", weak)):
            if not group:
                continue
            lines += [f"### {label}", "",
                      "| Score | Seller | Gig | Price | Buyer | Rating | Date | Complaint | Comment excerpt | Repeat evidence | URL |",
                      "|---:|---|---|---|---|---:|---|---|---|---|---|"]
            for s in group:
                excerpt = (s.comment_excerpt or "").replace("|", "/")
                lines.append(f"| {s.score} | {s.seller} | {s.gig} | {s.price} | {s.buyer} | "
                             f"{s.rating} | {s.date} | {s.complaint_theme} | {excerpt} | "
                             f"{s.repeat_evidence} | {s.gig_url} |")
            lines.append("")
    md = os.path.join(out_dir, "report.md")
    open(md, "w", encoding="utf-8").write("\n".join(lines))
    csv_path = os.path.join(out_dir, "report.csv")
    with open(csv_path, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=list(asdict(signals[0]).keys()) if signals else
                           ["category", "seller", "gig", "price", "buyer", "rating", "date",
                            "complaint_theme", "repeat_evidence", "gig_url", "strength", "score",
                            "comment_excerpt"])
        w.writeheader()
        for s in signals:
            w.writerow(asdict(s))
    json_path = os.path.join(out_dir, "report.json")
    json.dump([asdict(s) for s in signals], open(json_path, "w", encoding="utf-8"), indent=2)
    return md, csv_path, json_path


# ---------- continuous mode / inbox ----------
def load_categories(only=None):
    categories = json.load(open(os.path.join(BASE, "categories.json"), encoding="utf-8"))
    if only:
        if only not in categories:
            raise SystemExit(f"Unknown category '{only}'. Known: {', '.join(categories)}")
        return {only: categories[only]}
    return categories

def import_inbox(conn, inbox_dir):
    """Import data/inbox/*.json|csv review files, move each to processed/.
    Returns (new_signals, files_imported)."""
    processed = os.path.join(os.path.dirname(os.path.abspath(inbox_dir)), "processed")
    os.makedirs(inbox_dir, exist_ok=True)
    os.makedirs(processed, exist_ok=True)
    all_new, files = [], 0
    for name in sorted(os.listdir(inbox_dir)):
        if not name.lower().endswith((".json", ".csv")):
            continue
        path = os.path.join(inbox_dir, name)
        started = _now()
        try:
            reviews = load_input(path)
            signals = analyse(reviews)
            is_sample = 1 if "sample" in name.lower() else 0
            new, updated = store_signals(conn, signals, source=f"inbox:{name}",
                                         is_sample=is_sample)
            log_run(conn, started, "inbox", len(new), "ok",
                    f"{name}: {len(reviews)} reviews, {len(signals)} signals, "
                    f"{len(new)} new, {updated} already known")
            all_new.extend(new)
            files += 1
        except Exception as e:
            log_run(conn, started, "inbox", 0, "error", f"{name}: {e}")
            print(f"  inbox import failed for {name}: {e} (file left in inbox)")
            continue
        shutil.move(path, os.path.join(processed, name))
    return all_new, files

def watch_cycle(conn, categories, inbox_dir, delay=3.0, live=True, out_dir=None):
    """One continuous-mode cycle: inbox import, then live check per category
    (one at a time, polite). Blocked live access is logged honestly.
    Returns list of NEW signals found this cycle."""
    new_all, files = import_inbox(conn, inbox_dir)
    if files:
        print(f"  inbox: {files} file(s) imported, {len(new_all)} new signal(s)")
    if live:
        for slug, cfg in categories.items():
            started = _now()
            try:
                reviews, notes = live_reviews({slug: cfg}, delay=delay)
            except Blocked as e:
                log_run(conn, started, slug, 0, "blocked", str(e))
                print(f"  {slug}: live blocked ({e})")
                continue
            signals = analyse(reviews)
            new, updated = store_signals(conn, signals, source="live")
            log_run(conn, started, slug, len(new), "ok",
                    f"{len(reviews)} reviews, {len(new)} new, {updated} known")
            print(f"  {slug}: {len(reviews)} reviews, {len(new)} new signal(s)")
            new_all.extend(new)
    if new_all and out_dir:
        write_outputs(new_all, out_dir,
                      [f"New signals this cycle: {len(new_all)}"])
    return new_all

def cmd_watch(argv):
    p = argparse.ArgumentParser(prog="finder.py watch",
        description="Continuous mode: repeat cycles, only NEW signals reported.")
    p.add_argument("--interval-hours", type=float, default=6.0)
    p.add_argument("--cycles", type=int, default=0,
                   help="0 = run forever (Ctrl+C stops cleanly); N = N cycles (cron/tests)")
    p.add_argument("--category", help="one category slug (default: all, one at a time)")
    p.add_argument("--db", default=DEFAULT_DB)
    p.add_argument("--inbox", default=os.path.join(BASE, "data", "inbox"))
    p.add_argument("--out", default=os.path.join(BASE, "output"))
    p.add_argument("--delay", type=float, default=3.0)
    p.add_argument("--no-live", action="store_true",
                   help="inbox import only, skip live Fiverr check")
    a = p.parse_args(argv)
    conn = connect_db(a.db)
    categories = load_categories(a.category)
    cycle = 0
    print(f"Watch mode: every {a.interval_hours}h, {len(categories)} categor"
          f"{'y' if len(categories) == 1 else 'ies'}, DB {a.db}. Ctrl+C to stop.")
    try:
        while True:
            cycle += 1
            print(f"[cycle {cycle} {_now()}]")
            new = watch_cycle(conn, categories, a.inbox, delay=a.delay,
                              live=not a.no_live, out_dir=a.out)
            solid = sum(1 for s in new if s.strength == "solid")
            print(f"  cycle {cycle} done: {len(new)} new ({solid} solid, "
                  f"{len(new) - solid} weak)")
            if a.cycles and cycle >= a.cycles:
                break
            time.sleep(a.interval_hours * 3600)
    except KeyboardInterrupt:
        print("\nWatch stopped cleanly. Data is saved in the database.")
    return 0

# ---------- embedded legal email tool ----------
def cmd_contacts(argv, scanner=None):
    """Embedded Public Business Contact Finder. Only emails a business
    publicly publishes on its own website. Platform blocklist (incl.
    fiverr.com), robots, suppression and source-URL rules all stay.
    Never usable on Fiverr buyers."""
    import contact_finder as cf
    p = argparse.ArgumentParser(prog="finder.py contacts",
        description="Find publicly published business emails, save to DB contacts table.")
    p.add_argument("input_file", nargs="?",
                   help="text file, one business website URL per line")
    p.add_argument("--url", action="append", default=[], help="business website URL (repeatable)")
    p.add_argument("--db", default=DEFAULT_DB)
    p.add_argument("--suppression", default=os.path.join(BASE, "suppression.txt"))
    p.add_argument("--delay", type=float, default=2.0)
    p.add_argument("--timeout", type=float, default=10.0)
    p.add_argument("--max-pages", type=int, default=cf.MAX_PAGES_PER_SITE)
    a = p.parse_args(argv)
    sites = list(a.url)
    if a.input_file:
        for line in open(a.input_file, encoding="utf-8", errors="ignore"):
            line = line.split("#", 1)[0].strip()
            if line:
                sites.append(line)
    if not sites:
        p.error("give a sites file or at least one --url")
    sup_emails, sup_domains = cf.load_suppression(a.suppression)
    robots = cf.RobotsCache(a.timeout)
    scan = scanner or cf.scan_site
    rows, seen = [], set()
    for site in sites:
        print(f"Scanning {site} ...")
        for row in scan(site, robots, sup_emails, sup_domains,
                        a.delay, a.timeout, a.max_pages):
            key = (row["domain"], row["email"])
            if key not in seen:
                seen.add(key); rows.append(row)
    conn = connect_db(a.db)
    added = save_contacts(conn, rows)
    print(f"Done. {len(rows)} publicly published email(s) found, "
          f"{added} new saved to contacts table ({a.db}).")
    for r in rows:
        print(f"  {r['email']}  <-  {r['source_url']}")
    return 0

def cmd_pending(argv, status="pending"):
    p = argparse.ArgumentParser(prog=f"finder.py {status}",
        description="Full detail list, oldest first. Pending stays until ticked.")
    p.add_argument("--db", default=DEFAULT_DB)
    p.add_argument("--sample", action="store_true", help="include sample signals")
    p.add_argument("--category", help="only this category slug")
    a = p.parse_args(argv)
    conn = connect_db(a.db)
    rows = list_signals(conn, status=status, include_sample=a.sample)
    if a.category:
        rows = [r for r in rows if r["category"] == a.category]
    print(f"{status.capitalize()}: {len(rows)} signal(s)"
          f"{'' if a.sample else ' (real only, --sample for sample)'}")
    for r in rows:
        print(format_signal_detail(r))
        print()
    if status == "pending" and rows:
        print("Tick karne ke liye: python3 finder.py tick <id> [id ...]")
    return 0

def cmd_tick(argv):
    p = argparse.ArgumentParser(prog="finder.py tick")
    p.add_argument("ids", nargs="*", type=int, help="signal IDs from pending list")
    p.add_argument("--all-category", help="tick every pending signal in this category")
    p.add_argument("--sample", action="store_true",
                   help="with --all-category, also tick sample signals")
    p.add_argument("--db", default=DEFAULT_DB)
    a = p.parse_args(argv)
    if not a.ids and not a.all_category:
        p.error("give signal IDs or --all-category <slug>")
    conn = connect_db(a.db)
    n = tick_signals(conn, a.ids) if a.ids else 0
    if a.all_category:
        n += tick_category(conn, a.all_category, include_sample=a.sample)
    left = len(list_signals(conn, "pending"))
    print(f"Ticked {n} signal(s) -> done. Pending (real) baaki: {left}")
    return 0

def cmd_untick(argv):
    p = argparse.ArgumentParser(prog="finder.py untick")
    p.add_argument("ids", nargs="+", type=int)
    p.add_argument("--db", default=DEFAULT_DB)
    a = p.parse_args(argv)
    conn = connect_db(a.db)
    n = untick_signals(conn, a.ids)
    print(f"Unticked {n} signal(s) -> pending again.")
    return 0

def cmd_categories(argv):
    cats = load_categories()
    by_main = defaultdict(list)
    for slug, cfg in cats.items():
        by_main[cfg.get("main_category", "NO DATA")].append(slug)
    print(f"Total category entries: {len(cats)} | main categories: {len(by_main)}")
    for main in sorted(by_main):
        print(f"\n{main} ({len(by_main[main])}):")
        print("  " + ", ".join(sorted(by_main[main])))
    return 0

def cmd_seed_sample(argv):
    p = argparse.ArgumentParser(prog="finder.py seed-sample")
    p.add_argument("--db", default=DEFAULT_DB)
    a = p.parse_args(argv)
    path = os.path.join(BASE, "examples", "sample-reviews-2026-12-28.json")
    signals = analyse(load_input(path))
    conn = connect_db(a.db)
    new, updated = store_signals(conn, signals, source="sample-2026-12-28", is_sample=1)
    print(f"Seeded sample signals: {len(new)} new, {updated} already in DB "
          f"(is_sample=1, kept separate from real data).")
    print(db_stats(conn))
    return 0

# ---------- main ----------
def main(argv=None):
    argv = list(sys.argv[1:] if argv is None else argv)
    if argv and argv[0] == "watch":
        return cmd_watch(argv[1:])
    if argv and argv[0] == "contacts":
        return cmd_contacts(argv[1:])
    if argv and argv[0] == "seed-sample":
        return cmd_seed_sample(argv[1:])
    if argv and argv[0] == "pending":
        return cmd_pending(argv[1:], "pending")
    if argv and argv[0] == "done":
        return cmd_pending(argv[1:], "done")
    if argv and argv[0] == "tick":
        return cmd_tick(argv[1:])
    if argv and argv[0] == "untick":
        return cmd_untick(argv[1:])
    if argv and argv[0] == "categories":
        return cmd_categories(argv[1:])

    p = argparse.ArgumentParser(description="Find unhappy-but-still-buying Fiverr customers from public reviews.")
    p.add_argument("--category", help="one category slug from categories.json (default: all)")
    p.add_argument("--input", help="offline CSV/JSON file of exported public reviews")
    p.add_argument("--out", default=os.path.join(BASE, "output"))
    p.add_argument("--db", default=DEFAULT_DB, help="SQLite database path")
    p.add_argument("--export", choices=["md", "csv", "json"],
                   help="export signals from the database and exit")
    p.add_argument("--no-sample", action="store_true",
                   help="with --export, exclude sample signals")
    p.add_argument("--stats", action="store_true", help="show DB counts and exit")
    p.add_argument("--sample", action="store_true",
                   help="mark imported signals as sample data")
    p.add_argument("--all", action="store_true",
                   help="report all signals from this input, not only new ones")
    p.add_argument("--delay", type=float, default=3.0, help="seconds between live requests")
    a = p.parse_args(argv)

    conn = connect_db(a.db)
    if a.stats:
        print(db_stats(conn)); return 0
    if a.export:
        path, count = export_from_db(conn, a.export, a.out,
                                     include_sample=not a.no_sample)
        print(f"Exported {count} signal(s) from DB to {path}")
        return 0

    categories = load_categories(a.category)
    notes, started = [], _now()
    if a.input:
        reviews = load_input(a.input)
        if a.category:
            reviews = [r for r in reviews if r.category == a.category]
        notes.append(f"Offline input mode: {len(reviews)} reviews from {a.input}")
        source = f"input:{os.path.basename(a.input)}"
        is_sample = 1 if (a.sample or "sample" in os.path.basename(a.input).lower()) else 0
    else:
        try:
            reviews, notes = live_reviews(categories, delay=a.delay)
        except Blocked as e:
            log_run(conn, started, a.category or "all", 0, "blocked", str(e))
            print(f"LIVE ACCESS BLOCKED: {e}")
            print("Bot did not bypass anything. Use --input with exported public "
                  "review data, or drop files in data/inbox and run watch mode.")
            return 3
        source, is_sample = "live", 0

    signals = analyse(reviews)
    new, updated = store_signals(conn, signals, source=source, is_sample=is_sample)
    log_run(conn, started, a.category or "all", len(new), "ok",
            f"{len(reviews)} reviews, {len(signals)} signals, {updated} already known")
    notes.append(f"Reviews analysed: {len(reviews)} | signals: {len(signals)} | "
                 f"new: {len(new)} | already in DB: {updated}")
    paths = write_outputs(signals if a.all else new, a.out, notes)
    solid = sum(1 for s in new if s.strength == "solid")
    print(f"Done. {len(reviews)} reviews, {len(signals)} signals ({solid} new solid, "
          f"{len(new) - solid} new weak, {updated} already known). "
          f"Saved to DB {a.db}. Reports: {', '.join(paths)}")
    return 0

if __name__ == "__main__":
    sys.exit(main())
