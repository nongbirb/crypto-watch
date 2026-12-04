// v83 Big Picture maths (scripts/bigpicture-lib.mjs) and the committed data/bigpicture.json. Usage: node tests/bigpicture.mjs
//  - at(): the value known on a day (never a later one), stale data refused;
//  - monthly(): month-end to month-end returns written out by hand, the running month kept apart from the statistics;
//  - every light is decided with data up to that day only (changing later data never changes an earlier colour), its rule's thresholds;
//  - fwdStats groups BTC's next-90-day change by colour;
//  - the data file agrees with itself (five lights, realized price = price ÷ MVRV, CME units, seasonality, sources).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { at, monthly, states, fwdStats, lights, RULES, HORIZON } from '../scripts/bigpicture-lib.mjs';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
const D = 864e5, day = (y, m, d) => Date.UTC(y, m, d);
t('at(): the last value on or before the day, stale data refused', () => {
  const S = [[day(2024, 0, 1), 1], [day(2024, 0, 8), 2], [day(2024, 0, 15), 3]];
  assert.equal(at(S, day(2024, 0, 8)), 2); assert.equal(at(S, day(2024, 0, 10)), 2); assert.equal(at(S, day(2023, 11, 31)), null);
  assert.equal(at(S, day(2024, 1, 20), 7), null, 'over 7 days old'); assert.equal(at(S, day(2024, 0, 20), 7), 3);
});
t('monthly(): month-end closes, by hand; the running month apart', () => {
  const px = []; let v = 100; for (let x = day(2022, 0, 1); x <= day(2024, 2, 10); x += D) { const d = new Date(x); v = 100 * (1 + d.getUTCMonth() / 10) * (1 + (d.getUTCFullYear() - 2022) * 0.5); px.push([x, v]); }
  const M = monthly(px), close = (y, m) => 100 * (1 + m / 10) * (1 + (y - 2022) * 0.5);
  assert.equal(M.years[2022][0], null, 'no month before the first'); assert.equal(M.years[2022][1], +((close(2022, 1) / close(2022, 0) - 1) * 100).toFixed(1));
  assert.equal(M.years[2023][0], +((close(2023, 0) / close(2022, 11) - 1) * 100).toFixed(1), 'January against the December before');
  assert.deepEqual(M.cur, { y: 2024, m: 2, mtd: +((close(2024, 2) / close(2024, 1) - 1) * 100).toFixed(1), asof: day(2024, 2, 10) });
  assert.equal(M.st[2].n, 2, 'March statistics: 2022 and 2023 only, not the running March'); assert.equal(M.st[1].n, 3);
  assert.equal(M.st[1].up, 100); assert.equal(M.from, 2022);
});
// synthetic inputs for the lights
const mk = (from, to, step, f) => { const a = []; for (let x = from; x <= to; x += step * D) a.push([x, f(x)]); return a; };
const T0 = day(2012, 0, 1), T1 = day(2026, 0, 1), sin = (x, p) => Math.sin(x / (p * D));
const inp = { liq: mk(day(2014, 0, 1), T1, 7, (x) => 5000 + 800 * sin(x, 200)), usd: mk(day(2014, 0, 1), T1, 1, (x) => 110 + 8 * sin(x, 150)), real: mk(day(2014, 0, 1), T1, 1, (x) => 1 + sin(x, 120)),
  stable: mk(day(2019, 0, 1), T1, 1, (x) => 100 + 30 * sin(x, 90)), mvrv: mk(T0, T1, 1, (x) => 1.8 + 1.2 * sin(x, 300)), cot: mk(day(2017, 11, 19), T1, 7, (x) => 0).map(([x]) => [x, 10000, 3000 * sin(x, 60), -2000, 0]) };
