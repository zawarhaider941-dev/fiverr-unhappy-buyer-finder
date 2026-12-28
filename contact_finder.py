#!/usr/bin/env python3
"""
Public Business Contact Finder

Finds ONLY email addresses that a business itself publicly publishes on its
own website (homepage / contact / about pages), for legitimate outreach.

Hard rules enforced here:
- No email guessing. Only emails literally present in fetched page HTML/text
  or mailto: links are reported.
- Marketplace / social platform domains are blocklisted and never crawled.
- robots.txt is respected. Polite delay between requests. Identifiable
  user agent. No login. Stops on 403/429 (no bot-check bypassing).
- Every result carries the source URL where the email was found.
- A suppression (opt-out) list excludes emails/domains from output.
- Junk addresses (noreply, placeholders, example.com, image filenames,
  sentry/wixpress trackers) are filtered out.

Python standard library only. No API keys, no paid services.
"""

import argparse
import csv
import html as html_lib
import json
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path
from urllib.robotparser import RobotFileParser

USER_AGENT = (
    "PublicContactFinder/1.0 (+https://zawar.me; "
    "reads only publicly published business contact pages; respects robots.txt)"
)

# Never crawl these. Marketplace buyers/sellers must stay on their platform;
# harvesting their contact details risks account bans and breaks platform rules.
BLOCKED_DOMAINS = {
    "fiverr.com",
    "upwork.com",
    "freelancer.com",
    "peopleperhour.com",
    "guru.com",
    "linkedin.com",
    "facebook.com",
    "instagram.com",
    "x.com",
    "twitter.com",
}

CANDIDATE_PATHS = ["/", "/contact", "/contact-us", "/about", "/about-us"]
MAX_PAGES_PER_SITE = 5
MAX_BYTES = 2_000_000

EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")

JUNK_LOCAL_PARTS = {
    "noreply", "no-reply", "no_reply", "donotreply", "do-not-reply",
    "mailer-daemon", "postmaster", "abuse", "webmaster",
}
JUNK_DOMAINS = {
    "example.com", "example.org", "example.net", "domain.com",
    "yourdomain.com", "yoursite.com", "mysite.com", "sentry.io",
    "wixpress.com", "test.com", "email.com",
}
JUNK_DOMAIN_SUBSTRINGS = ("sentry", "wixpress", "placeholder", "example")
JUNK_LOCAL_SUBSTRINGS = ("placeholder", "yourname", "youremail", "your-email")
IMAGE_EXTENSIONS = {"png", "jpg", "jpeg", "gif", "svg", "webp", "ico", "bmp"}


# --------------------------------------------------------------------------
# Pure helpers (unit-tested offline)
# --------------------------------------------------------------------------

def host_of(url: str) -> str:
    host = urllib.parse.urlparse(url).hostname or ""
    return host.lower().removeprefix("www.")


def is_blocked_host(host: str) -> bool:
    host = host.lower().removeprefix("www.")
    return any(host == d or host.endswith("." + d) for d in BLOCKED_DOMAINS)


def is_junk_email(email: str) -> bool:
    email = email.lower().strip().strip(".,;:()[]<>\"'")
    if "@" not in email:
        return True
    local, _, domain = email.partition("@")
    if not local or not domain or "." not in domain:
        return True
    tld = domain.rsplit(".", 1)[-1]
    if tld in IMAGE_EXTENSIONS:  # e.g. logo@2x.png
        return True
    if local in JUNK_LOCAL_PARTS:
        return True
    if domain in JUNK_DOMAINS:
        return True
    if any(s in domain for s in JUNK_DOMAIN_SUBSTRINGS):
        return True
    if any(s in local for s in JUNK_LOCAL_SUBSTRINGS):
        return True
    if is_blocked_host(domain):
        return True
    return False


def extract_emails(page_html: str) -> list:
    """Emails literally present in the page (text or mailto:), junk removed.

    No pattern guessing, no de-obfuscation: if the business did not print
    the address plainly, we do not report it.
    """
    text = html_lib.unescape(page_html or "")
    found = []
    seen = set()
    for match in EMAIL_RE.findall(text):
        email = match.lower().strip().strip(".,;:()[]<>\"'")
        if email in seen or is_junk_email(email):
            continue
        seen.add(email)
        found.append(email)
    return found


