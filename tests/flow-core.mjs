// v94 Order flow math (flow.js OFC): book bins by distance from each venue's own mid, the finest snapshot that reaches a bin,
// venues whose book ends sooner, walls, taker-flow windows with how much was seen, large-trade cut, CVD. Offline. Usage: node tests/flow-core.mjs
import assert from 'node:assert/strict'; import { createRequire } from 'node:module';
const O = createRequire(import.meta.url)('../flow.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok', m); };
const near = (a, b) => Math.abs(a - b) < 1e-6;

// 1) one venue, whole book (fewer levels than asked): mid 100, bids 99.9 ($10) 99.6 ($20) 99.0 ($30) 97.0 ($40); asks 100.1 ($5) 100.6 ($50)
{ const B = O.book({ a: { mid: 100, books: [{ lim: 1000, bids: [[99.9, 10], [99.6, 20], [99, 30], [97, 40]], asks: [[100.1, 5], [100.6, 50]] }] } });
  ok(B.bid[0] === 10 && B.bid[1] === 20 && B.bid[4] === 30 && B.bid.reduce((x, y) => x + y) === 60, `bids land in 0.25 % bins by distance; -3 % is outside ±2 % (${B.bid})`);
  ok(B.ask[0] === 5 && B.ask[2] === 50, `asks too (${B.ask})`);
  const d = B.depth(0.5); ok(d.bid === 30 && d.ask === 5 && !d.short.length, `±0.5 %: bids ${d.bid}, asks ${d.ask}, whole book reaches`);
  ok(B.depth(1).bid === 30 && B.depth(1).ask === 55 && B.depth(2).bid === 60, 'bins are [lo, hi): a level exactly 1.0 % away counts from ±1.25 %, so ±1 % = 30, ±2 % = 60');
  ok(B.walls.length === 1 && B.walls[0].s === 'ask' && B.walls[0].i === 2, `wall: the $50 ask at +0.5-0.75 % (${JSON.stringify(B.walls)})`); }

// 2) a venue with three grouped snapshots (Hyperliquid): each bin is filled by the finest snapshot that reaches past it, never twice
{ const lv = (from, step, k, usd) => Array.from({ length: k }, (_, i) => [100 * (1 - (from + i * step) / 100), usd]);
  const fine = { lim: 20, bids: lv(0.01, 0.005, 20, 1), asks: [[100.01, 1], [100.1, 1]] };           // reaches 0.105 %
  const mid4 = { lim: 20, bids: lv(0.02, 0.02, 20, 10), asks: [[100.02, 10], [100.4, 10]] };         // reaches 0.40 %
  const wide = { lim: 20, bids: lv(0.1, 0.2, 20, 100), asks: [[100.2, 100], [104, 100]] };          // reaches 3.9 %
  const B = O.book({ hl: { mid: 100, books: [fine, mid4, wide] } });
  ok(B.bid[0] === 10 * 12, `bin 0-0.25 %: from the 0.40 % snapshot (12 levels inside), not the 20-level plain book (${B.bid[0]})`);
  ok(B.bid[1] === 100 && B.bid[7] === 100, `bins past 0.40 %: from the wide snapshot (${B.bid[1]}, ${B.bid[7]})`);
  ok(!B.depth(2).short.length && near(B.per.hl.rBid, 3.9), `reach = the widest snapshot (${B.per.hl.rBid.toFixed(2)} %)`); }

// 3) a venue whose book ends at 0.3 %: its bins past that are left empty and it is named on the ranges it does not reach
{ const B = O.book({ a: { mid: 100, books: [{ lim: 3, bids: [[99.9, 1], [99.8, 1], [99.7, 1]], asks: [[100.1, 1], [100.2, 1], [100.3, 1]] }] }, b: { mid: 200, books: [{ lim: 99, bids: [[198.4, 7]], asks: [[201.6, 7]] }] } });
  ok(B.bid[0] === 2 && B.bid[1] === 0, `book ending at 0.3 % fills bin 0 only; bin 1 needs a reach of 0.5 % (${B.bid.slice(0, 2)})`);
  ok(JSON.stringify(B.depth(0.5).short) === '["a"]' && B.depth(1).bid === 2 + 7, `venue a named as short at ±0.5 %; venue b (whole book, own mid 200) adds its 0.8 % level (${B.depth(1).bid})`); }

