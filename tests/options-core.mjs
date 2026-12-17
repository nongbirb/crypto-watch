// Options tab math (options.js, v111), offline: Deribit names parse to the right expiry and strike, Black-76 delta matches Deribit's own
// greeks, max pain is the cheapest settlement for option sellers, ATM IV / skew / 30-day IV interpolate as documented,
// coin- and USDC-settled rows add up, and realized volatility uses closed daily candles only.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const O = createRequire(import.meta.url)('../options.js');
const ok = (c, m) => { assert.ok(c, m); console.log('ok  ', m); };
const near = (a, b, e) => Math.abs(a - b) <= e;

const p = O.parse('SOL_USDC-25DEC26-150d5-P');
ok(p.base === 'SOL' && p.k === 150.5 && p.cp === 'P' && p.exp === Date.UTC(2026, 11, 25, 8), 'USDC option name: coin, decimal strike, put, 08:00 UTC expiry');
ok(O.parse('BTC-5JAN27-95000-C').exp === Date.UTC(2027, 0, 5, 8) && O.parse('BTC-PERPETUAL') === null && O.parse('BTC-25DEC26-95000') === null, 'one-digit days parse; non-options are rejected');

const now = Date.UTC(2026, 11, 17, 7, 50), T = (Date.UTC(2026, 11, 25, 8) - now) / (365 * 864e5);
ok(near(O.delta(45215.34, 50000, 55.92, T, 'C'), 0.1204, 0.0015), 'call delta matches Deribit greeks (BTC_USDC 50000-C: 0.1204)');
ok(near(O.delta(56.1812, 150, 192.96, T, 'P'), -0.9995, 0.0005), 'put delta matches Deribit greeks (SOL_USDC 150-P: -0.9995)');
ok(near(O.delta(100, 100, 50, 1, 'C'), O.ncdf(0.25), 1e-12) && near(O.delta(100, 100, 50, 1, 'P'), O.ncdf(0.25) - 1, 1e-12), 'put delta = call delta - 1');
ok(near(O.ncdf(0), 0.5, 1e-7) && near(O.ncdf(1.959964), 0.975, 1e-6), 'normal CDF');

// max pain: puts at 100 (10), calls at 120 (10), calls at 90 (1). Pain(S) = 10*max(0,100-S) + 10*max(0,S-120) + 1*max(0,S-90)
const st = [{ k: 90, oiC: 1, oiP: 0 }, { k: 100, oiC: 0, oiP: 10 }, { k: 110, oiC: 0, oiP: 0 }, { k: 120, oiC: 10, oiP: 0 }];
ok(O.maxPain(st) === 100, 'max pain: the strike where open options pay holders least (100: pays 10, 110 pays 20)');
ok(O.maxPain([{ k: 1, oiC: 0, oiP: 0 }]) === null, 'max pain: none without open interest');

// ATM IV from out-of-the-money sides; skew from 25-delta interpolation
const sm = [{ k: 90, ivP: 60, ivC: 99 }, { k: 100, ivP: 55, ivC: 50 }, { k: 110, ivP: 99, ivC: 48 }];
ok(near(O.atmIV(sm, 105), 51.5, 1e-9), 'ATM IV at 105: put IV below the forward (100: 55), call IV above it (110: 48)');
ok(near(O.atmIV(sm, 95), 55, 1e-9), 'ATM IV at 95: put IV at 90 (60), call IV at 100 (50)');
ok(O.atmIV(sm, 200) === null, 'ATM IV: none outside the listed strikes');
const flat = Array.from({ length: 41 }, (_, i) => ({ k: 60 + i * 2, ivC: 50, ivP: 50 }));
ok(near(O.skew25(flat, 100, 30 / 365), 0, 1e-9), 'skew: flat smile gives 0');
const tilt = flat.map((s) => ({ ...s, ivP: 50 + (100 - s.k) * 0.5, ivC: 50 + (100 - s.k) * 0.5 }));
ok(O.skew25(tilt, 100, 30 / 365) > 2, 'skew: higher IV on low strikes reads as puts dearer (> 0)');
ok(O.skew25(flat, 100, 0.5 / 365) === null, 'skew: not shown for expiries under a day');