def page_type_for(url: str) -> str:
    path = urllib.parse.urlparse(url).path.rstrip("/").lower()
    if path in ("", "/"):
        return "homepage"
    if "contact" in path:
        return "contact"
    if "about" in path:
        return "about"
    return "other"


def candidate_urls(site_url: str, max_pages: int = MAX_PAGES_PER_SITE) -> list:
    """Homepage + contact/about variants for one business site."""
    if "://" not in site_url:
        site_url = "https://" + site_url
    parsed = urllib.parse.urlparse(site_url)
    base = f"{parsed.scheme}://{parsed.netloc}"
    urls = []
    # If the user gave a specific page, check it first.
    if parsed.path.rstrip("/") not in ("", "/"):
        urls.append(base + parsed.path)
    for path in CANDIDATE_PATHS:
        u = base + path
        if u not in urls:
            urls.append(u)
    return urls[:max_pages]


def load_suppression(path) -> tuple:
    """Return (suppressed_emails, suppressed_domains) from a text file.

    One entry per line: a full email or a bare domain. '#' starts a comment.
    """
    emails, domains = set(), set()
    p = Path(path) if path else None
    if not p or not p.exists():
        return emails, domains
    for line in p.read_text(encoding="utf-8", errors="ignore").splitlines():
        entry = line.split("#", 1)[0].strip().lower()
        if not entry:
            continue
        if "@" in entry:
            emails.add(entry)
        else:
            domains.add(entry.removeprefix("www."))
    return emails, domains


def is_suppressed(email: str, site_host: str, sup_emails: set, sup_domains: set) -> bool:
    email_domain = email.partition("@")[2]
    return (
        email in sup_emails
        or email_domain in sup_domains
        or site_host in sup_domains
    )


def rows_from_pages(site_url: str, pages: list, sup_emails: set,
                    sup_domains: set, found_date: str = None) -> list:
    """Build deduped result rows from [(page_url, page_html), ...]. Pure."""
    site_host = host_of(site_url if "://" in site_url else "https://" + site_url)
    rows, seen = [], set()
    for page_url, page_html in pages:
        for email in extract_emails(page_html):
            if email in seen:
                continue
            if is_suppressed(email, site_host, sup_emails, sup_domains):
                continue
            seen.add(email)
            rows.append({
                "domain": site_host,
                "email": email,
                "source_url": page_url,
                "date_found": found_date or date.today().isoformat(),
                "page_type": page_type_for(page_url),
            })
    return rows


# --------------------------------------------------------------------------
# Fetching (polite, robots-aware)
# --------------------------------------------------------------------------

class BlockedBySite(Exception):
    """Site returned 403/429 or a bot check. We stop; we never bypass."""


def fetch(url: str, timeout: float) -> tuple:
    """Return (final_url, html_text). Raises BlockedBySite on 403/429."""
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            final_url = resp.geturl()
            ctype = resp.headers.get_content_type()
            if ctype not in ("text/html", "text/plain", "application/xhtml+xml"):
                return final_url, ""
            raw = resp.read(MAX_BYTES)
            charset = resp.headers.get_content_charset() or "utf-8"
            return final_url, raw.decode(charset, errors="ignore")
    except urllib.error.HTTPError as e:
        if e.code in (403, 429):
            raise BlockedBySite(f"HTTP {e.code} at {url}") from e
        raise


class RobotsCache:
    """robots.txt per host. Missing file (404) = allowed. Any other
    failure = treat as disallowed (conservative)."""

    def __init__(self, timeout: float):
        self.timeout = timeout
        self.cache = {}

    def allowed(self, url: str) -> bool:
        parsed = urllib.parse.urlparse(url)
        origin = f"{parsed.scheme}://{parsed.netloc}"
        if origin not in self.cache:
            self.cache[origin] = self._load(origin)
        parser = self.cache[origin]
        if parser is None:  # no robots.txt -> allowed
            return True
        if parser is False:  # could not verify -> do not crawl
            return False
        return parser.can_fetch(USER_AGENT, url)

    def _load(self, origin: str):
        robots_url = origin + "/robots.txt"
        req = urllib.request.Request(robots_url, headers={"User-Agent": USER_AGENT})
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                text = resp.read(512_000).decode("utf-8", errors="ignore")
            parser = RobotFileParser()
            parser.parse(text.splitlines())
            return parser
        except urllib.error.HTTPError as e:
            return None if e.code in (404, 410) else False
        except Exception:
            return False


