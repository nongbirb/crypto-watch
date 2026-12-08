// DeFi strategy map maths (v87 Monad, v88 multi-chain), shared by scripts/build_defimap.mjs, the page (defimap.js reads the built paths
// and repeats `simulate` and `cost`) and tests/defimap.mjs. Pure functions, no I/O. Inputs are DefiLlama yields pools (one chain at a
// time), its lendBorrow rows and protocol metadata.
//
// Every pool becomes an ACTION: what goes in (tokens), what comes out (a token you can use again, or just a position), the rate now
// (base = from fees / interest / staking, reward = paid in incentive tokens), its size, and for a lending collateral market what you
// can borrow against it. Tokens belong to a FAMILY (dollars, MON, ETH, BTC, HYPE, SOL) so "what can I do with my dollars" includes
// the yield-bearing dollars made from them. PATHS are what a holder can actually do on one chain, at most two steps plus an optional
// swap, and a capped loop:
//   1. one deposit (lend, vault, stake, fixed-rate PT, same-family LP, tokenised credit / real-world assets);
//   2. make a token, then put that token to work (stake ETH -> lend the LST; buy a treasury token -> lend it);
//   3. a loop: deposit a yield-bearing token as collateral, borrow its own family's base token at half the allowed LTV, buy more;
//   4. dollars only: half dollars, half a tokenised stock or gold, in one pool (you hold half the stock's price risk).
// Each path carries its rate, how much of it is incentives, a risk level with reasons, and what it goes through (treasuries / RWA,
// stocks, gold) with a KYC tag where the issuer only sells to verified buyers. Moving between chains is costed on the page (`cost`).
export const CHAINS = {
  Monad: { llama: 'Monad', coins: 'monad', minTvl: 2.5e5, cg: 'monad', native: 'MON', start: { USD: 'USDC', MON: 'MON', ETH: 'WETH', BTC: 'CBBTC' }, seed: {} },
  Ethereum: { llama: 'Ethereum', coins: 'ethereum', minTvl: 5e6, cg: 'ethereum', native: 'ETH', start: { USD: 'USDC', ETH: 'ETH', BTC: 'WBTC' },
    seed: { '0x0000000000000000000000000000000000000000': 'ETH', '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2': 'WETH', '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48': 'USDC', '0xdac17f958d2ee523a2206206994597c13d831ec7': 'USDT', '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599': 'WBTC', '0xcbb7c0000ab88b473b1f5afd9ef808440eed33bf': 'CBBTC', '0x6b175474e89094c44da98b954eedeac495271d0f': 'DAI', '0xdc035d45d973e3ec169d2276ddab16f1e407384f': 'USDS', '0x4c9edd5852cd905f086c759e8383e09bff1e68b3': 'USDE', '0x6c3ea9036406852006290770bedfcaba0e23a0e8': 'PYUSD', '0x8292bb45bf1ee4d140127049757c2e0ff06317ed': 'RLUSD', '0x40d16fc0246ad3160ccc09b8d0d3a2cd28ae6c2f': 'GHO', '0x18084fba666a33d37592fa2633fd49a74dd93a88': 'TBTC', '0x8236a87084f8b84306f72007f36f2618a5634494': 'LBTC' } },
  Hyperliquid: { llama: 'Hyperliquid L1', coins: 'hyperliquid', minTvl: 2.5e5, cg: 'hyperliquid', native: 'HYPE', start: { USD: 'USDC', HYPE: 'HYPE', ETH: 'UETH', BTC: 'UBTC' },
    seed: { '0x0000000000000000000000000000000000000000': 'HYPE', '0x5555555555555555555555555555555555555555': 'WHYPE', '0xb88339cb7199b77e23db6e890353e22632ba630f': 'USDC', '0xb8ce59fc3717ada4c02eadf9682a9e934f625ebb': 'USDT0', '0x9fdbda0a5e284c32744d2f17ee5c74b284993463': 'UBTC', '0xbe6727b535545c67d5caa73dea54865b92cf7907': 'UETH', '0x5d3a1ff2b6bab83b63cd9ad0787074081a52ef34': 'USDE', '0xfd739d4e423301ce9385c1fb8850539d657c296d': 'KHYPE' } },
  Solana: { llama: 'Solana', coins: 'solana', minTvl: 1e6, cg: 'solana', native: 'SOL', start: { USD: 'USDC', SOL: 'SOL', BTC: 'CBBTC' },
    seed: { So11111111111111111111111111111111111111112: 'SOL', EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: 'USDC', Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: 'USDT', cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij: 'CBBTC', '2b1kV6DkPAnxd5ixfnxCpjxmKwqjjaYmCZfHsFu24GXo': 'PYUSD', '2u1tszSeqZ3qBWF3uNGPFc8TzMk2tdiwknnRMWGWjGWH': 'USDG', USDSwr9ApdHk5bvJKMjzff41FfuX8bSxdKcR81vTwcA: 'USDS', J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn: 'JITOSOL' } },
};
export const CHAIN_LIST = Object.keys(CHAINS);
export const FAMS = ['USD', 'MON', 'ETH', 'BTC', 'HYPE', 'SOL'];
// a chain where a family can start: where its usual token exists
export const homes = (fam) => CHAIN_LIST.filter((c) => CHAINS[c].start[fam]);
export const FAM_BASE = { USD: ['USDC', 'AUSD', 'USDT0', 'USDT', 'USD1', 'MUSD', 'GHO', 'USDM', 'USDE', 'DAI', 'USDS', 'PYUSD', 'RLUSD', 'USDG', 'USDH', 'USDHL', 'FRXUSD'], MON: ['MON', 'WMON'], ETH: ['WETH', 'ETH', 'UETH'], BTC: ['CBBTC', 'WBTC', 'LBTC', 'BTC', 'UBTC', 'TBTC'], HYPE: ['HYPE', 'WHYPE'], SOL: ['SOL', 'WSOL'] };
// tokens known by name even when the pool that makes them is too small or not listed: their family is certain, their own rate is only
// known when an action that makes them is in the data
export const KNOWN = { SHMON: ['MON', 'lst'], SMON: ['MON', 'lst'], GMON: ['MON', 'lst'], APRMON: ['MON', 'lst'], WSRUSD: ['USD', 'share'], SRUSD: ['USD', 'share'], SAVUSD: ['USD', 'share'], STRUSD: ['USD', 'share'], VUSD: ['USD', 'share'], SUSDE: ['USD', 'share'], SUSDAT: ['USD', 'share'], REUSD: ['USD', 'share'], SIUSD: ['USD', 'share'], SYZUSD: ['USD', 'share'], USDAT: ['USD', 'base'], TRUSD: ['USD', 'base'],
  SUSDS: ['USD', 'share'], SDAI: ['USD', 'share'], SGHO: ['USD', 'share'], SFRXUSD: ['USD', 'share'], SYRUPUSDC: ['USD', 'share'], SYRUPUSDT: ['USD', 'share'], USDY: ['USD', 'share'],
  WSTETH: ['ETH', 'lst'], WEETH: ['ETH', 'lst'], STETH: ['ETH', 'lst'], RETH: ['ETH', 'lst'], CBETH: ['ETH', 'lst'], OSETH: ['ETH', 'lst'], RSETH: ['ETH', 'lst'], EZETH: ['ETH', 'lst'], METH: ['ETH', 'lst'],
  KHYPE: ['HYPE', 'lst'], STHYPE: ['HYPE', 'lst'], WSTHYPE: ['HYPE', 'lst'], BEHYPE: ['HYPE', 'lst'], LSTHYPE: ['HYPE', 'lst'],
  JITOSOL: ['SOL', 'lst'], MSOL: ['SOL', 'lst'], JUPSOL: ['SOL', 'lst'], INF: ['SOL', 'lst'], BSOL: ['SOL', 'lst'], BNSOL: ['SOL', 'lst'], DSOL: ['SOL', 'lst'], HSOL: ['SOL', 'lst'], VSOL: ['SOL', 'lst'], PSOL: ['SOL', 'lst'] };
