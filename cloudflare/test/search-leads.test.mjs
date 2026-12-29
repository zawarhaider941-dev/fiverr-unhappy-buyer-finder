import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import worker, { resolveLeadCategory, runLeadSearch, LEAD_CATEGORIES } from '../src/worker.js';

function makeEnv(){
  const db=new DatabaseSync(':memory:');
  for(const f of ['0001_init.sql','0002_seed.sql','0003_cookies_conflicts.sql','0004_contact_finder.sql','0005_flags.sql','0006_search_queue.sql'])
    db.exec(readFileSync(new URL('../migrations/'+f, import.meta.url),'utf8'));
  const DB={prepare(sql){let args=[];const stmt={bind(...a){args=a;return stmt;},
    async all(){return{results:db.prepare(sql).all(...args)};},
    async first(){return db.prepare(sql).get(...args)||null;},
    async run(){const r=db.prepare(sql).run(...args);return{meta:{changes:Number(r.changes)}};}};return stmt;}};
  return {DB,BOT_TOKEN:'test-token'};
}
const robotsBlocked=async()=>new Response('User-Agent: *\nDisallow: /search/\nDisallow: /inbox/\n',{status:200});

test('taxonomy: 14 categories, seo resolves',()=>{
  assert.equal(Object.keys(LEAD_CATEGORIES).length,14);
  assert.deepEqual(resolveLeadCategory({category:'seo'}),{categoryId:'digital-marketing',subcategory:'SEO'});
  assert.deepEqual(resolveLeadCategory({categoryId:'digital-marketing',subcategory:'seo'}),{categoryId:'digital-marketing',subcategory:'SEO'});
  assert.ok(resolveLeadCategory({categoryId:'nope'}).error);
  assert.ok(resolveLeadCategory({categoryId:'digital-marketing',subcategory:'Nope'}).error);
});

test('robots blocked: honest 0, queued priority, no fake leads',async()=>{
  const env=makeEnv();
  const out=await runLeadSearch(env,{category:'seo'},robotsBlocked);
  assert.equal(out.ok,true); assert.equal(out.status,'queued'); assert.equal(out.queued,true); assert.equal(out.priority,true);
  assert.equal(out.newFound,0); assert.equal(out.checkedSellers,0); assert.equal(out.checkedReviews,0);
  assert.match(out.reason,/robots\.txt disallows \/search\//);
  const st=await (await worker.fetch(new Request('https://x.example/api/state'),env)).json();
  assert.equal(st.stats.pending,7);
  assert.equal(st.searchQueue.length,1);
  assert.equal(st.searchQueue[0].subcategory,'SEO');
});

test('endpoint: csrf, queue, rate limit per category',async()=>{
  const env=makeEnv();
  let r=await worker.fetch(new Request('https://x.example/api/state'),env);
  const sc=r.headers.get('set-cookie')||'';
  const cookie=sc.split(',').map(x=>x.split(';')[0].trim()).filter(x=>x.startsWith('cr_')).join('; ');
  const csrf=(sc.match(/cr_csrf=([^;,]+)/)||[])[1];
  const post=(body,headers={})=>worker.fetch(new Request('https://x.example/api/search-leads',{method:'POST',
    headers:{'content-type':'application/json',cookie,...headers},body:JSON.stringify(body)}),env);
  r=await post({category:'seo'}); assert.equal(r.status,403); // no csrf
  // live fetch in endpoint hits real robots; either queued or honest reason, never fake
  r=await post({categoryId:'digital-marketing',subcategory:'SEO'},{'x-csrf-token':csrf});
  const d=await r.json();
  assert.equal(r.status,200); assert.equal(d.newFound,0); assert.equal(d.queued,true);
  r=await post({categoryId:'digital-marketing',subcategory:'SEO'},{'x-csrf-token':csrf});
  assert.equal(r.status,429); // rate limited, stays queued
  r=await post({categoryId:'nope'},{'x-csrf-token':csrf});
  assert.equal(r.status,400);
});
