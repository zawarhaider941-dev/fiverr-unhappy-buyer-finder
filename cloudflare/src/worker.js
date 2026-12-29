// CommentRadar Cloudflare Worker — free tier. UI static assets + JSON API + D1.
const BLOCKED = ['fiverr.com','upwork.com','freelancer.com','peopleperhour.com','guru.com','linkedin.com','facebook.com','fb.com','instagram.com','x.com','twitter.com','toptal.com','99designs.com','kwork.com'];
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

// ---- 14 category bots, 24/7 staggered rotation (Asia/Karachi) ----
// Each bot runs every 12 hours; start times are about 52 minutes apart, so
// one category bot runs around the clock without hammering Fiverr.
export const BOT_SCHEDULE=[
  {
    "id": "commentradar-bot-graphics-design",
    "categoryId": "graphics-design",
    "name": "Graphics & Design Bot",
    "mainCategory": "Graphics & Design",
    "timesPKT": [
      "00:10",
      "12:10"
    ],
    "subcategoryCount": 20
  },
  {
    "id": "commentradar-bot-programming-tech",
    "categoryId": "programming-tech",
    "name": "Programming & Tech Bot",
    "mainCategory": "Programming & Tech",
    "timesPKT": [
      "01:02",
      "13:02"
    ],
    "subcategoryCount": 21
  },
  {
    "id": "commentradar-bot-digital-marketing",
    "categoryId": "digital-marketing",
    "name": "Digital Marketing Bot",
    "mainCategory": "Digital Marketing",
    "timesPKT": [
      "01:54",
      "13:54"
    ],
    "subcategoryCount": 16
  },
  {
    "id": "commentradar-bot-writing-translation",
    "categoryId": "writing-translation",
    "name": "Writing & Translation Bot",
    "mainCategory": "Writing & Translation",
    "timesPKT": [
      "02:46",
      "14:46"
    ],
    "subcategoryCount": 14
  },
  {
    "id": "commentradar-bot-video-animation",
    "categoryId": "video-animation",
    "name": "Video & Animation Bot",
    "mainCategory": "Video & Animation",
    "timesPKT": [
      "03:38",
      "15:38"
    ],
    "subcategoryCount": 14
  },
  {
    "id": "commentradar-bot-business",
    "categoryId": "business",
    "name": "Business Bot",
    "mainCategory": "Business",
    "timesPKT": [
      "04:30",
      "16:30"
    ],
    "subcategoryCount": 14
  },
  {
    "id": "commentradar-bot-music-audio",
    "categoryId": "music-audio",
    "name": "Music & Audio Bot",
    "mainCategory": "Music & Audio",
    "timesPKT": [
      "05:22",
      "17:22"
    ],
    "subcategoryCount": 10
  },
  {
    "id": "commentradar-bot-ai-services",
    "categoryId": "ai-services",
    "name": "AI Services Bot",
    "mainCategory": "AI Services",
    "timesPKT": [
      "06:14",
      "18:14"
    ],
    "subcategoryCount": 9
  },
  {
    "id": "commentradar-bot-data",
    "categoryId": "data",
    "name": "Data Bot",
    "mainCategory": "Data",
    "timesPKT": [
      "07:06",
      "19:06"
    ],
    "subcategoryCount": 8
  },
  {
    "id": "commentradar-bot-lifestyle",
    "categoryId": "lifestyle",
    "name": "Lifestyle Bot",
    "mainCategory": "Lifestyle",
    "timesPKT": [
      "07:58",
      "19:58"
    ],
    "subcategoryCount": 8
  },
  {
    "id": "commentradar-bot-consulting",
    "categoryId": "consulting",
    "name": "Consulting Bot",
    "mainCategory": "Consulting",
    "timesPKT": [
      "08:50",
      "20:50"
    ],
    "subcategoryCount": 8
  },
  {
    "id": "commentradar-bot-photography",
    "categoryId": "photography",
    "name": "Photography Bot",
    "mainCategory": "Photography",
    "timesPKT": [
      "09:42",
      "21:42"
    ],
    "subcategoryCount": 6
  },
  {
    "id": "commentradar-bot-personal-growth",
    "categoryId": "personal-growth",
    "name": "Personal Growth Bot",
    "mainCategory": "Personal Growth",
    "timesPKT": [
      "10:34",
      "22:34"
    ],
    "subcategoryCount": 6
  },
  {
    "id": "commentradar-bot-finance",
    "categoryId": "finance",
    "name": "Finance Bot",
    "mainCategory": "Finance",
    "timesPKT": [
      "11:26",
      "23:26"
    ],
    "subcategoryCount": 5
  }
];
export function nextBotRunDate(bot,from=new Date()){
  const pkt=new Date(from.getTime()+5*3600000);
  let best=null;
  for(let add=0;add<=1;add++) for(const t of bot.timesPKT){
    const [h,m]=t.split(':').map(Number);
    const c=new Date(Date.UTC(pkt.getUTCFullYear(),pkt.getUTCMonth(),pkt.getUTCDate()+add,h,m,0));
    if(c>pkt&&(!best||c<best)) best=c;
  }
  // best is PKT wall-clock stored as UTC fields; convert back to real instant.
  return new Date(best.getTime()-5*3600000);
}
export function formatPKT(date){
  const pkt=new Date(date.getTime()+5*3600000);
  const days=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  let hh=pkt.getUTCHours(); const ampm=hh>=12?'PM':'AM'; hh=hh%12||12;
  return days[pkt.getUTCDay()]+' '+pkt.getUTCDate()+' '+months[pkt.getUTCMonth()]+', '+hh+':'+String(pkt.getUTCMinutes()).padStart(2,'0')+' '+ampm+' PKT';
}
export function botStatus(signals=[],runs=[],searchQueue=[],from=new Date()){
  return BOT_SCHEDULE.map(bot=>{
    const real=signals.filter(x=>!x.isSample&&x.categoryId===bot.categoryId);
    const keys=[bot.id,bot.categoryId,bot.name,bot.mainCategory].map(x=>x.toLowerCase());
    const last=runs.find(r=>keys.some(k=>String(r.categoriesChecked||'').toLowerCase().includes(k)||String(r.note||'').toLowerCase().includes(k)))||null;
    const next=nextBotRunDate(bot,from);
    return {...bot,intervalHours:12,subcategoriesPerRun:3,
      leadsFound:real.length,pendingLeads:real.filter(x=>x.status==='pending').length,
      queued:(searchQueue||[]).filter(q=>q.categoryId===bot.categoryId).length,
      lastRunAt:last?last.ranAt:null,lastRunStatus:last?last.status:null,
      leadsFoundLastRun:last?(last.newSignals??null):null,
      nextRunAt:next.toISOString(),nextRunPKT:formatPKT(next)};
  });
}

