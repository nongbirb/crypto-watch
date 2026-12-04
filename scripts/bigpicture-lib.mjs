// Big Picture maths (v83), shared by scripts/build_bigpicture.mjs and tests/bigpicture.mjs. Pure functions, no I/O.
// Series are [[t, v], ...] ascending by t (ms, UTC midnight).
const D = 864e5;
// the last value at or before t, if it is at most maxAgeDays old (else null): what was known on day t
export function at(S, t, maxAgeDays = 7) { if (!S || !S.length) return null; let lo = 0, hi = S.length - 1, k = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (S[m][0] <= t) { k = m; lo = m + 1; } else hi = m - 1; }
  return k < 0 || t - S[k][0] > maxAgeDays * D ? null : S[k][1]; }
const chg = (S, t, back, age) => { const a = at(S, t, age), b = at(S, t - back * D, age); return a == null || b == null || !b ? null : a / b - 1; };
// rank of x among the values of S up to t (expanding window: only what was known then), 0-100
function pctUpTo(S, t, x) { let n = 0, le = 0; for (const [u, v] of S) { if (u > t) break; n++; if (v <= x) le++; } return n < 365 ? null : Math.round((le / n) * 100); }
/* The five lights. Each: k, the rule's numbers (shown on the page), c = 'g' | 'y' | 'r' (null when its data is missing or stale), v = the
   value behind today's colour, and bt = how BTC did over the next 90 days at past weekly dates when the light had each colour. */
export const RULES = {
  liq: { up: 0.02, dn: -0.02, back: 91 },            // Fed net liquidity, 13-week change
  macro: { usd: 0.01, back: 60 },                      // broad dollar 60-day change and 10y real yield 60-day change, both easing / both tightening
  stable: { up: 0.02, dn: 0, back: 30 },               // stablecoin supply, 30-day change
  cycle: { lo: 20, hi: 85 },                           // MVRV rank against all of its own history up to that day
  inst: { up: 0.05, dn: -0.05, back: 28 },             // CME asset managers' net long, 4-week change ÷ open interest
};
export function states({ liq, usd, real, stable, mvrv, cot }) {
  const R = RULES;
  return {
    liq: (t, age = 10) => { const x = chg(liq, t, R.liq.back, age); return x == null ? null : { c: x > R.liq.up ? 'g' : x < R.liq.dn ? 'r' : 'y', v: x }; },
    macro: (t, age = 7) => { const u = chg(usd, t, R.macro.back, age), a = at(real, t, age), b = at(real, t - R.macro.back * D, age); if (u == null || a == null || b == null) return null; const dr = a - b;
      return { c: u < -R.macro.usd && dr < 0 ? 'g' : u > R.macro.usd && dr > 0 ? 'r' : 'y', v: u, v2: dr }; },
    stable: (t, age = 5) => { const x = chg(stable, t, R.stable.back, age); return x == null ? null : { c: x > R.stable.up ? 'g' : x < R.stable.dn ? 'r' : 'y', v: x }; },
    cycle: (t, age = 5) => { const m = at(mvrv, t, age); if (m == null) return null; const p = pctUpTo(mvrv, t, m); return p == null ? null : { c: p <= R.cycle.lo ? 'g' : p >= R.cycle.hi ? 'r' : 'y', v: m, v2: p }; },
    inst: (t, age = 12) => { if (!cot) return null; const row = (u) => { let k = -1; for (let i = 0; i < cot.length && cot[i][0] <= u; i++) k = i; return k < 0 || u - cot[k][0] > age * D ? null : cot[k]; };
      const a = row(t), b = row(t - R.inst.back * D); if (!a || !b || !a[1]) return null; const x = (a[2] - b[2]) / a[1]; return { c: x > R.inst.up ? 'g' : x < R.inst.dn ? 'r' : 'y', v: x, v2: a[2] }; },
  };
}
/* v85 publication lags: a value counts from the day it was public, not the day it describes (no look-ahead in the history).
   Fed H.4.1 (balance sheet, TGA): Wednesday data out Thursday 16:30 ET -> usable 2 days later. Reverse repo, 10-year real yield,
   stablecoins, Coin Metrics: the next day. Broad dollar (H.10): a week's daily values come out the following Monday -> usable on Tuesday.
   CFTC: Tuesday positions out Friday 15:30 ET -> usable Saturday (4 days). */
