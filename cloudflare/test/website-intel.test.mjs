import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker, { extractWebsiteIntelPage, runWebsiteIntel } from '../src/worker.js';

function makeEnv() {
  const db = new DatabaseSync(':memory:');
  for (const f of [
    '0001_init.sql','0002_seed.sql','0003_cookies_conflicts.sql',
    '0004_contact_finder.sql','0005_flags.sql','0006_website_intelligence.sql'
  ]) db.exec(readFileSync(new URL('../migrations/' + f, import.meta.url), 'utf8'));
  const DB = { prepare(sql) {
    let args = [];
    const stmt = {
      bind(...a) { args = a; return stmt; },
      async all() { return { results: db.prepare(sql).all(...args) }; },
      async first() { return db.prepare(sql).get(...args) || null; },
      async run() { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; }
    };
    return stmt;
  }};
  return { env: { DB }, db };
}
const html = (body, status=200, headers={}) => new Response(body, {
  status, headers:{'content-type':'text/html', ...headers}
});
function mockFetch(routes) {
  const calls=[];
  const fn=async url=>{
    calls.push(String(url));
    const r=routes[String(url)];
    return r ? (typeof r==='function' ? r() : r.clone())
      : new Response('not found',{status:404,headers:{'content-type':'text/plain'}});
  };
  fn.calls=calls;
  return fn;
}

test('extracts public business contact details, official social links, company metadata and tech signals',()=>{
  const page = '<html><head><title>Northstar Bakehouse</title>' +
    '<meta property="og:description" content="Independent neighbourhood bakery">' +
    '<script type="application/ld+json">' +
    '{"@context":"https://schema.org","@type":"LocalBusiness","name":"Northstar Bakehouse",' +
    '"description":"Fresh sourdough and pastries","telephone":"+1 (212) 555-0100",' +
    '"sameAs":["https://www.linkedin.com/company/northstar-bakehouse/"]}' +
    '</script><script src="https://cdn.shopify.com/s/files/theme.js"></script>' +
    '<script src="https://www.googletagmanager.com/gtm.js?id=GTM-ABC"></script></head><body>' +
    '<a href="tel:+1-212-555-0100">Call us</a>' +
    '<a href="https://www.instagram.com/northstarbakehouse/">Instagram</a>' +
    '<a href="https://wa.me/12125550100">WhatsApp</a>' +
    '<a href="https://www.linkedin.com/shareArticle?mini=true">Do not include share links</a>' +
    '<a href="mailto:hello@northstar-bakehouse.com">Email</a></body></html>';
  const r=extractWebsiteIntelPage(page,'https://northstar-bakehouse.com/contact');
  assert.equal(r.companyName,'Northstar Bakehouse');
  assert.equal(r.companyNameSource,'schema.org');
  assert.deepEqual(r.phoneNumbers.map(x=>x.value),['+1-212-555-0100']);
  assert.deepEqual(r.whatsappNumbers.map(x=>x.value),['12125550100']);
  assert.ok(r.emails.some(x=>x.email==='hello@northstar-bakehouse.com'));
  assert.ok(r.socialLinks.some(x=>x.platform==='LinkedIn'&&x.url.includes('/company/northstar-bakehouse')));
  assert.ok(r.socialLinks.some(x=>x.platform==='Instagram'));
  assert.ok(!r.socialLinks.some(x=>x.url.includes('shareArticle')));
  assert.ok(r.technologies.some(x=>x.name==='Shopify'));
  assert.ok(r.technologies.some(x=>x.name==='Google Tag Manager'));
});

test('scans and saves public business website intelligence with evidence URLs; updates same domain',async()=>{
  const {env,db}=makeEnv();
  const routes={
    'https://northstar-bakehouse.com/robots.txt':new Response('User-agent: *\nAllow: /',{headers:{'content-type':'text/plain'}}),
    'https://northstar-bakehouse.com/':html('<title>Northstar</title><a href="/contact">Contact</a><script src="https://cdn.shopify.com/theme.js"></script>'),
    'https://northstar-bakehouse.com/contact':html('<script type="application/ld+json">{"@type":"LocalBusiness","name":"Northstar Bakehouse","telephone":"+1 212 555 0100","sameAs":["https://www.linkedin.com/company/northstar-bakehouse/"]}</script><a href="tel:+1 212 555 0100">Call</a><a href="mailto:hello@northstar-bakehouse.com">Email</a>'),
    'https://northstar-bakehouse.com/about':html('<meta property="og:description" content="Neighbourhood bakery"><a href="https://www.instagram.com/northstarbakehouse/">Instagram</a>'),
  };
  const fetchFn=mockFetch(routes);
  const first=await runWebsiteIntel(env,'https://northstar-bakehouse.com',fetchFn);
  assert.equal(first.ok,true);
  assert.equal(first.intel.companyName,'Northstar Bakehouse');
  assert.equal(first.intel.phoneNumbers.length,1);
  assert.ok(first.intel.socialLinks.some(x=>x.platform==='LinkedIn'));
  assert.ok(first.intel.socialLinks.some(x=>x.platform==='Instagram'));
  assert.ok(first.intel.technologies.some(x=>x.name==='Shopify'));
  assert.ok(first.intel.emails.some(x=>x.email==='hello@northstar-bakehouse.com'));
  assert.ok(first.intel.sourcePages.some(x=>x.endsWith('/contact')));
  assert.equal(db.prepare('SELECT COUNT(*) n FROM website_intel').get().n,1);
  const second=await runWebsiteIntel(env,'https://www.northstar-bakehouse.com',mockFetch({
    'https://www.northstar-bakehouse.com/robots.txt':new Response('User-agent: *\nAllow: /',{headers:{'content-type':'text/plain'}}),
    'https://www.northstar-bakehouse.com/':html('<title>Northstar</title>')
  }));
  assert.equal(second.ok,true);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM website_intel').get().n,1);
});