const json = (o, s=200) => new Response(JSON.stringify(o), {status:s, headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store'}});
const now = () => new Date().toISOString();
const SEC_HEADERS={'x-frame-options':'DENY','x-content-type-options':'nosniff','referrer-policy':'no-referrer','permissions-policy':'camera=(), microphone=(), geolocation=()','strict-transport-security':'max-age=31536000; includeSubDomains','content-security-policy':"default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.tailwindcss.com https://unpkg.com https://cdn.jsdelivr.net; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: https:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"};
function withSec(res){ const h=new Headers(res.headers); for(const [k,v] of Object.entries(SEC_HEADERS)) h.set(k,v); h.delete('access-control-allow-origin'); return new Response(res.body,{status:res.status,statusText:res.statusText,headers:h}); }
const enc=new TextEncoder();
async function hmac(secret,msg){ const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']); const sig=await crypto.subtle.sign('HMAC',key,enc.encode(msg)); return btoa(String.fromCharCode(...new Uint8Array(sig))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''); }
async function sha(t){ const d=await crypto.subtle.digest('SHA-256',enc.encode(t)); return [...new Uint8Array(d)].map(b=>b.toString(16).padStart(2,'0')).join(''); }
async function safeEqual(a,b){ if(!a||!b) return false; const [ha,hb]=await Promise.all([sha(String(a)),sha(String(b))]); let diff=ha.length^hb.length; for(let i=0;i<ha.length;i++) diff|=ha.charCodeAt(i)^hb.charCodeAt(i); return diff===0; }
function cookieVal(req,name){ const c=req.headers.get('cookie')||''; for(const p of c.split(';')){ const [k,...v]=p.trim().split('='); if(k===name) return v.join('='); } return null; }
const OWNER='owner';
function randToken(n=24){ const a=new Uint8Array(n); crypto.getRandomValues(a); return btoa(String.fromCharCode(...a)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''); }
async function sessionInfo(req,env){
  const tok=cookieVal(req,'cr_session');
  if(tok&&tok.startsWith('anon.')&&tok.length>10) return {owner:OWNER,sessionId:tok.slice(5,20),anonymous:true};
  if(env.SESSION_SECRET&&tok){ const [owner,sid,exp,sig]=tok.split('.');
    if(owner===OWNER&&sid&&exp&&sig&&Number(exp)>=Date.now()&&await safeEqual(sig,await hmac(env.SESSION_SECRET,owner+'.'+sid+'.'+exp))) return {owner,sessionId:sid}; }
  return {owner:OWNER,sessionId:'anonymous',anonymous:true};
}
function csrfOk(req){
  const c=cookieVal(req,'cr_csrf'); const h=req.headers.get('x-csrf-token');
  return !!c&&!!h&&c===h;
}
function prefsFromCookie(req){
  try{ const raw=cookieVal(req,'cr_prefs'); if(!raw) return null;
    const o=JSON.parse(decodeURIComponent(raw));
    const out={};
    if(['dark','light'].includes(o.theme)) out.theme=o.theme;
    if(typeof o.accent==='string'&&/^[a-z-]{1,20}$/.test(o.accent)) out.accent=o.accent;
    if(typeof o.view==='string'&&/^[a-z-]{1,30}$/.test(o.view)) out.view=o.view;
    if(o.filters&&typeof o.filters==='object') out.filters=JSON.parse(JSON.stringify(o.filters).slice(0,800));
    return out;
  }catch{ return null; }
}
// No password gate (Zawar order 2026-12-28): anonymous session + CSRF cookies only.
const writeHits=new Map();
function writeLimited(ip){ const t=Date.now(); const r=(writeHits.get(ip)||[]).filter(x=>t-x<60000); r.push(t); writeHits.set(ip,r); return r.length>120; }
function anonCookies(req){
  const out=[];
  if(!cookieVal(req,'cr_session')) out.push('cr_session=anon.'+randToken(18)+'; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=2592000');
  if(!cookieVal(req,'cr_csrf')) out.push('cr_csrf='+randToken(24)+'; Secure; SameSite=Lax; Path=/; Max-Age=2592000');
  return out;
}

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
    sellerProfileUrl:r.seller_profile_url||(r.seller_name?'https://www.fiverr.com/'+String(r.seller_name).replace(/^@/,''):null),
    contactEmail:r._contact_email||null, contactWebsite:r._contact_website||null, contactSourceUrl:r._contact_source||null, comment:r.comment, commentedAt:r.commented_at,
    firstSeenAt:r.first_seen_at, sellerName:r.seller_name, categoryId:r.category_id,
    subcategory:r.subcategory, botCategory:r.bot_category, gigName:r.gig_name, gigUrl:r.gig_url,
    price:r.price_value, priceText:r.price_text, rating:r.rating, complaintType:r.complaint_type,
    repeatEvidence:r.repeat_evidence, score:r.score, strength:r.strength, status:r.status,
    isNew:!!r.is_new, isSample:!!r.is_sample, doneAt:r.done_at, note:r.note||'',
    followUpDate:r.follow_up_date||null, leadStage:r.lead_stage||'new',
    flagReason:r.flag_reason||null, flagColor:r.flag_color||null, flagNote:r.flag_note||'', flaggedAt:r.flagged_at||null, version:r.version??1, ownerId:r.owner_id||'owner', scoreBreakdown:[] };
}
async function getState(env,req=null){
  const sig=(await env.DB.prepare("SELECT * FROM signals WHERE owner_id='owner' ORDER BY first_seen_at ASC, id ASC").all()).results;
  const con=(await env.DB.prepare("SELECT * FROM contacts WHERE owner_id='owner' ORDER BY found_at DESC").all()).results;
  const runs=(await env.DB.prepare('SELECT * FROM runs ORDER BY ran_at DESC LIMIT 200').all()).results;
  const filters=(await env.DB.prepare("SELECT * FROM saved_filters WHERE owner_id='owner' ORDER BY created_at ASC").all()).results;
  const setRow=await env.DB.prepare("SELECT value FROM settings WHERE key IN ('app:owner','app') ORDER BY key DESC").first();
  const linked={}; for(const c of con){ if(c.signal_id&&!c.opted_out&&!linked[c.signal_id]) linked[c.signal_id]=c; }
  for(const r of sig){ const c=linked[r.id]; if(c){ r._contact_email=c.email; r._contact_source=c.source_url; r._contact_website=c.domain?('https://'+c.domain):null; } }
  const out={
    signals:sig.map(rowToSignal),
    contacts:con.map(c=>({id:c.id,business:c.business,domain:c.domain,email:c.email,sourceUrl:c.source_url,foundAt:c.found_at,optedOut:!!c.opted_out,signalId:c.signal_id||null})),
    runs:runs.map(r=>({id:r.id,ranAt:r.ran_at,status:r.status,categoriesChecked:r.categories_checked,newSignals:r.new_signals,note:r.note})),
    savedFilters:filters.map(f=>({id:f.id,name:f.name,filters:JSON.parse(f.filters_json)})),
    searchQueue:await (async()=>{ try{ await ensureSearchQueue(env);
      return (await env.DB.prepare("SELECT * FROM search_queue WHERE status='queued' ORDER BY priority DESC, requested_at ASC").all()).results
        .map(q=>({id:q.id,categoryId:q.category_id,subcategory:q.subcategory,status:q.status,priority:q.priority,requestedAt:q.requested_at,lastSearchedAt:q.requested_at,note:q.note}));
    }catch(e){ return []; } })(),
    lastSearches:await (async()=>{ try{ await ensureSearchQueue(env);
      return (await env.DB.prepare("SELECT * FROM search_queue ORDER BY requested_at DESC").all()).results
        .map(q=>({id:q.id,categoryId:q.category_id,subcategory:q.subcategory,status:q.status,priority:q.priority,requestedAt:q.requested_at,lastSearchedAt:q.requested_at,note:q.note}));
    }catch(e){ return []; } })(),
    settings:setRow?JSON.parse(setRow.value):null, prefs:req?prefsFromCookie(req):null
  };
  out.bots=botStatus(out.signals,out.runs,out.searchQueue);
  return out;
}
function statsOf(state){
  const real=state.signals.filter(s=>!s.isSample), sample=state.signals.filter(s=>s.isSample);
  const per={}; for(const s of real.filter(x=>x.status==='pending')) per[s.categoryId]=(per[s.categoryId]||0)+1;
  const flaggedReal=real.filter(s=>s.flagReason), flaggedByReason={}, flaggedByColor={};
  for(const s of flaggedReal){ flaggedByReason[s.flagReason]=(flaggedByReason[s.flagReason]||0)+1; if(s.flagColor) flaggedByColor[s.flagColor]=(flaggedByColor[s.flagColor]||0)+1; }
  return {pending:real.filter(s=>s.status==='pending').length,done:real.filter(s=>s.status==='done').length,
    flagged:flaggedReal.length, flaggedPending:flaggedReal.filter(s=>s.status==='pending').length,
    flaggedSample:sample.filter(s=>s.flagReason).length, flaggedByReason, flaggedByColor,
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
    const buyerProfileUrl=publicProfileUrl(s.buyerProfileUrl||s.buyer_profile_url,buyer);
    const sellerProfileUrl=publicProfileUrl(s.sellerProfileUrl||s.seller_profile_url,seller);
    const id=s.id||('sig-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8));
    const baseCols='id,signature,buyer_name,buyer_avatar_url,buyer_profile_url,category_id,subcategory,bot_category,seller_name,gig_name,gig_url,price_text,price_value,rating,complaint_type,comment,commented_at,first_seen_at,repeat_evidence,score,strength,status,is_new,is_sample,note,follow_up_date,lead_stage,source,created_at,updated_at';
    const baseVals=[id,sig,buyer,s.buyerAvatarUrl||s.buyer_avatar_url||null,buyerProfileUrl,catId,s.subcategory||sub,s.botCategory||s.category||null,
        seller,s.gig||s.gigName||null,s.gigUrl||null,price.text,price.value,s.rating??null,s.complaint||s.complaintType||null,s.comment,
        s.reviewDate||s.commentedAt||now(),s.firstSeenAt||now(),s.repeatEvidence||null,s.score??null,s.strength||'solid',isSample?1:0,s.source||'bot',now(),now()];
    // status/is_new/note/follow_up/lead_stage are literals in VALUES; keep placeholder count aligned:
    const ph="?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'pending',1,?,'',NULL,'new',?,?,?";
    try{
      await env.DB.prepare(`INSERT INTO signals(${baseCols},seller_profile_url) VALUES(${ph},?)`).bind(...baseVals,sellerProfileUrl).run();
    }catch(e){ // pre-0004 DB without seller_profile_url column
      await env.DB.prepare(`INSERT INTO signals(${baseCols}) VALUES(${ph})`).bind(...baseVals).run();
    }
    existing.push({id,signature:sig,buyer_name:buyer,seller_name:seller,comment:s.comment,is_sample:isSample?1:0});
    added++;
  }
  return {added,duplicates,fuzzyDuplicates};
}
async function updateSignal(env,id,fields,expectedVersion){
  const keys=Object.keys(fields); if(!keys.length) return {changed:0};
  const set=keys.map(k=>k+'=?').join(',')+',version=version+1,updated_at=?';
  const vals=[...keys.map(k=>fields[k]),now(),id];
  let sql=`UPDATE signals SET ${set} WHERE id=? AND owner_id='owner'`;
  if(expectedVersion!=null){ sql+=' AND version=?'; vals.push(expectedVersion); }
  const r=await env.DB.prepare(sql).bind(...vals).run();
  const changed=r.meta?.changes||0;
  if(!changed&&expectedVersion!=null){
    const cur=await env.DB.prepare("SELECT * FROM signals WHERE id=? AND owner_id='owner'").bind(id).first();
    if(cur) return {changed:0,conflict:true,current:rowToSignal(cur)};
  }
  return {changed};
}
async function setStatus(env,ids,status,versions={}){
  let n=0; const conflicts=[];
  for(const id of ids){ const r=await updateSignal(env,id,{status,done_at:status==='done'?now():null,is_new:0},versions[id]);
    n+=r.changed; if(r.conflict) conflicts.push(r.current); }
  return {changed:n,conflicts};
}

// ---- Flag tools ----
export const FLAG_REASONS=['hot-lead','follow-up','bad-fit','duplicate','spam','contacted','won','lost'];
export const FLAG_COLORS=['red','amber','lime','blue','purple','rose','gray'];
export const FLAG_DEFAULT_COLOR={'hot-lead':'red','follow-up':'amber','bad-fit':'gray','duplicate':'purple','spam':'rose','contacted':'blue','won':'lime','lost':'gray'};
export function validateFlag(body){
  const reason=String(body?.reason||body?.flagReason||'').trim().toLowerCase();
  if(!FLAG_REASONS.includes(reason)) return {error:'flag reason must be one of: '+FLAG_REASONS.join(', ')};
  let color=String(body?.color||body?.flagColor||'').trim().toLowerCase();
  if(!color) color=FLAG_DEFAULT_COLOR[reason];
  if(!FLAG_COLORS.includes(color)) return {error:'flag color must be one of: '+FLAG_COLORS.join(', ')};
  const note=String(body?.note??body?.flagNote??'').trim().slice(0,500);
  return {reason,color,note};
}
let _flagColsReady=false;
async function ensureFlagColumns(env){
  if(_flagColsReady) return;
  for(const col of ['flag_reason TEXT','flag_color TEXT',"flag_note TEXT DEFAULT ''",'flagged_at TEXT']){
    try{ await env.DB.prepare('ALTER TABLE signals ADD COLUMN '+col).run(); }catch(e){ /* already exists */ }
  }
  try{ await env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_signals_flag ON signals(owner_id, flag_reason, is_sample)').run(); }catch(e){}
  _flagColsReady=true;
}
async function setFlag(env,ids,flag,versions={}){
  await ensureFlagColumns(env);
  let n=0; const conflicts=[];
  for(const id of ids){
    const fields=flag?{flag_reason:flag.reason,flag_color:flag.color,flag_note:flag.note,flagged_at:now()}
                     :{flag_reason:null,flag_color:null,flag_note:'',flagged_at:null};
    const r=await updateSignal(env,id,fields,versions[id]);
    n+=r.changed; if(r.conflict) conflicts.push(r.current);
  }
  return {changed:n,conflicts};
}
function authed(req,env){
  const t=env.BOT_TOKEN; if(!t) return false;
  return (req.headers.get('authorization')||'')==='Bearer '+t;
}

// ---- Public Business Contact Finder (legal, public-only) ----
// Only emails literally published in HTML/mailto on the business's own site.
// No guessing, no deobfuscation, no marketplace/social scraping.
export function publicProfileUrl(url, username){
  const u=String(url||'').trim();
  if(/^https:\/\/www\.fiverr\.com\/[A-Za-z0-9_.-]+\/?$/.test(u)) return u.replace(/\/$/,'');
  const name=String(username||'').trim().replace(/^@/,'');
  if(/^[A-Za-z0-9_.-]+$/.test(name)) return 'https://www.fiverr.com/'+name;
  return null;
}
const MULTI_TLD=new Set(['co.uk','org.uk','com.au','net.au','co.nz','com.br','co.in','com.pk','co.za','com.sg','com.mx','co.jp','com.tr','com.ar','com.co']);
export function registrableDomain(host){
  const h=String(host||'').toLowerCase().replace(/\.$/,''); const parts=h.split('.');
  if(parts.length<=2) return h;
  return MULTI_TLD.has(parts.slice(-2).join('.'))?parts.slice(-3).join('.'):parts.slice(-2).join('.');
}
export function isBlockedHost(host){
  const h=String(host||'').toLowerCase().replace(/\.$/,'');
  return BLOCKED.some(d=>h===d||h.endsWith('.'+d));
}
export function isPrivateHost(host){
  let h=String(host||'').toLowerCase().replace(/\.$/,'').replace(/^\[|\]$/g,'');
  if(h==='localhost'||h.endsWith('.localhost')||h.endsWith('.local')||h.endsWith('.internal')||h==='metadata.google.internal'||h==='instance-data') return true;
  const v4=h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if(v4){ const [a,b]=[Number(v4[1]),Number(v4[2])];
    if(a===0||a===10||a===127||a>=224) return true;
    if(a===172&&b>=16&&b<=31) return true;
    if(a===192&&b===168) return true;
    if(a===169&&b===254) return true;               // link-local / cloud metadata
    if(a===192&&b===0) return true;
    if(a===198&&(b===18||b===19||b===51)) return true;
    if(a===203&&b===0) return true;
    return false; }
  if(h.includes(':')){ // IPv6 literal
    if(h==='::1'||h==='::') return true;
    if(/^fe[89ab]/.test(h)||/^f[cd]/.test(h)||h.startsWith('ff')) return true;
    if(h.startsWith('2001:db8')) return true;
    const mapped=h.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/); if(mapped) return isPrivateHost(mapped[1]);
    return false; }
  return false;
}
export function validateFinderUrl(raw){
  let t=String(raw||'').trim(); if(!t) return {error:'empty URL'};
  if(!/^[a-z][a-z0-9+.-]*:/i.test(t)) t='https://'+t;
  let u; try{ u=new URL(t); }catch{ return {error:'invalid URL'}; }
  if(u.protocol!=='http:'&&u.protocol!=='https:') return {error:'only http/https URLs are allowed',blocked:true};
  if(u.username||u.password) return {error:'URLs with credentials are blocked',blocked:true};
  if(u.port&&u.port!=='80'&&u.port!=='443') return {error:'non-standard ports are blocked',blocked:true};
  const host=u.hostname.toLowerCase();
  if(isBlockedHost(host)) return {error:'marketplace/social domain blocked: '+host,blocked:true};
  if(isPrivateHost(host)) return {error:'private/local address blocked (SSRF guard): '+host,blocked:true};
  if(!host.includes('.')&&!host.includes(':')) return {error:'invalid host: '+host};
  u.hash=''; return {url:u};
}
const JUNK_LOCAL=new Set(['noreply','no-reply','donotreply','do-not-reply','no_reply','postmaster','mailer-daemon','bounce','bounces','test','testing','demo','sample','placeholder','your','you','name','email','username','user','someone','anyone','info@example','admin@example','lorem','ipsum','sentry','abuse','webmaster@example']);
const JUNK_DOMAIN=['example.com','example.org','example.net','example','yourdomain.com','your-domain.com','domain.com','email.com','mysite.com','website.com','company.com','test.com','localhost','sentry.io','wixpress.com','cloudflare.com','googleapis.com','gstatic.com','schema.org','w3.org','wordpress.org','gravatar.com'];
export function isJunkEmail(email){
  const e=String(email||'').toLowerCase(); const [local,domain]=e.split('@');
  if(!local||!domain||!domain.includes('.')) return true;
  if(JUNK_LOCAL.has(local)) return true;
  if(/^(no-?reply|do-?not-?reply)/.test(local)) return true;
  if(local.includes('placeholder')||local.includes('yourname')||local.includes('your-name')||local.includes('your_email')) return true;
  if(JUNK_DOMAIN.some(d=>domain===d||domain.endsWith('.'+d))) return true;
  if(/(^|\.)example\./.test(domain)||domain.endsWith('.example')||domain.endsWith('.test')||domain.endsWith('.invalid')||domain.endsWith('.local')) return true;
  if(/\.(png|jpe?g|gif|svg|webp|css|js|ico|woff2?)$/.test(domain)) return true;
  if(/@\d+x$/.test(e)||local.endsWith('@2x')) return true;
  return false;
}
export function extractEmails(html){
  const out=new Set(); const text=String(html||'');
  for(const m of text.matchAll(/mailto:([^"'<>\s?]+)/gi)){
    let e=m[1]; try{ e=decodeURIComponent(e); }catch{}
    e=e.trim().toLowerCase().replace(/[.,;:]+$/,'');
    if(/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(e)&&!isJunkEmail(e)) out.add(e);
  }
  for(const m of text.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)){
    const e=m[0].toLowerCase().replace(/[.,;:]+$/,'');
    if(!isJunkEmail(e)) out.add(e);
  }
  return [...out];
}
export function robotsDisallows(robotsText, path){
  // Simple robots.txt: groups for * or CommentRadar; longest matching rule wins.
  let best=null;
  const all=[];
  let curAgents=[], curRules=[], seenRule=false;
  const commit=()=>{ if(curAgents.some(a=>a==='*'||a==='commentradar')) all.push(...curRules); curAgents=[]; curRules=[]; seenRule=false; };
  for(const rawLine of String(robotsText||'').split(/\r?\n/)){
    const line=rawLine.replace(/#.*$/,'').trim(); if(!line) continue;
    const i=line.indexOf(':'); if(i<0) continue;
    const key=line.slice(0,i).trim().toLowerCase(), val=line.slice(i+1).trim();
    if(key==='user-agent'){ if(seenRule) commit(); curAgents.push(val.toLowerCase()); }
    else if(key==='disallow'||key==='allow'){ seenRule=true; if(val) curRules.push({allow:key==='allow',path:val}); }
  }
  commit();
  for(const r of all){
    const pat=r.path.replace(/\$$/,'');
    if(path.startsWith(pat.replace(/\*.*$/,''))||pat==='/'||path===pat){
      const len=pat.length;
      if(!best||len>best.len||(len===best.len&&r.allow)) best={len,allow:r.allow};
    }
  }
  return best?!best.allow:false;
}
async function fetchLimited(url, fetchFn, siteDomain){
  // Manual redirects (max 3); every hop re-validated, must stay on same site domain.
  let current=url;
  for(let hop=0;hop<=3;hop++){
    const v=validateFinderUrl(current.href);
    if(v.error) return {blocked:true,error:v.error};
    if(registrableDomain(current.hostname)!==siteDomain) return {blocked:true,error:'redirect to a different domain blocked: '+current.hostname};
    const ctl=new AbortController(); const timer=setTimeout(()=>ctl.abort(),8000);
    let res;
    try{
      res=await fetchFn(current.href,{redirect:'manual',signal:ctl.signal,headers:{'user-agent':'CommentRadarBot/1.0 (+public contact finder; respects robots.txt)','accept':'text/html,application/xhtml+xml,text/plain'}});
    }catch(e){ clearTimeout(timer); return {error:(e&&e.name==='AbortError')?'timeout after 8s':'fetch failed: '+String(e&&e.message||e)}; }
    clearTimeout(timer);
    if([301,302,303,307,308].includes(res.status)){
      const loc=res.headers.get('location'); if(!loc) return {error:'redirect without location ('+res.status+')'};
      if(hop===3) return {error:'too many redirects'};
      try{ current=new URL(loc,current.href); }catch{ return {error:'invalid redirect location'}; }
      continue;
    }
    if(res.status===403||res.status===429) return {status:res.status,stop:true,error:'site returned '+res.status+' — stopped for this site'};
    if(res.status<200||res.status>=300) return {status:res.status,error:'HTTP '+res.status};
    const ct=(res.headers.get('content-type')||'').toLowerCase();
    if(ct&&!/text\/html|application\/xhtml|text\/plain/.test(ct)) return {status:res.status,error:'not HTML ('+ct.split(';')[0]+')'};
    const declared=Number(res.headers.get('content-length')||0);
    if(declared>1048576) return {status:res.status,error:'page larger than 1MB — skipped'};
    let text='';
    if(res.body&&typeof res.body.getReader==='function'){
      const reader=res.body.getReader(); const dec=new TextDecoder(); let total=0;
      while(true){ const {done,value}=await reader.read(); if(done) break;
        total+=value.byteLength; if(total>1048576){ try{await reader.cancel();}catch{} return {status:res.status,error:'page larger than 1MB — skipped'}; }
        text+=dec.decode(value,{stream:true}); }
      text+=dec.decode();
    }else{ text=await res.text(); if(text.length>1048576) text=text.slice(0,1048576); }
    return {status:res.status,text,finalUrl:current.href};
  }
  return {error:'too many redirects'};
}
export async function runContactFinder(env, urls, fetchFn=fetch, signalId=null){
  const results=[];
  const existing=(await env.DB.prepare("SELECT * FROM contacts WHERE owner_id='owner'").all()).results;
  const byEmail=new Map(existing.map(c=>[String(c.email||'').toLowerCase(),c]));
  const suppressedDomains=new Set(existing.filter(c=>c.opted_out).map(c=>String(c.domain||'').toLowerCase()));
  const suppressedEmails=new Set(existing.filter(c=>c.opted_out).map(c=>String(c.email||'').toLowerCase()));
  for(const raw of urls){
    const entry={url:String(raw),site:null,status:'error',found:[],blocked:null,errors:[],pagesChecked:[]};
    results.push(entry);
    const v=validateFinderUrl(raw);
    if(v.error){ entry.status=v.blocked?'blocked':'error'; entry.blocked=v.blocked?v.error:null; if(!v.blocked) entry.errors.push(v.error); continue; }
    const origin=v.url.origin, domain=registrableDomain(v.url.hostname);
    entry.site=domain;
    if(suppressedDomains.has(domain)){ entry.status='suppressed'; entry.blocked='domain is on the opt-out / suppression list'; continue; }
    // robots.txt first; disallow / (or the page path) is respected.
    let robots='';
    const rb=await fetchLimited(new URL(origin+'/robots.txt'),fetchFn,domain);
    if(rb.text) robots=rb.text;
    else if(rb.stop){ entry.errors.push('robots.txt: '+rb.error); entry.status='error'; continue; }
    if(robots&&robotsDisallows(robots,'/')){ entry.status='blocked'; entry.blocked='robots.txt disallows crawling this site'; continue; }
    const paths=['/','/contact','/contact-us'];
    const foundMap=new Map();
    let stopped=false;
    for(const path of paths){
      if(robots&&robotsDisallows(robots,path)) continue;
      const pageUrl=new URL(origin+path);
      const r=await fetchLimited(pageUrl,fetchFn,domain);
      entry.pagesChecked.push(path);
      if(r.blocked){ entry.errors.push(path+': '+r.error); continue; }
      if(r.stop){ entry.errors.push(path+': '+r.error); stopped=true; break; }
      if(r.error){ if(path==='/') entry.errors.push(path+': '+r.error); continue; }
      for(const email of extractEmails(r.text)){
        if(!foundMap.has(email)) foundMap.set(email,r.finalUrl||pageUrl.href);
      }
    }
    for(const [email,sourceUrl] of foundMap){
      const item={email,sourceUrl,sameDomain:registrableDomain(email.split('@')[1])===domain,saved:false,alreadySaved:false,suppressed:false};
      if(suppressedEmails.has(email)||suppressedDomains.has(domain)){ item.suppressed=true; entry.found.push(item); continue; }
      const ex=byEmail.get(email);
      if(ex){ item.alreadySaved=true; item.saved=true;
        if(signalId&&!ex.signal_id){ try{ await env.DB.prepare("UPDATE contacts SET signal_id=? WHERE id=? AND owner_id='owner'").bind(signalId,ex.id).run(); ex.signal_id=signalId; }catch{} }
        entry.found.push(item); continue; }
      const id='ct-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7);
      const biz=domain.split('.')[0].replace(/[-_]/g,' ').replace(/\b\w/g,m=>m.toUpperCase());
      try{
        await env.DB.prepare("INSERT OR IGNORE INTO contacts(id,business,domain,email,source_url,found_at,opted_out,owner_id,signal_id) VALUES(?,?,?,?,?,?,0,'owner',?)")
          .bind(id,biz,domain,email,sourceUrl,now(),signalId||null).run();
      }catch(e){ // pre-0004 DB without signal_id
        await env.DB.prepare("INSERT OR IGNORE INTO contacts(id,business,domain,email,source_url,found_at,opted_out,owner_id) VALUES(?,?,?,?,?,?,0,'owner')")
          .bind(id,biz,domain,email,sourceUrl,now()).run();
      }
      byEmail.set(email,{id,email,domain,signal_id:signalId||null,opted_out:0});
      item.saved=true; entry.found.push(item);
    }
    entry.status=entry.found.length?'found':(stopped||entry.errors.length?'error':'none');
  }
  const found=results.flatMap(r=>r.found.map(f=>({site:r.site,...f})));
  return {ok:true,results,found,
    blocked:results.filter(r=>r.blocked).map(r=>({url:r.url,reason:r.blocked})),
    errors:results.flatMap(r=>r.errors.map(e=>({url:r.url,error:e}))),
    totals:{sites:results.length,found:found.length,saved:found.filter(f=>f.saved&&!f.alreadySaved).length,
      alreadySaved:found.filter(f=>f.alreadySaved).length,suppressed:found.filter(f=>f.suppressed).length,
      blocked:results.filter(r=>r.blocked).length,errors:results.reduce((n,r)=>n+r.errors.length,0)}};
}
const finderHits=new Map();
function finderLimited(ip){ const t=Date.now(); const r=(finderHits.get(ip)||[]).filter(x=>t-x<60000); r.push(t); finderHits.set(ip,r); return r.length>20; }

// ---- Public Profile Finder (Sherlock-style, manual, public-only) ----
// Checks whether the same username exists as a public profile URL on a fixed
// allowlist of ~20 sites. Status only: no page content is read or stored, no
// login, no email/phone. A match is a POSSIBLE match only — the same username
// does not prove it is the same person. LinkedIn is never fetched (manual
// public search link only).
export const PROFILE_SITES=[
  {site:'github',label:'GitHub',url:u=>'https://github.com/'+u},
  {site:'gitlab',label:'GitLab',url:u=>'https://gitlab.com/'+u},
  {site:'x',label:'X',url:u=>'https://x.com/'+u},
  {site:'instagram',label:'Instagram',url:u=>'https://www.instagram.com/'+u+'/'},
  {site:'facebook',label:'Facebook',url:u=>'https://www.facebook.com/'+u},
  {site:'youtube',label:'YouTube',url:u=>'https://www.youtube.com/@'+u},
  {site:'tiktok',label:'TikTok',url:u=>'https://www.tiktok.com/@'+u},
  {site:'pinterest',label:'Pinterest',url:u=>'https://www.pinterest.com/'+u+'/'},
  {site:'reddit',label:'Reddit',url:u=>'https://www.reddit.com/user/'+u},
  {site:'medium',label:'Medium',url:u=>'https://medium.com/@'+u},
  {site:'devto',label:'DEV Community',url:u=>'https://dev.to/'+u},
  {site:'behance',label:'Behance',url:u=>'https://www.behance.net/'+u},
  {site:'dribbble',label:'Dribbble',url:u=>'https://dribbble.com/'+u},
  {site:'producthunt',label:'Product Hunt',url:u=>'https://www.producthunt.com/@'+u},
  {site:'twitch',label:'Twitch',url:u=>'https://www.twitch.tv/'+u},
  {site:'spotify',label:'Spotify',url:u=>'https://open.spotify.com/user/'+u},
  {site:'soundcloud',label:'SoundCloud',url:u=>'https://soundcloud.com/'+u},
  {site:'aboutme',label:'about.me',url:u=>'https://about.me/'+u},
  {site:'linktree',label:'Linktree',url:u=>'https://linktr.ee/'+u},
  {site:'fiverr',label:'Fiverr',url:u=>'https://www.fiverr.com/'+u},
];

// Maigret-style deep mode: more public URL patterns, URL/status only.
// No dossier, no recursion, no extracted data, no email/phone, no LinkedIn fetch.
export const PROFILE_SITES_DEEP_EXTRA=[
  {site:'threads',label:'Threads',url:u=>'https://www.threads.net/@'+u},
  {site:'telegram',label:'Telegram',url:u=>'https://t.me/'+u},
  {site:'snapchat',label:'Snapchat',url:u=>'https://www.snapchat.com/add/'+u},
  {site:'hashnode',label:'Hashnode',url:u=>'https://hashnode.com/@'+u},
  {site:'substack',label:'Substack',url:u=>'https://'+u+'.substack.com/'},
  {site:'codepen',label:'CodePen',url:u=>'https://codepen.io/'+u},
  {site:'codesandbox',label:'CodeSandbox',url:u=>'https://codesandbox.io/u/'+u},
  {site:'replit',label:'Replit',url:u=>'https://replit.com/@'+u},
  {site:'kaggle',label:'Kaggle',url:u=>'https://www.kaggle.com/'+u},
  {site:'huggingface',label:'Hugging Face',url:u=>'https://huggingface.co/'+u},
  {site:'npm',label:'npm',url:u=>'https://www.npmjs.com/~'+u},
  {site:'hackernews',label:'Hacker News',url:u=>'https://news.ycombinator.com/user?id='+u},
  {site:'quora',label:'Quora',url:u=>'https://www.quora.com/profile/'+u},
  {site:'artstation',label:'ArtStation',url:u=>'https://www.artstation.com/'+u},
  {site:'deviantart',label:'DeviantArt',url:u=>'https://www.deviantart.com/'+u},
  {site:'flickr',label:'Flickr',url:u=>'https://www.flickr.com/people/'+u+'/'},
  {site:'unsplash',label:'Unsplash',url:u=>'https://unsplash.com/@'+u},
  {site:'pexels',label:'Pexels',url:u=>'https://www.pexels.com/@'+u+'/'},
  {site:'vimeo',label:'Vimeo',url:u=>'https://vimeo.com/'+u},
  {site:'dailymotion',label:'Dailymotion',url:u=>'https://www.dailymotion.com/'+u},
  {site:'rumble',label:'Rumble',url:u=>'https://rumble.com/user/'+u},
  {site:'odysee',label:'Odysee',url:u=>'https://odysee.com/@'+u},
  {site:'mixcloud',label:'Mixcloud',url:u=>'https://www.mixcloud.com/'+u+'/'},
  {site:'bandcamp',label:'Bandcamp',url:u=>'https://bandcamp.com/'+u},
  {site:'genius',label:'Genius',url:u=>'https://genius.com/'+u},
  {site:'lastfm',label:'Last.fm',url:u=>'https://www.last.fm/user/'+u},
  {site:'letterboxd',label:'Letterboxd',url:u=>'https://letterboxd.com/'+u+'/'},
  {site:'goodreads',label:'Goodreads',url:u=>'https://www.goodreads.com/'+u},
  {site:'wattpad',label:'Wattpad',url:u=>'https://www.wattpad.com/user/'+u},
  {site:'patreon',label:'Patreon',url:u=>'https://www.patreon.com/'+u},
  {site:'kofi',label:'Ko-fi',url:u=>'https://ko-fi.com/'+u},
  {site:'buymeacoffee',label:'Buy Me a Coffee',url:u=>'https://buymeacoffee.com/'+u},
  {site:'gumroad',label:'Gumroad',url:u=>'https://'+u+'.gumroad.com/'},
  {site:'etsy',label:'Etsy',url:u=>'https://www.etsy.com/shop/'+u},
  {site:'ebay',label:'eBay',url:u=>'https://www.ebay.com/usr/'+u},
  {site:'freelancer',label:'Freelancer',url:u=>'https://www.freelancer.com/u/'+u},
  {site:'guru',label:'Guru',url:u=>'https://www.guru.com/freelancers/'+u},
  {site:'peopleperhour',label:'PeoplePerHour',url:u=>'https://www.peopleperhour.com/freelancer/'+u},
  {site:'contra',label:'Contra',url:u=>'https://contra.com/'+u},
  {site:'wellfound',label:'Wellfound',url:u=>'https://wellfound.com/u/'+u},
  {site:'crunchbase',label:'Crunchbase',url:u=>'https://www.crunchbase.com/person/'+u},
  {site:'carrd',label:'Carrd',url:u=>'https://'+u+'.carrd.co/'},
  {site:'beacons',label:'Beacons',url:u=>'https://beacons.ai/'+u},
  {site:'stan',label:'Stan Store',url:u=>'https://stan.store/'+u},
  {site:'steam',label:'Steam',url:u=>'https://steamcommunity.com/id/'+u},
  {site:'chess',label:'Chess.com',url:u=>'https://www.chess.com/member/'+u},
  {site:'lichess',label:'Lichess',url:u=>'https://lichess.org/@/'+u},
  {site:'anilist',label:'AniList',url:u=>'https://anilist.co/user/'+u+'/'},
  {site:'trakt',label:'Trakt',url:u=>'https://trakt.tv/users/'+u},
  {site:'untappd',label:'Untappd',url:u=>'https://untappd.com/user/'+u},
  {site:'keybase',label:'Keybase',url:u=>'https://keybase.io/'+u},
  {site:'gravatar',label:'Gravatar',url:u=>'https://gravatar.com/'+u},
  {site:'wordpress',label:'WordPress.com',url:u=>'https://'+u+'.wordpress.com/'},
  {site:'blogger',label:'Blogger',url:u=>'https://www.blogger.com/profile/'+u},
  {site:'tumblr',label:'Tumblr',url:u=>'https://www.tumblr.com/'+u},
  {site:'mastodon',label:'Mastodon.social',url:u=>'https://mastodon.social/@'+u},
  {site:'bluesky',label:'Bluesky',url:u=>'https://bsky.app/profile/'+u+'.bsky.social'},
  {site:'500px',label:'500px',url:u=>'https://500px.com/p/'+u},
  {site:'pixabay',label:'Pixabay',url:u=>'https://pixabay.com/users/'+u+'/'},
  {site:'tenor',label:'Tenor',url:u=>'https://tenor.com/users/'+u},
];
export const PROFILE_SITES_DEEP=[...PROFILE_SITES,...PROFILE_SITES_DEEP_EXTRA];

const PROFILE_HOSTS=new Set(PROFILE_SITES_DEEP.map(s=>new URL(s.url('username')).hostname));
const PROFILE_BASE_HOSTS=new Set([...PROFILE_HOSTS].filter(h=>h.startsWith('username.')).map(h=>h.slice('username.'.length)));
export function isProfileHostAllowed(host){ const h=String(host||'').toLowerCase();
  if(PROFILE_HOSTS.has(h)) return true;
  // username-subdomain sites (Substack/Gumroad/Carrd/WordPress): one label under the base host only.
  return [...PROFILE_BASE_HOSTS].some(b=>h.endsWith('.'+b)&&h.slice(0,-(b.length+1)).split('.').length===1); }
export function sanitizeProfileUsername(raw){
  const u=String(raw||'').trim().replace(/^@/,'');
  if(!/^[A-Za-z0-9_.-]{2,40}$/.test(u)) return null;
  if(u.startsWith('.')||u.endsWith('.')||u.includes('..')) return null; // path traversal / dot-only
  return u;
}
async function checkProfileSite(site,username,fetchFn){
  const url=site.url(encodeURIComponent(username));
  const out={site:site.site,label:site.label,url,status:'unknown',httpStatus:null};
  // SSRF guard: fixed allowlist hostnames only, https only, never private IPs.
  let parsed; try{ parsed=new URL(url); }catch{ return out; }
  if(parsed.protocol!=='https:'||!isProfileHostAllowed(parsed.hostname)||isPrivateHost(parsed.hostname)) return out;
  for(const method of ['HEAD','GET']){
    const ctl=new AbortController(); const timer=setTimeout(()=>ctl.abort(),5000);
    let res;
    try{
      res=await fetchFn(url,{method,redirect:'manual',signal:ctl.signal,
        headers:{'user-agent':'CommentRadarBot/1.0 (+public profile check; status only)','accept':'text/html'}});
    }catch{ clearTimeout(timer); return out; } // timeout/network: unknown, never guessed
    clearTimeout(timer);
    out.httpStatus=res.status;
    try{ if(res.body) await res.body.cancel(); }catch{} // status only, content never read
    if((res.status===405||res.status===501)&&method==='HEAD') continue; // HEAD unsupported: one GET retry
    if(res.status===200){ out.status='found'; return out; }
    if(res.status===404||res.status===410){ out.status='not_found'; return out; }
    if([301,302,303,307,308].includes(res.status)){
      const loc=res.headers.get('location')||'';
      let dest=null; try{ dest=new URL(loc,url); }catch{}
      if(dest&&dest.hostname===parsed.hostname){
        const p=dest.pathname.toLowerCase();
        if(p==='/'||/\/(login|signup|sign-up|auth|accounts\/login)/.test(p)) out.status='not_found';
        else if(p.includes(username.toLowerCase())) out.status='found';
      }
      return out; // redirects are never followed
    }
    return out; // 401/403/429/5xx etc: site blocked the check -> unknown
  }
  return out;
}
export async function runProfileFinder(rawUsername,fetchFn=fetch,mode='fast'){
  const username=sanitizeProfileUsername(rawUsername);
  if(!username) return {ok:false,error:'invalid username: use 2-40 letters, numbers, dot, dash or underscore'};
  const deepMode=mode==='deep';
  const sites=deepMode?PROFILE_SITES_DEEP:PROFILE_SITES;
  const results=new Array(sites.length);
  let next=0;
  async function worker(){ while(next<sites.length){ const i=next++; results[i]=await checkProfileSite(sites[i],username,fetchFn); } }
  await Promise.all(Array.from({length:deepMode?8:5},worker)); // concurrency limited
  const order={found:0,unknown:1,not_found:2};
  results.sort((a,b)=>order[a.status]-order[b.status]||a.label.localeCompare(b.label));
  return {ok:true,username,mode:deepMode?'deep':'fast',results,
    linkedinSearchUrl:'https://www.linkedin.com/search/results/people/?keywords='+encodeURIComponent(username),
    warning:'Possible matches only. The same username does not prove it is the same person. Confirm manually before using any link.',
    totals:{checked:results.length,found:results.filter(r=>r.status==='found').length,
      notFound:results.filter(r=>r.status==='not_found').length,unknown:results.filter(r=>r.status==='unknown').length}};
}
const profileHits=new Map();
function profileLimited(key){ const t=Date.now(); const r=(profileHits.get(key)||[]).filter(x=>t-x<60000); r.push(t); profileHits.set(key,r); return r.length>10; }


// ---- Search Leads per category (fresh lead search, honest pipeline) ----
// Clicking Search Leads runs the public review-research pipeline for one
// subcategory, signed out, robots.txt respected, no account, no contact
// harvesting. Fiverr robots.txt currently disallows /search/, so a live
// search cannot run from the Worker: the category is queued with priority
// for the category bots (14 bots, 24/7 staggered; researches public indexed gig pages)
// and the result says so honestly. No fake leads are ever created here.
export const LEAD_CATEGORIES={
  'graphics-design':['Logo Design','Brand Style Guides','Business Cards & Stationery','Illustration','Website Design','App Design','UX Design','Landing Page Design','Icon Design','Packaging & Label Design','Book Design','Album Cover Design','Social Media Design','Poster & Flyer Design','Brochure Design','Presentation Design','Infographic Design','T-Shirts & Merchandise'],
  'programming-tech':['WordPress Development','Website Development','Shopify Development','E-Commerce Development','Custom Websites','Landing Pages','Mobile App Development','Web Application','Bug Fixes','Speed Optimization','API & Integrations','Cybersecurity & Data Protection','Blockchain & Cryptocurrency','QA & Review','DevOps & Cloud','Bot Development'],
  'digital-marketing':['SEO','Local SEO','Technical SEO','Social Media Marketing','Paid Social Media','Search Engine Marketing (SEM)','Google Ads','Email Marketing','Content Marketing','Video Marketing','Affiliate Marketing','Influencer Marketing','Web Analytics','Conversion Rate Optimization'],
  'writing-translation':['Articles & Blog Posts','Website Content','Product Descriptions','Sales Copy','Email Copy','Ad Copy','UX Writing','Technical Writing','Press Releases','Ghostwriting','Resume Writing','Proofreading & Editing','Translation'],
  'video-animation':['Video Editing','Short-Form Video Ads','Social Media Videos','YouTube Video Editing','Explainer Videos','Logo Animation','Motion Graphics','3D Product Animation','UGC Videos','Subtitles & Captions','Color Grading','Video Intros & Outros','Slideshow Videos','Spokesperson Videos'],
  'business':['Virtual Assistant','E-Commerce Management','Project Management','Product Research','Lead Generation','Market Research','Business Plans','Customer Care','CRM Management','Sales Funnel Setup','Supply Chain Management','Event Management','ERP Management'],
  'music-audio':['Voice Over','Mixing & Mastering','Music Production','Podcast Production','Podcast Editing','Audio Editing','Jingles & Intros','Sound Design','Songwriting','Singers & Vocalists','Audiobook Production'],
  'ai-services':['AI Applications','AI Chatbots','AI Integrations','AI Automation','AI Agents','AI Content Editing','AI Video Art','AI Image Generation','Prompt Engineering','AI Consulting'],
  'data':['Data Analytics','Data Visualization','Data Engineering','Data Entry','Data Scraping','Data Processing','Databases','Data Formatting','Machine Learning'],
  'lifestyle':['Online Tutoring','Travel Planning','Fitness Lessons','Nutrition Coaching','Fashion & Style','Gaming Coaching','Arts & Crafts','Event Styling','Astrology & Readings'],
  'consulting':['Business Consulting','Marketing Strategy','Tech Consulting','HR Consulting','Legal Consulting','Sales Consulting','E-Commerce Consulting','Financial Consulting','Sustainability Consulting'],
  'photography':['Product Photography','Lifestyle Photography','Fashion Photography','Real Estate Photography','Food Photography','Event Photography','Portrait Photography','Photo Retouching'],
  'personal-growth':['Life Coaching','Career Counseling','Interview Prep','LinkedIn Optimization','Public Speaking','Productivity Coaching','Mindfulness Coaching','Study Skills'],
  'finance':['Accounting & Bookkeeping','Tax Consulting','Financial Modeling','Fractional CFO','Corporate Finance','Payroll Management','Audit & Risk']
};
export function resolveLeadCategory(body){
  let categoryId=String(body?.categoryId||body?.category||'').trim().toLowerCase();
  let subcategory=String(body?.subcategory||'').trim();
  if(CAT_MAP[categoryId]&&!LEAD_CATEGORIES[categoryId]){ const m=CAT_MAP[categoryId]; subcategory=subcategory||m[1]; categoryId=m[0]; }
  if(!LEAD_CATEGORIES[categoryId]) return {error:'unknown category: '+categoryId};
  if(subcategory){
    const hit=LEAD_CATEGORIES[categoryId].find(x=>x.toLowerCase()===subcategory.toLowerCase());
    if(!hit) return {error:'unknown subcategory for '+categoryId+': '+subcategory};
    subcategory=hit;
  }
  return {categoryId,subcategory:subcategory||null};
}
let _queueReady=false;
async function ensureSearchQueue(env){
  if(_queueReady) return;
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS search_queue(
    id TEXT PRIMARY KEY, category_id TEXT NOT NULL, subcategory TEXT,
    status TEXT NOT NULL DEFAULT 'queued', priority INTEGER NOT NULL DEFAULT 1,
    requested_at TEXT NOT NULL, note TEXT DEFAULT '',
    UNIQUE(category_id, subcategory))`).run();
  _queueReady=true;
}
export async function queueLeadSearch(env,categoryId,subcategory,note){
  await ensureSearchQueue(env);
  const id='sq-'+categoryId+'-'+norm(subcategory||'all').replace(/ /g,'-');
  await env.DB.prepare(`INSERT INTO search_queue(id,category_id,subcategory,status,priority,requested_at,note)
    VALUES(?,?,?,'queued',1,?,?)
    ON CONFLICT(category_id,subcategory) DO UPDATE SET status='queued',priority=1,requested_at=excluded.requested_at,note=excluded.note`)
    .bind(id,categoryId,subcategory||null,now(),note||'').run();
  return id;
}
const leadSearchHits=new Map();
export function leadSearchLimited(key,windowMs=600000){
  const t=Date.now(); const prev=leadSearchHits.get(key)||0;
  if(t-prev<windowMs) return Math.ceil((windowMs-(t-prev))/1000);
  leadSearchHits.set(key,t); return 0;
}
export function nextBotRunPKT(from=new Date(),categoryId=null){
  const bots=categoryId?BOT_SCHEDULE.filter(b=>b.categoryId===categoryId):BOT_SCHEDULE;
  const next=bots.map(b=>nextBotRunDate(b,from)).sort((a,b)=>a-b)[0];
  return formatPKT(next);
}
export async function runLeadSearch(env,body,fetchFn=fetch){
  const r=resolveLeadCategory(body||{});
  if(r.error) return {ok:false,error:r.error,status:400};
  const {categoryId,subcategory}=r;
  const label=subcategory||categoryId;
  // Existing real leads in this slice = already known (duplicates would be skipped).
  let alreadyKnown=0;
  try{
    const row=subcategory
      ? await env.DB.prepare("SELECT COUNT(*) AS n FROM signals WHERE owner_id='owner' AND is_sample=0 AND category_id=? AND subcategory=?").bind(categoryId,subcategory).first()
      : await env.DB.prepare("SELECT COUNT(*) AS n FROM signals WHERE owner_id='owner' AND is_sample=0 AND category_id=?").bind(categoryId).first();
    alreadyKnown=row?.n||0;
  }catch(e){}
  // Robots first, signed out. Search paths are checked before any fetch of them.
  let robotsText='', robotsError=null;
  try{
    const ctl=new AbortController(); const timer=setTimeout(()=>ctl.abort(),8000);
    const res=await fetchFn('https://www.fiverr.com/robots.txt',{signal:ctl.signal,headers:{'user-agent':'CommentRadarBot/1.0 (+public lead search; respects robots.txt)','accept':'text/plain'}});
    clearTimeout(timer);
    if(res.status===403||res.status===429) robotsError='Fiverr returned '+res.status+' for robots.txt (bot check)';
    else if(res.ok) robotsText=await res.text();
    else robotsError='robots.txt HTTP '+res.status;
  }catch(e){ robotsError='robots.txt fetch failed: '+String(e&&e.message||e); }
  const searchPath='/search/gigs?query='+encodeURIComponent(label);
  const blocked=robotsError?robotsError:(robotsDisallows(robotsText,'/search/')||robotsDisallows(robotsText,searchPath)
    ? 'Fiverr robots.txt disallows /search/, live search cannot run from here' : null);
  if(blocked){
    const queueId=await queueLeadSearch(env,categoryId,subcategory,blocked);
    try{ await env.DB.prepare('INSERT INTO runs(id,ran_at,status,categories_checked,new_signals,note) VALUES(?,?,?,?,?,?)')
      .bind('run-'+Date.now(),now(),'Queued',label,0,'Search Leads: '+blocked+'. Queued priority for next bot run.').run(); }catch(e){}
    return {ok:true,status:'queued',queued:true,priority:true,queueId,categoryId,subcategory,nextRunPKT:nextBotRunPKT(new Date(),categoryId),
      newFound:0,alreadyKnown,checkedSellers:0,checkedReviews:0,reason:blocked,
      message:'Bot ko "'+label+'" mein specially bhej diya hai. Agle run mein bot sab se pehle isi category ko search karega aur fresh leads Pending mein dalega. Next category bot run approx '+nextBotRunPKT(new Date(),categoryId)+'; priority queue is checked first by every bot.'};
  }
  // Robots allows search (not the case today): we still never invent leads.
  // Queue for the research bot, which parses public gig reviews with proof.
  const queueId=await queueLeadSearch(env,categoryId,subcategory,'robots allows search; queued for research bot');
  return {ok:true,status:'queued',queued:true,priority:true,queueId,categoryId,subcategory,
    newFound:0,alreadyKnown,checkedSellers:0,checkedReviews:0,reason:'queued for research bot',
    message:'"'+label+'" queued with priority; every category bot checks the priority queue first (one bot about every 52 minutes, this category bot every 12 hours). New solid leads will land in Pending automatically.'};
}

async function handle(req,env){
    const url=new URL(req.url); const path=url.pathname;
    try{
      const origin=req.headers.get('origin');
      if(origin && origin!==url.origin) return json({error:'cross-origin blocked'},403);
      if(path==='/api/login'||path==='/api/logout') return json({ok:true,note:'no password: app opens directly'});
      if(path==='/api/me'&&req.method==='GET') return json({ok:true,owner:true,anonymous:true});
      const botRoute=(path==='/api/signals'||path==='/api/runs'||path==='/api/search-queue/clear')&&req.method==='POST';
      if(path.startsWith('/api/')&&path!=='/api/health'&&!botRoute&&req.method!=='GET'){
        if(writeLimited(req.headers.get('cf-connecting-ip')||'local')) return json({error:'too many requests'},429);
        if(!csrfOk(req)) return json({error:'csrf token missing or invalid'},403);
      }
      if(path==='/api/health') return json({ok:true,service:'commentradar',time:now()});
      if(path==='/api/state'&&req.method==='GET'){ const st=await getState(env,req); return json({...st,stats:statsOf(st)}); }
      if(path==='/api/prefs'&&req.method==='GET'){ return json({ok:true,prefs:prefsFromCookie(req)}); }
      if(path==='/api/stats'&&req.method==='GET'){ return json(statsOf(await getState(env))); }
      if(path==='/api/bots'&&req.method==='GET'){ const st=await getState(env); return json({ok:true,bots:st.bots,timezone:'Asia/Karachi'}); }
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
        const verOf=b=>b.expectedVersion??b.version;
        if(path==='/api/prefs'){
          const prefs={}; const src=body.prefs||body;
          if(['dark','light'].includes(src.theme)) prefs.theme=src.theme;
          if(typeof src.accent==='string'&&/^[a-z-]{1,20}$/.test(src.accent)) prefs.accent=src.accent;
          if(typeof src.view==='string'&&/^[a-z-]{1,30}$/.test(src.view)) prefs.view=src.view;
          if(src.filters&&typeof src.filters==='object') prefs.filters=JSON.parse(JSON.stringify(src.filters).slice(0,800));
          const val=encodeURIComponent(JSON.stringify(prefs));
          return new Response(JSON.stringify({ok:true,prefs}),{headers:{'content-type':'application/json','cache-control':'no-store','set-cookie':'cr_prefs='+val+'; Secure; SameSite=Lax; Path=/; Max-Age=31536000'}});
        }
        if(path==='/api/tick'||path==='/api/untick'){
          const r=await setStatus(env,[body.id],path==='/api/tick'?'done':'pending',{[body.id]:verOf(body)});
          if(r.conflicts.length) return json({ok:false,error:'conflict: signal changed in another session',current:r.conflicts[0]},409);
          return json({ok:true,changed:r.changed});
        }
        if(path==='/api/bulk-tick'||path==='/api/bulk-untick'){
          const r=await setStatus(env,body.ids||[],path==='/api/bulk-tick'?'done':'pending',body.versions||{});
          return json({ok:true,changed:r.changed,conflicts:r.conflicts});
        }
        if(path==='/api/followup'||path==='/api/note'||path==='/api/lead-stage'){
          const fields=path==='/api/followup'?{follow_up_date:body.date||null}:path==='/api/note'?{note:body.note||''}:{lead_stage:body.stage||'new'};
          const r=await updateSignal(env,body.id,fields,verOf(body));
          if(r.conflict) return json({ok:false,error:'conflict: signal changed in another session',current:r.current},409);
          return json({ok:true,changed:r.changed});
        }
        if(path==='/api/flag'||path==='/api/unflag'){
          if(!body.id) return json({error:'id required'},400);
          let flag=null;
          if(path==='/api/flag'){ const v=validateFlag(body); if(v.error) return json({error:v.error},400); flag=v; }
          const r=await setFlag(env,[body.id],flag,{[body.id]:verOf(body)});
          if(r.conflicts.length) return json({ok:false,error:'conflict: signal changed in another session',current:r.conflicts[0]},409);
          if(!r.changed) return json({error:'signal not found'},404);
          const st=await getState(env); const sig=st.signals.find(x=>x.id===body.id);
          return json({ok:true,changed:r.changed,signal:sig,stats:statsOf(st)});
        }
        if(path==='/api/bulk-flag'||path==='/api/bulk-unflag'){
          const ids=Array.isArray(body.ids)?body.ids.slice(0,500):[];
          if(!ids.length) return json({error:'ids array required'},400);
          let flag=null;
          if(path==='/api/bulk-flag'){ const v=validateFlag(body); if(v.error) return json({error:v.error},400); flag=v; }
          const r=await setFlag(env,ids,flag,body.versions||{});
          const st=await getState(env);
          return json({ok:true,changed:r.changed,conflicts:r.conflicts,stats:statsOf(st)});
        }
        if(path==='/api/contact-finder'){
          const urls=Array.isArray(body.urls)?body.urls.map(x=>String(x).trim()).filter(Boolean):[];
          if(!urls.length) return json({error:'urls array required (1 to 5 business website URLs)'},400);
          if(urls.length>5) return json({error:'maximum 5 URLs per run'},400);
          if(finderLimited(req.headers.get('cf-connecting-ip')||'local')) return json({error:'too many contact finder runs, wait a minute'},429);
          const signalId=typeof body.signalId==='string'&&body.signalId?body.signalId.slice(0,80):null;
          return json(await runContactFinder(env,urls,fetch,signalId));
        }
        if(path==='/api/profile-finder'){
          // Manual per-lead check. CSRF already enforced above for all writes.
          const username=sanitizeProfileUsername(body.username);
          if(!username) return json({error:'invalid username: use 2-40 letters, numbers, dot, dash or underscore'},400);
          const ip=req.headers.get('cf-connecting-ip')||'local';
          const sess=(cookieVal(req,'cr_session')||'anon').slice(0,40);
          const mode=body.mode==='deep'?'deep':'fast';
          if(profileLimited(ip+'|'+sess+'|'+mode)) return json({error:'too many profile finder runs, wait a minute'},429);
          return json(await runProfileFinder(username,fetch,mode));
        }

        if(path==='/api/search-leads'){
          const r=resolveLeadCategory(body);
          if(r.error) return json({error:r.error},400);
          const key=r.categoryId+'|'+(r.subcategory||'all');
          const retry=leadSearchLimited(key);
          if(retry) return json({ok:false,error:'already searched "'+(r.subcategory||r.categoryId)+'" recently, it stays queued with priority. Try again in '+Math.ceil(retry/60)+' min.',retryAfterSeconds:retry,queued:true},429);
          const out=await runLeadSearch(env,body,fetch);
          if(!out.ok) return json({error:out.error},out.status||400);
          const st=await getState(env);
          return json({...out,stats:statsOf(st),searchQueue:st.searchQueue});
        }
        if(path==='/api/search-queue/clear'){
          if(!authed(req,env)) return json({error:'unauthorized: BOT_TOKEN bearer required'},401);
          await ensureSearchQueue(env);
          const ids=Array.isArray(body.ids)?body.ids.slice(0,200):[];
          let cleared=0;
          for(const id of ids){ const res=await env.DB.prepare("UPDATE search_queue SET status='done' WHERE id=?").bind(id).run(); cleared+=res.meta?.changes||0; }
          return json({ok:true,cleared});
        }
        if(path==='/api/contacts'){
          const domain=String(body.domain||'').toLowerCase().replace(/^www\./,'');
          if(!body.email||!body.sourceUrl||!domain) return json({error:'email, domain and sourceUrl required'},400);
          if(BLOCKED.some(d=>domain===d||domain.endsWith('.'+d))) return json({error:'marketplace/social domain blocked'},403);
          if(isJunkEmail(body.email)) return json({error:'junk/placeholder email rejected'},400);
          const sup=await env.DB.prepare("SELECT id FROM contacts WHERE owner_id='owner' AND opted_out=1 AND (lower(email)=lower(?) OR lower(domain)=?)").bind(body.email,domain).first();
          if(sup) return json({error:'contact is on the opt-out / suppression list'},403);
          const id='ct-'+Date.now().toString(36);
          await env.DB.prepare("INSERT OR IGNORE INTO contacts(id,business,domain,email,source_url,found_at,opted_out,owner_id) VALUES(?,?,?,?,?,?,0,'owner')")
            .bind(id,body.business||domain,domain,body.email,body.sourceUrl,now()).run();
          return json({ok:true,id});
        }
        if(path==='/api/contacts/optout'){ await env.DB.prepare("UPDATE contacts SET opted_out=1-opted_out WHERE id=? AND owner_id='owner'").bind(body.id).run(); return json({ok:true}); }
        if(path==='/api/saved-filters'){
          if(body.deleteId){ await env.DB.prepare("DELETE FROM saved_filters WHERE id=? AND owner_id='owner'").bind(body.deleteId).run(); }
          else await env.DB.prepare("INSERT OR REPLACE INTO saved_filters(id,name,filters_json,created_at,owner_id) VALUES(?,?,?,?,'owner')")
            .bind(body.id||('sf-'+Date.now().toString(36)),body.name||'Filter',JSON.stringify(body.filters||{}),now()).run();
          return json({ok:true,savedFilters:(await getState(env)).savedFilters});
        }
        if(path==='/api/settings'){
          await env.DB.prepare("INSERT OR REPLACE INTO settings(key,value) VALUES('app:owner',?)").bind(JSON.stringify(body.settings||body)).run();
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
          const hasFlag=(body.signals||[]).some(s=>'flagReason' in s);
          if(hasFlag) await ensureFlagColumns(env);
          for(const s of (body.signals||[])){
            if(hasFlag){
              const v=('flagReason' in s&&s.flagReason)?validateFlag({reason:s.flagReason,color:s.flagColor,note:s.flagNote}):null;
              await env.DB.prepare('UPDATE signals SET status=?,done_at=?,note=?,follow_up_date=?,lead_stage=?,flag_reason=?,flag_color=?,flag_note=?,flagged_at=?,updated_at=? WHERE id=?')
                .bind(s.status||'pending',s.doneAt||null,s.note||'',s.followUpDate||null,s.leadStage||'new',
                  v&&!v.error?v.reason:null, v&&!v.error?v.color:null, v&&!v.error?v.note:'', v&&!v.error?(s.flaggedAt||now()):null, now(),s.id).run();
            }else{
              await env.DB.prepare('UPDATE signals SET status=?,done_at=?,note=?,follow_up_date=?,lead_stage=?,updated_at=? WHERE id=?')
                .bind(s.status||'pending',s.doneAt||null,s.note||'',s.followUpDate||null,s.leadStage||'new',now(),s.id).run();
            }
          }
          if(body.settings) await env.DB.prepare("INSERT OR REPLACE INTO settings(key,value) VALUES('app',?)").bind(JSON.stringify(body.settings)).run();
          if(Array.isArray(body.savedFilters)){
            await env.DB.prepare('DELETE FROM saved_filters').run();
            for(const f of body.savedFilters) await env.DB.prepare("INSERT OR REPLACE INTO saved_filters(id,name,filters_json,created_at,owner_id) VALUES(?,?,?,?,'owner')")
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
export default { async fetch(req,env){ const res=withSec(await handle(req,env));
  if(req.method==='GET'){ const extra=anonCookies(req);
    if(extra.length){ const h=new Headers(res.headers); for(const c of extra) h.append('set-cookie',c);
      return new Response(res.body,{status:res.status,statusText:res.statusText,headers:h}); } }
  return res; } };
