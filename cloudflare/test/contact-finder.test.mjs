import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker, { runContactFinder, extractEmails, isJunkEmail, validateFinderUrl, robotsDisallows } from '../src/worker.js';

function makeEnv(with0004 = true) {
  const db = new DatabaseSync(':memory:');
  for (const f of ['0001_init.sql', '0002_seed.sql', '0003_cookies_conflicts.sql', ...(with0004 ? ['0004_contact_finder.sql'] : [])])
    db.exec(readFileSync(new URL('../migrations/' + f, import.meta.url), 'utf8'));
  const DB = { prepare(sql) { let args = []; const stmt = {
    bind(...a) { args = a; return stmt; },
    async all() { return { results: db.prepare(sql).all(...args) }; },
    async first() { return db.prepare(sql).get(...args) || null; },
    async run() { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
  }; return stmt; } };
  return { env: { DB, BOT_TOKEN: 'test-token' }, db };
}
const html = (body, status = 200, headers = {}) => new Response(body, { status, headers: { 'content-type': 'text/html', ...headers } });
function mockFetch(routes) {
  const calls = [];
  const fn = async (url) => { calls.push(String(url)); const r = routes[String(url)]; return r ? (typeof r === 'function' ? r() : r.clone()) : html('not found', 404); };
  fn.calls = calls; return fn;
}

test('blocked marketplace/social domains incl subdomains', async () => {
  const { env } = makeEnv();
  const fetchFn = mockFetch({});
  const r = await runContactFinder(env, ['https://www.fiverr.com/somebuyer', 'https://uk.linkedin.com/company/x', 'https://x.com/foo', 'https://m.facebook.com/foo', 'upwork.com/freelancers/x'], fetchFn);
  assert.equal(r.totals.blocked, 5);
  assert.equal(r.totals.found, 0);
  assert.equal(fetchFn.calls.length, 0); // never fetched
  assert.match(r.results[0].blocked, /blocked/);
});

test('SSRF: private/local/metadata IPs, schemes, ports blocked', async () => {
  for (const u of ['http://127.0.0.1/admin', 'http://10.0.0.5/', 'http://192.168.1.1/', 'http://172.16.0.9/',
    'http://169.254.169.254/latest/meta-data/', 'http://localhost:8787/', 'http://[::1]/', 'http://2130706433/',
    'ftp://bakery.example.com/', 'https://bakery.example.com:8080/', 'https://user:pass@bakery.example.com/',
    'http://metadata.google.internal/', 'http://foo.local/']) {
    const v = validateFinderUrl(u);
    assert.ok(v.error, u + ' must be rejected');
  }
  const { env } = makeEnv();
  const fetchFn = mockFetch({});
  const r = await runContactFinder(env, ['http://127.0.0.1/'], fetchFn);
  assert.equal(r.results[0].status, 'blocked');
  assert.equal(fetchFn.calls.length, 0);
});

test('fixture HTML: mailto + literal email found, saved with source, deduped, linked to lead', async () => {
  const { env, db } = makeEnv();
  const routes = {
    'https://brightbakery.com/robots.txt': new Response('User-agent: *\nAllow: /', { headers: { 'content-type': 'text/plain' } }),
    'https://brightbakery.com/': html('<html><a href="mailto:Hello@BrightBakery.com?subject=Hi">Email us</a></html>'),
    'https://brightbakery.com/contact': html('<html>Reach orders@brightbakery.com or noreply@brightbakery.com or info@example.com</html>'),
    'https://brightbakery.com/contact-us': html('<html>hello@brightbakery.com again</html>'),
  };
  const r = await runContactFinder(env, ['https://brightbakery.com'], mockFetch(routes), 'bot-34');
  assert.equal(r.results[0].status, 'found');
  assert.deepEqual(r.found.map(f => f.email).sort(), ['hello@brightbakery.com', 'orders@brightbakery.com']);
  assert.equal(r.totals.saved, 2);
  const rows = db.prepare('SELECT email, source_url, domain, signal_id FROM contacts ORDER BY email').all();
  assert.equal(rows.length, 2);
  assert.equal(rows[0].source_url, 'https://brightbakery.com/');
  assert.equal(rows[1].source_url, 'https://brightbakery.com/contact');
  assert.equal(rows[0].signal_id, 'bot-34');
  // second run: dedupe, nothing new saved
  const r2 = await runContactFinder(env, ['https://brightbakery.com'], mockFetch(routes));
  assert.equal(r2.totals.saved, 0);
  assert.equal(r2.totals.alreadySaved, 2);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM contacts').get().n, 2);
});

test('junk filtered, no deobfuscation, no guessing', () => {
  assert.ok(isJunkEmail('noreply@brightbakery.com'));
  assert.ok(isJunkEmail('info@example.com'));
  assert.ok(isJunkEmail('your@domain.com'));
  assert.ok(isJunkEmail('logo@2x.png'));
  assert.ok(!isJunkEmail('hello@brightbakery.com'));
  const found = extractEmails('<p>info [at] brightbakery.com</p><p>sales&#64;brightbakery.com</p><p>test@test.com</p>');
  assert.deepEqual(found, []); // obfuscated/placeholder forms are never reconstructed
});

test('robots.txt disallow / respected; 403 stops site; redirect to blocked domain refused', async () => {
  const { env } = makeEnv();
  let fetchFn = mockFetch({
    'https://closedshop.com/robots.txt': new Response('User-agent: *\nDisallow: /', { headers: { 'content-type': 'text/plain' } }),
    'https://closedshop.com/': html('secret@closedshop.com'),
  });
  let r = await runContactFinder(env, ['https://closedshop.com'], fetchFn);
  assert.equal(r.results[0].status, 'blocked');
  assert.match(r.results[0].blocked, /robots/);
  assert.equal(fetchFn.calls.length, 1); // robots only
  assert.ok(robotsDisallows('User-agent: *\nDisallow: /contact', '/contact'));
  assert.ok(!robotsDisallows('User-agent: *\nDisallow: /contact', '/'));

  fetchFn = mockFetch({
    'https://guarded.com/robots.txt': new Response('', { headers: { 'content-type': 'text/plain' } }),
    'https://guarded.com/': html('forbidden', 403),
  });
  r = await runContactFinder(env, ['https://guarded.com'], fetchFn);
  assert.deepEqual(r.results[0].pagesChecked, ['/']); // stopped, /contact not tried
  assert.match(r.results[0].errors[0], /403/);

  fetchFn = mockFetch({
    'https://sneaky.com/robots.txt': new Response('', { headers: { 'content-type': 'text/plain' } }),
    'https://sneaky.com/': new Response(null, { status: 302, headers: { location: 'https://www.fiverr.com/buyer' } }),
  });
  r = await runContactFinder(env, ['https://sneaky.com'], fetchFn);
  assert.equal(r.totals.found, 0);
  assert.ok(r.results[0].errors.some(e => /blocked|different domain/.test(e)));
  assert.ok(!fetchFn.calls.some(c => c.includes('fiverr')));
});

test('suppression: opted-out domain/email never re-saved', async () => {
  const { env, db } = makeEnv();
  db.prepare("INSERT INTO contacts(id,business,domain,email,source_url,found_at,opted_out,owner_id) VALUES('ct-x','Opted','optedout.com','hi@optedout.com','https://optedout.com/contact','2026-12-28',1,'owner')").run();
  const fetchFn = mockFetch({ 'https://optedout.com/': html('hi@optedout.com') });
  const r = await runContactFinder(env, ['https://optedout.com'], fetchFn);
  assert.equal(r.results[0].status, 'suppressed');
  assert.equal(fetchFn.calls.length, 0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM contacts').get().n, 1);
});

test('pre-0004 DB fallback: finder still saves without signal_id column', async () => {
  const { env, db } = makeEnv(false);
  const routes = {
    'https://oldbakery.com/robots.txt': new Response('', { headers: { 'content-type': 'text/plain' } }),
    'https://oldbakery.com/': html('hello@oldbakery.com'),
  };
  const r = await runContactFinder(env, ['https://oldbakery.com'], mockFetch(routes), 'bot-34');
  assert.equal(r.totals.saved, 1);
  assert.equal(db.prepare('SELECT email FROM contacts').get().email, 'hello@oldbakery.com');
});

test('route: max 5, CSRF required, blocked fiverr returns blocked', async () => {
  const { env } = makeEnv();
  let r = await worker.fetch(new Request('https://commentradar.example/api/state'), env);
  const sc = r.headers.get('set-cookie') || '';
  const cookie = sc.split(',').map(x => x.split(';')[0].trim()).filter(x => x.startsWith('cr_')).join('; ');
  const csrf = (sc.match(/cr_csrf=([^;,]+)/) || [])[1];
  const post = (body, headers = {}) => worker.fetch(new Request('https://commentradar.example/api/contact-finder', {
    method: 'POST', headers: { 'content-type': 'application/json', cookie, ...headers }, body: JSON.stringify(body) }), env);
  r = await post({ urls: ['https://www.fiverr.com/x'] }); // no CSRF
  assert.equal(r.status, 403);
  r = await post({ urls: Array(6).fill('https://a.com') }, { 'x-csrf-token': csrf });
  assert.equal(r.status, 400);
  r = await post({ urls: [] }, { 'x-csrf-token': csrf });
  assert.equal(r.status, 400);
  r = await post({ urls: ['https://www.fiverr.com/somebuyer'] }, { 'x-csrf-token': csrf });
  assert.equal(r.status, 200);
  const data = await r.json();
  assert.equal(data.results[0].status, 'blocked');
  assert.equal(data.totals.blocked, 1);
});

test('bot sync: buyer/seller public profile urls stored, invalid sanitized, linked contact on signal', async () => {
  const { env, db } = makeEnv();
  const sig = { buyer: 'newbuyer9', seller: 'sellerz', comment: 'Second order late again and no report shared at all',
    category: 'seo', price: '$150', rating: 2,
    buyerProfileUrl: 'https://www.fiverr.com/newbuyer9',
    sellerProfileUrl: 'https://evil.example/phish' }; // invalid -> derived from known username
  let r = await worker.fetch(new Request('https://commentradar.example/api/signals', {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer test-token' },
    body: JSON.stringify({ signals: [sig] }) }), env);
  assert.equal(r.status, 200);
  const row = db.prepare("SELECT id, buyer_profile_url, seller_profile_url FROM signals WHERE buyer_name='newbuyer9'").get();
  assert.equal(row.buyer_profile_url, 'https://www.fiverr.com/newbuyer9');
  assert.equal(row.seller_profile_url, 'https://www.fiverr.com/sellerz');
  // seed backfill from migration 0004
  const seeded = db.prepare("SELECT seller_profile_url, buyer_profile_url FROM signals WHERE id='bot-34'").get();
  assert.equal(seeded.buyer_profile_url, 'https://www.fiverr.com/dino4love');
  assert.equal(seeded.seller_profile_url, 'https://www.fiverr.com/minimallogo26');
  // linked saved contact surfaces on the signal in /api/state
  db.prepare("INSERT INTO contacts(id,business,domain,email,source_url,found_at,opted_out,owner_id,signal_id) VALUES('ct-1','Bakery','brightbakery.com','hello@brightbakery.com','https://brightbakery.com/contact','2026-12-28',0,'owner',?)").run(row.id);
  const st = await (await worker.fetch(new Request('https://commentradar.example/api/state'), env)).json();
  const s = st.signals.find(x => x.id === row.id);
  assert.equal(s.sellerProfileUrl, 'https://www.fiverr.com/sellerz');
  assert.equal(s.contactEmail, 'hello@brightbakery.com');
  assert.equal(s.contactSourceUrl, 'https://brightbakery.com/contact');
  assert.equal(st.contacts[0].signalId, row.id);
});
