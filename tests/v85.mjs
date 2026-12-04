// v85 accuracy and reliability (no browser). Usage: node tests/v85.mjs
//  - Yang-Zhang volatility written out by hand; a bar without an open uses the previous close;
//  - backtests: a delisted coin that ends inside the horizon exits at its last close (a live coin never does), an illiquid date is skipped;
//  - Big Picture: a value counts only from its publication day (a Fed jump on Wednesday shows from Friday), the split-half check flags
//    a pattern that flips, a failing source keeps the last good data (carried), BTC valuation is judged over a year;
//  - files: the delisted archive, the weekly live view's day count, vol.json's cross-coin rank; the heartbeat dispatches Rotation and Big Picture.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { yz, VOL, volSnap, backtest, volBacktest, PARAMS, series } from '../scripts/rotation-lib.mjs';
import { delisted } from '../scripts/build_rotation.mjs';
import { lights, fwdStats, states, LAGS, HORIZON, shift } from '../scripts/bigpicture-lib.mjs';
let n = 0; const t = async (name, f) => { await f(); n++; console.log('ok', name); };
const D = 864e5, rnd = (() => { let x = 11; return () => ((x = (x * 16807) % 2147483647) / 2147483647); })();
await t('Yang-Zhang volatility = the formula written out by hand', () => {
  const k = []; let c = 100; for (let i = 0; i < 60; i++) { const o = c * (1 + (rnd() - 0.5) * 0.01), cl = o * (1 + (rnd() - 0.5) * 0.06), h = Math.max(o, cl) * (1 + rnd() * 0.03), l = Math.min(o, cl) * (1 - rnd() * 0.03); k.push({ t: i * D, o, h, l, c: cl }); c = cl; }
  const N = 30, i = 59, ro = [], rc = []; let rs = 0; for (let j = i - N + 1; j <= i; j++) { const { o, h, l, c: cl } = k[j]; ro.push(Math.log(o / k[j - 1].c)); rc.push(Math.log(cl / o)); rs += Math.log(h / cl) * Math.log(h / o) + Math.log(l / cl) * Math.log(l / o); }
  const v = (a) => { const m = a.reduce((x, y) => x + y, 0) / a.length; return a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1); }, kk = 0.34 / (1.34 + (N + 1) / (N - 1));
  assert.ok(Math.abs(yz(k, i, N) - Math.sqrt((v(ro) + kk * v(rc) + (1 - kk) * rs / N) * 365) * 100) < 1e-9);
  const k2 = k.map((x, j) => ({ ...x, o: j ? k[j - 1].c : x.o })), k3 = k2.map(({ o, ...x }) => x); assert.ok(Math.abs(yz(k2, i, N) - yz(k3, i, N)) < 1e-9, 'no open = the previous close');
  assert.equal(yz(k, 10, N), null, 'too few bars'); assert.equal(VOL.est, 'yang-zhang');
});
await t('backtest: a delisted coin ending inside the horizon exits at its last close; a live coin does not; illiquid dates are skipped', () => {
  // 25 lagging coins that never move; 3 "leading + up" coins that crash before they are delisted
  const mk = (len, f, lead, liq = () => true) => Array.from({ length: len }, (_, i) => ({ t: i * D, r: lead ? 101 : 99, m: lead ? 101 : 99, rel: f(i), vb: f(i), up: true, liq: liq(i) }));
  const all = {}; for (let c = 0; c < 25; c++) all['L' + c] = mk(100, () => 1, false); for (const s of ['D1', 'D2', 'D3']) all[s] = mk(96, (i) => (i < 94 ? 1 : 0.2), true);
  const dead = new Set(['D1', 'D2', 'D3']), a = backtest(all, 7, 7, dead); assert.ok(a.lead_up && a.lead_up.ex < -3 && a.dead >= 3, 'the crash before delisting counts: ' + (a.lead_up && a.lead_up.ex));
  const b = backtest(all, 7, 7, new Set()); assert.ok(b.dead === 0 && (!b.lead_up || b.lead_up.ex > -1), 'without the delisted flag the cut-off coins are skipped (the survivor view)');
  const c2 = { ...all, ILL: mk(100, (i) => (i > 50 ? 3 : 1), true, () => false) }; assert.deepEqual(backtest(c2, 7, 7, dead).lead_up, a.lead_up, 'a coin that was never liquid is never an entry');
  const s = series(Array.from({ length: 200 }, (_, i) => ({ t: i * D, c: 100 + i, q: i < 100 ? 1e5 : 2e7 })), Array.from({ length: 200 }, (_, i) => ({ t: i * D, c: 100 })), PARAMS.d);
  assert.ok(s.filter((x) => x.t < 100 * D).every((x) => x.liq === false) && s.filter((x) => x.t >= 130 * D).every((x) => x.liq === true), 'liquid = 30-day average quote volume >= $10M');
});
await t('volatility backtest: a delisted coin exits at its last close', () => {
  const coin = (len, last) => Array.from({ length: len }, (_, i) => ({ t: i * D, o: 100, h: 101 + (i % 3), l: 99 - (i % 2), c: i === len - 1 ? last : 100 + (i % 5), q: 5e7 }));
  const A = volBacktest({ A: coin(500, 104), Z: coin(450, 10) }, VOL, new Set(['Z'])), B = volBacktest({ A: coin(500, 104), Z: coin(450, 10) }, VOL, new Set());
  assert.ok(A.all.n > B.all.n && A.dead > 0 && A.all.mv > B.all.mv, `dead coin's last drop counted (${B.all.mv} -> ${A.all.mv})`);
});
await t('Big Picture: each value counts from its publication day', () => {
  const wed = Date.UTC(2024, 0, 3), liq = Array.from({ length: 30 }, (_, i) => [wed - (29 - i) * 7 * D, i === 29 ? 200 : 100]); // a jump on the last Wednesday
  const S = states({ liq: shift(liq, LAGS.walcl) }); assert.equal(S.liq(wed + 1 * D).c, 'y', 'Thursday: not public yet'); assert.equal(S.liq(wed + 2 * D).c, 'g', 'Friday: public');
  const cot = [[Date.UTC(2024, 0, 2), 100, 0, 0, 0], [Date.UTC(2024, 0, 30), 100, 50, 0, 0]], C = states({ cot: shift(cot, LAGS.cot) }); // Tuesday report
  assert.equal(C.inst(Date.UTC(2024, 1, 2)), null); assert.equal(C.inst(Date.UTC(2024, 1, 3)).c, 'g', 'CFTC Tuesday data from Saturday');
  assert.deepEqual(HORIZON, { liq: 90, macro: 90, stable: 90, cycle: 365, inst: 90 });
});
await t('Big Picture: the split-half check', () => {
  const btc = Array.from({ length: 3000 }, (_, i) => [Date.UTC(2016, 0, 1) + i * D, 100 * Math.exp(0.0005 * i + 0.3 * Math.sin(i / 50))]);
  const up = (x) => { const i = (x - Date.UTC(2016, 0, 1)) / D; return Math.sin((i + 90) / 50) - Math.sin(i / 50) > 0; }; // knows the curve: only the bookkeeping is tested here
  const good = fwdStats((x) => ({ c: up(x) ? 'g' : 'r' }), btc, Date.UTC(2016, 0, 1), 90);
  assert.equal(good.halves.stable, true, 'a pattern that holds in both halves');
  const mid = Date.UTC(2020, 1, 1), flip = fwdStats((x) => ({ c: (x < mid ? up(x) : !up(x)) ? 'g' : 'r' }), btc, Date.UTC(2016, 0, 1), 90);
  assert.equal(flip.halves.stable, false, 'a pattern that flips halfway');
});
await t('Big Picture: a failing source keeps the last good data', async () => {
  const prev = JSON.parse(fs.readFileSync('data/bigpicture.json', 'utf8')), real = globalThis.fetch; globalThis.fetch = async () => { throw new Error('offline'); };
  const { build } = await import('../scripts/build_bigpicture.mjs'), realTO = globalThis.setTimeout; globalThis.setTimeout = (f) => realTO(f, 0); // no back-off waits in the test
  try { const o = await build(Date.now(), prev);
    for (const k of ['liq', 'usd', 'real', 'stable', 'cycle', 'cot', 'treas']) assert.deepEqual(o[k], prev[k], k + ' carried');
    assert.ok(o.carried.includes('liq') && o.carried.includes('light.cycle'), 'listed as carried'); assert.ok(o.lights.every((l) => l.carried && l.c === prev.lights.find((x) => x.k === l.k).c), 'lights keep their last colour, marked carried');
  } finally { globalThis.fetch = real; globalThis.setTimeout = realTO; }
});
await t('files: delisted archive, weekly live day count, cross-coin rank; heartbeat', () => {
  const dl = delisted(); assert.ok(Object.keys(dl).length >= 150, 'delisted coins: ' + Object.keys(dl).length); const k = Object.values(dl)[0]; assert.ok(k.every((x, i) => i === 0 || x.t > k[i - 1].t) && k.every((x) => x.h >= x.c && x.l <= x.c && x.q > 0));
  const r = JSON.parse(fs.readFileSync('data/rotation.json', 'utf8')); assert.ok(r.delisted >= 150 && r.bt['BTC.d'].dead > 0, 'the backtest used them');
  const l = JSON.parse(fs.readFileSync('data/rotation-live.json', 'utf8')); for (const key of ['BTC.w', 'ALPHA.w']) if (l.views[key]) assert.ok(l.views[key].n >= 1 && l.views[key].n <= 7, key + ' days so far');
  const v = JSON.parse(fs.readFileSync('data/vol.json', 'utf8')); assert.ok(Object.values(v.coins).every((x) => (x.rvp == null) === (x.rvx != null)), 'every coin has one rank: its own year or against the others'); assert.ok(v.delisted >= 150 && v.bt.dead > 0);
  const hb = fs.readFileSync('.github/workflows/heartbeat.yml', 'utf8'); assert.match(hb, /gh workflow run rotation\.yml/); assert.match(hb, /gh workflow run bigpicture\.yml/);
});
console.log(`PASS v85 (${n} groups)`);