// tokenised stocks (xStocks "…X", Ondo Global Markets "…ON") and gold: not families of their own; they only appear half-and-half with
// dollars in one pool, for a dollar holder
const STOCKS = 'TSLA|NVDA|AAPL|SPY|QQQ|MSTR|CRCL|COIN|GOOGL|AMZN|META|MSFT|HOOD|PLTR|GLD|IWM|AMD|NFLX|ORCL|TQQQ|GME|AVGO|JPM|LLY|UNH|V|MA|BRK|DFDV|SLV|IBIT|TBLL|USO';
const STOCK_RE = new RegExp(`^(${STOCKS})(X|ON)$`), GOLD = ['XAUT', 'XAUT0', 'PAXG', 'PAXGOLD', 'KAU'];
export const assetKind = (s) => (/^GLD(X|ON)$/.test(up(s)) || GOLD.includes(up(s)) ? 'gold' : STOCK_RE.test(up(s)) ? 'stock' : null); // a gold fund's token is gold
/* Real-world assets that only sell to verified (KYC) buyers. `kyc`: the token itself can only be held by approved wallets, so the
   issuer's checks come first (often for professional investors only). `dex`: anyone may hold it, but buying from the issuer needs
   KYC (it can also be bought on an exchange, where there is enough of it). Matched by app (DefiLlama slug) or by token. Minimums are
   only stated where the issuer publishes them plainly. */