export const LAGS = { walcl: 2, tga: 2, rrp: 1, real: 2, stable: 1, mvrv: 1, cot: 4 };
const dollarLag = (t) => { const wd = new Date(t).getUTCDay(); return (wd === 0 ? 2 : wd === 6 ? 3 : 9 - wd) * D; }; // to the Tuesday after the next Monday release
export const shift = (S, lag) => (S ? S.map((p) => [p[0] + (typeof lag === 'function' ? lag(p[0]) : lag * D), ...p.slice(1)]) : S);
export const HORIZON = { liq: 90, macro: 90, stable: 90, cycle: 365, inst: 90 }; // MVRV is a valuation measure: judged over a year
// BTC's change over the next `h` days from weekly dates, grouped by the light's colour on that date; also split into the first and
// second half of the dates, to show whether the pattern held in both (stable) or came from one period
export function fwdStats(stateAt, btcPx, from, h = 90) {
  const last = btcPx[btcPx.length - 1][0], S = [];
  for (let t = Math.floor(from / (7 * D)) * 7 * D + 3 * D; t + h * D <= last; t += 7 * D) { const s = stateAt(t); if (!s) continue; const a = at(btcPx, t, 2), b = at(btcPx, t + h * D, 2); if (a == null || b == null) continue; S.push({ t, c: s.c, f: b / a - 1 }); }
  const sum = (a) => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); return { n: a.length, avg: +((a.reduce((x, y) => x + y, 0) / a.length) * 100).toFixed(1), med: +(s[Math.floor(s.length / 2)] * 100).toFixed(1), up: Math.round((a.filter((x) => x > 0).length / a.length) * 100) }; };
  const grp = (A) => ({ g: sum(A.filter((x) => x.c === 'g').map((x) => x.f)), y: sum(A.filter((x) => x.c === 'y').map((x) => x.f)), r: sum(A.filter((x) => x.c === 'r').map((x) => x.f)), all: sum(A.map((x) => x.f)) });
  const out = { h, ...grp(S) }; if (S.length < 40) return out;
  const mid = S[Math.floor(S.length / 2)].t, H1 = grp(S.filter((x) => x.t < mid)), H2 = grp(S.filter((x) => x.t >= mid)), ex = (G, c) => (G[c] && G[c].n >= 8 && G.all ? G[c].avg - G.all.avg : null);
  const same = (c) => { const a = ex(H1, c), b = ex(H2, c); return a == null || b == null ? null : Math.sign(a) === Math.sign(b); }, sg = same('g'), sr = same('r');
  out.halves = { split: mid, h1: { from: S[0].t, g: ex(H1, 'g'), r: ex(H1, 'r') }, h2: { to: S[S.length - 1].t, g: ex(H2, 'g'), r: ex(H2, 'r') }, stable: sg === false || sr === false ? false : sg || sr ? true : null };
  for (const k of ['h1', 'h2']) for (const c of ['g', 'r']) if (out.halves[k][c] != null) out.halves[k][c] = +out.halves[k][c].toFixed(1);
  return out;
}
export function lights({ liq, usd, real, stable, mvrv, cot, btcPx, now = Date.now(), lagged = false }) {
  // series are moved to the day each value became public (LAGS) unless the caller already did; the colour today uses what is public today
  const L = lagged ? { liq, usd, real, stable, mvrv, cot } : { liq: shift(liq, LAGS.walcl), usd: shift(usd, dollarLag), real: shift(real, LAGS.real), stable: shift(stable, LAGS.stable), mvrv: shift(mvrv, LAGS.mvrv), cot: shift(cot, LAGS.cot) };
  const S = states(L), today = Math.floor(now / D) * D, out = [];
  const starts = { liq: Date.UTC(2015, 0, 1), macro: Date.UTC(2015, 0, 1), stable: Date.UTC(2020, 0, 1), cycle: Date.UTC(2013, 0, 1), inst: Date.UTC(2018, 0, 1) };
  const ages = { liq: 16, macro: 14, stable: 6, cycle: 6, inst: 24 };
  for (const k of Object.keys(S)) { const s = S[k](today, ages[k]); let bt = null; try { bt = btcPx && btcPx.length ? fwdStats((t) => S[k](t), btcPx, starts[k], HORIZON[k]) : null; } catch (e) { bt = null; }
    out.push({ k, c: s ? s.c : null, v: s ? +s.v.toFixed(4) : null, v2: s && s.v2 != null ? +s.v2.toFixed(3) : null, rule: RULES[k], bt, from: starts[k] }); }
  return out;
}
// month-by-month returns from daily closes: each month's last close ÷ the month before's last close − 1; the running month to date
export function monthly(px, now = Date.now()) {
  const ends = new Map(); for (const [t, v] of px) { const d = new Date(t); ends.set(d.getUTCFullYear() * 12 + d.getUTCMonth(), [t, v]); }
  const ks = [...ends.keys()].sort((a, b) => a - b), years = {}, last = new Date(px[px.length - 1][0]), curK = last.getUTCFullYear() * 12 + last.getUTCMonth();
  const lastDay = (k) => new Date(Date.UTC(Math.floor(k / 12), (k % 12) + 1, 0)).getTime(); // a month is complete when its last day's close is in
  for (let i = 1; i < ks.length; i++) { const k = ks[i], p = ends.get(ks[i - 1]); if (ks[i - 1] !== k - 1) continue; const y = Math.floor(k / 12), m = k % 12, done = ends.get(k)[0] >= lastDay(k);
    if (!done && k !== curK) continue; (years[y] = years[y] || Array(12).fill(null))[m] = +((ends.get(k)[1] / p[1] - 1) * 100).toFixed(1); }
  const done = (y, m) => !(y * 12 + m === curK && ends.get(curK)[0] < lastDay(curK)), col = (m) => Object.entries(years).filter(([y]) => done(+y, m)).map(([, a]) => a[m]).filter((v) => v != null);
  const st = Array.from({ length: 12 }, (_, m) => { const a = col(m), s = a.slice().sort((x, y) => x - y); return a.length ? { n: a.length, avg: +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(1), med: s[Math.floor(s.length / 2)], up: Math.round((a.filter((x) => x > 0).length / a.length) * 100) } : null; });
  const curDone = ends.get(curK)[0] >= lastDay(curK);
  return { years, st, cur: curDone ? null : { y: Math.floor(curK / 12), m: curK % 12, mtd: (years[Math.floor(curK / 12)] || [])[curK % 12] ?? null, asof: ends.get(curK)[0] }, from: Math.min(...Object.keys(years).map(Number)) };
}