// 30-day IV: total variance interpolation
const e = [{ T: 10 / 365, atm: 40 }, { T: 50 / 365, atm: 60 }], v = Math.sqrt(((0.4 ** 2 * 10 / 365) + ((0.6 ** 2 * 50 / 365) - (0.4 ** 2 * 10 / 365)) * 0.5) / (30 / 365)) * 100;
ok(near(O.iv30(e), v, 1e-9) && O.iv30([e[1]]) === null, '30-day IV: variance-time interpolation; none without expiries either side');
ok(near(O.skew30([{ T: 10 / 365, skew: 2 }, { T: 50 / 365, skew: 6 }]), 4, 1e-9), '30-day skew: linear between the two expiries');

// build: coin-settled + USDC-settled rows for one coin, expired and other coins dropped
const rows = [
  { instrument_name: 'BTC-25DEC26-40000-P', open_interest: 100, mark_iv: 70, underlying_price: 45000, estimated_delivery_price: 45000, volume: 10, volume_usd: 1000 },
  { instrument_name: 'BTC_USDC-25DEC26-40000-P', open_interest: 50, mark_iv: 64, underlying_price: 45010, estimated_delivery_price: 45000, volume: 2, volume_usd: 300 },
  { instrument_name: 'BTC-25DEC26-50000-C', open_interest: 60, mark_iv: 55, underlying_price: 45000, estimated_delivery_price: 45000, volume: 4, volume_usd: 500 },
  { instrument_name: 'BTC-16DEC26-50000-C', open_interest: 999, mark_iv: 55, underlying_price: 45000, estimated_delivery_price: 45000 },
  { instrument_name: 'ETH_USDC-25DEC26-1400-C', open_interest: 999, mark_iv: 55, underlying_price: 1400, estimated_delivery_price: 1400 }];
const B = O.build(rows, 'BTC', now), x = B.exp[0], s40 = x.strikes.find((s) => s.k === 40000);
ok(B.exp.length === 1 && B.index === 45000, 'build: expired expiries and other coins are left out');
ok(s40.oiP === 150 && near(s40.ivP, (70 * 100 + 64 * 50) / 150, 1e-9), 'build: both settlements add up; IV is open-interest weighted');
const tt = O.totals(B);
ok(tt.oiUsd === 210 * 45000 && near(tt.pc, 150 / 60, 1e-12), 'totals: open interest in USD at the index; put/call by open interest');
ok(tt.volUsd === 16 * 45000 && tt.vol === 1800 && near(tt.vpc, 12 / 4, 1e-12), 'totals: notional volume = coins traded x index; premium kept apart');
ok(O.keyExpiry(B).exp === Date.UTC(2026, 11, 25, 8), 'key expiry: nearest with >= 10 % of open interest');

// realized vol: closed candles only, sample stdev, 365-day year
const d1 = Array.from({ length: 32 }, (_, i) => ({ t: now - (32 - i) * 864e5, c: 100 * Math.exp((i % 2 ? 1 : -1) * 0.01) }));
d1.push({ t: now - 3600e3, c: 500 }); // today's open candle must not count
const r = O.realized(d1, now), lr = d1.slice(-31, -1).map((c) => c.c), rets = lr.slice(1).map((c, i) => Math.log(c / lr[i])), m = rets.reduce((a, b) => a + b, 0) / rets.length;
ok(near(r, Math.sqrt(rets.reduce((a, b) => a + (b - m) ** 2, 0) / (rets.length - 1) * 365) * 100, 1e-9), 'realized vol: last 30 closed daily returns, annualized over 365 days');
ok(O.realized(d1.slice(0, 10), now) === null, 'realized vol: none with fewer than 31 closed days');
console.log('options-core passed');
