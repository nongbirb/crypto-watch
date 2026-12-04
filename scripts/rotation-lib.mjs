// Rotation (relative rotation graph) maths, shared by scripts/build_rotation.mjs and tests/rotation.mjs. Pure functions, no I/O.
// RS = coin close / benchmark close at the same closed bar (matched by open time).
// RS-Ratio = 100 + z-score of the smoothed RS (EMA `sm`) against its own `n`-bar mean and standard deviation: above 100 = stronger
//   than the benchmark compared with its recent normal, 101 = one standard deviation stronger.
// RS-Momentum = 100 + z-score of the ratio's `sm`-bar change against that change's own `n`-bar history: above 100 = getting stronger.
// The same construction as the open-source approximations of de Kempenaer's RRG; the parameters are published in data/rotation.json.
// v79 Alpha lens ("residual momentum"): instead of the price ratio, the coin's alpha index: each day's return minus beta x BTC's return,
//   beta from the previous ALPHA.win days only (no look-ahead, at least ALPHA.min days). A high-beta alt that only moved more than BTC
//   is no longer "strong"; what is left is the part of the move BTC does not explain.
export const PARAMS = { d: { n: 21, sm: 5, tail: 10, ma: 50, chg: 7, lq: [30, 1e7] }, w: { n: 10, sm: 2, tail: 10, ma: 10, chg: 4, lq: [4, 7e7] } };
// v85 backtests: a date counts for a coin only if it was liquid then (average quote volume over lq[0] bars >= lq[1] USD), and coins
// Binance has delisted are included (data/rotation-delisted.json.gz): one that disappears within the horizon exits at its last close.
export const ALPHA = { win: 60, min: 30 };
export const STABLE = /^(USDT|USDC|DAI|USDE|FDUSD|TUSD|PYUSD|USDS|USD1|RLUSD|USDD|USDTB|BUIDL|USYC|USDF|GHO|FRAX|USDG|USDO|USD0|XAUT|PAXG|BSC-USD|SUSDE|SUSDS|USTB|OUSG|EURC|USDX|LISUSD|CRVUSD|USDB|DOLA|AUSD|BFUSD|WBTC|WETH|STETH|WSTETH|WEETH|CBBTC|LBTC|SOLVBTC|BTCB|RETH|METH|JITOSOL|MSOL|BNSOL|WBETH|TBTC|EZETH|RSETH|USDX)$/;
export function ema(a, n) { const k = 2 / (n + 1), o = []; let e = null; for (const v of a) { e = e === null ? v : e + k * (v - e); o.push(e); } return o; }
function zLast(a, i, n) { if (i < n - 1) return null; let s = 0, s2 = 0; for (let j = i - n + 1; j <= i; j++) { const v = a[j]; if (v == null) return null; s += v; s2 += v * v; }
  const mu = s / n, sd = Math.sqrt(Math.max(0, s2 / n - mu * mu)); return sd > 0 ? (a[i] - mu) / sd : null; }
