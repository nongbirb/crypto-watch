// v86 Delta-neutral maths (scripts/funding-lib.mjs), the page's copy of it (delta.js) and data/funding.json. Usage: node tests/delta.mjs
//  - hourly rates sum into UTC days; % a year = mean day x 365 over complete days only; share of losing days; rolling windows skip gaps;
//  - the position: spot / short split, the isolated short's liquidation price written out from Hyperliquid's margin rule, fees;
//  - "if you had done it": funding on the notional day by day minus fees;
//  - delta.js computes the same numbers as the library (run in a sandbox);
//  - the data file agrees with itself.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { daily, apr, negShare, rolling, pctl, stats, position, backtest, DAY } from '../scripts/funding-lib.mjs';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
const d0 = Date.UTC(2026, 0, 1);
t('hourly rates -> UTC days; % a year; losing days; rolling windows', () => {
  const recs = []; for (let h = 0; h < 24 * 10; h++) recs.push({ time: d0 + h * 36e5 + 5, fundingRate: String(h < 24 * 9 ? 0.00001 : -0.00002) });
  const D = daily(recs); assert.equal(D.length, 10); assert.ok(D.every((x) => x[2] === 24)); assert.ok(Math.abs(D[0][1] - 0.00024) < 1e-12 && Math.abs(D[9][1] + 0.00048) < 1e-12);
  const to = d0 + 10 * DAY; assert.ok(Math.abs(apr(D, 10, to) - ((9 * 0.00024 - 0.00048) / 10) * 365 * 100) < 0.01); assert.equal(negShare(D, 10, to), 10);
  const part = daily(recs.concat([{ time: to + 3600e3, fundingRate: '0.01' }])); assert.equal(apr(part, 10, to + DAY), apr(D, 10, to + DAY), 'a day with under 24 hours is left out of the rate');
  const gap = D.filter((_, i) => i !== 4); assert.equal(rolling(gap, 3, 30, to).length, 5, 'windows that cross a missing day are skipped (days 0-3: 2 windows, days 5-9: 3)'); assert.equal(pctl([1, 2, 3, 4, 5], 0.5), 3);
});
t('position: split, liquidation price from the margin rule, fees', () => {
  const P = position(1000, 2, 10); assert.ok(Math.abs(P.S - 666.6667) < 1e-3 && Math.abs(P.M - 333.3333) < 1e-3, 'S = C L/(L+1), M = S/L');
  // by hand: short q = S/P0 at P0 = 100; equity at P: M - q (P - P0); maintenance mmr q P; mmr = 1/(2 x 10) = 5%
  const P0 = 100, q = P.S / P0, liqP = P0 * (1 + P.liq); assert.ok(Math.abs((P.M - q * (liqP - P0)) - 0.05 * q * liqP) < 1e-9, 'at the liquidation price equity = maintenance');
  assert.ok(Math.abs(P.liq - (1.5 / 1.05 - 1)) < 1e-12); assert.ok(Math.abs(P.fees - 2 * P.S * (0.0007 + 0.00045)) < 1e-12); assert.equal(position(1000, 20, 10).ok, false);
});
t('backtest: funding on the notional day by day, minus fees', () => {
  const D = Array.from({ length: 30 }, (_, i) => [d0 + i * DAY, i % 5 === 0 ? -0.0002 : 0.0003, 24]), B = backtest(D, 500, 30, d0 + 30 * DAY, 2);
  const want = -2 + D.reduce((a, x) => a + 500 * x[1], 0); assert.ok(Math.abs(B.end - want) < 1e-9); assert.equal(B.days, 30); assert.ok(B.low <= -2);
});
t('delta.js computes the same numbers as the library', () => {
  const src = fs.readFileSync('delta.js', 'utf8'), ctx = { document: { addEventListener() {} }, addEventListener() {}, localStorage: { getItem: () => null, setItem() {} }, S: {}, console };
  vm.createContext(ctx); vm.runInContext(src + '\n;globalThis.__dn = { dnRolling, dnPctl, dnPos, dnBack, DN };', ctx); const P = ctx.__dn; P.DN.d = { fees: { spotTaker: 0.0007, perpTaker: 0.00045, spotMaker: 0.0004, perpMaker: 0.00015 } };
  const D = Array.from({ length: 200 }, (_, i) => [d0 + i * DAY, 0.0001 * Math.sin(i / 7) + 0.00005, 24]), to = d0 + 200 * DAY;
  assert.equal(JSON.stringify(P.dnRolling(D, 30, 365, to)), JSON.stringify(rolling(D, 30, 365, to))); assert.equal(P.dnPctl([3, 1, 2], 0.9), pctl([3, 1, 2], 0.9));
  const a = P.dnPos(1000, 3, 20, 't'), b = position(1000, 3, 20); for (const k of ['S', 'N', 'M', 'mmr', 'liq', 'fees']) assert.ok(Math.abs(a[k] - b[k]) < 1e-12, k);
  const c = P.dnPos(1000, 3, 20, 'm'), e = position(1000, 3, 20, { spotFee: 0.0004, perpFee: 0.00015 }); assert.ok(Math.abs(c.fees - e.fees) < 1e-12, 'maker fees');
  const x = P.dnBack(D, 700, 90, to, 3), y = backtest(D, 700, 90, to, 3); assert.ok(Math.abs(x.end - y.end) < 1e-9 && x.days === y.days && Math.abs(x.low - y.low) < 1e-9);
});
t('data/funding.json agrees with itself', () => {
  const d = JSON.parse(fs.readFileSync('data/funding.json', 'utf8')), C = d.coins, to = Math.floor(Date.parse(d.updated) / DAY) * DAY;
  assert.ok(Object.keys(C).length >= 10 && ['BTC', 'ETH', 'HYPE'].every((s) => C[s]), 'BTC, ETH, HYPE in');
  for (const [s, c] of Object.entries(C)) { assert.ok(c.maxLev >= 1 && c.oi >= 0 && c.mark > 0, s); assert.ok(c.d.every((x, i) => i === 0 || x[0] > c.d[i - 1][0]), s + ' days ascending'); assert.ok(c.d.every((x) => x[2] >= 1 && x[2] <= 24), s + ' 1..24 hours a day');
    const st = stats(c.d, to); for (const k of ['a30', 'a90', 'neg90', 'worst7']) assert.deepEqual(st[k], c.st[k], `${s} ${k} = the library`); }
  assert.ok(C.HYPE.d.length >= 300, 'about a year of HYPE'); assert.ok(Object.values(C).some((c) => c.mine), 'watchlist coins marked');
  assert.equal(d.fees.perpTaker, 0.00045); assert.equal(d.fees.spotTaker, 0.0007);
});
console.log(`PASS delta (${n} groups)`);
