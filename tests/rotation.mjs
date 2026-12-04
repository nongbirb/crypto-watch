// v78 Rotation maths (scripts/rotation-lib.mjs) and the committed data/rotation.json. Usage: node tests/rotation.mjs
//  - RS-Ratio / RS-Momentum equal a plain re-implementation (rolling z-scores written out loop by loop);
//  - quadrants, weekly bars (Monday weeks, the unfinished week left out), the snapshot's changes;
//  - the backtest cancels market-wide moves and finds a planted edge;
//  - the data file agrees with itself: tails, quadrant = head, score = head, order, your coins always in (MON), no stablecoins, no benchmark.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PARAMS, rrg, quad, weekly, weeklyLive, series, snapshot, backtest, score, STABLE, alphaBars, ALPHA, VOL, volSeries, volSnap, volBacktest } from '../scripts/rotation-lib.mjs';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
const rnd = (() => { let x = 7; return () => ((x = (x * 16807) % 2147483647) / 2147483647); })();
t('RS-Ratio and RS-Momentum = rolling z-scores written out by hand', () => {
  const rel = Array.from({ length: 200 }, (_, i) => 1 + 0.1 * Math.sin(i / 9) + 0.02 * rnd()), N = 21, SM = 5, { ratio, mom } = rrg(rel, N, SM);
  const e = []; let v = null; const k = 2 / (SM + 1); for (const x of rel) { v = v === null ? x : v + k * (x - v); e.push(v); }
  const z = (a, i) => { const w = a.slice(i - N + 1, i + 1); if (w.length < N || w.some((x) => x == null)) return null; const mu = w.reduce((p, q) => p + q, 0) / N, sd = Math.sqrt(w.reduce((p, q) => p + (q - mu) ** 2, 0) / N); return (a[i] - mu) / sd; };
  const R = e.map((_, i) => (i >= N - 1 ? 100 + z(e, i) : null)), roc = R.map((x, i) => (i >= SM && x != null && R[i - SM] != null ? x - R[i - SM] : null)), M = roc.map((_, i) => { const q = z(roc, i); return q == null ? null : 100 + q; });
  let c = 0; for (let i = 0; i < rel.length; i++) { if (R[i] == null) { assert.equal(ratio[i], null); continue; } assert.ok(Math.abs(ratio[i] - R[i]) < 1e-9); if (M[i] != null) { assert.ok(Math.abs(mom[i] - M[i]) < 1e-9); c++; } }
  assert.ok(c > 140, 'compared ' + c + ' bars');
});
t('v79 alpha: a coin that is 2x BTC plus 0.1% a day keeps only the 0.1% (beta 2), with no look-ahead', () => {
  const btc = [], coin = []; let b = 100, c = 50; for (let i = 0; i < 200; i++) { const rb = 0.02 * Math.sin(i * 1.3) + 0.004 * (rnd() - 0.5); if (i) { b *= 1 + rb; c *= 1 + 2 * rb + 0.001; } btc.push({ t: i * 864e5, c: b }); coin.push({ t: i * 864e5, c }); }
  const A = alphaBars(coin, btc); assert.ok(A.length > 150 && A.every((x) => Math.abs(x.beta - 2) < 0.02), 'beta ~2: ' + A[5].beta);
  for (let i = 1; i < A.length; i++) assert.ok(Math.abs(A[i].a / A[i - 1].a - 1.001) < 1e-3, 'alpha +0.1% a day at ' + i);
  const late = coin.map((x, i) => (i === 120 ? { ...x, c: x.c * 3 } : x)), B = alphaBars(late, btc); assert.equal(B.find((x) => x.t === 119 * 864e5).beta, A.find((x) => x.t === 119 * 864e5).beta, 'a later jump does not change an earlier beta');
  assert.deepEqual(ALPHA, { win: 60, min: 30 });
});
t('quadrants', () => { assert.equal(quad(101, 101), 'L'); assert.equal(quad(101, 99), 'W'); assert.equal(quad(99, 99), 'G'); assert.equal(quad(99, 101), 'I'); assert.equal(quad(100, 100), 'L'); });
t('weekly: Monday-to-Sunday weeks from closed days, the unfinished week left out', () => {
  const mon = Date.UTC(2026, 10, 2), days = Array.from({ length: 24 }, (_, i) => ({ t: mon + i * 864e5, o: i + 1, h: i + 2, l: i, c: i + 1.5, q: 10 })); // 3 full weeks + 3 days
  const w = weekly(days, mon + 24 * 864e5 + 3600e3);
  assert.equal(w.length, 3); assert.ok(w.every((x) => new Date(x.t).getUTCDay() === 1)); assert.deepEqual([w[1].o, w[1].c, w[1].h, w[1].l, w[1].q], [8, 14.5, 15, 7, 70]);
});
t('snapshot: tail, quadrant of the last point, changes over the span', () => {
  const p = PARAMS.d, bars = Array.from({ length: 120 }, (_, i) => ({ t: i * 864e5, c: 100 * 1.01 ** i })), bench = bars.map((x) => ({ t: x.t, c: 100 })), S = series(bars, bench, p), s = snapshot(S, p);
  assert.equal(s.tail.length, p.tail); assert.equal(s.q, quad(...S[S.length - 1] ? [S[S.length - 1].r, S[S.length - 1].m] : [0, 0])); assert.ok(Math.abs(s.chg - (1.01 ** 7 - 1) * 100) < 0.01); assert.equal(s.up, true);
});
t('backtest: market-wide moves cancel, a planted edge is found', () => {
  const mk = (edge) => { const all = {}; for (let c = 0; c < 40; c++) { const S = []; let rel = 1; for (let i = 0; i < 400; i++) { const sc = Math.sin(i / 7 + c) * 2; rel *= 1 + 0.002 * (rnd() - 0.5) + edge * sc / 100; S.push({ t: i * 864e5, r: 100 + sc, m: 100 + sc, rel, c: rel, up: sc > 0 }); } all['C' + c] = S; } return all; };
  const none = backtest(mk(0), 7, 7), some = backtest(mk(0.05), 7, 7);
  assert.ok(Math.abs(none.top20.ex) < 0.2, 'no edge planted: ' + none.top20.ex); assert.ok(some.top20.ex > 0.3 && some.bot20.ex < -0.3 && some.top20.t > 2, `edge planted: top ${some.top20.ex}, bottom ${some.bot20.ex}`);
});
t('data/rotation.json agrees with itself', () => {
  const d = JSON.parse(fs.readFileSync('data/rotation.json', 'utf8')), tok = JSON.parse(fs.readFileSync('tokens.json', 'utf8')).tokens.map((x) => x.symbol);
  assert.deepEqual(Object.keys(d.views).sort(), ['ALPHA.d', 'ALPHA.w', 'BTC.d', 'BTC.w']);
  for (const [k, v] of Object.entries(d.views)) { const [lens, tf] = k.split('.'), bench = 'BTC';
    assert.ok(v.coins.length >= 40, k + ' coins'); assert.ok(!v.coins.some((c) => c.s === bench), k + ': no benchmark in its own view');
    for (const c of v.coins) { const h = c.tail[c.tail.length - 1]; assert.equal(c.tail.length, d.params[tf].tail); assert.equal(c.q, quad(h[0], h[1]), `${k} ${c.s} quadrant`); assert.ok(Math.abs(c.sc - score(h[0], h[1])) < 0.02, `${k} ${c.s} score`); assert.ok(d.coins[c.s] && d.coins[c.s].n, c.s + ' meta'); assert.ok(!STABLE.test(c.s), c.s + ' is a stablecoin'); }
    assert.ok(v.coins.every((c, i) => i === 0 || v.coins[i - 1].sc >= c.sc), k + ' sorted by score');
    for (const s of tok.filter((x) => x !== bench && d.coins[x])) assert.ok(v.coins.some((c) => c.s === s), `${k}: your coin ${s} is always drawn`); }
  assert.ok(d.views['BTC.d'].coins.some((c) => c.s === 'MON'), 'Monad (MON) is on the chart');
  for (const k of Object.keys(d.views)) for (const g of ['lead_up', 'lead_down', 'top20', 'bot20']) assert.ok(d.bt[k][g] && Number.isFinite(d.bt[k][g].ex) && d.bt[k][g].n > 30, `backtest ${k} ${g} (v85: liquid dates only, so fewer weeks)`);
  assert.ok(d.views['ALPHA.d'].coins.every((c) => Number.isFinite(c.beta)) && d.views['BTC.d'].coins.every((c) => c.px > 0), 'alpha coins carry their beta, every coin its last close');
});
t('v82 live head: appending the bar still forming leaves every closed point unchanged (no look-ahead), daily and weekly', () => {
  const day = 864e5, t0 = Date.UTC(2024, 0, 1), now = t0 + 700 * day + 15 * 3600e3, mk = (f) => Array.from({ length: 701 }, (_, i) => { const c = 100 * f(i); return { t: t0 + i * day, o: c, h: c * 1.01, l: c * 0.99, c, q: 1e6 }; });
  const btc = mk((i) => 1 + 0.2 * Math.sin(i / 40) + 0.001 * i), coin = mk((i) => 1 + 0.3 * Math.sin(i / 23 + 1) + 0.002 * i + 0.01 * rnd());
  const closed = (k) => k.slice(0, -1), p = PARAMS.d, S0 = series(closed(coin), closed(btc), p), S1 = series(coin, btc, p);
  assert.equal(S1.length, S0.length + 1); for (let i = 0; i < S0.length; i++) { assert.ok(Math.abs(S1[i].r - S0[i].r) < 1e-9 && Math.abs(S1[i].m - S0[i].m) < 1e-9, 'daily point ' + i); }
  const a0 = series(alphaBars(closed(coin), closed(btc)), closed(btc), p, 'alpha'), a1 = series(alphaBars(coin, btc), btc, p, 'alpha');
  for (let i = 0; i < a0.length; i++) assert.ok(Math.abs(a1[i].r - a0[i].r) < 1e-9 && Math.abs(a1[i].m - a0[i].m) < 1e-9, 'alpha point ' + i);
  const W0 = weekly(closed(coin), now), W1 = weeklyLive(coin, now), ws = Math.floor(now / day) * day - ((new Date(now).getUTCDay() + 6) % 7) * day;
  assert.deepEqual(W1.slice(0, W0.length), W0, 'completed weeks are the same'); assert.equal(W1.length, W0.length + 1); assert.equal(W1[W1.length - 1].t, ws, 'the last bar is this week, from Monday');
  assert.equal(W1[W1.length - 1].c, coin[coin.length - 1].c, 'this week closes at the latest price'); assert.equal(W1[W1.length - 1].n, Math.floor((now - ws) / day) + 1);
  const pw = PARAMS.w, w0 = series(W0, weekly(closed(btc), now), pw), w1 = series(W1, weeklyLive(btc, now), pw);
  for (let i = 0; i < w0.length; i++) assert.ok(Math.abs(w1[i].r - w0[i].r) < 1e-9, 'weekly point ' + i);
});
t('v82/v85 volatility: Yang-Zhang (annualised), ranks against the coin\'s own past year, squeeze = narrow Bollinger band', () => {
  const day = 864e5, k = [], rs = []; let c = 100; for (let i = 0; i < 500; i++) { const r = (i < 470 ? 0.03 : 0.004) * (rnd() - 0.5) * 2; if (i) { c *= Math.exp(r); rs.push(r); } k.push({ t: i * day, c, h: c, l: c, q: 5e7 }); }
  const S = volSeries(k), last = rs.slice(-30), m = last.reduce((a, b) => a + b, 0) / 30, sd = Math.sqrt(last.reduce((a, b) => a + (b - m) ** 2, 0) / 29);
  const kk = 0.34 / (1.34 + 31 / 29); // v85 Yang-Zhang: these bars have no open (= the previous close) and high = low = close, so only k x var(close/open) is left
  assert.ok(Math.abs(S[S.length - 1].rv30 - Math.sqrt(kk) * sd * Math.sqrt(365) * 100) < 1e-9, 'rv30 by hand (Yang-Zhang)');
  const w = k.slice(-20).map((x) => x.c), mu = w.reduce((a, b) => a + b, 0) / 20, sw = Math.sqrt(w.reduce((a, b) => a + (b - mu) ** 2, 0) / 20); assert.ok(Math.abs(S[S.length - 1].bbw - 4 * sw / mu * 100) < 1e-9, 'band width by hand');
  const v = volSnap(k); assert.ok(v.sqz && v.bbp <= VOL.sq && v.sqd >= 5, `the quiet last 30 days are a squeeze (rank ${v.bbp}, ${v.sqd} days)`); assert.ok(v.rv7 > 0 && v.rv30 < 30, 'quiet: rv30 ' + v.rv30);
  const loud = k.slice(0, 470), lv = volSnap(loud); assert.ok(!lv.sqz && lv.rvp != null, 'no squeeze while the price swings as usual');
  assert.equal(volSnap(k.slice(0, 200)).rvp, null, 'under a year of history: no rank');
  const bt = volBacktest({ A: k, B: loud }); assert.ok(bt.all.n > 0 && bt.h === VOL.h && Number.isFinite(bt.all.mv), 'backtest summary');
});
t('data/vol.json and data/rotation-live.json are well formed', () => {
  const v = JSON.parse(fs.readFileSync('data/vol.json', 'utf8')), l = JSON.parse(fs.readFileSync('data/rotation-live.json', 'utf8')), d = JSON.parse(fs.readFileSync('data/rotation.json', 'utf8'));
  assert.ok(Object.keys(v.coins).length >= 40 && v.coins.BTC && v.coins.BTC.rv30 > 0 && v.coins.BTC.rvp >= 0 && v.coins.BTC.rvp <= 100, 'vol: coins, BTC ranked');
  for (const [s, x] of Object.entries(v.coins)) { assert.ok(x.rv30 > 0 && x.rv7 >= 0, s + ' rv'); assert.equal(x.sqz, x.bbp != null && x.bbp <= VOL.sq, s + ' squeeze = rank rule'); }
  assert.ok(v.bt && v.bt.all && v.bt.sq && v.bt.all.n > v.bt.sq.n, 'vol backtest');
  for (const [k, x] of Object.entries(l.views)) { assert.ok(x.t > x.base, k + ' live is after the closed bars'); for (const [s, a] of Object.entries(x.coins)) assert.ok(a.length === 5 && a.slice(0, 4).every(Number.isFinite), `${k} ${s} live point`);
    assert.ok(Object.keys(x.coins).every((s) => d.views[k].coins.some((c) => c.s === s)), k + ': only coins drawn in the closed view'); }
});
console.log(`PASS rotation (${n} groups)`);
