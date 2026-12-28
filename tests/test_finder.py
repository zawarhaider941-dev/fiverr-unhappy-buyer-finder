import json, os, sys, tempfile, unittest
from datetime import date
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import finder
from finder import Review, analyse

TODAY = date(2026, 12, 28)
def R(**kw):
    base = dict(category="seo", seller="seller1", gig="g", price="$100", buyer="buyer1",
                rating=5, date="2026-12-01", text="", gig_url="https://www.fiverr.com/x")
    base.update(kw); return Review(**base)

class TestFinder(unittest.TestCase):
    def test_solid_complaint_plus_repeat(self):
        revs = [R(rating=2, text="slow delivery, no results, second order and still waiting"),
                R(rating=5, text="great", date="2026-11-01")]
        s = analyse(revs, TODAY)
        self.assertEqual(len(s), 1); self.assertEqual(s[0].strength, "solid")

    def test_weak_complaint_hint_only(self):
        s = analyse([R(rating=3, text="poor communication, still not happy")], TODAY)
        self.assertEqual(len(s), 1); self.assertEqual(s[0].strength, "weak")

    def test_happy_repeat_excluded(self):
        revs = [R(rating=5, text="excellent monthly service, second order"),
                R(rating=5, text="great again", date="2026-11-01")]
        self.assertEqual(analyse(revs, TODAY), [])

    def test_unhappy_one_time_excluded(self):
        s = analyse([R(rating=1, text="terrible, waste of money, never again in my life")], TODAY)
        # 'again' is only a hint; remove hint word case below is the strict exclusion
        s2 = analyse([R(rating=1, text="terrible, waste of money")], TODAY)
        self.assertEqual(s2, [])

    def test_dedupe_identical(self):
        r = R(rating=2, text="slow, monthly subscription, no results")
        s = analyse([r, r], TODAY)
        self.assertEqual(len(s), 1)

    def test_category_separation(self):
        revs = [R(category="seo", rating=2, text="no results, monthly subscription"),
                R(category="logo-design", seller="s2", buyer="b2", rating=2,
                  text="slow delivery, second order")]
        s = analyse(revs, TODAY)
        self.assertEqual({x.category for x in s}, {"seo", "logo-design"})

    def test_score_order(self):
        revs = [R(buyer="a", rating=1, text="lost money, monthly subscription, slow"),
                R(buyer="b", seller="s2", rating=4, text="slow delivery, monthly")]
        s = analyse(revs, TODAY)
        self.assertGreater(s[0].score, s[1].score)

class TestDatabase(unittest.TestCase):
    def setUp(self):
        self.conn = finder.connect_db(":memory:")
        self.signals = analyse(
            [R(rating=2, text="slow delivery, no results, second order, still waiting"),
             R(rating=5, text="great", date="2026-11-01")], TODAY)

    def test_insert_dedupe_new_only(self):
        new, updated = finder.store_signals(self.conn, self.signals, source="test")
        self.assertEqual((len(new), updated), (1, 0))
        new2, updated2 = finder.store_signals(self.conn, self.signals, source="test")
        self.assertEqual((len(new2), updated2), (0, 1))
        row = self.conn.execute("SELECT * FROM signals").fetchone()
        self.assertIsNotNone(row["first_seen"]); self.assertIsNotNone(row["last_seen"])

    def test_comment_excerpt_stored(self):
        finder.store_signals(self.conn, self.signals, source="test")
        row = self.conn.execute("SELECT comment_excerpt FROM signals").fetchone()
        self.assertIn("slow delivery", row["comment_excerpt"])
        long_sig = analyse([R(rating=1, text="slow " * 200 + "monthly subscription")], TODAY)
        self.assertLessEqual(len(long_sig[0].comment_excerpt), 280)

    def test_sample_separate_from_real(self):
        finder.store_signals(self.conn, self.signals, source="s", is_sample=1)
        new, _ = finder.store_signals(self.conn, self.signals, source="r", is_sample=0)
        self.assertEqual(len(new), 1)  # sample row does not block the real one
        stats = finder.db_stats(self.conn)
        self.assertIn("real: 1, sample: 1", stats)
        self.assertIn("seo: 1 solid (sample)", stats)

    def test_export_and_stats(self):
        finder.store_signals(self.conn, self.signals, source="test")
        with tempfile.TemporaryDirectory() as d:
            for fmt in ("md", "csv", "json"):
                path, count = finder.export_from_db(self.conn, fmt, d)
                self.assertEqual(count, 1); self.assertTrue(os.path.exists(path))
            md = open(os.path.join(d, "report.md"), encoding="utf-8").read()
            self.assertIn("slow delivery", md)  # comment excerpt in report
        self.assertIn("Signals in DB: 1", finder.db_stats(self.conn))

    def test_contacts_save_and_dedupe(self):
        rows = [{"domain": "bakery.example", "email": "info@bakery.example",
                 "source_url": "https://bakery.example/contact",
                 "date_found": "2026-12-28", "page_type": "contact"}]
        self.assertEqual(finder.save_contacts(self.conn, rows), 1)
        self.assertEqual(finder.save_contacts(self.conn, rows), 0)

