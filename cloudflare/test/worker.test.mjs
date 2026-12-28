import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker, { parsePrice, formatPrice, similarity } from '../src/worker.js';

function makeEnv() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8'));
  db.exec(readFileSync(new URL('../migrations/0002_seed.sql', import.meta.url), 'utf8'));
  db.exec(readFileSync(new URL('../migrations/0003_cookies_conflicts.sql', import.meta.url), 'utf8'));
  db.exec(readFileSync(new URL('../migrations/0004_contact_finder.sql', import.meta.url), 'utf8'));
  db.exec(readFileSync(new URL('../migrations/0005_flags.sql', import.meta.url), 'utf8'));
  const DB = {
    prepare(sql) {
      let args = [];
      const stmt = {
        bind(...a) { args = a; return stmt; },
        async all() { return { results: db.prepare(sql).all(...args) }; },
        async first() { return db.prepare(sql).get(...args) || null; },
        async run() { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
      };
      return stmt;
    },
  };
  return { DB, BOT_TOKEN: 'test-token', ASSETS: { fetch: async () => new Response('<html>CommentRadar</html>', { headers: { 'content-type': 'text/html' } }) } };
}
let COOKIE=''; let CSRF='';
const req = (path, opts = {}) => new Request('https://commentradar.example' + path, {...opts, headers:{...(opts.headers||{}), ...(COOKIE?{cookie:COOKIE}:{})}});
const post = (path, body, token) => req(path, { method: 'POST', headers: { 'content-type': 'application/json', ...(CSRF?{'x-csrf-token':CSRF}:{}), ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body) });
async function login(env){ COOKIE=''; CSRF=''; const r=await worker.fetch(req('/api/state'),env); assert.equal(r.status,200);
  const sc=r.headers.get('set-cookie')||'';
  COOKIE=[...sc.matchAll(/(cr_session=[^;,]+|cr_csrf=[^;,]+)/g)].map(m=>m[1]).join('; ');
  CSRF=(sc.match(/cr_csrf=([^;,]+)/)||[])[1]||'';
  assert.match(COOKIE,/cr_session=anon\./); assert.ok(CSRF); return r; }
test('seed: 7 real pending + 11 sample labelled', async () => {
  const env = makeEnv(); await login(env);
  const st = await (await worker.fetch(req('/api/state'), env)).json();
  assert.equal(st.stats.pending, 7);
  assert.equal(st.stats.samplePending, 11);
  assert.equal(st.signals.length, 18);
  assert.equal(st.runs.length, 9);
  const jen = st.signals.find(s => s.buyerName === 'jennifergooding');
  assert.equal(jen.priceText, '$200-$400');
  assert.equal(jen.price, 200);
});

test('price range never becomes 200,400', () => {
  assert.equal(formatPrice('$200-$400'), '$200-$400');
  assert.deepEqual(parsePrice('$400-$600'), { text: '$400-$600', value: 400 });
  assert.equal(formatPrice(null), 'NO DATA');
});

test('bot sync requires token, dedupes exact + fuzzy, tick never reset', async () => {
  const env = makeEnv(); await login(env);
  const sig = { buyer: 'newbuyer1', seller: 'sellerx', comment: 'Second order arrived late and reporting was missing again', category: 'seo', price: '$150', rating: 2 };
  let r = await worker.fetch(post('/api/signals', { signals: [sig] }), env);
  assert.equal(r.status, 401);
  r = await (await worker.fetch(post('/api/signals', { signals: [sig] }, 'test-token'), env)).json();
  assert.equal(r.added, 1); assert.equal(r.stats.pending, 8);
  r = await (await worker.fetch(post('/api/signals', { signals: [sig] }, 'test-token'), env)).json();
  assert.equal(r.added, 0); assert.equal(r.duplicates + r.fuzzyDuplicates, 1);
  const fuzzy = { ...sig, comment: 'Second order arrived late and reporting was missing again please fix' };
  r = await (await worker.fetch(post('/api/signals', { signals: [fuzzy] }, 'test-token'), env)).json();
  assert.equal(r.added, 0);
  const st = await (await worker.fetch(req('/api/state'), env)).json();
  const id = st.signals.find(s => s.buyerName === 'newbuyer1').id;
  await worker.fetch(post('/api/tick', { id }), env);
  r = await (await worker.fetch(post('/api/signals', { signals: [sig] }, 'test-token'), env)).json();
  assert.equal(r.added, 0);
  const st2 = await (await worker.fetch(req('/api/state'), env)).json();
  assert.equal(st2.signals.find(s => s.id === id).status, 'done');
});

