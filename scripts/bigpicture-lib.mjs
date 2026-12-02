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
// BTC's change over the next `h` days from weekly dates, grouped by the light's colour on that date
export function fwdStats(stateAt, btcPx, from, h = 90) {
  const last = btcPx[btcPx.length - 1][0], g = { g: [], y: [], r: [] }, all = [];
  for (let t = Math.floor(from / (7 * D)) * 7 * D + 3 * D; t + h * D <= last; t += 7 * D) { const s = stateAt(t); if (!s) continue; const a = at(btcPx, t, 2), b = at(btcPx, t + h * D, 2); if (a == null || b == null) continue; const f = b / a - 1; g[s.c].push(f); all.push(f); }
  const sum = (a) => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); return { n: a.length, avg: +((a.reduce((x, y) => x + y, 0) / a.length) * 100).toFixed(1), med: +(s[Math.floor(s.length / 2)] * 100).toFixed(1), up: Math.round((a.filter((x) => x > 0).length / a.length) * 100) }; };
  return { h, g: sum(g.g), y: sum(g.y), r: sum(g.r), all: sum(all) };
}
export function lights({ liq, usd, real, stable, mvrv, cot, btcPx, now = Date.now() }) {
  const S = states({ liq, usd, real, stable, mvrv, cot }), today = Math.floor(now / D) * D, out = [];
  const starts = { liq: Date.UTC(2015, 0, 1), macro: Date.UTC(2015, 0, 1), stable: Date.UTC(2020, 0, 1), cycle: Date.UTC(2013, 0, 1), inst: Date.UTC(2018, 0, 1) };
  const ages = { liq: 14, macro: 10, stable: 5, cycle: 5, inst: 21 };
  for (const k of Object.keys(S)) { const s = S[k](today, ages[k]); let bt = null; try { bt = btcPx && btcPx.length ? fwdStats((t) => S[k](t), btcPx, starts[k]) : null; } catch (e) { bt = null; }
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