export function rrg(rel, n, sm) {
  const r = ema(rel, sm), ratio = r.map((_, i) => { const z = zLast(r, i, n); return z == null ? null : 100 + z; });
  const roc = ratio.map((v, i) => (i >= sm && v != null && ratio[i - sm] != null ? v - ratio[i - sm] : null));
  const mom = roc.map((_, i) => { const z = zLast(roc, i, n); return z == null ? null : 100 + z; });
  return { ratio, mom };
}
export const quad = (r, m) => (r >= 100 && m >= 100 ? 'L' : r >= 100 ? 'W' : m < 100 ? 'G' : 'I'); // Leading, Weakening, lagGing, Improving
// completed Monday-to-Sunday weeks from closed daily bars (the current, unfinished week is left out)
export function weekly(k, now = Date.now()) {
  const out = []; for (const x of k) { const d = new Date(x.t), t0 = x.t - ((d.getUTCDay() + 6) % 7) * 864e5, b = out[out.length - 1];
    if (b && b.t === t0) { b.h = Math.max(b.h, x.h); b.l = Math.min(b.l, x.l); b.c = x.c; b.q += x.q || 0; b.n++; if (x.a != null) { b.a = x.a; b.beta = x.beta; } } else out.push({ t: t0, o: x.o, h: x.h, l: x.l, c: x.c, q: x.q || 0, n: 1, ...(x.a != null ? { a: x.a, beta: x.beta } : {}) }); }
  return out.filter((w) => w.t + 7 * 864e5 <= now && w.n === 7 || (w === out[0] && w.t + 7 * 864e5 <= now));
}
// daily bars + benchmark -> the same bars (matched days only) with a = alpha index and beta = the beta used that day
export function alphaBars(bars, bench, win = ALPHA.win, min = ALPHA.min) {
  const bm = new Map(bench.map((x) => [x.t, x.c])), k = bars.filter((x) => bm.has(x.t)), R = [], B = [], out = []; let lv = 1, beta = null;
  for (let i = 0; i < k.length; i++) {
    if (i) { const r = k[i].c / k[i - 1].c - 1, b = bm.get(k[i].t) / bm.get(k[i - 1].t) - 1;
      if (R.length >= min) { const n = R.length, mb = B.reduce((x, y) => x + y, 0) / n, mr = R.reduce((x, y) => x + y, 0) / n; let cv = 0, vb = 0; for (let j = 0; j < n; j++) { cv += (B[j] - mb) * (R[j] - mr); vb += (B[j] - mb) ** 2; }
        beta = vb > 0 ? cv / vb : 1; lv *= 1 + (r - beta * b); }
      R.push(r); B.push(b); if (R.length > win) { R.shift(); B.shift(); } }
    out.push({ ...k[i], a: R.length > min ? lv : null, beta: R.length > min ? beta : null });
  }
  return out.filter((x) => x.a != null);
}
const sma = (a, i, n) => { if (i < n - 1) return null; let s = 0; for (let j = i - n + 1; j <= i; j++) s += a[j]; return s / n; };
// one coin against one benchmark on one timeframe: the series the page and the backtest use. bars: [{t, c, q}] closed, ascending.
// lens 'btc': rel = price / benchmark; lens 'alpha': rel = the bars' alpha index (alphaBars). vb = price / benchmark in both, so the
// backtest always measures the next move against BTC, whatever lens picked the coins.
export function series(bars, bench, p, lens = 'btc') {
  const bm = new Map(bench.map((x) => [x.t, x.c])), k = bars.filter((x) => bm.has(x.t) && (lens !== 'alpha' || x.a != null)); if (k.length < p.n * 2 + p.sm + p.tail) return null;
  const rel = k.map((x) => (lens === 'alpha' ? x.a : x.c / bm.get(x.t))), { ratio, mom } = rrg(rel, p.n, p.sm), cl = k.map((x) => x.c), qv = k.map((x) => (x.q != null ? x.q : 0)), [ln, lmin] = p.lq || [1, 0];
  return k.map((x, i) => ({ t: x.t, r: ratio[i], m: mom[i], rel: rel[i], vb: x.c / bm.get(x.t), c: x.c, beta: x.beta, up: (() => { const a = sma(cl, i, p.ma); return a == null ? null : x.c > a; })(), liq: i >= ln - 1 && sma(qv, i, ln) >= lmin })).filter((x) => x.r != null && x.m != null);
}
export const score = (r, m) => (r - 100) + (m - 100);
// the current picture for one coin: tail of the last `tail` bars, quadrant, USD trend, change vs the benchmark and in USD over `chg` bars
export function snapshot(S, p) {
  if (!S || S.length < Math.max(p.tail, p.chg + 1)) return null; const h = S[S.length - 1], b = S[S.length - 1 - p.chg];
  const hr = +h.r.toFixed(2), hm = +h.m.toFixed(2); // v85: quadrant and score from the same rounded point the file stores (a coin on the 100 line was split otherwise)
  return { tail: S.slice(-p.tail).map((x) => [+x.r.toFixed(2), +x.m.toFixed(2)]), q: quad(hr, hm), up: h.up, sc: +score(hr, hm).toFixed(2), chg: +((h.rel / b.rel - 1) * 100).toFixed(2), usd: +((h.c / b.c - 1) * 100).toFixed(2), px: h.c, t: h.t, ...(h.beta != null ? { beta: +h.beta.toFixed(2) } : {}) };
}
/* Backtest: every `step` bars, each group's average forward change vs the benchmark over `h` bars, minus the whole universe's average
   that date (so market-wide moves cancel). Reported: mean excess %, share of dates the group beat the universe, dates, t-statistic. */
