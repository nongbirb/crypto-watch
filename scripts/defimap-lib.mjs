// DeFi strategy map (v87) maths, shared by scripts/build_defimap.mjs, the page (defimap.js reads the built paths) and tests/defimap.mjs.
// Pure functions, no I/O. Inputs are DefiLlama yields pools (one chain), its lendBorrow rows and protocol metadata.
//
// Every pool becomes an ACTION: what goes in (tokens), what comes out (a token you can use again, or just a position), the rate now
// (base = from fees / interest / staking, reward = paid in incentive tokens), its size, and for a lending collateral market what you
// can borrow against it. Tokens belong to a FAMILY (MON, USD, ETH, BTC) so "what can I do with my MON" includes its liquid-staking
// tokens. PATHS are what a holder can actually do, at most two steps plus an optional swap, and a capped loop:
//   1. one deposit (lend, vault, stake, fixed-rate PT, same-family LP, tokenised credit / RWA);
//   2. make a token, then put that token to work (stake MON -> lend the LST; mint a yield-bearing dollar -> lend it);
//   3. a loop: deposit a yield-bearing token as collateral, borrow its own family's base token at half the allowed LTV, buy more.
// Each path carries its rate, how much of it is incentives, and a risk level with reasons.
export const FAM_BASE = { MON: ['MON', 'WMON'], USD: ['USDC', 'AUSD', 'USDT0', 'USDT', 'USD1', 'MUSD', 'GHO', 'USDM', 'USDE'], ETH: ['WETH', 'ETH'], BTC: ['CBBTC', 'WBTC', 'LBTC', 'BTC'] };
// Monad tokens known by name even when the pool that makes them is too small or not listed: their family is certain, their own rate
// is only known when an action that makes them is in the data
export const KNOWN = { SHMON: ['MON', 'lst'], SMON: ['MON', 'lst'], GMON: ['MON', 'lst'], APRMON: ['MON', 'lst'], WSRUSD: ['USD', 'share'], SRUSD: ['USD', 'share'], SAVUSD: ['USD', 'share'], STRUSD: ['USD', 'share'], VUSD: ['USD', 'share'], SUSDE: ['USD', 'share'], SUSDAT: ['USD', 'share'], REUSD: ['USD', 'share'], SIUSD: ['USD', 'share'], SYZUSD: ['USD', 'share'], USDAT: ['USD', 'base'], TRUSD: ['USD', 'base'], WSTETH: ['ETH', 'lst'], WEETH: ['ETH', 'lst'] };
export const START = { MON: 'MON', USD: 'USDC', ETH: 'WETH', BTC: 'CBBTC' }; // what a holder of the family usually has
const ACT = { 'Liquid Staking': 'stake', Lending: 'lend', Dexs: 'lp', Yield: 'vault', 'Yield Aggregator': 'vault', 'Onchain Capital Allocator': 'vault', 'Risk Curators': 'vault', RWA: 'rwa', 'Uncollateralized Lending': 'credit', CDP: 'mint' };
export const MIN_TVL = 2.5e5, SAFE_LTV = 0.5, MIN_PT_DAYS = 21;
const MON3 = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };
// a Pendle PT's maturity from its name (PT-AUSD-17DEC2026 -> 17 Dec 2026 00:00 UTC), or null
export const ptMaturity = (s) => { const m = String(s || '').match(/(\d{1,2})(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)(\d{4})/i); return m ? Date.UTC(+m[3], MON3[m[2].toUpperCase()], +m[1]) : null; }; // pools under $250k are left out; a loop borrows half of what the market allows
const up = (s) => String(s || '').toUpperCase();
// address -> symbol from single-token pools whose symbol is the token itself (lending supply, liquid staking input)
export function registry(pools) { const r = {}; for (const p of pools) if ((p.underlyingTokens || []).length === 1 && !/^PT-/.test(p.symbol) && ['aave-v3', 'euler-v2', 'neverland', 'townsquare-lending'].includes(p.project)) r[p.underlyingTokens[0].toLowerCase()] = up(p.symbol); return r; }
export const famOf = (sym, T) => { const s = up(sym); for (const [f, xs] of Object.entries(FAM_BASE)) if (xs.includes(s)) return f; return T && T[s] ? T[s].fam : null; };
// pools -> actions. cat: project slug -> category; lb: pool id -> lendBorrow row
export function actions(pools, cat, lb) {
  const reg = registry(pools), out = [];
  for (const p of pools) {
    if (p.tvlUsd < MIN_TVL || p.outlier || p.apy == null) continue;
    const c = cat[p.project], act0 = ACT[c] || 'vault', L = lb[p.pool], meta = p.poolMeta || '', ins0 = (p.underlyingTokens || []).map((a) => reg[a.toLowerCase()] || null);
    let act = act0, ins = ins0.every(Boolean) && ins0.length ? ins0 : up(p.symbol).split('-').filter((x) => x && !/^\d/.test(x)), outTok = null, coll = null;
    if (p.project === 'pendle-v2') { const m = meta.match(/For buying (PT-[^\s|]+)/i); if (m) { act = 'fixed'; outTok = up(m[1]); ins = [up(p.symbol)]; } else { act = 'lp'; ins = [up(p.symbol)]; } }
    else if (act0 === 'stake' || act0 === 'vault' || act0 === 'mint') { if (ins.length === 1 && up(p.symbol) !== ins[0]) outTok = up(p.symbol); }
    else if (act0 === 'lend') {
      if (ins.length === 1 && up(p.symbol) !== ins[0] && !/^PT-/.test(up(p.symbol)) && p.project === 'morpho-blue') { act = 'vault'; outTok = up(p.symbol); } // a Morpho vault: USDC in, a vault share out
      else if (L && L.ltv > 0 && L.borrowable && (p.apy || 0) === 0) { const debt = up(L.mintedCoin || (meta.split('/')[1] || '')); if (debt) coll = { tok: up(p.symbol), debt, ltv: L.ltv, borrow: +(L.apyBaseBorrow || 0) - +(L.apyRewardBorrow || 0) }; act = 'collateral'; ins = [up(p.symbol)]; }
      else if (p.project === 'curvance' && meta.includes('/')) ins = [up(p.symbol)]; // Curvance lists the lent asset with its market pair
    }
    if (act === 'lp' && ins.length < 2 && p.project !== 'pendle-v2') continue;
    const mat = act === 'fixed' ? ptMaturity(outTok) : act === 'collateral' && coll && /^PT-/.test(coll.tok) ? ptMaturity(coll.tok) : null;
    out.push({ id: p.pool, app: p.project, act, ins, out: outTok, meta, ...(mat ? { mat } : {}), apy: +(+p.apy).toFixed(2), rew: +(+(p.apyReward || 0)).toFixed(2), base: +(((+(p.apyBase || 0)) + (+(p.apyReward || 0)) < +p.apy - 0.01) ? +p.apy - +(p.apyReward || 0) : +(p.apyBase || 0)).toFixed(2), /* no split given (e.g. Beefy): the rest counts as base */ tvl: Math.round(p.tvlUsd), il: p.ilRisk === 'yes', mean30: p.apyMean30d != null ? +(+p.apyMean30d).toFixed(2) : null, coll });
  }
  return out;
}
// token table: base tokens + every token some action produces (its family = the family of what went in, its own rate = that action's)
export function tokens(A) {
  const T = {}; for (const [f, xs] of Object.entries(FAM_BASE)) for (const s of xs) T[s] = { fam: f, kind: 'base' }; for (const [s, [f, k]] of Object.entries(KNOWN)) T[s] = { fam: f, kind: k, rate: null };
  for (let k = 0; k < 2; k++) for (const a of A) if (a.out) { const f = a.ins.map((s) => famOf(s, T)).find(Boolean); if (!f) continue; const kind = a.act === 'stake' ? 'lst' : a.act === 'fixed' ? 'pt' : 'share';
    const old = T[a.out]; if (!old || (old.kind !== 'base' && (old.rate == null || a.tvl > old.tvl))) T[a.out] = { fam: f, kind, by: a.app, rate: a.apy, rbase: a.base, tvl: a.tvl, from: a.id }; }
  return T;
}
const EARN = new Set(['lend', 'vault', 'stake', 'fixed', 'lp', 'rwa', 'credit']);
/* Risk: each step has a level (1 low .. 4 high) from what it is, then +1 for a small app or pool, a young app or no audit.
   The path's level = the highest step + 0.5 per extra step (each step is one more contract that can fail). */