def scan_site(site_url: str, robots: RobotsCache, sup_emails: set,
              sup_domains: set, delay: float, timeout: float,
              max_pages: int, log=print) -> list:
    if "://" not in site_url:
        site_url = "https://" + site_url
    host = host_of(site_url)
    if is_blocked_host(host):
        log(f"REFUSED (blocklisted platform): {site_url}")
        return []
    pages = []
    for url in candidate_urls(site_url, max_pages):
        if not robots.allowed(url):
            log(f"  robots.txt disallows: {url}")
            continue
        try:
            final_url, page_html = fetch(url, timeout)
        except BlockedBySite as e:
            log(f"  STOP, site blocked us ({e}). Not bypassing.")
            break
        except Exception as e:
            log(f"  skip {url} ({type(e).__name__}: {e})")
            continue
        finally:
            if delay > 0:
                time.sleep(delay)
        if is_blocked_host(host_of(final_url)):
            log(f"  redirect to blocklisted platform, discarded: {final_url}")
            continue
        if page_html:
            pages.append((final_url, page_html))
    return rows_from_pages(site_url, pages, sup_emails, sup_domains)


# --------------------------------------------------------------------------
# CLI
# --------------------------------------------------------------------------

def main(argv=None) -> int:
    ap = argparse.ArgumentParser(
        description="Find emails a business publicly publishes on its own website.")
    ap.add_argument("input_file", nargs="?",
                    help="Text file with one business website URL per line")
    ap.add_argument("--url", action="append", default=[],
                    help="A business website URL (repeatable)")
    ap.add_argument("--out-prefix", default="results",
                    help="Output prefix; writes <prefix>.csv and <prefix>.json")
    ap.add_argument("--suppression", default=str(Path(__file__).with_name("suppression.txt")),
                    help="Opt-out list file (emails/domains to exclude)")
    ap.add_argument("--delay", type=float, default=2.0,
                    help="Seconds between requests (default 2, be polite)")
    ap.add_argument("--timeout", type=float, default=10.0)
    ap.add_argument("--max-pages", type=int, default=MAX_PAGES_PER_SITE)
    args = ap.parse_args(argv)

    sites = list(args.url)
    if args.input_file:
        for line in Path(args.input_file).read_text(
                encoding="utf-8", errors="ignore").splitlines():
            line = line.split("#", 1)[0].strip()
            if line:
                sites.append(line)
    if not sites:
        ap.error("give an input file of website URLs or at least one --url")

    sup_emails, sup_domains = load_suppression(args.suppression)
    if sup_emails or sup_domains:
        print(f"Suppression list loaded: {len(sup_emails)} emails, "
              f"{len(sup_domains)} domains excluded.")

    robots = RobotsCache(args.timeout)
    all_rows, seen = [], set()
    for site in sites:
        print(f"Scanning {site} ...")
        for row in scan_site(site, robots, sup_emails, sup_domains,
                             args.delay, args.timeout, args.max_pages):
            key = (row["domain"], row["email"])
            if key not in seen:
                seen.add(key)
                all_rows.append(row)

    csv_path = Path(args.out_prefix + ".csv")
    json_path = Path(args.out_prefix + ".json")
    with csv_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(
            f, fieldnames=["domain", "email", "source_url", "date_found", "page_type"])
        writer.writeheader()
        writer.writerows(all_rows)
    json_path.write_text(json.dumps(all_rows, indent=2), encoding="utf-8")

    print(f"\nDone. {len(all_rows)} publicly published email(s) from "
          f"{len(sites)} site(s).")
    for row in all_rows:
        print(f"  {row['email']}  <-  {row['source_url']}")
    print(f"Wrote {csv_path} and {json_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