export const KYC = { app: { 'blackrock-buidl': 'kyc', 'invesco-ustb': 'kyc', 'superstate-ustb': 'kyc', 'hashnote-usyc': 'kyc', 'circle-usyc': 'kyc', 'franklin-templeton': 'kyc', 'apollo-diversified-credit-securitize-fund': 'kyc', 'securitize-tokenized-aaa-clo-fund': 'kyc', 'vaneck-treasury-fund': 'kyc', 'centrifuge-protocol': 'kyc', spiko: 'kyc', 'midas-rwa': 'dex', 'ondo-yield-assets': 'dex' },
  tok: { BUIDL: 'kyc', OUSG: 'kyc', USTB: 'kyc', USYC: 'kyc', STAC: 'kyc', ACRED: 'kyc', VBILL: 'kyc', BENJI: 'kyc', JAAA: 'kyc', JTRSY: 'kyc', USTBL: 'kyc', USDY: 'dex' }, min: { BUIDL: 5e6 } };
const ACT = { 'Liquid Staking': 'stake', 'Liquid Restaking': 'stake', Restaking: 'stake', 'Restaked BTC': 'stake', Lending: 'lend', Dexs: 'lp', 'Liquidity Manager': 'lp', Yield: 'vault', 'Yield Aggregator': 'vault', 'Onchain Capital Allocator': 'vault', 'Risk Curators': 'vault', 'Basis Trading': 'vault', Derivatives: 'vault', RWA: 'rwa', 'Uncollateralized Lending': 'credit', CDP: 'mint' };
const SKIP_CAT = new Set(['Leveraged Farming', 'Cross Chain Bridge', 'Indexes', 'Insurance', 'Services', 'Algo-Stables', 'Dual-Token Stablecoin', 'Synthetics', 'Collateral Markets', 'Launchpad', 'Prediction Market']);
export const MIN_TVL = 2.5e5, SAFE_LTV = 0.5, MIN_PT_DAYS = 21;
const MON3 = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };
// a Pendle PT's maturity from its name (PT-AUSD-17DEC2026 -> 17 Dec 2026 00:00 UTC), or null
export const ptMaturity = (s) => { const m = String(s || '').match(/(\d{1,2})(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)(\d{4})/i); return m ? Date.UTC(+m[3], MON3[m[2].toUpperCase()], +m[1]) : null; };
const up = (s) => String(s || '').toUpperCase().replace('₮', 'T');
// EVM addresses compare in lower case; Solana's are case-sensitive and stay as they are
export const addrKey = (a) => (/^0x/i.test(a) ? String(a).toLowerCase() : String(a));
const LENDERS = new Set(['aave-v3', 'euler-v2', 'neverland', 'townsquare-lending', 'sparklend', 'compound-v3', 'kamino-lend', 'jupiter-lend', 'save', 'hyperlend-pooled', 'hypurrfi-pooled']);
// address -> symbol: the chain's well-known tokens, then single-token lending pools whose symbol is the token itself (most common wins)
export function registry(pools, seed = {}) { const cnt = {};
  for (const p of pools) if ((p.underlyingTokens || []).length === 1 && !/^PT-/.test(p.symbol) && !/-/.test(p.symbol) && LENDERS.has(p.project)) { const a = addrKey(p.underlyingTokens[0]), s = up(p.symbol); (cnt[a] = cnt[a] || {})[s] = (cnt[a][s] || 0) + 1; }
  const r = {}; for (const [a, o] of Object.entries(cnt)) r[a] = Object.entries(o).sort((x, y) => y[1] - x[1])[0][0];
  for (const [a, s] of Object.entries(seed)) r[addrKey(a)] = s; return r; }
