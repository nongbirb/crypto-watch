// v98: data/funding.json kept only the hours inside the 48 h resume window for the day at its edge, so every closed day ended up
// with 2-3 of its 24 hours (Dec 2-7 for all 27 coins: the 7-day APR was blank, the 30-day one used 24 of 30 days).
// This drives scripts/build_funding.mjs with a fake Hyperliquid API through runs every 1-5 hours for 6 days and checks that every
// closed day keeps all 24 hours with the right sum, and that a short day already stored is fetched again and repaired.
// Usage: node tests/funding-merge.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { build } from '../scripts/build_funding.mjs';
const H = 36e5, DAY = 864e5, T0 = Date.UTC(2026, 10, 1); // fake history starts Nov 1
const rate = (t) => 1e-5 * (((t / H) % 7) - 2); // a known rate for every hour
let calls = 0;
globalThis.fetch = async (url, o) => {
  const b = JSON.parse(o.body); calls++;
  const ok = (j) => ({ ok: true, json: async () => j });
  if (b.type === 'metaAndAssetCtxs') return ok([{ universe: [{ name: 'BTC', maxLeverage: 40 }, { name: 'NEW', maxLeverage: 5 }] }, [{ openInterest: '1000', markPx: '50000', dayNtlVlm: '1', funding: '0.00001' }, { openInterest: '1000000', markPx: '20', dayNtlVlm: '1', funding: '0.00001' }]]);
  if (b.type === 'spotMeta') return ok({ tokens: [] });
  if (b.type === 'fundingHistory') {
    const born = b.coin === 'NEW' ? Date.UTC(2026, 10, 20, 15) : T0, out = [];
    for (let t = Math.max(born, Math.ceil(b.startTime / H) * H); t <= globalThis.NOW && out.length < 500; t += H) out.push({ time: t + 17, fundingRate: String(rate(t)) });
    return ok(out);
  }
  throw new Error('unexpected ' + b.type);
};
let n = 0; const t = async (name, f) => { try { await f(); n++; console.log('ok  ', name); } catch (e) { console.error('FAIL', name, '\n', e); process.exitCode = 1; } };
const run = async (now, prev) => { globalThis.NOW = now; return build(now, prev); };
const check = (o, now, coin = 'BTC') => {
  const d = o.coins[coin].d, today = Math.floor(now / DAY) * DAY;
  for (const [day, sum, hrs] of d.slice(1)) {
    if (day >= today) continue;
    assert.equal(hrs, 24, `${coin} ${new Date(day).toISOString().slice(0, 10)} has ${hrs} hours at ${new Date(now).toISOString()}`);
    let s = 0; for (let h = 0; h < 24; h++) s += rate(day + h * H);
    assert.ok(Math.abs(sum - s) < 1e-7, 'day sum');
  }
};

await t('runs every 1-5 hours for 6 days: every closed day keeps 24 hours and its sum; 7- and 30-day APR filled', async () => {
  let now = Date.UTC(2026, 11, 2, 0, 40), o = await run(now, null); check(o, now);
  const gaps = [3, 1, 5, 2, 3, 4, 1, 3, 2, 5]; let i = 0;
  while (now < Date.UTC(2026, 11, 8)) { now += gaps[i++ % gaps.length] * H + 7 * 60e3; o = await run(now, JSON.parse(JSON.stringify(o))); check(o, now); check(o, now, 'NEW'); }
  assert.notEqual(o.coins.BTC.st.now7, null); assert.notEqual(o.coins.BTC.st.a30, null);
  assert.equal(o.coins.NEW.d[0][2], 9, 'a coin listed mid-day keeps its short first day (15:00-23:00)');
});

await t('a short day already stored (the v86-v97 bug) is fetched again from its start and repaired', async () => {
  let now = Date.UTC(2026, 11, 5, 10), o = await run(now, null);
  const bad = JSON.parse(JSON.stringify(o)), i = bad.coins.BTC.d.findIndex((x) => x[0] === Date.UTC(2026, 11, 2));
  bad.coins.BTC.d[i] = [bad.coins.BTC.d[i][0], 1e-6, 2]; // Dec 2 with 2 hours
  now += 3 * H; const before = calls; o = await run(now, bad); check(o, now);
  assert.ok(calls - before <= 6, 'repair costs a few requests, not a 400-day refetch');
  now += 3 * H; o = await run(now, o); check(o, now);
});

await t('fresh build (no previous file) keeps 400 days', async () => {
  const now = Date.UTC(2026, 11, 6, 5), o = await run(now, null); check(o, now);
  assert.ok(o.coins.BTC.d.length >= 35 && o.coins.BTC.d[0][0] === T0);
});
await t('heartbeat also dispatches the screener, news (~3 h), flows and interop (~2 h) when GitHub skips them', async () => {
  const hb = fs.readFileSync('.github/workflows/heartbeat.yml', 'utf8');
  assert.match(hb, /for wm in screener\.yml:170 news\.yml:170 flows\.yml:110 interop\.yml:110 liqhist\.yml:90 lt_liq\.yml:110 bridges\.yml:170 xcheck\.yml:340 telegram\.yml:50; do/);
  for (const w of ['screener', 'news', 'flows', 'interop', 'liqhist']) assert.match(fs.readFileSync(`.github/workflows/${w}.yml`, 'utf8'), /workflow_dispatch:/);
});
console.log(`\n${n}/4 passed`);
