// CommentRadar Cloudflare Worker — free tier. UI static assets + JSON API + D1.
const BLOCKED = ['fiverr.com','upwork.com','freelancer.com','peopleperhour.com','guru.com','linkedin.com','facebook.com','instagram.com','x.com','twitter.com','toptal.com','99designs.com','kwork.com'];
const CAT_MAP = {
  'seo':['digital-marketing','SEO'],'local-seo':['digital-marketing','Local SEO'],
  'ai-agents':['ai-services','AI Chatbots'],'ai-calling-agents':['ai-services','AI Agents'],
  'ai-chatbots':['ai-services','AI Chatbots'],'logo-design':['graphics-design','Logo Design'],
  'brand-identity':['graphics-design','Brand Style Guides'],'video-editing':['video-animation','Video Editing'],
  'web-design':['graphics-design','Website Design'],'web-development':['programming-tech','Website Development'],
  'wordpress':['programming-tech','WordPress Development'],'wordpress-development':['programming-tech','WordPress Development'],
  'shopify':['programming-tech','Shopify Development'],'social-media-marketing':['digital-marketing','Social Media Marketing'],
  'content-writing':['writing-translation','Articles & Blog Posts'],'data-entry':['data','Data Entry'],
  'virtual-assistant':['business','Virtual Assistant'],'voice-over':['music-audio','Voice Over']
};
const json = (o, s=200) => new Response(JSON.stringify(o), {status:s, headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
const now = () => new Date().toISOString();
const SEC_HEADERS={'x-frame-options':'DENY','x-content-type-options':'nosniff','referrer-policy':'no-referrer','permissions-policy':'camera=(), microphone=(), geolocation=()','strict-transport-security':'max-age=31536000; includeSubDomains','content-security-policy':"default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.tailwindcss.com https://unpkg.com https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: https:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"};
function withSec(res){ const h=new Headers(res.headers); for(const [k,v] of Object.entries(SEC_HEADERS)) h.set(k,v); h.delete('access-control-allow-origin'); return new Response(res.body,{status:res.status,statusText:res.statusText,headers:h}); }
const enc=new TextEncoder();
async function hmac(secret,msg){ const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']); const sig=await crypto.subtle.sign('HMAC',key,enc.encode(msg)); return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''); }
async function sha(t){ const d=await crypto.subtle.digest('SHA-256',enc.encode(t)); return [...new Uint8Array(d)].map(b=>b.toString(16).padStart(2,'0')).join(''); }
async function safeEqual(a,b){ if(!a||!b) return false; const [ha,hb]=await Promise.all([sha(String(a)),sha(String(b))]); let diff=ha.length^hb.length; for(let i=0;i<ha.length;i++) diff|=ha.charCodeAt(i)^hb.charCodeAt(i); return diff===0; }
function cookieVal(req,name){ const c=req.headers.get('cookie')||''; for(const p of c.split(';')){ const [k,...v]=p.trim().split('='); if(k===name) return v.join('='); } return null; }
async function sessionOk(req,env){
  if(!env.SESSION_SECRET) return false;
  const tok=cookieVal(req,'sd_session'); if(!tok) return false;
  const [exp,sig]=tok.split('.'); if(!exp||!sig||Number(exp)<Date.now()) return false;
  return safeEqual(sig, await hmac(env.SESSION_SECRET,'owner.'+exp));
}
const loginFails=new Map();
function loginBlocked(ip){ const r=loginFails.get(ip); return r && r.lockUntil>Date.now(); }
function loginFail(ip){ const r=loginFails.get(ip)||{n:0,lockUntil:0}; r.n++; if(r.n>=5){r.lockUntil=Date.now()+15*60*1000; r.n=0;} loginFails.set(ip,r); }

export function parsePrice(p){
  if(p==null||p==='') return {text:null,value:null};
  if(typeof p==='number') return {text:'$'+p,value:p};
  const t=String(p).trim(); const nums=t.replace(/,/g,'').match(/\d+(?:\.\d+)?/g);
  if(!nums) return {text:t,value:null};
  const vals=nums.map(Number);
  // Range like $200-$400 stays a range in text; value = low end for calculator/sort.
  return {text:t.startsWith('$')?t:'$'+t, value:vals[0]};
}
export function formatPrice(p){ const r=parsePrice(p); return r.text||'NO DATA'; }
function norm(s){return String(s||'').toLowerCase().replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim();}
export function similarity(a,b){
  const A=new Set(norm(a).split(' ').filter(w=>w.length>2)), B=new Set(norm(b).split(' ').filter(w=>w.length>2));
  if(!A.size||!B.size) return 0;
  let inter=0; for(const w of A) if(B.has(w)) inter++;
  return inter/Math.max(A.size,B.size);
}
export function signatureOf(s){ return [norm(s.buyer||s.buyerName),norm(s.seller||s.sellerName),norm(s.comment).slice(0,120)].join('|'); }
function mapCategory(s){
  if(s.categoryId) return [s.categoryId, s.subcategory||''];
  const key=String(s.botCategory||s.category||'').toLowerCase();
  return CAT_MAP[key]||[key||'business', s.subcategory||key||''];
}
function rowToSignal(r){
  return { id:r.id, buyerName:r.buyer_name, buyerAvatarUrl:r.buyer_avatar_url||null,
    buyerProfileUrl:r.buyer_profile_url||('https://www.fiverr.com/'+r.buyer_name),
    contactEmail:null, contactWebsite:null, comment:r.comment, commentedAt:r.commented_at,
    firstSeenAt:r.first_seen_at, sellerName:r.seller_name, categoryId:r.category_id,
    subcategory:r.subcategory, botCategory:r.bot_category, gigName:r.gig_name, gigUrl:r.gig_url,
    price:r.price_value, priceText:r.price_text, rating:r.rating, complaintType:r.complaint_type,
    repeatEvidence:r.repeat_evidence, score:r.score, strength:r.strength, status:r.status,
    isNew:!!r.is_new, isSample:!!r.is_sample, doneAt:r.done_at, note:r.note||'',
    followUpDate:r.follow_up_date||null, leadStage:r.lead_stage||'new', scoreBreakdown:[] };
}
async function getState(env){
  const sig=(await env.DB.prepare('SELECT * FROM signals ORDER BY first_seen_at ASC, id ASC').all()).results;
  const con=(await env.DB.prepare('SELECT * FROM contacts ORDER BY found_at DESC').all()).results;
  const runs=(await env.DB.prepare('SELECT * FROM runs ORDER BY ran_at DESC LIMIT 200').all()).results;
  const filters=(await env.DB.prepare('SELECT * FROM saved_filters ORDER BY created_at ASC').all()).results;
  const setRow=await env.DB.prepare("SELECT value FROM settings WHERE key='app'").first();
  return {
    signals:sig.map(rowToSignal),
    contacts:con.map(c=>({id:c.id,business:c.business,domain:c.domain,email:c.email,sourceUrl:c.source_url,foundAt:c.found_at,optedOut:!!c.opted_out})),
    runs:runs.map(r=>({id:r.id,ranAt:r.ran_at,status:r.status,categoriesChecked:r.categories_checked,newSignals:r.new_signals,note:r.note})),
    savedFilters:filters.map(f=>({id:f.id,name:f.name,filters:JSON.parse(f.filters_json)})),
    settings:setRow?JSON.parse(setRow.value):null
  };
}
function statsOf(state){
  const real=state.signals.filter(s=>!s.isSample), sample=state.signals.filter(s=>s.isSample);
  const per={}; for(const s of real.filter(x=>x.status==='pending')) per[s.categoryId]=(per[s.categoryId]||0)+1;
  return {pending:real.filter(s=>s.status==='pending').length,done:real.filter(s=>s.status==='done').length,
    samplePending:sample.filter(s=>s.status==='pending').length,total:state.signals.length,
    contacts:state.contacts.length,runs:state.runs.length,pendingByCategory:per,
    withAvatar:state.signals.filter(s=>s.buyerAvatarUrl).length};
}
async function addSignals(env,list,isSampleDefault=false){
  let added=0,duplicates=0,fuzzyDuplicates=0;
  const existing=(await env.DB.prepare('SELECT id,signature,buyer_name,seller_name,comment,is_sample FROM signals').all()).results;
  for(const s of list){
    const buyer=s.buyer||s.buyerName, seller=s.seller||s.sellerName;
    if(!buyer||!seller||!s.comment) continue;
    const isSample=s.isSample!=null?!!s.isSample:isSampleDefault;
    const sig=s.signature||signatureOf(s);
    if(existing.some(e=>e.signature===sig&&!!e.is_sample===isSample)){duplicates++;continue;}
    const fuzzy=existing.some(e=>!!e.is_sample===isSample&&norm(e.buyer_name)===norm(buyer)&&norm(e.seller_name)===norm(seller)&&similarity(e.comment,s.comment)>=0.72);
    if(fuzzy){fuzzyDuplicates++;continue;}
    const [catId,sub]=mapCategory(s); const price=parsePrice(s.priceText??s.price);
    const id=s.id||('sig-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8));
    await env.DB.prepare(`INSERT INTO signals(id,signature,buyer_name,buyer_avatar_url,buyer_profile_url,category_id,subcategory,bot_category,seller_name,gig_name,gig_url,price_text,price_value,rating,complaint_type,comment,commented_at,first_seen_at,repeat_evidence,score,strength,status,is_new,is_sample,note,follow_up_date,lead_stage,source,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'pending',1,?,'',NULL,'new',?,?,?)`)
      .bind(id,sig,buyer,s.buyerAvatarUrl||s.buyer_avatar_url||null,s.buyerProfileUrl||null,catId,s.subcategory||sub,s.botCategory||s.category||null,
        seller,s.gig||s.gigName||null,s.gigUrl||null,price.text,price.value,s.rating??null,s.complaint||s.complaintType||null,s.comment,
        s.reviewDate||s.commentedAt||now(),s.firstSeenAt||now(),s.repeatEvidence||null,s.score??null,s.strength||'solid',isSample?1:0,s.source||'bot',now(),now()).run();
    existing.push({id,signature:sig,buyer_name:buyer,seller_name:seller,comment:s.comment,is_sample:isSample?1:0});
    added++;
  }
  return {added,duplicates,fuzzyDuplicates};
}
async function setStatus(env,ids,status){
  let n=0; for(const id of ids){ const r=await env.DB.prepare('UPDATE signals SET status=?,done_at=?,is_new=0,updated_at=? WHERE id=?')
    .bind(status,status==='done'?now():null,now(),id).run(); n+=r.meta?.changes||0; } return n;
}
function authed(req,env){
  const t=env.BOT_TOKEN; if(!t) return false;
  return (req.headers.get('authorization')||'')==='Bearer '+t;
}
async function handle(req,env){
    const url=new URL(req.url); const path=url.pathname;
    try{
      const origin=req.headers.get('origin');
      if(origin && origin!==url.origin) return json({error:'cross-origin blocked'},403);
      if(path==='/api/login'&&req.method==='POST'){
        const ip=req.headers.get('cf-connecting-ip')||'local';
        if(loginBlocked(ip)) return json({error:'too many attempts, try later'},429);
        const body=await req.json().catch(()=>({}));
        if(!env.APP_PASSWORD||!env.SESSION_SECRET) return json({error:'app password not configured'},503);
        if(!(await safeEqual(body.password||'',env.APP_PASSWORD))){ loginFail(ip); return json({error:'wrong password'},401); }
        loginFails.delete(ip);
        const exp=String(Date.now()+30*24*3600*1000);
        const tok=exp+'.'+await hmac(env.SESSION_SECRET,'owner.'+exp);
        return new Response(JSON.stringify({ok:true}),{headers:{'content-type':'application/json','cache-control':'no-store','set-cookie':'sd_session='+tok+'; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=2592000'}});
      }
      if(path==='/api/logout'&&req.method==='POST'){
        return new Response(JSON.stringify({ok:true}),{headers:{'content-type':'application/json','set-cookie':'sd_session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0'}});
      }
      if(path==='/api/me'&&req.method==='GET'){
        return (await sessionOk(req,env)) ? json({ok:true,owner:true}) : json({error:'login required'},401);
      }
      const botRoute=(path==='/api/signals'||path==='/api/runs')&&req.method==='POST';
      if(path.startsWith('/api/')&&path!=='/api/health'&&!botRoute){
        if(!(await sessionOk(req,env))) return json({error:'login required'},401);
      }

      if(path==='/api/health') return json({ok:true,service:'commentradar',time:now()});
      if(path==='/api/state'&&req.method==='GET'){ const st=await getState(env); return json({...st,stats:statsOf(st)}); }
      if(path==='/api/stats'&&req.method==='GET'){ return json(statsOf(await getState(env))); }
      if(path==='/api/signals'&&req.method==='POST'){
        if(!authed(req,env)) return json({error:'unauthorized: BOT_TOKEN bearer required'},401);
        const body=await req.json(); const list=Array.isArray(body)?body:(body.signals||[body]);
        const res=await addSignals(env,list);
        if(body.run) await env.DB.prepare('INSERT INTO runs(id,ran_at,status,categories_checked,new_signals,note) VALUES(?,?,?,?,?,?)')
          .bind('run-'+Date.now(),now(),body.run.status||'Success',body.run.categoriesChecked||'',res.added,body.run.note||'').run();
        const st=await getState(env); return json({ok:true,...res,stats:statsOf(st)});
      }
      if(req.method==='POST'&&path.startsWith('/api/')){
        const body=await req.json().catch(()=>({}));
        if(path==='/api/tick') return json({ok:true,changed:await setStatus(env,[body.id],'done')});
        if(path==='/api/untick') return json({ok:true,changed:await setStatus(env,[body.id],'pending')});
        if(path==='/api/bulk-tick') return json({ok:true,changed:await setStatus(env,body.ids||[],'done')});
        if(path==='/api/bulk-untick') return json({ok:true,changed:await setStatus(env,body.ids||[],'pending')});
        if(path==='/api/followup'){ await env.DB.prepare('UPDATE signals SET follow_up_date=?,updated_at=? WHERE id=?').bind(body.date||null,now(),body.id).run(); return json({ok:true}); }
        if(path==='/api/note'){ await env.DB.prepare('UPDATE signals SET note=?,updated_at=? WHERE id=?').bind(body.note||'',now(),body.id).run(); return json({ok:true}); }
        if(path==='/api/lead-stage'){ await env.DB.prepare('UPDATE signals SET lead_stage=?,updated_at=? WHERE id=?').bind(body.stage||'new',now(),body.id).run(); return json({ok:true}); }
        if(path==='/api/contacts'){
          const domain=String(body.domain||'').toLowerCase().replace(/^www\./,'');
          if(!body.email||!body.sourceUrl||!domain) return json({error:'email, domain and sourceUrl required'},400);
          if(BLOCKED.some(d=>domain===d||domain.endsWith('.'+d))) return json({error:'marketplace domain blocked'},403);
          const id='ct-'+Date.now().toString(36);
          await env.DB.prepare('INSERT OR IGNORE INTO contacts(id,business,domain,email,source_url,found_at,opted_out) VALUES(?,?,?,?,?,?,0)')
            .bind(id,body.business||domain,domain,body.email,body.sourceUrl,now()).run();
          return json({ok:true,id});
        }
        if(path==='/api/contacts/optout'){ await env.DB.prepare('UPDATE contacts SET opted_out=1-opted_out WHERE id=?').bind(body.id).run(); return json({ok:true}); }
        if(path==='/api/saved-filters'){
          if(body.deleteId){ await env.DB.prepare('DELETE FROM saved_filters WHERE id=?').bind(body.deleteId).run(); }
          else await env.DB.prepare('INSERT OR REPLACE INTO saved_filters(id,name,filters_json,created_at) VALUES(?,?,?,?)')
            .bind(body.id||('sf-'+Date.now().toString(36)),body.name||'Filter',JSON.stringify(body.filters||{}),now()).run();
          return json({ok:true,savedFilters:(await getState(env)).savedFilters});
        }
        if(path==='/api/settings'){
          await env.DB.prepare("INSERT OR REPLACE INTO settings(key,value) VALUES('app',?)").bind(JSON.stringify(body.settings||body)).run();
          return json({ok:true});
        }
        if(path==='/api/runs'){
          if(!authed(req,env)) return json({error:'unauthorized'},401);
          await env.DB.prepare('INSERT INTO runs(id,ran_at,status,categories_checked,new_signals,note) VALUES(?,?,?,?,?,?)')
            .bind('run-'+Date.now(),now(),body.status||'Success',body.categoriesChecked||'',body.newSignals||0,body.note||'').run();
          return json({ok:true});
        }
        if(path==='/api/sync'){
          // UI saveState bridge: update mutable fields only, never delete, never drop bot-new rows.
          for(const s of (body.signals||[])){
            await env.DB.prepare('UPDATE signals SET status=?,done_at=?,note=?,follow_up_date=?,lead_stage=?,updated_at=? WHERE id=?')
              .bind(s.status||'pending',s.doneAt||null,s.note||'',s.followUpDate||null,s.leadStage||'new',now(),s.id).run();
          }
          if(body.settings) await env.DB.prepare("INSERT OR REPLACE INTO settings(key,value) VALUES('app',?)").bind(JSON.stringify(body.settings)).run();
          if(Array.isArray(body.savedFilters)){
            await env.DB.prepare('DELETE FROM saved_filters').run();
            for(const f of body.savedFilters) await env.DB.prepare('INSERT OR REPLACE INTO saved_filters(id,name,filters_json,created_at) VALUES(?,?,?,?)')
              .bind(f.id,f.name,JSON.stringify(f.filters||{}),now()).run();
          }
          return json({ok:true});
        }
        return json({error:'not found'},404);
      }
      if(env.ASSETS) return env.ASSETS.fetch(req);
      return json({error:'not found'},404);
    }catch(e){ return json({error:String(e&&e.message||e)},500); }
}
export default { async fetch(req,env){ return withSec(await handle(req,env)); } };
