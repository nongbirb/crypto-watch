// v87 DeFi map maths (scripts/defimap-lib.mjs), the page's simulator and data/defimap.json. Usage: node tests/defimap.mjs
//  - pools -> actions: lending supply, a Morpho vault (share out), a collateral market (what you borrow, LTV, borrow rate), a liquid
//    staking pool (LST out), Pendle "buy PT" (PT out, maturity from its name) and Pendle LP; tiny and outlier pools left out;
//  - tokens: each made token's family and own rate; known Monad LSTs and yield-bearing dollars by name;
//  - paths: one deposit; make a token then put it to work (rates add); a Pendle second step replaces the token's own rate (no double
//    count); a loop at half the allowed LTV = r + (r - borrow) x (lev - 1), shown only when it beats holding; PTs within 3 weeks left out;
//  - risk reasons and levels; the simulator compounds each day's rates (the page's copy computes the same);
//  - the data file agrees with itself.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { actions, tokens, paths, simulate, ptMaturity, stepRisk, level, SAFE_LTV, MIN_PT_DAYS } from '../scripts/defimap-lib.mjs';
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
t('data/defimap.json agrees with itself', () => {
  const d = JSON.parse(fs.readFileSync('data/defimap.json', 'utf8')), ids = new Set(d.actions.map((a) => a.id));
  assert.equal(d.chain, 'Monad'); assert.ok(d.paths.length >= 20 && d.paths.some((p) => p.fam === 'MON') && d.paths.filter((p) => p.fam === 'USD').length >= 10);
  for (const p of d.paths) { assert.ok(p.steps.every((s) => !s.id || ids.has(s.id)), p.id + ' steps exist'); assert.ok(['low', 'mid', 'high'].includes(p.risk)); assert.ok(Math.abs(p.apy - (p.base + p.rew)) < 0.05 || p.loop, `${p.id} rate = base + incentives`);
    assert.ok(p.steps.filter((s) => s.id).every((s) => d.apps[s.app]), p.id + ' apps known'); if (p.loop) assert.ok(p.loop.ltv <= p.loop.maxLtv * SAFE_LTV + 1e-3 && p.apy > p.loop.breakEven, p.id + ' loop within half the LTV (stored to 3 decimals)'); }
  assert.ok(d.actions.every((a) => a.tvl >= 2.5e5), 'no pool under $250k'); assert.ok(Object.keys(d.hist).length >= d.paths.length * 0.5, 'histories for the simulator');
  assert.ok(d.paths.every((p) => p.steps.every((s) => { const a = d.actions.find((x) => x.id === s.id); return !a || !a.mat || a.mat - Date.parse(d.updated) >= MIN_PT_DAYS * 864e5; })), 'no PT within 3 weeks of maturity');
});
console.log(`PASS defimap (${n} groups)`);
