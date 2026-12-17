// Number cross-check (scripts/build_xcheck.mjs, docs/xcheck.md), offline: the site's venue readers load unchanged from leverage.js,
// CoinGecko tickers are matched to the same contract, the pass/fail rules catch unit and side errors but allow normal drift,
// and the Hyperliquid / Bitget readers report one side (v108/v109) when fed their APIs' two-sided figures.
import assert from 'node:assert/strict';
import { loadReaders, pickTicker, judge } from '../scripts/build_xcheck.mjs';
const ok = (c, m) => { assert.ok(c, m); console.log('ok  ', m); };
const ctx = loadReaders();
ok(['binance', 'bybit', 'okx', 'hyperliquid', 'bitget', 'gate', 'lighter'].every((v) => typeof ctx.VF[v] === 'function'), 'all seven venue readers load from leverage.js');
const T = [{ base: 'BTC', target: 'USDT', symbol: 'BTCUSDT_UMCBL', contract_type: 'perpetual', open_interest_usd: 8e8 }, { base: 'BTC', target: 'USD', symbol: 'BTCUSD_DMCBL', contract_type: 'perpetual', open_interest_usd: 9e8 },
  { base: 'BTC', target: 'USDT', symbol: 'BTC-0328', contract_type: 'futures', open_interest_usd: 5e9 }, { base: 'ETH', target: 'USDT', symbol: 'ETHUSDT_UMCBL', contract_type: 'perpetual', open_interest_usd: 1e8 }];
ok(pickTicker(T, 'BTC', 'BTCUSDT').symbol === 'BTCUSDT_UMCBL', 'the same contract is picked by symbol, not the largest');
ok(pickTicker(T, 'BTC', 'XBT').symbol === 'BTCUSD_DMCBL', 'no symbol match: the largest perpetual of that coin');
ok(pickTicker(T, 'SOL', 'SOLUSDT') === null, 'no ticker: null (recorded as skipped)');
ok(judge('oi', 1.06e9, 1.066e9, 0.12).ok && !judge('oi', 2.13e9, 1.066e9, 0.12).ok, 'open interest: 0.6 % passes, a two-sided figure (2x) fails');
ok(judge('px', 45100, 45138, 0.005).ok && !judge('px', 451000, 45138, 0.005).ok, 'price: a normal gap passes, a decimal error fails');
ok(judge('funding', 0.001, 0.00125).ok && judge('funding', -0.004, 0.002).ok && !judge('funding', 0.1, 0.00125).ok && !judge('funding', 0.08, -0.01).ok, 'funding: small or same-sign gaps pass; x100 or x8 unit errors fail');
ok(judge('oi', null, 1).ok === null, 'a missing number is not a pass or a fail');
// the readers on canned API answers: Hyperliquid and Bitget give both sides, the site must report one
const canned = { 'api.hyperliquid.xyz': () => [{ universe: [{ name: 'BTC', maxLeverage: 40 }] }, [{ markPx: '45000', oraclePx: '45000', funding: '0.0000125', openInterest: '47000', dayNtlVlm: '1', premium: '0' }]],
  'mix/market/ticker': () => ({ data: [{ markPrice: '45000', indexPrice: '45000', fundingRate: '0.0001', holdingAmount: '36000', usdtVolume: '1' }] }) };
ctx.getJSON = async (u) => { for (const [k, f] of Object.entries(canned)) if (String(u).includes(k)) return f(); if (String(u).includes('fundingHistory')) return []; throw new Error('offline'); };
const hl = await ctx.VF.hyperliquid('BTC').catch((e) => e), bg = await ctx.VF.bitget('BTCUSDT').catch((e) => e);
ok(hl && Math.abs(hl.oiUsd - 47000 * 45000 / 2) < 1, `Hyperliquid reader: one side (${hl && hl.oiUsd})`);
ok(bg && Math.abs(bg.oiUsd - 36000 * 45000 / 2) < 1, `Bitget reader: one side (${bg && bg.oiUsd})`);
console.log('PASS xcheck');
