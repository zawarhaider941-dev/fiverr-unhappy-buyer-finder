import test from 'node:test';
import assert from 'node:assert/strict';
import { BOT_SCHEDULE, botStatus, nextBotRunPKT } from '../src/worker.js';

test('14 category bots cover 159 subcategories, staggered 12h', () => {
  assert.equal(BOT_SCHEDULE.length, 14);
  assert.equal(BOT_SCHEDULE.reduce((n, b) => n + b.subcategoryCount, 0), 159);
  const times = BOT_SCHEDULE.flatMap(b => b.timesPKT);
  assert.equal(new Set(times).size, 28);
  for (const b of BOT_SCHEDULE) {
    const [a, c] = b.timesPKT.map(t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; });
    assert.equal(c - a, 720);
  }
});

test('bot status reports leads, last run, next run PKT, queue', () => {
  const from = new Date('2026-12-29T00:15:00Z'); // 05:15 PKT
  const bots = botStatus(
    [{ categoryId: 'writing-translation', status: 'pending', isSample: false },
     { categoryId: 'writing-translation', status: 'done', isSample: true }],
    [{ ranAt: '2026-12-28T20:00:00Z', status: 'Success', categoriesChecked: 'commentradar-bot-writing-translation', newSignals: 7, note: '' }],
    [{ categoryId: 'writing-translation' }],
    from
  );
  const w = bots.find(b => b.categoryId === 'writing-translation');
  assert.equal(w.leadsFound, 1);
  assert.equal(w.pendingLeads, 1);
  assert.equal(w.queued, 1);
  assert.equal(w.leadsFoundLastRun, 7);
  assert.match(w.nextRunPKT, /2:46 PM PKT/);
  assert.match(nextBotRunPKT(from), /5:22 AM PKT/); // music bot is next overall
});
