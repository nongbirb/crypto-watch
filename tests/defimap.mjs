// v87 / v88 DeFi map maths (scripts/defimap-lib.mjs), the page's simulator and cost, and data/defimap.json. Usage: node tests/defimap.mjs
//  - pools -> actions: lending supply, a Morpho vault (share out), a collateral market (what you borrow, LTV, borrow rate), a liquid
//    staking pool (LST out), Pendle "buy PT" (PT out, maturity from its name) and Pendle LP; tiny and outlier pools left out;
//  - tokens: each made token's family and own rate; known Monad LSTs and yield-bearing dollars by name;
//  - paths: one deposit; make a token then put it to work (rates add); a Pendle second step replaces the token's own rate (no double
//    count); a loop at half the allowed LTV = r + (r - borrow) x (lev - 1), shown only when it beats holding; PTs within 3 weeks left out;
//  - risk reasons and levels; the simulator compounds each day's rates (the page's copy computes the same);
//  - v88 across chains: well-known addresses per chain (native ETH, Solana mints kept case-sensitive); a receipt named like a coin is
//    no new token; real-world assets bought with dollars (USDY, BUIDL) with their KYC tags; half dollars / half a stock or gold token in
//    one pool for a dollar holder (high risk, a half swap); a one-day burst of fees uses the 30-day average; the cost of moving in and
//    out (gas per step, swap fees, Circle's bridge for dollars, swap - bridge - swap for coins) = the page's copy; packed histories;
//  - v89 histories: one from the last file with yesterday's point is kept (trimmed to 180 days); the rest are fetched, those with
//    none first, then the oldest; a failed fetch or one past the time budget keeps its last history;
//  - the data file agrees with itself (4 chains).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { histories, prices } from '../scripts/build_defimap.mjs';
import { actions, tokens, paths, simulate, ptMaturity, stepRisk, level, cost, packHist, unpackHist, CHAINS, SAFE_LTV, MIN_PT_DAYS, SWAP_FEE } from '../scripts/defimap-lib.mjs';
let n = 0; const t = (name, f) => { f(); n++; console.log('ok', name); };
const now = Date.UTC(2026, 11, 1), A_ = (o) => ({ chain: 'Monad', tvlUsd: 5e6, apy: 5, apyBase: 5, apyReward: 0, outlier: false, ilRisk: 'no', exposure: 'single', poolMeta: null, ...o });
const USDC = '0xusdc', AUSD = '0xausd', WMON = '0xwmon', SHMON = '0xshmon', EARN = '0xearn';
const pools = [
  A_({ pool: 'aave-usdc', project: 'aave-v3', symbol: 'USDC', underlyingTokens: [USDC], apy: 4, apyBase: 3, apyReward: 1 }),
  A_({ pool: 'aave-ausd', project: 'aave-v3', symbol: 'AUSD', underlyingTokens: [AUSD], apy: 5 }),
  A_({ pool: 'aave-wmon', project: 'aave-v3', symbol: 'WMON', underlyingTokens: [WMON], apy: 1 }),
  A_({ pool: 'stake', project: 'shmonad', symbol: 'SHMON', underlyingTokens: [WMON], apy: 10 }),
  A_({ pool: 'nl-shmon', project: 'neverland', symbol: 'SHMON', underlyingTokens: [SHMON], apy: 6, apyBase: 0, apyReward: 6, tvlUsd: 4e5 }),
  A_({ pool: 'upshift', project: 'upshift', symbol: 'EARNAUSD', underlyingTokens: [AUSD], apy: 8 }),
  A_({ pool: 'mvault', project: 'morpho-blue', symbol: 'HYPERUSDC', underlyingTokens: [USDC], apy: 7 }),
  A_({ pool: 'mcoll', project: 'morpho-blue', symbol: 'EARNAUSD', underlyingTokens: [EARN], apy: 0, apyBase: 0 }),
  A_({ pool: 'pt-buy', project: 'pendle-v2', symbol: 'EARNAUSD', underlyingTokens: [EARN], apy: 9, poolMeta: 'For buying PT-earnAUSD-28JAN2027' }),
  A_({ pool: 'pt-soon', project: 'pendle-v2', symbol: 'AUSD', underlyingTokens: [AUSD], apy: 30, poolMeta: 'For buying PT-AUSD-10DEC2026' }),
  A_({ pool: 'tiny', project: 'aave-v3', symbol: 'USDT0', underlyingTokens: ['0xt'], tvlUsd: 1e5 }),
  A_({ pool: 'odd', project: 'aave-v3', symbol: 'GHO', underlyingTokens: ['0xg'], outlier: true }),
];
const cat = { 'aave-v3': 'Lending', shmonad: 'Liquid Staking', neverland: 'Lending', upshift: 'Onchain Capital Allocator', 'morpho-blue': 'Lending', 'pendle-v2': 'Yield' };
const lb = { mcoll: { ltv: 0.9, borrowable: true, apyBaseBorrow: 6, apyRewardBorrow: 0, mintedCoin: 'USDC' } };
const apps = Object.fromEntries(Object.keys(cat).map((k) => [k, { name: k, tvl: 5e7, listed: now / 1000 - 400 * 86400, audited: true }]));
const A = actions(pools, cat, lb), T = tokens(A), P = paths(A, T, apps, now), find = (id) => A.find((a) => a.id === id);
t('pools -> actions', () => {
  assert.ok(!find('tiny') && !find('odd'), 'tiny and outlier pools left out');
  assert.deepEqual([find('aave-usdc').act, find('aave-usdc').ins], ['lend', ['USDC']]);
  assert.deepEqual([find('stake').act, find('stake').ins, find('stake').out], ['stake', ['WMON'], 'SHMON']);
  assert.deepEqual([find('mvault').act, find('mvault').out], ['vault', 'HYPERUSDC'], 'a Morpho vault: USDC in, a share out');
  assert.deepEqual([find('mcoll').act, find('mcoll').coll], ['collateral', { tok: 'EARNAUSD', debt: 'USDC', ltv: 0.9, borrow: 6 }]);
  assert.deepEqual([find('pt-buy').act, find('pt-buy').out, find('pt-buy').mat], ['fixed', 'PT-EARNAUSD-28JAN2027', Date.UTC(2027, 0, 28)]);
  assert.equal(ptMaturity('PT-AUSD-17DEC2026'), Date.UTC(2026, 11, 17)); assert.equal(ptMaturity('USDC'), null);
});
t('tokens: families and own rates', () => {
  assert.deepEqual([T.SHMON.fam, T.SHMON.kind, T.SHMON.rate], ['MON', 'lst', 10]); assert.deepEqual([T.EARNAUSD.fam, T.EARNAUSD.rate], ['USD', 8]);
  assert.equal(T.WSRUSD.fam, 'USD', 'a known yield-bearing dollar by name'); assert.equal(T.WSRUSD.rate, null, 'its own rate is unknown without a pool that makes it');
});
t('paths: deposit; make then use (rates add); Pendle replaces; loop; PTs too close to maturity left out', () => {
  const k = (p) => p.steps.map((s) => s.id || 'swap>' + s.to).join('|');
  const lendUsdc = P.find((p) => k(p) === 'aave-usdc'); assert.ok(lendUsdc && lendUsdc.apy === 4 && lendUsdc.base === 3 && lendUsdc.rew === 1 && lendUsdc.fam === 'USD');
  const ausd = P.find((p) => k(p) === 'swap>AUSD|aave-ausd'); assert.ok(ausd, 'a dollar holder (USDC) swaps to AUSD first');
  const two = P.find((p) => k(p) === 'stake|nl-shmon'); assert.ok(two && two.apy === 16 && two.fam === 'MON', 'stake MON then lend shMON: 10 + 6');
  const pend = P.find((p) => k(p) === 'swap>AUSD|upshift|pt-buy'); assert.ok(pend && pend.apy === 9, 'mint earnAUSD then buy its PT: the PT rate (9), not 8 + 9'); assert.equal(pend.steps[1].held, false);
  const loop = P.find((p) => p.loop); const lev = 1 / (1 - 0.9 * SAFE_LTV); assert.ok(loop && Math.abs(loop.apy - (8 + (8 - 6) * (lev - 1))) < 0.01 && loop.loop.lev === +lev.toFixed(2) && loop.risk === 'high', 'loop: r + (r - b)(lev - 1) at half the LTV, high risk');
  assert.ok(!P.some((p) => p.steps.some((s) => s.id === 'pt-soon')), `a PT maturing within ${MIN_PT_DAYS} days is left out`);
  assert.ok(P.every((p, i) => i === 0 || P[i - 1].apy >= p.apy), 'best rate first'); assert.equal(new Set(P.map(k)).size, P.length, 'no duplicates');
});
t('risk: reasons and levels', () => {
  const r = stepRisk(find('nl-shmon'), apps.neverland, now); assert.ok(r.why.includes('smallpool') && r.why.includes('incentives') && r.r === 2);
  const young = stepRisk(find('aave-usdc'), { ...apps['aave-v3'], listed: now / 1000 - 30 * 86400, audited: false, tvl: 1e6 }, now); assert.ok(young.why.includes('young') && young.why.includes('noaudit') && young.why.includes('smallapp') && young.r === 3);
  assert.equal(level(1), 'low'); assert.equal(level(2.5), 'mid'); assert.equal(level(3), 'high');
});
t('simulate: daily compounding of each step\'s rate; the page computes the same', () => {
  const D = 864e5, to = now, hist = { stake: [[to - 100 * D, 10]], 'nl-shmon': [[to - 100 * D, 4], [to - 30 * D, 8]] }, p = P.find((x) => x.steps.map((s) => s.id).join() === 'stake,nl-shmon');
  const R = simulate(p, hist, 60, 1000, to); let v = 1000; for (let d = 0; d < 60; d++) { const tt = Math.floor(to / D) * D - 60 * D + d * D; v *= 1 + (10 + (tt >= to - 30 * D ? 8 : 4)) / 100 / 365; } assert.ok(Math.abs(R.end - v) < 1e-9, `${R.end} = ${v}`);
  const ctx = { document: { addEventListener() {} }, addEventListener() {}, localStorage: { getItem: () => null, setItem() {} }, S: {}, console }; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync('defimap.js', 'utf8') + '\n;globalThis.__dm = { DM, dmSimulate };', ctx); ctx.__dm.DM.d = { hist };
  assert.ok(Math.abs(ctx.__dm.dmSimulate(p, 60, 1000, to).end - R.end) < 1e-9, 'defimap.js = the library');
  const lp = P.find((x) => x.loop), H2 = { upshift: [[to - 400 * D, 8]], mcoll: [[to - 400 * D, 0]] }, L = simulate(lp, H2, 30, 1000, to), want = 1000 * (1 + lp.apy / 100 / 365) ** 30; assert.ok(Math.abs(L.end - want) < 1e-6, 'loop at a flat history = its rate');
});
const ctxPage = () => { const ctx = { document: { addEventListener() {} }, addEventListener() {}, localStorage: { getItem: () => null, setItem() {} }, S: {}, console, TextEncoder, crypto }; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync('defimap.js', 'utf8') + '\n;globalThis.__dm = { DM, dmSimulate, dmCost, dmUnpack };', ctx); return ctx.__dm; };
t('v88 chains: well-known addresses, receipts, real-world assets and KYC, stock and gold halves, bursts', () => {
  const E = (o) => A_({ chain: 'Ethereum', tvlUsd: 2e7, ...o }), Z = '0x0000000000000000000000000000000000000000', WETH = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2', USDCe = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', USDT = '0xdac17f958d2ee523a2206206994597c13d831ec7';
  const ep = [E({ pool: 'lido', project: 'lido', symbol: 'STETH', underlyingTokens: [Z], apy: 3 }), E({ pool: 'spark-eth', project: 'spark-savings', symbol: 'ETH', underlyingTokens: [WETH.toUpperCase().replace('0X', '0x')], apy: 2 }),
    E({ pool: 'usdy', project: 'ondo-yield-assets', symbol: 'USDY', underlyingTokens: ['0x96f6ef951840721adbf46ac996b59e0235cb985c'], apy: 3.8 }), E({ pool: 'buidl', project: 'blackrock-buidl', symbol: 'BUIDL', underlyingTokens: ['0x6a9da2d710bb9b700acde7cb81f10f1ff8c89041'], apy: 3.9 }),
    E({ pool: 'gold', project: 'uniswap-v3', symbol: 'XAUT-USDT', underlyingTokens: ['0x68749665ff8d2d112fa859aa293f07a622782f38', USDT], apy: 20, ilRisk: 'yes', tvlUsd: 1.5e6 }),
    E({ pool: 'burst', project: 'uniswap-v3', symbol: 'WETH-WSTETH', underlyingTokens: [WETH, '0x7f39'], apy: 92, apyBase: 92, apyMean30d: 1.7 }), E({ pool: 'small-eth', project: 'aave-v3', symbol: 'USDC', underlyingTokens: [USDCe], tvlUsd: 3e6 })];
  const ec = { lido: 'Liquid Staking', 'spark-savings': 'Yield', 'ondo-yield-assets': 'RWA', 'blackrock-buidl': 'RWA', 'uniswap-v3': 'Dexs', 'aave-v3': 'Lending' }, EA = actions(ep, ec, {}, 'Ethereum'), ET = tokens(EA), ef = (id) => EA.find((a) => a.id === id);
  const eapps = Object.fromEntries(Object.keys(ec).map((k) => [k, { name: k, tvls: { Ethereum: 5e8 }, listed: now / 1000 - 900 * 86400, audited: k !== 'blackrock-buidl' }])), EP = paths(EA, ET, eapps, now, 'Ethereum');
  assert.deepEqual([ef('lido').ins, ef('lido').out, ef('lido').chain], [['ETH'], 'STETH', 'Ethereum'], 'native ETH (the zero address) stakes into stETH');
  assert.equal(ef('spark-eth').out, null, 'a savings receipt called "ETH" is not a new token');
  assert.deepEqual([ef('usdy').ins, ef('usdy').out, ef('usdy').kyc, ef('buidl').kyc], [['USDC'], 'USDY', 'dex', 'kyc'], 'treasury tokens are bought with dollars; BUIDL for verified investors only, USDY KYC only to buy direct');
  const by = (id) => EP.find((p) => p.steps.some((s) => s.id === id)), bu = by('buidl'); assert.ok(bu && bu.fam === 'USD' && bu.via === 'rwa' && bu.kyc === 'kyc' && bu.why.includes('kyc') && bu.why.includes('noaudit') && bu.risk === 'mid', 'BUIDL: a dollar path through RWA, tagged KYC, no audit penalty for a fund');
  const g = by('gold'); assert.ok(g && g.fam === 'USD' && g.via === 'gold' && g.mix.tok === 'XAUT' && g.risk === 'high' && g.why.includes('halfexp'), 'gold half: a dollar path, high risk'); assert.deepEqual(g.steps.filter((s) => !s.id).map((s) => [s.from, s.to, !!s.half]), [['USDC', 'USDT', false], ['USDT', 'XAUT', true]]);
  assert.ok(!actions([E({ pool: 'tiny-gold', project: 'uniswap-v3', symbol: 'XAUT-USDT', underlyingTokens: ['0x6874', USDT], tvlUsd: 4e5 })], ec, {}, 'Ethereum').length && !ef('small-eth'), 'stock / gold pools from $500k, others from the chain\'s bar ($5M on Ethereum)');
  assert.deepEqual([ef('burst').apy, ef('burst').now, ef('burst').base], [1.7, 92, 1.7], 'a one-day burst: the 30-day average is the rate'); assert.ok(stepRisk(ef('burst'), eapps['uniswap-v3'], now).why.includes('spike'));
  const sp = [A_({ chain: 'Solana', pool: 'jito', project: 'jito-liquid-staking', symbol: 'JITOSOL', underlyingTokens: ['So11111111111111111111111111111111111111112'], tvlUsd: 2e9 }), A_({ chain: 'Solana', pool: 'nv', project: 'raydium-amm', symbol: 'NVDAX-USDC', underlyingTokens: ['Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh', 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'], apy: 39.8, tvlUsd: 2.3e6, ilRisk: 'yes' })];
  const SA = actions(sp, { 'jito-liquid-staking': 'Liquid Staking', 'raydium-amm': 'Dexs' }, {}, 'Solana'), SP = paths(SA, tokens(SA), {}, now, 'Solana');
  assert.deepEqual(SA[0].ins, ['SOL'], 'Solana mints are matched case-sensitively'); const nv = SP.find((p) => p.mix); assert.ok(nv && nv.mix.tok === 'NVDAX' && nv.via === 'stock' && nv.chain === 'Solana' && nv.steps[0].half, 'a dollar holder: half USDC, half NVDAx in one pool');
  assert.ok(SP.some((p) => p.fam === 'SOL' && p.steps[0].id === 'jito'), 'SOL stakes into JitoSOL');
});
t('v88 cost of moving in and out = the page\'s copy', () => {
  const C = { tx: { Monad: 0.001, Ethereum: 0.5, Hyperliquid: 0.002, Solana: 0.003 } }, p1 = { fam: 'USD', chain: 'Ethereum', apy: 5, steps: [{ act: 'swap', from: 'USDC', to: 'USDT' }, { id: 'x', act: 'lend' }] };
  let c = cost(p1, 'Ethereum', 1000, 90, C); assert.ok(Math.abs(c.usd - 2 * (2 * 0.5 + SWAP_FEE.stable * 1000)) < 1e-9 && !c.away, 'same chain: a transaction per step and the swap fee, both ways');
  assert.ok(Math.abs(c.off - (c.usd / 1000) * (365 / 90) * 100) < 1e-9 && Math.abs(c.net - (5 - c.off)) < 1e-9, 'as a yearly rate over the days held');
  c = cost(p1, 'Monad', 1000, 90, C); assert.ok(c.away && Math.abs(c.usd - 2 * (2 * 0.5 + 0.001 + 0.5 + 0.1)) < 1e-9, 'dollars from Monad: Circle\'s bridge adds a transaction on each side, no fee');
  const p2 = { fam: 'ETH', chain: 'Monad', apy: 6, steps: [{ id: 'y', act: 'lend' }], loop: { lev: 2 } }; c = cost(p2, 'Ethereum', 2000, 30, C);
  assert.ok(Math.abs(c.usd - 2 * ((0.001 + 3 * 0.001) + 2 * (0.5 + 0.001) + 2 * SWAP_FEE.major * 2000)) < 1e-9, 'a coin from another chain: swap to USDC, bridge, swap back; a loop takes 3 more transactions');
  const half = { fam: 'USD', chain: 'Solana', apy: 30, steps: [{ act: 'swap', from: 'USDC', to: 'NVDAX', half: true }, { id: 'z', act: 'lp' }] }; assert.ok(Math.abs(cost(half, 'Solana', 1000, 90, C).usd - 2 * (2 * 0.003 + 0.5 * SWAP_FEE.mix * 1000)) < 1e-9, 'half into a stock: the swap fee on half');
  const pair = { fam: 'USD', chain: 'Solana', apy: 10, steps: [{ id: 'y', act: 'lp', in: ['USDC', 'USDT'] }] }, pair2 = { fam: 'SOL', chain: 'Solana', apy: 10, steps: [{ id: 'y', act: 'lp', in: ['SOL', 'USDC'] }] };
  assert.ok(Math.abs(cost(pair, 'Solana', 1000, 90, C).usd - 2 * (2 * C.tx.Solana + 0.5 * 0.0001 * 1000)) < 1e-9 && Math.abs(cost(pair2, 'Solana', 1000, 90, C).usd - 2 * (2 * C.tx.Solana + 0.5 * 0.0005 * 1000)) < 1e-9, 'a pool of two coins: half swapped (dollar to dollar 0.01 %, else 0.05 %) plus one transaction');
  const pg = ctxPage(); pg.DM.d = { costs: C, usd: ['USDC', 'USDT', 'AUSD'] }; for (const [p, h, a, d] of [[p1, 'Ethereum', 1000, 90], [p1, 'Monad', 500, 365], [p2, 'Ethereum', 2000, 30], [half, 'Monad', 1000, 7], [pair, 'Solana', 1000, 90], [pair2, 'Ethereum', 500, 30]]) { const x = pg.dmCost(p, h, a, d), y = cost(p, h, a, d, C); assert.ok(Math.abs(x.usd - y.usd) < 1e-12 && x.away === y.away, `page = library (${p.chain} from ${h})`); }
  const H = [[now - 3 * 864e5, 4], [now - 864e5, 5.5]], k = packHist(H); assert.deepEqual(unpackHist(k), H); assert.deepEqual(JSON.parse(JSON.stringify(pg.dmUnpack(k))), H, 'histories packed by day, unpacked the same by the page');
});
t('data/defimap.json agrees with itself', () => {
  const d = JSON.parse(fs.readFileSync('data/defimap.json', 'utf8')), ids = new Set(d.actions.map((a) => a.id)), hf = JSON.parse(fs.readFileSync('data/defimap-hist.json', 'utf8'));
  assert.ok(!d.hist && hf.updated === d.updated, 'v91: histories in their own file, from the same run'); d.hist = {}; for (const k of Object.keys(hf.hist)) d.hist[k] = unpackHist(hf.hist[k]);
  /* v91: coins the apps take have a price (from the contracts their pools list) */ const ins = d.actions.flatMap((a) => a.ins.map((s) => d.tokens[a.chain][s])).filter((x) => x && ['base', 'lst', 'gold', 'stock'].includes(x.kind)), priced = ins.filter((x) => x.px > 0 || x.native).length;
  assert.ok(priced >= 0.85 * ins.length, `coins going into apps priced: ${priced} of ${ins.length}`); assert.ok(['STETH', 'PAXG'].every((s) => !d.tokens.Ethereum[s] || d.tokens.Ethereum[s].px > 0), 'stETH and PAXG priced');
  const W = { ETH: 'WETH', WETH: 'ETH', SOL: 'WSOL', WSOL: 'SOL', MON: 'WMON', WMON: 'MON', HYPE: 'WHYPE', WHYPE: 'HYPE' }, same = (a, b) => a === b || W[a] === b;
  for (const p of d.paths) { let cur = p.fam === 'USD' ? 'USDC' : d.start[p.chain][p.fam]; for (const s of p.steps) { if (s.act === 'swap') { if (!s.half) cur = s.to; continue; } if (!s.id || s.act === 'loop') continue; const a = d.actions.find((x) => x.id === s.id); assert.ok(a.ins.some((x) => same(x, cur)), `${p.id}: ${a.app} takes ${cur} (a swap in front when it does not)`); if (a.out) cur = a.out; } }
  assert.equal(d.schema, 2); assert.deepEqual(d.chains, Object.keys(CHAINS)); for (const c of d.chains) { assert.ok(d.paths.filter((p) => p.chain === c).length >= 10, c + ' has paths'); assert.ok(d.costs.tx[c] > 0 && d.costs.tx[c] < 50, c + ' gas cost'); assert.ok(d.tokens[c].USDC && d.tokens[c].USDC.addr, c + ' USDC address for wallets'); assert.deepEqual(d.start[c], CHAINS[c].start); }
  assert.ok(/[A-Z]/.test(d.tokens.Solana.USDC.addr) && /^0x[0-9a-f]{40}$/.test(d.tokens.Ethereum.USDC.addr), 'Solana addresses keep their case, EVM ones are lower case');
  assert.ok(d.paths.filter((p) => p.fam === 'USD').length >= 50 && ['MON', 'ETH', 'BTC', 'HYPE', 'SOL'].every((f) => d.paths.some((p) => p.fam === f)), 'every family');
  assert.ok(d.paths.some((p) => p.via === 'rwa' && p.kyc === 'kyc') && d.paths.some((p) => p.via === 'stock'), 'treasuries with KYC tags and stock halves are in');
  for (const p of d.paths) { assert.ok(d.chains.includes(p.chain) && (!p.via || ['rwa', 'stock', 'gold'].includes(p.via)) && (!p.kyc || ['kyc', 'dex'].includes(p.kyc)), p.id + ' chain / via / kyc'); assert.ok(p.steps.every((s) => !s.id || (ids.has(s.id) && d.actions.find((a) => a.id === s.id).chain === p.chain)), p.id + ' steps exist, on its chain'); assert.ok(['low', 'mid', 'high'].includes(p.risk)); assert.ok(Math.abs(p.apy - (p.base + p.rew)) < 0.05 || p.loop, `${p.id} rate = base + incentives`);
    assert.ok(p.steps.filter((s) => s.id).every((s) => d.apps[s.app]), p.id + ' apps known'); if (p.loop) assert.ok(p.loop.ltv <= p.loop.maxLtv * SAFE_LTV + 1e-3 && p.apy > p.loop.breakEven, p.id + ' loop within half the LTV (stored to 3 decimals)'); }
  assert.ok(d.paths.every((p, i) => i === 0 || d.paths[i - 1].apy >= p.apy), 'best rate first');
  assert.ok(d.actions.every((a) => a.tvl >= 2.5e5), 'no pool under $250k'); assert.ok(Object.keys(d.hist).length >= d.paths.length * 0.5, 'histories for the simulator');
  assert.ok(d.paths.every((p) => p.steps.every((s) => { const a = d.actions.find((x) => x.id === s.id); return !a || !a.mat || a.mat - Date.parse(d.updated) >= MIN_PT_DAYS * 864e5; })), 'no PT within 3 weeks of maturity');
});
{ // v89: pool histories reuse the last file and fetch within a time budget
  const D = 864e5, today = Math.floor(now / D) * D, H = (end, days) => packHist(Array.from({ length: days }, (_, i) => [end - (days - 1 - i) * D, i]));
  const prev = { schema: 2, hist: { fresh: H(today - D, 200), stale: H(today - 3 * D, 10), older: H(today - 9 * D, 10), bad: H(today - 5 * D, 5) } };
  const asked = [], one = async (id) => { asked.push(id); if (id === 'bad') throw new Error('HTTP 500'); return { data: [{ timestamp: new Date(today).toISOString(), apy: 7 }, { timestamp: new Date(today - 400 * D).toISOString(), apy: 1 }] }; };
  const r = await histories(['fresh', 'stale', 'older', 'bad', 'new'], now, prev, 6e4, one);
  assert.deepEqual(asked.slice(0, 3), ['new', 'older', 'bad'], 'no history first, then the oldest'); assert.ok(!asked.includes('fresh'), 'a history with yesterday kept');
  assert.equal(unpackHist(r.hist.fresh).length, 180, 'kept history trimmed to 180 days'); assert.deepEqual(unpackHist(r.hist.new), [[today, 7]], 'fetched: last 180 days only');
  assert.deepEqual(r.hist.bad, prev.hist.bad, 'a failed fetch keeps the last history'); assert.ok(r.errs.bad);
  assert.deepEqual(r.info, { fetched: 3, kept: 2, missing: 0 });
  asked.length = 0; const r2 = await histories(['fresh', 'stale', 'new'], now, prev, -1, one);
  assert.equal(asked.length, 0, 'no time: nothing fetched'); assert.deepEqual(r2.hist.stale, prev.hist.stale); assert.ok(!r2.hist.new); assert.deepEqual(r2.info, { fetched: 0, kept: 2, missing: 1 });
  n++; console.log('ok v89 histories');
}
{ // v91: prices and addresses for coins seen only in pool names: matched by symbol to the contracts the pools list
  const T = { Monad: { USDC: { addr: '0xusdc', fam: 'USD', kind: 'base' }, MON: { native: true }, USDM: { fam: 'USD', kind: 'base' }, STX: { kind: 'other' } }, Ethereum: { STETH: { fam: 'ETH', kind: 'lst' }, LOW: { kind: 'other' } }, Hyperliquid: {}, Solana: {} };
  const cand = { Monad: { '0xusdc': 9, '0xm1': 1, '0xm2': 4, '0xzz': 2 }, Ethereum: { '0xst': 3, '0xlow': 1 } }, urls = [];
  const coins = { 'monad:0xusdc': { price: 1, symbol: 'USDC', confidence: 0.99 }, 'coingecko:monad': { price: 2, symbol: 'MON' }, 'monad:0xm1': { price: 0.5, symbol: 'USDM', confidence: 0.9 }, 'monad:0xm2': { price: 1.001, symbol: 'usdm', confidence: 0.99 },
    'monad:0xzz': { price: 7, symbol: 'ZZ', confidence: 0.99 }, 'ethereum:0xst': { price: 3000, symbol: 'stETH', confidence: 0.99 }, 'ethereum:0xlow': { price: 5, symbol: 'LOW', confidence: 0.5 } };
  const f = async (u) => { urls.push(u); const ks = decodeURIComponent(u.split('/current/')[1]).split(','); return { coins: Object.fromEntries(ks.filter((k) => coins[k]).map((k) => [k, coins[k]])) }; };
  await prices(T, cand, f);
  assert.equal(T.Monad.USDM.addr, '0xm2', 'the contract most pools list wins (symbol case ignored)'); assert.equal(T.Monad.USDM.px, 1.001); assert.equal(T.Ethereum.STETH.px, 3000); assert.equal(T.Ethereum.STETH.addr, '0xst');
  assert.ok(T.Monad.USDC.px === 1 && T.Monad.MON.px === 2 && !T.Monad.MON.addr, 'known contracts and natives as before'); assert.ok(!T.Ethereum.LOW.px && !T.Ethereum.LOW.addr, 'a low-confidence price is not used'); assert.ok(!T.Monad.ZZ, 'a contract no app takes adds no token');
  assert.ok(urls.every((u) => u.split('/current/')[1].split(',').length <= 60), 'at most 60 coins a call');
  n++; console.log('ok v91 prices from pool contracts');
}
{ // v91: a pool that does not take the start token gets the swap in front
  const P = [A_({ pool: 'a2', project: 'mento-v3', symbol: 'AUSD-USDM', underlyingTokens: [AUSD, '0xusdm'], apy: 9 }), A_({ pool: 'a3', project: 'mento-v3', symbol: 'USDC-USDM', underlyingTokens: [USDC, '0xusdm'], apy: 8 })], cat = { 'mento-v3': 'Dexs', 'aave-v3': 'Lending' };
  const A = actions([...pools.slice(0, 2), ...P], cat, {}, 'Monad'), T = tokens(A), PP = paths(A, T, {}, now, 'Monad'), a2 = PP.find((p) => p.steps.some((s) => s.id === 'a2')), a3 = PP.find((p) => p.steps.some((s) => s.id === 'a3'));
  assert.deepEqual(a2.steps.map((s) => s.act === 'swap' ? `swap ${s.from}>${s.to}` : s.id), ['swap USDC>AUSD', 'a2'], 'USDC to AUSD first'); assert.deepEqual(a3.steps.map((s) => s.id || s.act), ['a3'], 'a pool with USDC: no swap');
  n++; console.log('ok v91 swap into a pool that does not take the start token');
}
console.log(`PASS defimap (${n} groups)`);
