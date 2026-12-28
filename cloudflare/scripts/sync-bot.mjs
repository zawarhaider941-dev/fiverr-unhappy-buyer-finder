#!/usr/bin/env node
// Sync bot SQLite pending signals to deployed CommentRadar Worker.
// Usage: COMMENTRADAR_URL=https://commentradar.<subdomain>.workers.dev BOT_TOKEN=... node scripts/sync-bot.mjs
import { DatabaseSync } from 'node:sqlite';
const url = process.env.COMMENTRADAR_URL || process.env.SIGNALDESK_URL || 'https://commentradar.zawarhaider941.workers.dev', token = process.env.BOT_TOKEN;
if (!token) { console.error('Set BOT_TOKEN'); process.exit(1); }
const db = new DatabaseSync(new URL('../../data/finder.db', import.meta.url).pathname, { readOnly: true });
const rows = db.prepare('SELECT * FROM signals WHERE is_sample=0').all();
const signals = rows.map(r => ({
  buyer: r.buyer, seller: r.seller, comment: r.comment_excerpt, reviewDate: r.review_date,
  botCategory: r.category, gig: r.gig, gigUrl: r.gig_url, price: r.price, rating: r.rating,
  complaint: r.complaint_theme, repeatEvidence: r.repeat_evidence, score: r.score,
  strength: r.strength, buyerAvatarUrl: r.buyer_avatar_url || null, buyerProfileUrl: r.buyer_profile_url || undefined,
  sellerProfileUrl: r.seller_profile_url || undefined, source: 'bot-sync'
}));
const res = await fetch(url.replace(/\/$/, '') + '/api/signals', {
  method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token },
  body: JSON.stringify({ signals, run: { status: 'Success', categoriesChecked: 'bot-sync', note: `Synced ${signals.length} real signals from bot DB` } })
});
console.log(res.status, await res.text());