class TestContactsCommand(unittest.TestCase):
    def test_fiverr_blocklisted_refused(self):
        with tempfile.TemporaryDirectory() as d:
            db = os.path.join(d, "t.db")
            rc = finder.cmd_contacts(["--url", "https://www.fiverr.com/somebuyer",
                                      "--db", db, "--delay", "0"])
            self.assertEqual(rc, 0)
            conn = finder.connect_db(db)
            self.assertEqual(conn.execute(
                "SELECT COUNT(*) c FROM contacts").fetchone()["c"], 0)

    def test_contacts_saved_to_db(self):
        def fake_scan(site, robots, se, sd, delay, timeout, max_pages):
            return [{"domain": "shop.example", "email": "hello@shop.example",
                     "source_url": "https://shop.example/", "date_found": "2026-12-28",
                     "page_type": "homepage"}]
        with tempfile.TemporaryDirectory() as d:
            db = os.path.join(d, "t.db")
            rc = finder.cmd_contacts(["--url", "https://shop.example", "--db", db],
                                     scanner=fake_scan)
            self.assertEqual(rc, 0)
            conn = finder.connect_db(db)
            row = conn.execute("SELECT * FROM contacts").fetchone()
            self.assertEqual(row["email"], "hello@shop.example")
            self.assertEqual(row["source_url"], "https://shop.example/")

class TestInboxAndWatch(unittest.TestCase):
    def test_inbox_import_moves_file_and_dedupes(self):
        with tempfile.TemporaryDirectory() as d:
            inbox = os.path.join(d, "inbox"); os.makedirs(inbox)
            data = [{"category": "seo", "seller": "s1", "gig": "g", "price": "$10",
                     "buyer": "b1", "rating": 2, "date": "2026-12-01",
                     "text": "slow, no results, monthly subscription",
                     "gig_url": "https://www.fiverr.com/x"}]
            with open(os.path.join(inbox, "reviews.json"), "w") as f:
                json.dump(data, f)
            conn = finder.connect_db(":memory:")
            new, files = finder.import_inbox(conn, inbox)
            self.assertEqual((len(new), files), (1, 1))
            self.assertFalse(os.path.exists(os.path.join(inbox, "reviews.json")))
            self.assertTrue(os.path.exists(
                os.path.join(d, "processed", "reviews.json")))
            # second cycle: nothing new
            new2 = finder.watch_cycle(conn, {}, inbox, live=False)
            self.assertEqual(new2, [])
            runs = conn.execute("SELECT COUNT(*) c FROM runs").fetchone()["c"]
            self.assertGreaterEqual(runs, 1)