test('blocks Fiverr, LinkedIn and social profile URLs before fetching',async()=>{
  const {env}=makeEnv();
  const fetchFn=mockFetch({});
  const a=await runWebsiteIntel(env,'https://www.fiverr.com/somebuyer',fetchFn);
  const b=await runWebsiteIntel(env,'https://www.linkedin.com/in/someone',fetchFn);
  assert.equal(a.ok,false); assert.equal(a.blocked,true);
  assert.equal(b.ok,false); assert.equal(b.blocked,true);
  assert.equal(fetchFn.calls.length,0);
});

test('robots.txt disallow and opted-out business domains are respected',async()=>{
  const {env,db}=makeEnv();
  const routes={
    'https://closedsite.com/robots.txt':new Response('User-agent: *\nDisallow: /',{headers:{'content-type':'text/plain'}})
  };
  const blocked=await runWebsiteIntel(env,'https://closedsite.com',mockFetch(routes));
  assert.equal(blocked.ok,false); assert.equal(blocked.blocked,true);
  db.prepare("INSERT INTO contacts(id,business,domain,email,source_url,found_at,opted_out,owner_id) VALUES('ct-opt','Opted','optedsite.com','hi@optedsite.com','https://optedsite.com/contact','2026-12-28',1,'owner')").run();
  const fetchFn=mockFetch({});
  const opted=await runWebsiteIntel(env,'https://optedsite.com',fetchFn);
  assert.equal(opted.ok,false); assert.match(opted.error,/opt-out/i);
  assert.equal(fetchFn.calls.length,0);
});

test('API route enforces CSRF and serves the saved Website Intelligence report',async()=>{
  const {env}=makeEnv();
  let r=await worker.fetch(new Request('https://commentradar.example/api/state'),env);
  const sc=r.headers.get('set-cookie')||'';
  const cookie=sc.split(',').map(x=>x.split(';')[0].trim()).filter(x=>x.startsWith('cr_')).join('; ');
  const csrf=(sc.match(/cr_csrf=([^;,]+)/)||[])[1];
  r=await worker.fetch(new Request('https://commentradar.example/api/website-intel',{
    method:'POST',headers:{'content-type':'application/json',cookie},
    body:JSON.stringify({url:'https://api-bakery.com'})
  }),env);
  assert.equal(r.status,403);

  const originalFetch=globalThis.fetch;
  const routes={
    'https://api-bakery.com/robots.txt':new Response('User-agent: *\nAllow: /',{headers:{'content-type':'text/plain'}}),
    'https://api-bakery.com/':html('<title>API Bakery</title><a href="tel:+44 1234 567890">Call</a>')
  };
  globalThis.fetch=async url=>{
    const found=routes[String(url)];
    return found ? found.clone() : new Response('not found',{status:404,headers:{'content-type':'text/plain'}});
  };
  try{
    r=await worker.fetch(new Request('https://commentradar.example/api/website-intel',{
      method:'POST',headers:{'content-type':'application/json',cookie,'x-csrf-token':csrf},
      body:JSON.stringify({url:'https://api-bakery.com'})
    }),env);
    assert.equal(r.status,200);
    const data=await r.json();
    assert.equal(data.ok,true);
    assert.equal(data.intel.domain,'api-bakery.com');
    assert.equal(data.intel.phoneNumbers.length,1);
    const state=await (await worker.fetch(new Request('https://commentradar.example/api/state',{headers:{cookie}}),env)).json();
    assert.equal(state.websiteIntel.length,1);
    assert.equal(state.websiteIntel[0].domain,'api-bakery.com');
  }finally{
    globalThis.fetch=originalFetch;
  }
});