export const famOf = (sym, T) => { const s = up(sym); for (const [f, xs] of Object.entries(FAM_BASE)) if (xs.includes(s)) return f; return T && T[s] ? T[s].fam : null; };
// same token, wrapped or not (ETH / WETH, HYPE / WHYPE, SOL / WSOL, MON / WMON): no swap needed
const sameTok = (a, b) => up(a).replace(/^W(?=(ETH|MON|HYPE|SOL)$)/, '') === up(b).replace(/^W(?=(ETH|MON|HYPE|SOL)$)/, '');
const kycOf = (app, sym) => KYC.app[app] || KYC.tok[up(sym)] || null;
// pools (one chain) -> actions. cat: project slug -> category; lb: pool id -> lendBorrow row
export function actions(pools, cat, lb, chain = 'Monad') {
  const C = CHAINS[chain] || CHAINS.Monad, reg = registry(pools, C.seed), out = [], min = C.minTvl || MIN_TVL;
  for (const p of pools) {
    const c = cat[p.project];
    const mixed = up(p.symbol).split('-').some(assetKind); // a stock or gold pool: few of them, so the bar is lower ($500k at most)
    if (p.tvlUsd < (mixed ? Math.min(min, 5e5) : min) || p.outlier || p.apy == null || SKIP_CAT.has(c)) continue;
    const act0 = ACT[c] || 'vault', L = lb[p.pool], meta = p.poolMeta || '', sym = up(p.symbol), ins0 = (p.underlyingTokens || []).map((a) => reg[addrKey(a)] || null);
    let act = act0, ins = ins0.every(Boolean) && ins0.length ? ins0 : sym.split('-').filter((x) => x && !/^\d/.test(x)), outTok = null, coll = null;
    if (p.project === 'pendle-v2') { const m = meta.match(/For buying (PT-[^\s|]+)/i); if (m) { act = 'fixed'; outTok = up(m[1]); ins = [sym]; } else { act = 'lp'; ins = [sym]; } }
    else if (['stake', 'vault', 'mint', 'rwa', 'credit'].includes(act0)) {
      if (ins.length === 1 && sym !== ins[0] && !sym.includes('-')) outTok = sym;
      // a real-world asset (or credit) token you buy with dollars and hold: USDY, BUIDL, USTB... (no dollar given as what goes in)
      if ((act0 === 'rwa' || act0 === 'credit') && ins.length === 1 && !famOf(ins[0]) && !/EUR|CHF|GBP|JPY|SGD/.test(sym) && !assetKind(sym)) { ins = [C.start.USD]; outTok = sym; }
    } else if (act0 === 'lend') {
      if (ins.length === 1 && sym !== ins[0] && !/^PT-/.test(sym) && p.project === 'morpho-blue') { act = 'vault'; outTok = sym; } // a Morpho vault: USDC in, a vault share out
      else if (L && L.ltv > 0 && L.borrowable && (p.apy || 0) === 0) { const debt = up(L.mintedCoin || (meta.split('/')[1] || '')); if (debt) coll = { tok: sym, debt, ltv: L.ltv, borrow: +(L.apyBaseBorrow || 0) - +(L.apyRewardBorrow || 0) }; act = 'collateral'; ins = [sym]; }
      else if (p.project === 'curvance' && meta.includes('/')) ins = [sym]; // Curvance lists the lent asset with its market pair
    }
    if (act === 'lp' && ins.length < 2 && p.project !== 'pendle-v2') continue;
    if (outTok && (sameTok(outTok, ins[0]) || famOf(outTok))) outTok = null; // what comes out is a receipt, not a plain coin (Spark's "ETH" savings)
    const mat = act === 'fixed' ? ptMaturity(outTok) : act === 'collateral' && coll && /^PT-/.test(coll.tok) ? ptMaturity(coll.tok) : null;
    const kyc = act === 'rwa' || act === 'credit' || c === 'RWA' ? kycOf(p.project, outTok || sym) : null;
    let apy = +p.apy, rew = +(p.apyReward || 0), base = (+(p.apyBase || 0)) + rew < apy - 0.01 ? apy - rew : +(p.apyBase || 0); /* no split given (e.g. Beefy): the rest counts as base */
    const m30 = p.apyMean30d != null ? +p.apyMean30d : null, spike = m30 != null && m30 >= 0 && apy > 2 * m30 + 2; // a one-day burst of fees (a big price move): the 30-day average is what a deposit can expect
    if (spike) { const k = apy > 0 ? m30 / apy : 0; rew *= k; base *= k; }
    out.push({ id: p.pool, chain, app: p.project, act, ins, out: outTok, meta, ...(mat ? { mat } : {}), ...(kyc ? { kyc } : {}), ...(/xstock/i.test(meta) ? { stockmkt: true } : {}), ...(spike ? { now: +apy.toFixed(2) } : {}),
      apy: +(spike ? m30 : apy).toFixed(2), rew: +rew.toFixed(2), base: +base.toFixed(2), tvl: Math.round(p.tvlUsd), il: p.ilRisk === 'yes', mean30: m30 != null ? +m30.toFixed(2) : null, coll });
  }
  return out;
}
// token table for one chain: base tokens + every token some action produces (its family = the family of what went in, its own rate =
// that action's)
export function tokens(A) {
  const T = {}; for (const [f, xs] of Object.entries(FAM_BASE)) for (const s of xs) T[s] = { fam: f, kind: 'base' }; for (const [s, [f, k]] of Object.entries(KNOWN)) T[s] = { fam: f, kind: k, rate: null };
  for (let k = 0; k < 2; k++) for (const a of A) if (a.out) { const f = a.ins.map((s) => famOf(s, T)).find(Boolean); if (!f) continue; const kind = a.act === 'stake' ? 'lst' : a.act === 'fixed' ? 'pt' : 'share';
    const old = T[a.out]; if (!old || (old.kind !== 'base' && (old.rate == null || a.tvl > old.tvl))) T[a.out] = { fam: f, kind, by: a.app, rate: a.apy, rbase: a.base, tvl: a.tvl, from: a.id, ...(a.kyc ? { kyc: a.kyc } : {}) }; }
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
  if (a.kyc) why.push(a.kyc === 'kyc' ? 'kyc' : 'kycdex');
  if (a.stockmkt) { r += 0.5; why.push('stockmkt'); }
  if (a.tvl < 1e6) { r += 1; why.push('smallpool'); }
  if (app) { const tvl = app.tvls ? app.tvls[a.chain] : app.tvl; if (tvl != null && tvl < 5e6) { r += 0.5; why.push('smallapp'); } if (app.listed && now - app.listed * 1000 < 180 * 864e5) { r += 0.5; why.push('young'); } if (!app.audited) { r += a.act === 'rwa' ? 0 : 1; why.push('noaudit'); } } // a fund's risk is its issuer and legal set-up, not a code audit
  if (a.rew > 0 && a.rew >= a.apy * 0.5) why.push('incentives');
  if (a.now != null) why.push('spike');
  if (a.apy > 15) { r += 0.5; why.push('highrate'); } // well above what lending pays: something extra is being paid for
  return { r, why }; }