t('every light uses data up to that day only (later data never changes an earlier colour)', () => {
  const S = states(inp), cut = day(2021, 5, 1), later = Object.fromEntries(Object.entries(inp).map(([k, v]) => [k, v.map((p) => (p[0] > cut ? (k === 'cot' ? [p[0], p[1], -p[2] * 9, p[3], p[4]] : [p[0], p[1] * 3]) : p))]));
  const S2 = states(later);
  for (const k of Object.keys(S)) for (let x = day(2020, 0, 1); x <= cut; x += 11 * D) assert.deepEqual(S2[k](x), S[k](x), `${k} on ${new Date(x).toISOString().slice(0, 10)}`);
});
t('rules: thresholds as published', () => {
  const S = states({ ...inp, liq: [[day(2020, 0, 1), 100], [day(2020, 3, 1), 103]], stable: [[day(2020, 0, 1), 100], [day(2020, 0, 31), 99]] });
  assert.equal(S.liq(day(2020, 3, 1)).c, 'g'); assert.ok(RULES.liq.up === 0.02 && RULES.liq.back === 91);
  assert.equal(S.stable(day(2020, 0, 31)).c, 'r', 'shrinking stablecoins = red');
  const M = states({ ...inp, usd: [[day(2020, 0, 1), 100], [day(2020, 2, 1), 98]], real: [[day(2020, 0, 1), 1], [day(2020, 2, 1), 0.8]] }); assert.equal(M.macro(day(2020, 2, 1)).c, 'g', 'dollar −2% and real yield down = green');
  const M2 = states({ ...inp, usd: [[day(2020, 0, 1), 100], [day(2020, 2, 1), 98]], real: [[day(2020, 0, 1), 1], [day(2020, 2, 1), 1.2]] }); assert.equal(M2.macro(day(2020, 2, 1)).c, 'y', 'mixed = yellow');
  const C = states({ ...inp, mvrv: mk(T0, T1, 1, (x) => (x < day(2025, 0, 1) ? 2 + sin(x, 50) : 0.5)) }); assert.equal(C.cycle(day(2025, 0, 10)).c, 'g', 'lowest MVRV of its history = green'); assert.equal(C.cycle(day(2025, 0, 10)).v2 <= RULES.cycle.lo, true);
});
t('fwdStats: BTC\'s next-90-day change grouped by colour', () => {
  const btc = mk(day(2015, 0, 1), T1, 1, (x) => 100 * 1.001 ** ((x - day(2015, 0, 1)) / D)), st = fwdStats((x) => ({ c: Math.floor(x / (7 * D)) % 2 ? 'g' : 'r' }), btc, day(2015, 0, 1));
  assert.ok(st.g.n > 200 && st.r.n > 200 && Math.abs(st.g.n - st.r.n) <= 1); assert.ok(Math.abs(st.g.avg - (1.001 ** 90 - 1) * 100) < 0.2 && st.g.up === 100 && st.y === null);
  const L = lights({ ...inp, cot: inp.cot, btcPx: btc, now: day(2025, 11, 31) }); assert.deepEqual(L.map((l) => l.k), ['liq', 'macro', 'stable', 'cycle', 'inst']); assert.ok(L.every((l) => ['g', 'y', 'r'].includes(l.c) && l.bt && l.bt.all.n > 50));
});
t('data/bigpicture.json agrees with itself', () => {
  const d = JSON.parse(fs.readFileSync('data/bigpicture.json', 'utf8'));
  assert.deepEqual(d.lights.map((l) => l.k), ['liq', 'macro', 'stable', 'cycle', 'inst']); assert.ok(d.lights.filter((l) => l.c).length >= 4, 'at most one light without data');
  for (const l of d.lights.filter((x) => x.c)) { assert.ok(['g', 'y', 'r'].includes(l.c) && Number.isFinite(l.v), l.k); assert.ok(l.bt && l.bt.all && l.bt.all.n >= 50 && l.bt.h === HORIZON[l.k], l.k + ' backtest'); }
  const liq = d.lights.find((l) => l.k === 'liq'); if (liq.c) assert.equal(liq.c, liq.v > RULES.liq.up ? 'g' : liq.v < RULES.liq.dn ? 'r' : 'y', 'liquidity colour = its rule');
  const cy = d.lights.find((l) => l.k === 'cycle'); if (cy.c) assert.equal(cy.c, cy.v2 <= RULES.cycle.lo ? 'g' : cy.v2 >= RULES.cycle.hi ? 'r' : 'y', 'valuation colour = its rule');
  if (d.cycle) { for (const [, m, p, rp] of d.cycle.d.slice(-30)) assert.ok(Math.abs(rp / (p / m) - 1) < 1e-3, 'realized price = price ÷ MVRV (MVRV stored to 3 decimals)'); assert.ok(Math.abs(d.cycle.d.at(-1)[1] - cy.v) < 0.01, 'MVRV light = the series'); }
  if (d.cot) { assert.equal(d.cot.btc.mult, 5); assert.equal(d.cot.eth.mult, 50); assert.ok(d.cot.btc.w.length > 100 && d.cot.btc.w.every((r) => r.length === 5 && r[1] > 0)); }
  if (d.treas) { assert.ok(d.treas.btc.total > 0 && d.treas.btc.top.length === 10 && d.treas.hist.length >= 1); }
  assert.ok(d.season.btc && Object.keys(d.season.btc.years).length >= 10 && d.season.btc.st.every((x) => x && x.n >= 10), 'seasonality: every month has 10+ years');
  for (const k of ['liq', 'usd', 'real', 'stable']) if (d[k]) { const s = d[k].w || d[k].d; assert.ok(s.length > 100 && s.every((p, i) => i === 0 || p[0] > s[i - 1][0]), k + ' ascending'); }
  assert.ok(Object.values(d.sources).every((u) => /^https:\/\//.test(u)));
});
console.log(`PASS bigpicture (${n} groups)`);