// 4) taker windows: what was seen, buy share, net
{ const now = 1e9, tr = [{ t: now - 800e3, usd: 100, b: 1 }, { t: now - 200e3, usd: 50, b: 0 }, { t: now - 30e3, usd: 30, b: 1 }, { t: now - 10e3, usd: 10, b: 0 }];
  const w1 = O.flow(tr, now, 60e3, now - 900e3), w15 = O.flow(tr, now, 900e3, now - 900e3), w15p = O.flow(tr, now, 900e3, now - 240e3);
  ok(w1.buy === 30 && w1.sell === 10 && w1.share === 75 && w1.full, `1 min: buy 30, sell 10, 75 % (${w1.share})`);
  ok(w15.buy === 130 && w15.net === 70 && w15.full, `15 min: net +${w15.net}`);
  ok(!w15p.full && w15p.seen === 240e3, `seen only 4 of 15 minutes -> not full (${w15p.seen / 1e3} s)`);
  ok(O.flow([], now, 60e3, now).share === null, 'no trades -> no share'); }

// 5) large-trade cut: $10k floor; the top 1 % once there are 300+ trades
{ const now = 1e9, few = Array.from({ length: 50 }, (_, i) => ({ t: now - i * 1e3, usd: 2e5 })), many = Array.from({ length: 1000 }, (_, i) => ({ t: now - i * 500, usd: i === 0 ? 5e6 : (i % 100) * 1e3 }));
  ok(O.bigCut(few, now) === 1e4, 'fewer than 300 trades -> the $10k floor');
  ok(O.bigCut(many, now) === 99e3, `1,000 trades -> the 99th percentile (${O.bigCut(many, now)})`); }

// 6) CVD: cumulative net per 10 s step, volume-weighted price, starts at the later of span and since
{ const now = 1e6, tr = [{ t: now - 25e3, usd: 10, b: 1, px: 100 }, { t: now - 15e3, usd: 4, b: 0, px: 102 }, { t: now - 14e3, usd: 6, b: 0, px: 101 }, { t: now - 2e3, usd: 3, b: 1, px: 99 }];
  const P = O.cvd(tr, now, 900e3, 10e3, now - 30e3);
  ok(P.length === 3 && P.map((p) => p.c).join() === '10,0,3', `three steps: +10, then -10, then +3 (${P.map((p) => p.c)})`);
  ok(near(P[1].px, (102 * 4 + 101 * 6) / 10), `volume-weighted price per step (${P[1].px})`); }
// 7) v95 cost to trade now: walk the levels best-first, average fill vs mid; out of levels -> null; a grouped snapshot is approx
{ const asks = [[101, 1010], [102, 10200]], bids = [[99, 990], [98, 9800]];
  const b = O.cost(asks, 100, 1010 + 5100, true), want = ((1010 + 5100) / (10 + 50) / 100 - 1) * 100;
  ok(near(b, want), `buy $6,110: 10 @ 101 + 50 @ 102 -> avg ${(6110 / 60).toFixed(3)}, ${b.toFixed(4)} % above mid`);
  ok(near(O.cost(bids, 100, 990, false), 1), 'sell $990 at 99 -> 1 % below mid');
  ok(O.cost(asks, 100, 2e4, true) === null, 'larger than the levels -> null (shown as "too thin")');
  const V = { mid: 100, books: [{ lim: 20, bids, asks: [[100.5, 100]] }, { lim: 20, bids, asks: [[101, 1e6]] }] };
  const a = O.vcost(V, 1e4, true); ok(a.approx && near(a.slip, 1), `the fine book is too thin, the grouped one is used and marked approx (${JSON.stringify(a)})`);
  ok(O.vcost(V, 500, false).approx === false && O.vcost({ mid: 100, books: [{ lim: 20, bids: [], asks: [] }] }, 10, true).slip === null, 'fine book used when deep enough; empty -> slip null'); }

// 8) v95 live liquidations: counted from since (when every liquidation feed was open), longs and shorts apart
{ const now = 1e6, lq = [{ t: now - 5e3, usd: 30, long: true }, { t: now - 2e3, usd: 12, long: false }, { t: now - 100e3, usd: 7, long: true }, { t: now - 400e3, usd: 99, long: false }];
  const a = O.liq(lq, now, 60e3, now - 300e3), c = O.liq(lq, now, 900e3, now - 300e3);
  ok(a.long === 30 && a.short === 12 && a.n === 2 && a.full, `1 min: longs ${a.long}, shorts ${a.short}`);
  ok(c.long === 37 && c.short === 12 && !c.full && c.seen === 300e3, `15 min seen 5 min: the one before since is left out (${c.long}/${c.short}, seen ${c.seen / 1e3} s)`); }
console.log(`PASS flow-core: ${n} checks`);
