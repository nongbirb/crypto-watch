// v96 Liquidation heatmap over time (liqheat.js LXC): levels formed from hourly OI increases at that hour's price, split long / short,
// one per leverage tier; a level lives from its hour until a later hourly candle's low (long) or high (short) reaches it; an OI
// decrease scales every open level and the pre-window pool alike; the grid sums USD per hour x price cell. Offline. Usage: node tests/liqheat-core.mjs
import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
const L = createRequire(import.meta.url)('../liqheat.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok', m); };
const near = (a, b, e = 1e-6) => Math.abs(a - b) < e;
const H = 36e5, T0 = 1e12 - (1e12 % H);
// candles at 100 for 6 hours; hour 3 dips to 89, hour 5 spikes to 106
const K = [0, 1, 2, 3, 4, 5].map((i) => ({ t: T0 + i * H, o: 100, h: i === 5 ? 106 : 100.5, l: i === 3 ? 89 : 99.5, c: 100 }));
const oi = (i, c) => ({ t: T0 + (i + 1) * H, c, px: 100 }); // the OI row at the end of candle i
const tiers = [[10, 1, 0]]; // one tier: 10x, no maintenance margin -> long level at 90, short at 110
const lsHalf = () => 0.5;

// 1) a 10-coin increase in candle 1 -> long $500 at 90, short $500 at 110, formed in candle 1
{ const R = L.levels([oi(0, 100), oi(1, 110), oi(2, 110), oi(3, 110), oi(4, 110), oi(5, 110)], K, tiers, lsHalf);
  const lo = R.lv.find((x) => !x.s), sh = R.lv.find((x) => x.s);
  ok(R.lv.length === 2 && near(lo.px, 90) && near(sh.px, 110) && lo.v === 500 && sh.v === 500 && lo.b === 1, `levels: long ${lo.px} $${lo.v}, short ${sh.px} $${sh.v}, formed in candle ${lo.b}`);
  ok(lo.e === 3 && sh.e === Infinity, `the long is swept by candle 3's low of 89 (ends at ${lo.e}); the short at 110 is never reached (106 high)`);
  const G = L.grid(R, 0, 6, 80, 120, 40), cell = (p) => Math.floor((120 - p) / 40 * 40), at = (g, c, p) => g[c * 40 + cell(p)];
  ok(at(G.gL, 0, lo.px) === 0 && at(G.gL, 1, lo.px) === 500 && at(G.gL, 2, lo.px) === 500 && at(G.gL, 3, lo.px) === 0, 'long drawn in candles 1-2, gone from the candle that reached it');
  ok(at(G.gS, 5, sh.px) === 500 && G.gS.reduce((a, b) => a + b, 0) === 2500, 'short drawn from candle 1 to the last (5 cells x $500)'); }

// 2) an OI decrease scales open levels from its hour on, with the pool: pool 100 + open 10 coins, a drop of 11 -> x0.9
{ const R = L.levels([oi(0, 100), oi(1, 110), oi(2, 99), oi(3, 99), oi(4, 99), oi(5, 99)], K, [[5, 1, 0]], lsHalf); // 5x: 80 / 120, never reached
  const G = L.grid(R, 0, 6, 70, 130, 60), sum = (g, c) => { let s = 0; for (let r = 0; r < 60; r++) s += g[c * 60 + r]; return s; };
  ok(sum(G.gL, 1) === 500 && near(sum(G.gL, 2), 450) && near(sum(G.gL, 5), 450), `drop of 11 of 110 coins: $500 -> $${sum(G.gL, 2).toFixed(0)} from that hour`); }

// 3) the account ratio splits each increase; levels outside the price range are left out
{ const R = L.levels([oi(0, 0), oi(1, 10), oi(2, 10)], K, tiers, () => 0.8), lo = R.lv.find((x) => !x.s), sh = R.lv.find((x) => x.s);
  ok(lo.v === 800 && near(sh.v, 200), `80 % long accounts -> long $${lo.v}, short $${sh.v}`);
  const G = L.grid(R, 0, 6, 95, 105, 10); ok(G.gL.every((x) => x === 0) && G.gS.every((x) => x === 0), 'levels outside the drawn range are not counted in any cell'); }

// 4) spread: each tier's weight over 0.85-1.18x of its leverage, totals kept, never above the highest tier
{ const s = L.spread([[10, 0.6, 0.005], [50, 0.4, 0.005]]);
  ok(s.length === 10 && near(s.reduce((a, x) => a + x[1], 0), 1), `10 sub-tiers, weights still sum to 1 (${s.length})`);
  ok(Math.max(...s.map((x) => x[0])) === 50 && near(s[0][0], 8.5), `capped at the highest tier (50x); 10x starts at ${s[0][0]}x`); }

// 5) without candles: hourly closes stand in (open = previous close)
{ const K2 = L.fromRows([{ t: T0 + H, px: 100 }, { t: T0 + 2 * H, px: 104 }, { t: T0 + 3 * H, px: 101 }]);
  ok(K2.length === 2 && K2[0].t === T0 + H && K2[0].o === 100 && K2[0].h === 104 && K2[1].l === 101, `candles from closes ${JSON.stringify(K2[0])}`); }
console.log(`PASS liqheat-core: ${n} checks`);
