// Delta-neutral (v86) maths, shared by scripts/build_funding.mjs, the page (delta.js loads the same numbers from data/funding.json)
// and tests/delta.mjs. Pure functions, no I/O.
// Funding on Hyperliquid is paid every hour: a positive rate means longs pay shorts. A delta-neutral holder (spot long + perp short of
// the same size) receives notional x rate each hour. Daily series here = the sum of that day's 24 hourly rates (a fraction of notional).
export const DAY = 864e5;
// hourly records [{ time, fundingRate }] -> daily sums [[dayStartUTC, sum, hours]], ascending; a day with no record is left out
export function daily(recs) { const m = new Map(); for (const r of recs) { const d = Math.floor(+r.time / DAY) * DAY, v = +r.fundingRate; if (!Number.isFinite(v)) continue; const a = m.get(d) || [d, 0, 0]; a[1] += v; a[2]++; m.set(d, a); }
  return [...m.values()].sort((a, b) => a[0] - b[0]).map(([d, s, n]) => [d, +s.toFixed(8), n]); }
// annualised % from the days in [to - n days, to): mean daily sum x 365 (complete days only: 24 hours)
export function apr(D, n, to) { const xs = D.filter((x) => x[0] >= to - n * DAY && x[0] < to && x[2] >= 24); return xs.length >= Math.min(n, 3) * 0.8 ? +((xs.reduce((a, x) => a + x[1], 0) / xs.length) * 365 * 100).toFixed(2) : null; }
// share of complete days with a negative sum (the holder paid) over the last n days, %
export function negShare(D, n, to) { const xs = D.filter((x) => x[0] >= to - n * DAY && x[0] < to && x[2] >= 24); return xs.length ? Math.round((xs.filter((x) => x[1] < 0).length / xs.length) * 100) : null; }
// rolling w-day sums over the last n days (complete, consecutive days only), as fractions of notional
export function rolling(D, w, n, to) { const xs = D.filter((x) => x[0] >= to - n * DAY && x[0] < to && x[2] >= 24), out = [];
  for (let i = w - 1; i < xs.length; i++) { if (xs[i][0] - xs[i - w + 1][0] !== (w - 1) * DAY) continue; let s = 0; for (let j = i - w + 1; j <= i; j++) s += xs[j][1]; out.push(s); } return out; }
export const pctl = (a, p) => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), k = (s.length - 1) * p, lo = Math.floor(k), hi = Math.ceil(k); return s[lo] + (s[hi] - s[lo]) * (k - lo); };
// the numbers the table shows for one coin
export function stats(D, to) {
  const w7 = rolling(D, 7, 365, to), r30 = rolling(D, 30, 365, to);
  return { now7: apr(D, 7, to), a30: apr(D, 30, to), a90: apr(D, 90, to), a365: apr(D, 365, to), neg90: negShare(D, 90, to), worst7: w7.length ? +(Math.min(...w7) * 100).toFixed(3) : null,
    p30: r30.length >= 30 ? [pctl(r30, 0.1), pctl(r30, 0.5), pctl(r30, 0.9)].map((v) => +(v * 100).toFixed(3)) : null, days: D.filter((x) => x[2] >= 24 && x[0] < to).length };
}
/* The position. Capital C split into spot S and perp margin M for a short of notional N = S at leverage L: S = C L / (L + 1), M = S / L.
   Isolated short liquidation (Hyperliquid: maintenance margin = half the initial margin at the coin's maximum leverage, mmr = 1 / (2 maxLev)):
   equity M - q (P - P0) = mmr q P  ->  P = P0 (1 + 1/L) / (1 + mmr). Funding received while open is left out (it only helps).
   Fees: in and out, spot and perp, as a share of S each. */
export function position(C, L, maxLev, { spotFee = 0.0007, perpFee = 0.00045 } = {}) {
  const S = (C * L) / (L + 1), M = S / L, mmr = 1 / (2 * maxLev), liq = (1 + 1 / L) / (1 + mmr) - 1, fees = 2 * S * (spotFee + perpFee);
  return { S, N: S, M, mmr, liq, fees, ok: L <= maxLev };
}
// $ received on notional N over the last `days` days of history, day by day (for the "if you had done it" chart), fees taken at the start
export function backtest(D, N, days, to, fees = 0) { const xs = D.filter((x) => x[0] >= to - days * DAY && x[0] < to); let v = -fees, low = -fees; const pts = [[xs.length ? xs[0][0] : to, v]];
  for (const x of xs) { v += N * x[1]; low = Math.min(low, v); pts.push([x[0] + DAY, +v.toFixed(4)]); } return { pts, end: v, low, days: xs.length }; }