export function backtest(all, h, step, dead = new Set()) {
  const dates = [...new Set(Object.values(all).flatMap((S) => S.map((x) => x.t)))].sort((a, b) => a - b), idx = Object.fromEntries(Object.entries(all).map(([s, S]) => [s, new Map(S.map((x, i) => [x.t, i]))]));
  const res = { lead_up: [], lead_down: [], top20: [], bot20: [] }; let nDead = 0;
  for (let di = 0; di < dates.length; di += step) {
    const t = dates[di], rows = [];
    for (const [s, S] of Object.entries(all)) { const i = idx[s].get(t); if (i == null || S[i].liq === false) continue; const gone = dead.has(s); if (i + h >= S.length && !(gone && i < S.length - 1)) continue;
      const a = S[i], b = S[Math.min(i + h, S.length - 1)]; if (b.t - a.t > (h + 1) * (S[1].t - S[0].t)) continue; // a delisted coin that ends within the horizon exits at its last close
      rows.push({ q: quad(a.r, a.m), up: a.up, sc: score(a.r, a.m), f: (b.vb || b.rel) / (a.vb || a.rel) - 1, gone }); }
    if (rows.length < 20) continue; nDead += rows.filter((x) => x.gone).length; const avg = rows.reduce((x, y) => x + y.f, 0) / rows.length, mean = (xs) => xs.reduce((x, y) => x + y.f, 0) / xs.length;
    const rk = rows.slice().sort((a, b) => a.sc - b.sc), q5 = Math.floor(rows.length / 5);
    const G = { lead_up: rows.filter((x) => x.q === 'L' && x.up), lead_down: rows.filter((x) => x.q === 'L' && x.up === false), top20: rk.slice(-q5), bot20: rk.slice(0, q5) };
    for (const [g, xs] of Object.entries(G)) if (xs.length >= 3) res[g].push(mean(xs) - avg);
  }
  const out = {}; for (const [g, v] of Object.entries(res)) { if (!v.length) { out[g] = null; continue; } const m = v.reduce((a, b) => a + b, 0) / v.length, sd = Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length);
    out[g] = { ex: +(m * 100).toFixed(2), win: +((v.filter((x) => x > 0).length / v.length) * 100).toFixed(0), n: v.length, t: sd ? +(m / (sd / Math.sqrt(v.length))).toFixed(1) : 0 }; }
  return { ...out, from: dates.length ? dates[0] : null, dead: nDead };
}
/* v82 live head: the current, unfinished week as a provisional last bar. Completed weeks exactly as weekly(); the week still forming
   (Monday 00:00 UTC to the latest bar) is appended with its bars so far. Used only for the hourly "today / this week, not closed" point. */
export function weeklyLive(k, now = Date.now()) {
  const day = Math.floor(now / 864e5) * 864e5, ws = day - ((new Date(day).getUTCDay() + 6) % 7) * 864e5, cur = k.filter((x) => x.t >= ws), done = weekly(k.filter((x) => x.t < ws), now);
  if (!cur.length) return done;
  const w = { t: ws, o: cur[0].o, h: -Infinity, l: Infinity, c: 0, q: 0, n: 0 }; for (const x of cur) { w.h = Math.max(w.h, x.h); w.l = Math.min(w.l, x.l); w.c = x.c; w.q += x.q || 0; w.n++; if (x.a != null) { w.a = x.a; w.beta = x.beta; } }
  return done.concat([w]);
}
/* v82 Volatility (closed daily bars). rv = annualised standard deviation of daily log returns (30 and 7 days), in %.
   Rank = where today's value sits among the past `look` days of the same coin (0 = calmest of the year, 100 = wildest).
   Squeeze = Bollinger band width (20 days, ±2 sd, as a share of the 20-day average) at or below its own `sq`th percentile of the year:
   the price has been unusually quiet for that coin. Ranks need `look` + 30 bars; a younger coin gets the rv numbers only. */
export const VOL = { rv: 30, rvs: 7, bb: 20, look: 365, sq: 10, h: 7, step: 7, est: 'yang-zhang', lq: [30, 1e7] };
/* v85: volatility is the Yang-Zhang estimator (open, high, low and close; the one professional desks use): far less noisy than
   close-to-close for the same number of days. sigma^2 = var(ln O/prevC) + k var(ln C/O) + (1 - k) mean(Rogers-Satchell),
   k = 0.34 / (1.34 + (n + 1) / (n - 1)); annualised with 365 days. A bar without an open uses the previous close. */
export function yz(k, i, n) { if (i < n) return null; const ro = [], rc = []; let rs = 0;
  for (let j = i - n + 1; j <= i; j++) { const pc = k[j - 1].c, c = k[j].c, o = k[j].o > 0 ? k[j].o : pc, h = Math.max(k[j].h || c, o, c), l = Math.min(k[j].l || c, o, c);
    ro.push(Math.log(o / pc)); rc.push(Math.log(c / o)); rs += Math.log(h / c) * Math.log(h / o) + Math.log(l / c) * Math.log(l / o); }
  const v = (a) => { const m = a.reduce((x, y) => x + y, 0) / a.length; return a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1); }, kk = 0.34 / (1.34 + (n + 1) / (n - 1));
  const s2 = v(ro) + kk * v(rc) + (1 - kk) * (rs / n); return s2 > 0 ? Math.sqrt(s2 * 365) * 100 : 0; }