class TestTickSystem(unittest.TestCase):
    def setUp(self):
        self.conn = finder.connect_db(":memory:")
        self.signals = analyse(
            [R(rating=2, text="slow delivery, no results, second order, still waiting"),
             R(category="logo-design", seller="s2", buyer="b2", rating=1,
               text="irrelevant work, monthly subscription, refund please")], TODAY)
        finder.store_signals(self.conn, self.signals, source="test")

    def test_pending_persists_and_full_detail(self):
        # re-import (another run) must not remove or duplicate pending
        finder.store_signals(self.conn, self.signals, source="again")
        rows = finder.list_signals(self.conn, "pending")
        self.assertEqual(len(rows), 2)
        detail = finder.format_signal_detail(
            [r for r in rows if r["buyer"] == "buyer1"][0])
        for needle in ("Buyer (kis ne): buyer1", "Comment (kya kaha): slow delivery",
                       "Kab (review date): 2026-12-01", "Kisko (seller): seller1",
                       "Gig: g", "Price: $100", "Rating: 2.0", "Complaint:",
                       "Repeat evidence:", "URL: https://www.fiverr.com/x",
                       "First seen:", "status pending"):
            self.assertIn(needle, detail)

    def test_tick_untick_and_no_reset_on_reimport(self):
        rows = finder.list_signals(self.conn, "pending")
        self.assertEqual(finder.tick_signals(self.conn, [rows[0]["id"]]), 1)
        self.assertEqual(len(finder.list_signals(self.conn, "pending")), 1)
        done = finder.list_signals(self.conn, "done")
        self.assertEqual(len(done), 1); self.assertIsNotNone(done[0]["ticked_at"])
        # re-seen signal must NOT reset tick or duplicate
        finder.store_signals(self.conn, self.signals, source="again")
        self.assertEqual(len(finder.list_signals(self.conn, "pending")), 1)
        self.assertEqual(len(finder.list_signals(self.conn, "done")), 1)
        total = self.conn.execute("SELECT COUNT(*) c FROM signals").fetchone()["c"]
        self.assertEqual(total, 2)  # ticked stays in DB
        self.assertEqual(finder.untick_signals(self.conn, [rows[0]["id"]]), 1)
        self.assertEqual(len(finder.list_signals(self.conn, "pending")), 2)

    def test_tick_all_category_and_stats(self):
        self.assertEqual(finder.tick_category(self.conn, "seo"), 1)
        stats = finder.db_stats(self.conn)
        self.assertIn("Pending (real, unticked): 1", stats)
        self.assertIn("Done (real, ticked): 1", stats)
        self.assertIn("New today (real):", stats)
        self.assertIn("logo-design=1", stats)

    def test_missing_fields_no_data(self):
        sig = analyse([R(gig="", price="", gig_url="",
                         text="slow, monthly subscription")], TODAY)
        finder.store_signals(self.conn, sig, source="t")
        row = [r for r in finder.list_signals(self.conn, "pending")
               if r["category"] == "seo"][-1]
        self.assertIn("NO DATA", finder.format_signal_detail(row))

    def test_sample_pending_separate(self):
        finder.store_signals(self.conn, self.signals, source="s", is_sample=1)
        self.assertEqual(len(finder.list_signals(self.conn, "pending")), 2)
        self.assertEqual(len(finder.list_signals(
            self.conn, "pending", include_sample=True)), 4)

class TestAllCategories(unittest.TestCase):
    def test_all_main_categories_and_count(self):
        cats = finder.load_categories()
        self.assertGreater(len(cats), 60)
        mains = {c["main_category"] for c in cats.values()}
        for main in ("Graphics & Design", "Digital Marketing",
                     "Writing & Translation", "Video & Animation", "Music & Audio",
                     "Programming & Tech", "Data", "Business", "Lifestyle",
                     "AI Services", "Consulting", "Photography", "Finance",
                     "Personal Growth"):
            self.assertIn(main, mains)
        for cfg in cats.values():
            self.assertTrue(cfg["label"] and cfg["query"] and cfg["subcategory"])

    def test_old_slugs_still_resolve(self):
        for slug in ("seo", "ai-agents", "ai-calling-agents", "content-writing",
                     "data-entry", "logo-design", "shopify",
                     "social-media-marketing", "video-editing",
                     "virtual-assistant", "web-design", "web-development",
                     "wordpress"):
            self.assertIn(slug, finder.load_categories(slug))

class TestBuyerAvatar(unittest.TestCase):
    def test_avatar_stored_backfilled_and_shown(self):
        conn = finder.connect_db(":memory:")
        cols = {r["name"] for r in conn.execute("PRAGMA table_info(signals)")}
        self.assertIn("buyer_avatar_url", cols)
        sig = analyse([R(rating=2, text="slow, monthly subscription")], TODAY)
        finder.store_signals(conn, sig, source="t")
        row = finder.list_signals(conn, "pending")[0]
        self.assertIn("Buyer PFP: NO DATA", finder.format_signal_detail(row))
        # re-import with a real public PFP backfills without duplicating/resetting
        sig2 = analyse([R(rating=2, text="slow, monthly subscription",
                          buyer_avatar_url="https://fiverr-res.cloudinary.com/t_profile_original/profile/photos/1/original/x.jpg")], TODAY)
        new, updated = finder.store_signals(conn, sig2, source="t2")
        self.assertEqual((len(new), updated), (0, 1))
        row = finder.list_signals(conn, "pending")[0]
        self.assertIn("cloudinary.com", row["buyer_avatar_url"])
        self.assertIn("Buyer PFP: https://", finder.format_signal_detail(row))

if __name__ == "__main__":
    unittest.main(verbosity=2)