test('tick/untick/bulk/followup/note/stage/sync', async () => {
  const env = makeEnv(); await login(env);
  const st = await (await worker.fetch(req('/api/state'), env)).json();
  const real = st.signals.filter(s => !s.isSample);
  await worker.fetch(post('/api/bulk-tick', { ids: real.slice(0, 3).map(s => s.id) }), env);
  let stats = await (await worker.fetch(req('/api/stats'), env)).json();
  assert.equal(stats.pending, 4); assert.equal(stats.done, 3);
  await worker.fetch(post('/api/untick', { id: real[0].id }), env);
  await worker.fetch(post('/api/followup', { id: real[0].id, date: '2027-01-05' }), env);
  await worker.fetch(post('/api/note', { id: real[0].id, note: 'call later' }), env);
  await worker.fetch(post('/api/lead-stage', { id: real[0].id, stage: 'replied' }), env);
  const st2 = await (await worker.fetch(req('/api/state'), env)).json();
  const s0 = st2.signals.find(s => s.id === real[0].id);
  assert.equal(s0.status, 'pending'); assert.equal(s0.followUpDate, '2027-01-05');
  assert.equal(s0.note, 'call later'); assert.equal(s0.leadStage, 'replied');
  assert.equal(st2.stats.pending, 5);
});

test('contacts: marketplace blocked, public business email saved', async () => {
  const env = makeEnv(); await login(env);
  let r = await worker.fetch(post('/api/contacts', { business: 'X', domain: 'fiverr.com', email: 'a@fiverr.com', sourceUrl: 'https://fiverr.com' }), env);
  assert.equal(r.status, 403);
  r = await worker.fetch(post('/api/contacts', { business: 'Bakery', domain: 'brightbakery.com', email: 'info@brightbakery.com', sourceUrl: 'https://brightbakery.com/contact' }), env);
  assert.equal(r.status, 200);
  const st = await (await worker.fetch(req('/api/state'), env)).json();
  assert.equal(st.contacts.length, 1);
});

test('similarity + health + UI asset fallthrough', async () => {
  assert.ok(similarity('late delivery no reporting', 'late delivery, no reporting again') > 0.5);
  const env = makeEnv(); await login(env);
  assert.equal((await (await worker.fetch(req('/api/health'), env)).json()).ok, true);
  const ui = await worker.fetch(req('/'), env);
  assert.match(await ui.text(), /CommentRadar/);
});

test('security: no password, open dashboard, headers, bot token still required', async () => {
  const env = makeEnv(); COOKIE=''; CSRF='';
  let r = await worker.fetch(req('/api/state'), env);
  assert.equal(r.status, 200);
  const st = await r.json(); assert.equal(st.stats.pending, 7);
  assert.equal(r.headers.get('x-frame-options'), 'DENY');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.match(r.headers.get('content-security-policy')||'', /frame-ancestors 'none'/);
  assert.match(r.headers.get('set-cookie')||'', /cr_session=anon\.[^;]+; HttpOnly; Secure; SameSite=Lax/);
  assert.match(r.headers.get('set-cookie')||'', /cr_csrf=[^;]+; Secure; SameSite=Lax/);
  r = await worker.fetch(req('/api/me'), env);
  assert.equal(r.status, 200); assert.equal((await r.json()).anonymous, true);
  // bot sync still token-gated
  r = await worker.fetch(post('/api/signals', {signals:[{buyer:'x',seller:'s',comment:'late'}]}), env);
  assert.equal(r.status, 401);
  r = await worker.fetch(post('/api/signals', {signals:[{buyer:'botbuyer',seller:'s1',comment:'late again second order'}]}, 'test-token'), env);
  assert.equal(r.status, 200);
  r = await worker.fetch(req('/api/health'), env);
  assert.equal(r.status, 200);
  const h = await r.json(); assert.equal(h.ok, true); assert.equal(h.stats, undefined);
});

