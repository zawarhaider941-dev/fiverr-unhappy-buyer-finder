import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { PROFILE_SITES, sanitizeProfileUsername, isProfileHostAllowed, runProfileFinder } from '../src/worker.js';

test('username sanitize: valid accepted, everything else rejected', () => {
  for (const ok of ['david_miller_co', 'ab', 'a.b-c_d9', '@buyer.name', 'A'.repeat(40)])
    assert.ok(sanitizeProfileUsername(ok), ok);
  assert.equal(sanitizeProfileUsername('@buyer.name'), 'buyer.name');
  for (const bad of ['', 'a', 'A'.repeat(41), '../etc', '..', '.abc', 'abc.', 'a..b', 'a b', 'a/b',
    'user@host.com', 'a?b=1', 'a#b', 'a%2fb', 'usérname', 'name;rm', null, undefined, {}])
    assert.equal(sanitizeProfileUsername(bad), null, JSON.stringify(bad));
});

test('allowlist only: 20 fixed sites, no LinkedIn, no private/other hosts', () => {
  assert.equal(PROFILE_SITES.length, 20);
  for (const s of PROFILE_SITES) {
    const u = new URL(s.url('someuser'));
    assert.equal(u.protocol, 'https:');
    assert.ok(isProfileHostAllowed(u.hostname), u.hostname);
    assert.ok(!u.hostname.includes('linkedin'));
  }
  for (const h of ['linkedin.com', 'www.linkedin.com', 'evil.example.com', '127.0.0.1',
    '169.254.169.254', 'localhost', 'github.com.evil.com', 'notgithub.com', ''])
    assert.equal(isProfileHostAllowed(h), false, h);
});

test('mock fetch: found / not_found / unknown, LinkedIn never fetched, concurrency capped', async () => {
  const calls = [];
  let active = 0, maxActive = 0;
  const fetchFn = async (url, opts) => {
    calls.push({ url: String(url), method: opts.method });
    active++; maxActive = Math.max(maxActive, active);
    await new Promise(r => setTimeout(r, 5));
    active--;
    const host = new URL(url).hostname;
    if (host === 'github.com') return new Response(null, { status: 200 });
    if (host === 'gitlab.com') return new Response(null, { status: 404 });
    if (host === 'x.com') return new Response(null, { status: 403 }); // bot-blocked -> unknown
    if (host === 'www.reddit.com') return new Response(null, { status: 302, headers: { location: 'https://www.reddit.com/login/' } });
    if (host === 'medium.com') return new Response(null, { status: 301, headers: { location: 'https://medium.com/@someuser' } });
    if (host === 'dev.to' && opts.method === 'HEAD') return new Response(null, { status: 405 }); // GET retry
    if (host === 'dev.to') return new Response(null, { status: 200 });
    if (host === 'www.twitch.tv') throw new Error('network down'); // -> unknown
    return new Response(null, { status: 404 });
  };
  const r = await runProfileFinder('someuser', fetchFn);
  assert.equal(r.ok, true);
  assert.equal(r.totals.checked, 20);
  const by = Object.fromEntries(r.results.map(x => [x.site, x.status]));
  assert.equal(by.github, 'found');
  assert.equal(by.gitlab, 'not_found');
  assert.equal(by.x, 'unknown');
  assert.equal(by.reddit, 'not_found'); // redirect to login
  assert.equal(by.medium, 'found'); // redirect to same username
  assert.equal(by.devto, 'found'); // HEAD 405 -> GET
  assert.equal(by.twitch, 'unknown');
  assert.ok(maxActive <= 5, 'concurrency ' + maxActive);
  assert.ok(!calls.some(c => c.url.includes('linkedin')), 'LinkedIn must never be fetched');
  for (const c of calls) assert.ok(isProfileHostAllowed(new URL(c.url).hostname), c.url);
  assert.match(r.linkedinSearchUrl, /^https:\/\/www\.linkedin\.com\/search\//);
  assert.match(r.warning, /does not prove/);
  // bad username: no fetch at all
  const before = calls.length;
  const bad = await runProfileFinder('../admin', fetchFn);
  assert.equal(bad.ok, false);
  assert.equal(calls.length, before);
});

test('route: CSRF required, bad username blocked with 400', async () => {
  const env = { DB: { prepare() { throw new Error('DB must not be touched'); } } };
  let r = await worker.fetch(new Request('https://commentradar.example/api/health'), env);
  const sc = r.headers.get('set-cookie') || '';
  const cookie = sc.split(',').map(x => x.split(';')[0].trim()).filter(x => x.startsWith('cr_')).join('; ');
  const csrf = (sc.match(/cr_csrf=([^;,]+)/) || [])[1];
  assert.ok(csrf, 'csrf cookie issued');
  const post = (body, headers = {}) => worker.fetch(new Request('https://commentradar.example/api/profile-finder', {
    method: 'POST', headers: { 'content-type': 'application/json', cookie, ...headers }, body: JSON.stringify(body) }), env);
  r = await post({ username: 'someuser' }); // no CSRF header
  assert.equal(r.status, 403);
  r = await post({ username: '../etc/passwd' }, { 'x-csrf-token': csrf });
  assert.equal(r.status, 400);
  r = await post({ username: 'a' }, { 'x-csrf-token': csrf });
  assert.equal(r.status, 400);
  r = await post({}, { 'x-csrf-token': csrf });
  assert.equal(r.status, 400);
});

test('deep mode: 50-100 sites, URL-only, no LinkedIn, possible-match warning', async () => {
  const { PROFILE_SITES_DEEP, runProfileFinder } = await import('../src/worker.js');
  assert.ok(PROFILE_SITES_DEEP.length >= 50 && PROFILE_SITES_DEEP.length <= 100, 'deep sites ' + PROFILE_SITES_DEEP.length);
  assert.ok(!PROFILE_SITES_DEEP.some(s => s.url('someuser').includes('linkedin.com')));
  let calls = 0;
  const mock = async () => { calls++; return new Response(null, { status: 404 }); };
  const r = await runProfileFinder('someuser', mock, 'deep');
  assert.equal(r.mode, 'deep');
  assert.equal(r.totals.checked, PROFILE_SITES_DEEP.length);
  assert.equal(r.totals.notFound, PROFILE_SITES_DEEP.length);
  assert.match(r.warning, /Possible matches only/);
  assert.ok(calls >= PROFILE_SITES_DEEP.length);
  const fast = await runProfileFinder('someuser', mock, 'fast');
  assert.equal(fast.totals.checked, 20);
});
