// v93 Patterns: no level at zero or below. A falling channel extended for years (NEAR weekly) drew a lower line and target under $0.
// PE.sane drops such a pattern before scoring (page and backtest alike). Offline. Usage: node tests/patterns-sane.mjs
import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
const PE = createRequire(import.meta.url)('../patterns.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok', m); };
const k = Array.from({ length: 100 }, (_, i) => ({ t: i, o: 1, h: 1, l: 1, c: 1 }));
const two = (u, d, tu, td) => ({ bi: true, dir: -1, U: () => u, D: () => d, tgtU: tu, tgtD: td, tgt: 1, inv: 2 });
ok(PE.sane(k, two(2, 1, 3, 0.5), { st: 'forming', b: -1 }), 'a forming channel with every level above zero is kept');
ok(!PE.sane(k, two(2, -0.71, 3, -7.06), { st: 'forming', b: -1 }), 'NEAR 1W case: lower line -$0.71, target -$7.06 -> dropped');
ok(!PE.sane(k, { bi: false, dir: -1, brk: () => 5, tgt: -1, inv: 8 }, { st: 'forming', b: -1 }), 'a measured move larger than the price (target below zero) -> dropped');
ok(!PE.sane(k, { bi: false, dir: 1, brk: () => 5, tgt: NaN, inv: 4 }, { st: 'forming', b: -1 }), 'a level that is not a number -> dropped');
ok(PE.sane(k, { bi: true, dir: 1, U: (i) => (i === 40 ? 10 : -1), D: () => 1, tgt: 12, inv: 9 }, { st: 'confirmed', b: 40 }), 'a confirmed two-line pattern is judged at its breakout candle, not extended to today');
// fuzz: long steady declines (the shape that produced it), 300 series, every candidate shown has positive levels
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
let cands = 0;
for (let s = 0; s < 300; s++) {
  let p = 20 + rnd() * 30; const drift = -0.004 - rnd() * 0.02, vol = 0.03 + rnd() * 0.08;
  const kk = Array.from({ length: 160 + Math.floor(rnd() * 140) }, (_, i) => { const o = p; p = Math.max(1e-4, p * Math.exp(drift + vol * (rnd() - 0.5) * 2)); const h = Math.max(o, p) * (1 + rnd() * vol / 2), l = Math.min(o, p) * (1 - rnd() * vol / 2); return { t: i * 6048e5, o, h, l, c: p, v: 1e6 * (0.5 + rnd()) }; });
  const r = PE.analyze(kk, { all: true });
  r.cands.forEach((x) => { cands++; const nn = kk.length, lv = x.bi && x.o.st === 'forming' ? [x.U(nn - 1), x.D(nn - 1), x.tgtU, x.tgtD] : [x.tgt, x.inv];
    assert.ok(lv.every((v) => v == null || v > 0), `${x.type} on series ${s} shows a level <= 0: ${lv}`); });
}
ok(cands > 50, `300 falling series: ${cands} candidates, none with a level at or below zero`);
console.log(`PASS patterns-sane: ${n} checks`);