test('cookies: csrf required, prefs cookie, version conflict 409', async () => {
  const env = makeEnv(); await login(env);
  const st = await (await worker.fetch(req('/api/state'), env)).json();
  const s0 = st.signals.find(s => !s.isSample);
  assert.equal(s0.version, 1); assert.equal(s0.ownerId, 'owner');
  // state-changing without CSRF header -> 403
  let r = await worker.fetch(req('/api/tick', { method:'POST', headers:{'content-type':'application/json'}, body: JSON.stringify({id:s0.id}) }), env);
  assert.equal(r.status, 403);
  // prefs cookie set + read back, non-sensitive only
  r = await worker.fetch(post('/api/prefs', { prefs:{ theme:'light', accent:'lime', view:'pending', password:'nope' } }), env);
  assert.equal(r.status, 200);
  assert.match(r.headers.get('set-cookie')||'', /cr_prefs=[^;]+; Secure; SameSite=Lax/);
  const prefsCookie = (r.headers.get('set-cookie')||'').split(';')[0];
  const savedCookie = COOKIE; COOKIE = savedCookie + '; ' + prefsCookie;
  const pr = await (await worker.fetch(req('/api/prefs'), env)).json();
  assert.equal(pr.prefs.theme, 'light'); assert.equal(pr.prefs.password, undefined);
  COOKIE = savedCookie;
  // version conflict: tick with stale version after a note update bumps version
  r = await worker.fetch(post('/api/note', { id:s0.id, note:'first', expectedVersion:1 }), env);
  assert.equal(r.status, 200);
  r = await worker.fetch(post('/api/tick', { id:s0.id, expectedVersion:1 }), env);
  assert.equal(r.status, 409);
  const conflict = await r.json();
  assert.equal(conflict.current.version, 2); assert.equal(conflict.current.note, 'first');
  assert.equal(conflict.current.status, 'pending');
  // correct version succeeds
  r = await worker.fetch(post('/api/tick', { id:s0.id, expectedVersion:2 }), env);
  assert.equal(r.status, 200);
  const st2 = await (await worker.fetch(req('/api/state'), env)).json();
  const s1 = st2.signals.find(s => s.id === s0.id);
  assert.equal(s1.status, 'done'); assert.equal(s1.version, 3);
});

test('flag tools: flag/unflag/bulk/conflict/validation/stats', async () => {
  const env = makeEnv(); await login(env);
  let st = await (await worker.fetch(req('/api/state'), env)).json();
  const real = st.signals.filter(s => !s.isSample);
  assert.equal(st.stats.flagged, 0);
  // invalid reason rejected
  let r = await worker.fetch(post('/api/flag', { id: real[0].id, reason: 'nope' }), env);
  assert.equal(r.status, 400);
  // flag with default color
  r = await (await worker.fetch(post('/api/flag', { id: real[0].id, reason: 'hot-lead', note: 'call today', expectedVersion: real[0].version }), env)).json();
  assert.equal(r.ok, true); assert.equal(r.signal.flagReason, 'hot-lead');
  assert.equal(r.signal.flagColor, 'red'); assert.equal(r.signal.flagNote, 'call today');
  assert.ok(r.signal.flaggedAt); assert.equal(r.stats.flagged, 1);
  assert.equal(r.stats.flaggedByReason['hot-lead'], 1);
  // stale version conflict
  r = await worker.fetch(post('/api/flag', { id: real[0].id, reason: 'won', expectedVersion: real[0].version }), env);
  assert.equal(r.status, 409);
  // bulk flag + bulk unflag
  r = await (await worker.fetch(post('/api/bulk-flag', { ids: [real[1].id, real[2].id], reason: 'follow-up', color: 'blue' }), env)).json();
  assert.equal(r.changed, 2); assert.equal(r.stats.flagged, 3);
  r = await (await worker.fetch(post('/api/bulk-unflag', { ids: [real[1].id, real[2].id] }), env)).json();
  assert.equal(r.changed, 2); assert.equal(r.stats.flagged, 1);
  // unflag single restores
  r = await (await worker.fetch(post('/api/unflag', { id: real[0].id }), env)).json();
  assert.equal(r.signal.flagReason, null); assert.equal(r.stats.flagged, 0);
  // sync bridge preserves flag when present, does not wipe when absent
  await worker.fetch(post('/api/flag', { id: real[0].id, reason: 'contacted' }), env);
  st = await (await worker.fetch(req('/api/state'), env)).json();
  const s0 = st.signals.find(s => s.id === real[0].id);
  await worker.fetch(post('/api/sync', { signals: [{ id: s0.id, status: s0.status, note: s0.note }] }), env);
  st = await (await worker.fetch(req('/api/state'), env)).json();
  assert.equal(st.signals.find(s => s.id === real[0].id).flagReason, 'contacted');
});