export const level = (x) => (x <= 1.75 ? 'low' : x <= 2.75 ? 'mid' : 'high');
// every path for every family on one chain
export function paths(A0, T, apps, now = Date.now(), chain = 'Monad') {
  const C = CHAINS[chain] || CHAINS.Monad, START = C.start;
  const A = A0.filter((a) => !a.mat || a.mat - now >= MIN_PT_DAYS * 864e5); // a PT that matures within 3 weeks is no strategy
  const P = [], byIn = new Map(); for (const a of A) for (const s of a.ins) { if (!byIn.has(s)) byIn.set(s, []); byIn.get(s).push(a); }
  const swapTo = (fam, tok) => (sameTok(tok, START[fam]) ? [] : [{ act: 'swap', from: START[fam], to: tok }]);
  const add = (fam, steps, apy, base, rew, extra = {}) => { const ids = steps.filter((s) => s.id), rs = ids.map((s) => stepRisk(A.find((a) => a.id === s.id) || s, apps[s.app], now)), mx = Math.max(...rs.map((x) => x.r), extra.loop ? STEP_RISK.loop : 0, extra.mix ? 3 : 0) + 0.5 * (ids.length - 1);
    const why = [...new Set(rs.flatMap((x) => x.why).concat(extra.loop ? ['liq'] : [], extra.mix ? ['halfexp'] : []))], acts = ids.map((s) => A.find((a) => a.id === s.id) || {});
    const kyc = acts.map((a) => a.kyc).find((k) => k === 'kyc') || acts.map((a) => a.kyc).find(Boolean) || null;
    const via = extra.mix ? extra.mix.kind : acts.some((a) => a.act === 'rwa' || a.kyc) ? 'rwa' : acts.some((a) => a.stockmkt) ? 'stock' : null;
    P.push({ fam, chain, steps, apy: +apy.toFixed(2), base: +base.toFixed(2), rew: +rew.toFixed(2), risk: level(mx), score: +mx.toFixed(2), why, ...(via ? { via } : {}), ...(kyc ? { kyc } : {}), ...extra }); };
  for (const fam of Object.keys(START)) {
    // 1. one deposit, every input in this family
    for (const a of A) { if (!EARN.has(a.act) || a.apy <= 0 || !a.ins.length || !a.ins.every((s) => famOf(s, T) === fam)) continue;
      if (a.act === 'lp' && a.ins.some((s) => T[s] && T[s].kind !== 'base' && T[s].kind !== 'lst')) continue;
      const tok = a.ins.length === 1 ? a.ins[0] : START[fam];
      if (a.ins.length === 1 && T[tok] && T[tok].kind !== 'base') continue; // depositing a token that already earns: a second step below
      /* v91: a pool that does not take the start token (AUSD/USDM from USDC) needs a swap into one of its coins first */
      const into = a.ins.length === 1 ? swapTo(fam, tok) : a.ins.some((s) => sameTok(s, START[fam])) ? [] : swapTo(fam, a.ins.find((s) => T[s] && T[s].kind === 'base') || a.ins[0]);
      add(fam, [...into, { id: a.id, app: a.app, act: a.act, in: a.ins, out: a.out, apy: a.apy }], a.apy, a.base, a.rew); }
    // 2. make a token, then put it to work
    for (const m of A) { if (!m.out || m.apy <= 0 || !m.ins.every((s) => famOf(s, T) === fam) || m.ins.length !== 1 || (T[m.ins[0]] && T[m.ins[0]].kind !== 'base')) continue;
      for (const u of byIn.get(m.out) || []) { if (!EARN.has(u.act) || u.apy <= 0 || u.id === m.id || u.ins.length !== 1) continue;
        const swapIn = u.app === 'pendle-v2'; // a PT's fixed rate (and Pendle LP's rate) already include the token's own yield: they replace it, not add to it
        add(fam, [...swapTo(fam, m.ins[0]), { id: m.id, app: m.app, act: m.act, in: m.ins, out: m.out, apy: m.apy, ...(swapIn ? { held: false } : {}) }, { id: u.id, app: u.app, act: u.act, in: u.ins, out: u.out, apy: u.apy }],
          swapIn ? u.apy : m.apy + u.apy, swapIn ? u.base : m.base + u.base, swapIn ? u.rew : m.rew + u.rew); } }
    // 3. loop: a token that earns on its own, as collateral, borrowing its family's base token, at half the allowed LTV
    for (const c of A) { if (c.act !== 'collateral' || !c.coll) continue; const R = T[c.coll.tok], D = c.coll.debt; if (!R || R.fam !== fam || R.rate == null || R.kind === 'base' || famOf(D, T) !== fam || (T[D] && T[D].kind !== 'base')) continue;
      const maker = A.find((a) => a.id === R.from); if (!maker || maker.ins.length !== 1) continue;
      const ltv = c.coll.ltv * SAFE_LTV, lev = 1 / (1 - ltv), apy = R.rate + (R.rate - c.coll.borrow) * (lev - 1); if (apy - R.rate < 0.05) continue; // a loop that pays less than holding the token, or under 0.05 % more (v93: 3.80 vs 3.80 after rounding), is not shown
      add(fam, [...swapTo(fam, maker.ins[0]), { id: maker.id, app: maker.app, act: maker.act, in: maker.ins, out: maker.out, apy: maker.apy }, { id: c.id, app: c.app, act: 'loop', in: [c.coll.tok], out: null, apy: +(apy - R.rate).toFixed(2), borrow: c.coll.borrow, debt: D, ltv: c.coll.ltv }],
        apy, (maker.base || 0) + (R.rate - c.coll.borrow) * (lev - 1), maker.rew || 0, { loop: { lev: +lev.toFixed(2), ltv: +ltv.toFixed(3), maxLtv: c.coll.ltv, borrow: c.coll.borrow, breakEven: +R.rate.toFixed(2) } }); }
    // 4. dollars: a pool of one dollar token and one tokenised stock or gold token (swap half into it, provide both)
    if (fam === 'USD') for (const a of A) { if (a.act !== 'lp' || a.apy <= 0 || a.ins.length !== 2) continue; const k = a.ins.map(assetKind), i = k.findIndex(Boolean), j = 1 - i;
      if (i < 0 || k[j] || famOf(a.ins[j], T) !== 'USD' || (T[a.ins[j]] && T[a.ins[j]].kind !== 'base')) continue;
      add('USD', [...swapTo('USD', a.ins[j]), { act: 'swap', from: a.ins[j], to: a.ins[i], half: true }, { id: a.id, app: a.app, act: 'lp', in: a.ins, out: null, apy: a.apy }], a.apy, a.base, a.rew, { mix: { kind: k[i], tok: a.ins[i] } }); }
  }
  // one path per distinct list of steps, best rate first
  const seen = new Set(); return P.filter((p) => { const k = p.chain + p.fam + p.steps.map((s) => s.id || s.act + s.to).join('>'); if (seen.has(k)) return false; seen.add(k); return true; }).sort((a, b) => b.apy - a.apy);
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
// history is stored packed ([first day, step, [apy, ...]], a null where a day is missing) and unpacked to [[day, apy], ...]
export const packHist = (h) => { if (!h.length) return [0, 864e5, []]; const t0 = h[0][0], D = 864e5, out = []; for (const [t, a] of h) out[Math.round((t - t0) / D)] = a; return [t0, D, Array.from(out, (x) => (x == null ? null : x))]; };
export const unpackHist = (p) => { const [t0, D, xs] = p, out = []; xs.forEach((a, i) => { if (a != null) out.push([t0 + i * D, a]); }); return out; };
/* What moving in and out costs, as a yearly rate on `amount` dollars held `days` days, for a holder whose coins are on chain `home`.
   Each way (in, then out again): one transaction per step on the path's chain (a loop takes 3 more), the swap fee of each swap (dollar
   to dollar 0.01 %, else 0.05 %, a half swap into a stock or gold token 0.3 % on that half; a pool of two coins: half swapped, one more transaction), and, when the path is on another chain,
   Circle's bridge for dollars (CCTP: burn on one chain, mint on the other; no fee on a standard transfer, a transaction on each side).
   Other coins take the plain route that always exists: swap to USDC, Circle's bridge, swap back (2 more swaps and 2 more transactions
   each way; a dedicated bridge can be cheaper). Gas = each chain's gas price at the update. Returns dollars, the rate it takes off, the
   net rate, and whether the path is on another chain. */
export const SWAP_FEE = { stable: 1e-4, major: 5e-4, mix: 3e-3 };
export function cost(p, home, amount, days, C) {
  const tx = (c) => (C && C.tx && C.tx[c]) || 0, isUsd = (s) => FAM_BASE.USD.includes(up(s));
  let fix = 0, pct = 0, half = false; for (const s of p.steps) { fix += tx(p.chain); if (s.act === 'swap') pct += s.half ? 0.5 * SWAP_FEE.mix : isUsd(s.from) && isUsd(s.to) ? SWAP_FEE.stable : SWAP_FEE.major;
    else if (!half && Array.isArray(s.in) && s.in.length > 1) { fix += tx(p.chain); pct += 0.5 * (s.in.every(isUsd) ? SWAP_FEE.stable : SWAP_FEE.major); } /* a pair pool: half is swapped into the other coin */
    half = s.act === 'swap' && !!s.half; }
  if (p.loop) fix += 3 * tx(p.chain);
  const away = !!home && home !== p.chain; if (away) { fix += tx(home) + tx(p.chain); if (p.fam !== 'USD') { pct += 2 * SWAP_FEE.major; fix += tx(home) + tx(p.chain); } }
  const usd = 2 * (fix + pct * amount), off = amount > 0 && days > 0 ? (usd / amount) * (365 / days) * 100 : 0;
  return { usd, off, net: p.apy - off, away };
}