const STEP_RISK = { lend: 1, stake: 2, vault: 2, fixed: 2, lp: 2, rwa: 2, mint: 2, credit: 3, collateral: 1, loop: 3, swap: 0 };
export function stepRisk(a, app, now = Date.now()) { const why = []; let r = STEP_RISK[a.act] ?? 2;
  if (a.act === 'credit') why.push('credit');
  if (a.act === 'lp' && a.il) { r += 1; why.push('il'); }
  if (a.act === 'stake') why.push('lstpeg');
  if (a.act === 'fixed') why.push('ptmat');
  if (a.act === 'rwa') why.push('rwa');
  if (a.tvl < 1e6) { r += 1; why.push('smallpool'); }
  if (app) { if (app.tvl != null && app.tvl < 5e6) { r += 0.5; why.push('smallapp'); } if (app.listed && now - app.listed * 1000 < 180 * 864e5) { r += 0.5; why.push('young'); } if (!app.audited) { r += 1; why.push('noaudit'); } }
  if (a.rew > 0 && a.rew >= a.apy * 0.5) why.push('incentives');
  if (a.apy > 15) { r += 0.5; why.push('highrate'); } // well above what lending pays: something extra is being paid for
  return { r, why }; }
export const level = (x) => (x <= 1.75 ? 'low' : x <= 2.75 ? 'mid' : 'high');
// build every path for every family
export function paths(A0, T, apps, now = Date.now()) {
  const A = A0.filter((a) => !a.mat || a.mat - now >= MIN_PT_DAYS * 864e5); // a PT that matures within 3 weeks is no strategy
  const P = [], byIn = new Map(); for (const a of A) for (const s of a.ins) { if (!byIn.has(s)) byIn.set(s, []); byIn.get(s).push(a); }
  const swapTo = (fam, tok) => (tok === START[fam] || (fam === 'MON' && tok === 'WMON') ? [] : [{ act: 'swap', from: START[fam], to: tok }]);
  const add = (fam, steps, apy, base, rew, extra = {}) => { const rs = steps.filter((s) => s.id).map((s) => stepRisk(A.find((a) => a.id === s.id) || s, apps[s.app], now)), mx = Math.max(...rs.map((x) => x.r), extra.loop ? STEP_RISK.loop : 0) + 0.5 * (steps.filter((s) => s.id).length - 1);
    const why = [...new Set(rs.flatMap((x) => x.why).concat(extra.loop ? ['liq'] : []))]; P.push({ fam, steps, apy: +apy.toFixed(2), base: +base.toFixed(2), rew: +rew.toFixed(2), risk: level(mx), score: +mx.toFixed(2), why, ...extra }); };
  for (const fam of Object.keys(FAM_BASE)) {
    // 1. one deposit, every input in this family
    for (const a of A) { if (!EARN.has(a.act) || a.apy <= 0 || !a.ins.length || !a.ins.every((s) => famOf(s, T) === fam)) continue;
      if (a.act === 'lp' && a.ins.some((s) => T[s] && T[s].kind !== 'base' && T[s].kind !== 'lst')) continue;
      const tok = a.ins.length === 1 ? a.ins[0] : START[fam], ownRate = a.ins.length === 1 && T[tok] && T[tok].kind !== 'base' ? T[tok].rate : null; // depositing a token that already earns
      if (a.ins.length === 1 && T[tok] && T[tok].kind !== 'base') continue; // handled as a second step below
      add(fam, [...(a.ins.length === 1 ? swapTo(fam, tok) : []), { id: a.id, app: a.app, act: a.act, in: a.ins, out: a.out, apy: a.apy }], a.apy, a.base, a.rew); void ownRate; }
    // 2. make a token, then put it to work
    for (const m of A) { if (!m.out || m.apy <= 0 || !m.ins.every((s) => famOf(s, T) === fam) || m.ins.length !== 1 || (T[m.ins[0]] && T[m.ins[0]].kind !== 'base')) continue;
      for (const u of byIn.get(m.out) || []) { if (!EARN.has(u.act) || u.apy <= 0 || u.id === m.id || u.ins.length !== 1) continue;
        const swapIn = u.app === 'pendle-v2'; // a PT's fixed rate (and Pendle LP's rate) already include the token's own yield: they replace it, not add to it
        add(fam, [...swapTo(fam, m.ins[0]), { id: m.id, app: m.app, act: m.act, in: m.ins, out: m.out, apy: m.apy, ...(swapIn ? { held: false } : {}) }, { id: u.id, app: u.app, act: u.act, in: u.ins, out: u.out, apy: u.apy }],
          swapIn ? u.apy : m.apy + u.apy, swapIn ? u.base : m.base + u.base, swapIn ? u.rew : m.rew + u.rew); } }
    // 3. loop: a token that earns on its own, as collateral, borrowing its family's base token, at half the allowed LTV
    for (const c of A) { if (c.act !== 'collateral' || !c.coll) continue; const R = T[c.coll.tok], D = c.coll.debt; if (!R || R.fam !== fam || R.rate == null || R.kind === 'base' || famOf(D, T) !== fam || (T[D] && T[D].kind !== 'base')) continue;
      const maker = A.find((a) => a.id === R.from); if (!maker || maker.ins.length !== 1) continue;
      const ltv = c.coll.ltv * SAFE_LTV, lev = 1 / (1 - ltv), apy = R.rate + (R.rate - c.coll.borrow) * (lev - 1); if (apy <= R.rate) continue; // a loop that pays less than holding the token is not shown
      add(fam, [...swapTo(fam, maker.ins[0]), { id: maker.id, app: maker.app, act: maker.act, in: maker.ins, out: maker.out, apy: maker.apy }, { id: c.id, app: c.app, act: 'loop', in: [c.coll.tok], out: null, apy: +(apy - R.rate).toFixed(2), borrow: c.coll.borrow, debt: D, ltv: c.coll.ltv }],
        apy, (maker.base || 0) + (R.rate - c.coll.borrow) * (lev - 1), maker.rew || 0, { loop: { lev: +lev.toFixed(2), ltv: +ltv.toFixed(3), maxLtv: c.coll.ltv, borrow: c.coll.borrow, breakEven: +R.rate.toFixed(2) } }); }
  }
  // one path per distinct list of steps, best rate first
  const seen = new Set(); return P.filter((p) => { const k = p.fam + p.steps.map((s) => s.id || s.act + s.to).join('>'); if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => b.apy - a.apy);
}
/* Simulate: what `amount` would have grown to over the last `days` days, compounding daily at each step's rate on that day (from the
   pools' APY history; a day a pool has no value uses its nearest earlier one). A loop uses today's borrow rate (DefiLlama's borrow
   history is not free). Returned in the start token's units, so a MON path shows MON gained, not the MON price. */
export function simulate(path, hist, days, amount = 1000, to = Date.now()) {
  const D = 864e5, t0 = Math.floor(to / D) * D - days * D, at = (id, t) => { const h = hist[id]; if (!h || !h.length) return null; let v = null; for (const [d, a] of h) { if (d > t) break; v = a; } return v == null ? h[0][1] : v; };
  let v = amount; const pts = [[t0, v]]; let miss = 0;
  for (let t = t0; t < t0 + days * D; t += D) { let r = 0; for (const s of path.steps) { if (!s.id) continue; if (s.act === 'loop') { const R = at(path.steps.find((x) => x.out === s.in[0])?.id, t); if (R == null) { miss++; continue; } r += (R - s.borrow) * (path.loop.lev - 1); continue; } if (s.held === false) continue; /* swapped into the next step: its own rate is not earned */ const a = at(s.id, t); if (a == null) { miss++; continue; } r += a; }
    v *= 1 + r / 100 / 365; pts.push([t + D, v]); }
  return { pts, end: v, gain: v - amount, pct: (v / amount - 1) * 100, miss };
}