const sdv = (a) => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / (a.length - 1)); };
export function volSeries(k, P = VOL) { // per bar: rv30, rv7, bbw (null until enough bars)
  const out = [], qv = k.map((x) => (x.q != null ? x.q : 0)), [ln, lmin] = P.lq || [1, 0];
  for (let i = 0; i < k.length; i++) {
    const rv = (n) => yz(k, i, n);
    let bbw = null; if (i >= P.bb - 1) { const w = k.slice(i - P.bb + 1, i + 1).map((x) => x.c), m = w.reduce((a, b) => a + b, 0) / w.length, sd = Math.sqrt(w.reduce((a, b) => a + (b - m) ** 2, 0) / w.length); bbw = m > 0 ? (4 * sd) / m * 100 : null; }
    out.push({ t: k[i].t, c: k[i].c, rv30: rv(P.rv), rv7: rv(P.rvs), bbw, liq: i >= ln - 1 && qv.slice(i - ln + 1, i + 1).reduce((a, b) => a + b, 0) / ln >= lmin });
  }
  return out;
}
const rankAt = (S, i, key, look) => { if (i < look - 1 || S[i][key] == null) return null; let n = 0, le = 0; for (let j = i - look + 1; j <= i; j++) { const v = S[j][key]; if (v == null) return null; n++; if (v <= S[i][key]) le++; } return Math.round((le / n) * 100); };
export function volSnap(k, P = VOL) {
  const S = volSeries(k, P), i = S.length - 1; if (i < P.rv + 1) return null; const h = S[i], rvp = rankAt(S, i, 'rv30', P.look), bbp = rankAt(S, i, 'bbw', P.look);
  let sqd = 0; for (let j = i; j >= 0; j--) { const b = rankAt(S, j, 'bbw', P.look); if (b == null || b > P.sq) break; sqd++; }
  return { rv30: +h.rv30.toFixed(1), rv7: +h.rv7.toFixed(1), rvp, bbp, sqz: bbp != null && bbp <= P.sq, sqd, t: h.t };
}
/* Backtest of the squeeze: every `step` days per coin (dates on a fixed weekly grid, so samples do not overlap), the absolute price
   move over the next `h` days. Compared: squeeze dates vs all dates, in % and in units of what the coin's own 30-day volatility implied
   (|move| ÷ (rv30 × sqrt(h/365))). Survivors only (today's universe). */
export function volBacktest(all, P = VOL, dead = new Set()) {
  const ev = { sq: [], all: [] }; let nDead = 0;
  for (const [s, k] of Object.entries(all)) { const S = volSeries(k, P), gone = dead.has(s);
    for (let i = P.look + P.bb; i < S.length - 1; i++) { if (Math.floor(S[i].t / 864e5) % P.step || !S[i].liq) continue; if (i + P.h >= S.length && !gone) break;
      const b = S[Math.min(i + P.h, S.length - 1)]; if (b.t - S[i].t > P.h * 864e5 || S[i].rv30 == null) continue; // a delisted coin that ends within the horizon exits at its last close
      const mv = Math.abs(b.c / S[i].c - 1), x = { mv, nz: mv / ((S[i].rv30 / 100) * Math.sqrt(P.h / 365)), up: b.c > S[i].c }, bp = rankAt(S, i, 'bbw', P.look);
      if (bp == null) continue; ev.all.push(x); if (bp <= P.sq) ev.sq.push(x); if (gone) nDead++; } }
  const sum = (a) => { if (!a.length) return null; const m = (f) => a.reduce((s, x) => s + f(x), 0) / a.length; return { n: a.length, mv: +(m((x) => x.mv) * 100).toFixed(2), nz: +m((x) => x.nz).toFixed(2), up: Math.round(m((x) => +x.up) * 100) }; };
  const sq = sum(ev.sq), al = sum(ev.all); let t = null;
  if (sq && al && ev.sq.length > 2) { const a = ev.sq.map((x) => x.nz), b = ev.all.map((x) => x.nz), va = sdv(a) ** 2 / a.length, vb = sdv(b) ** 2 / b.length; t = +((sq.nz - al.nz) / Math.sqrt(va + vb)).toFixed(1); }
  return { sq, all: al, t, h: P.h, dead: nDead };
}
