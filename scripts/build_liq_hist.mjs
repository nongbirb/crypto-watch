#!/usr/bin/env node
/* v99 hourly market-quality history (GitHub Actions, once an hour): for each coin and venue, one snapshot of the order book ->
   spread, the price slip of a $10k / $100k / $1M market order (buy and sell averaged), and the resting orders within ±1 %;
   and the premiums (Coinbase over Binance spot at USDT's own price, Korea over the official rate, perps over spot).
   The same venue adapters and math as the live order-flow tab (flow.js), so the history and the live numbers agree.
   One snapshot per hour, not an hourly average (monte's market stats average every second; that needs a server running all day).
   GitHub's runners are in the US: venues that refuse US requests (Binance, Bybit futures) are recorded as errors, not guessed.
   Writes data/liqhist/<COIN>.json (30 days) and data/premium.json (90 days). */
import fs from 'fs'; import path from 'path'; import { createRequire } from 'module';
const require = createRequire(import.meta.url), ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname));
globalThis.getJSON = async (u, o = {}, ms = 20000) => { const r = await fetch(u, { ...o, headers: { 'user-agent': 'Mozilla/5.0 (compatible; crypto-watch data bot)', ...(o.headers || {}) }, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
globalThis.matchMedia = () => ({ matches: false });
const OFC = require(path.join(ROOT, 'flow.js')), OFV = OFC.OFV;
const COINS = (process.env.LH_COINS || 'BTC,ETH,SOL,XRP,DOGE,HYPE').split(',');
const VENUES = ['binance', 'bybit', 'okx', 'hyperliquid', 'bitget', 'gate', 'lighter', 'coinbase', 'kraken'];
const KEEP = 30 * 864e5, KEEP_P = 90 * 864e5, r2 = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 100) / 100);
const hour = (t) => Math.floor(t / 3600e3) * 3600e3;

async function pair(n, s) {
  if (n === 'binance' || n === 'bybit') return s + 'USDT';
  if (n === 'okx') { await OFV.okx.ctv(s + '-USDT-SWAP'); return s + '-USDT-SWAP'; }
  if (n === 'hyperliquid') return s;
  return OFV[n].list(s);
}
/* Lighter keeps its book on the socket: open it, take the snapshot, close */
function lighterBook(id) {
  return new Promise((ok, no) => { const v = { lb: null }, ws = new WebSocket('wss://mainnet.zklighter.elliot.ai/stream?readonly=true'); const cfg = OFV.lighter.ws(id, v);
    const to = setTimeout(() => { try { ws.close(); } catch (e) { /* closed */ } no(new Error('no snapshot in 20 s')); }, 20e3);
    ws.onopen = () => [].concat(cfg.sub).forEach((x) => ws.send(JSON.stringify(x)));
    ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch (x) { return; } cfg.parse(m); if (v.lb && v.lb.ok) { clearTimeout(to); try { ws.close(); } catch (x) { /* closed */ } OFV.lighter.book(id, v).then(ok, no); } };
    ws.onerror = () => { clearTimeout(to); no(new Error('socket error')); }; });
}
/* one venue: [spread bps, slip bps at 10k / 100k / 1M (buy and sell averaged), resting bids + asks within ±1 % in USD, approx bitmask] */
async function venue(n, s) {
  const p = await pair(n, s); if (!p) return { skip: 'not listed' };
  const b = n === 'lighter' ? await lighterBook(p) : await OFV[n].book(p, {});
  const f = b.find((x) => x.bids.length && x.asks.length); if (!f) throw new Error('empty book');
  const bb = f.bids[0][0], ba = f.asks[0][0]; if (bb >= ba) throw new Error('crossed book');
  const V = { mid: (bb + ba) / 2, books: b.filter((x) => x.bids.length && x.asks.length) };
  let ax = 0; const slip = OFC.SIZES.map((usd, i) => { const u = OFC.vcost(V, usd, true), d = OFC.vcost(V, usd, false); if (!u || !d || u.slip == null || d.slip == null) return null; if (u.approx || d.approx) ax |= 1 << i; return (u.slip + d.slip) / 2 * 100; });
  const bins = OFC.vbins(V), reach1 = Math.min(bins.rBid, bins.rAsk) >= 1, dep = reach1 ? bins.bid.slice(0, 4).reduce((a, x) => a + x, 0) + bins.ask.slice(0, 4).reduce((a, x) => a + x, 0) : null;
  return { mid: V.mid, row: [r2((ba - bb) / V.mid * 1e4), ...slip.map(r2), dep == null ? null : Math.round(dep), ax] };
}
const mid = (b, a) => (+b > 0 && +a > 0 ? (+b + +a) / 2 : null);
async function prem(s, usdt, fx, ukrw) {
  const P = { usdt, fx, ukrw };
  await Promise.all([
    getJSON(`https://data-api.binance.vision/api/v3/ticker/bookTicker?symbol=${s}USDT`).then((d) => { P.ref = mid(d.bidPrice, d.askPrice); },
      () => getJSON(`https://www.okx.com/api/v5/market/ticker?instId=${s}-USDT`).then((d) => { P.ref = mid(d.data[0].bidPx, d.data[0].askPx); }, () => {})),
    getJSON(`https://api.exchange.coinbase.com/products/${s}-USD/ticker`).then((d) => { P.cb = mid(d.bid, d.ask); }, () => {}),
    getJSON(`https://api.upbit.com/v1/ticker?markets=KRW-${s}`).then((d) => { P.krw = d[0] && +d[0].trade_price; }, () => {})]);
  return { ...OFC.prem(P), ref: P.ref };
}
function load(f, empty) { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return empty; } }

const now = Date.now(), t = hour(now), errs = {};
const usdt = await getJSON('https://api.exchange.coinbase.com/products/USDT-USD/ticker').then((d) => mid(d.bid, d.ask), () => null);
const fx = await getJSON('https://api.frankfurter.dev/v1/latest?base=USD&symbols=KRW').then((d) => +d.rates.KRW, () => null);
const ukrw = await getJSON('https://api.upbit.com/v1/ticker?markets=KRW-USDT').then((d) => +d[0].trade_price, () => null);
fs.mkdirSync(path.join(ROOT, 'data/liqhist'), { recursive: true });
const PF = path.join(ROOT, 'data/premium.json'), PD = load(PF, { rows: [] }), prow = { t, usdt: r2(usdt != null ? (usdt - 1) * 100 : null), usdtFx: r2(fx && ukrw ? (ukrw / fx - 1) * 100 : null), c: {} };
for (const s of COINS) {
  const res = await Promise.all(VENUES.map((n) => venue(n, s).then((x) => [n, x], (e) => [n, { err: e.message }])));
  const v = {}, mids = []; res.forEach(([n, x]) => { if (x.row) { v[n] = x.row; mids.push({ v: n, kind: OFV[n].kind, usd: x.mid * (OFV[n].q === 'USDT' && usdt ? usdt : 1) }); } else if (x.err) (errs[s] = errs[s] || {})[n] = x.err; });
  // a venue more than 3 % from the others is another market (same ticker, different token): dropped, as on the live page
  const all = OFC.basis(mids); if (all) all.rows.forEach((r) => { if (Math.abs(r.bps) > 300) { delete v[r.v]; (errs[s] = errs[s] || {})[r.v] = 'price far from the others'; } });
  const ok = mids.filter((m) => v[m.v]), Pm = OFC.basis(ok.filter((m) => m.kind === 'perp')), pr = await prem(s, usdt, fx, ukrw);
  const spot = OFC.basis([...ok.filter((m) => m.kind === 'spot'), ...(pr.ref ? [{ v: 'ref', usd: pr.ref * (usdt || 1) }] : [])]);
  prow.c[s] = [r2(pr.cb), r2(pr.kimFx), r2(pr.kimUsdt), r2(Pm && spot ? (Pm.med / spot.med - 1) * 100 : null)];
  const F = path.join(ROOT, `data/liqhist/${s}.json`), D = load(F, { rows: [] });
  if (Object.keys(v).length) D.rows = [...D.rows.filter((r) => r.t !== t && r.t >= t - KEEP), { t, v }].sort((a, b) => a.t - b.t);
  D.updated = new Date(now).toISOString(); D.coin = s; D.cols = ['spreadBps', 'slip10kBps', 'slip100kBps', 'slip1mBps', 'depth1pctUsd', 'approxMask'];
  D.note = 'Hourly snapshot (not an average). Slip: average fill of a market order vs mid, buy and sell averaged, before fees. approxMask bit i: size i used grouped levels.';
  D.errors = errs[s] || {}; fs.writeFileSync(F, JSON.stringify(D));
  console.log(s, Object.keys(v).length, 'venues', JSON.stringify(v.okx || v.hyperliquid || {}), 'errors', JSON.stringify(errs[s] || {}));
}
PD.rows = [...PD.rows.filter((r) => r.t !== t && r.t >= t - KEEP_P), prow].sort((a, b) => a.t - b.t);
PD.updated = new Date(now).toISOString(); PD.cols = ['coinbasePremPct', 'koreaPremPct', 'koreaNetOfUsdtPct', 'perpOverSpotPct'];
PD.note = 'Hourly snapshot. usdt: USDT-USD on Coinbase minus 1, in %. usdtFx: USDT on Upbit over the ECB USD/KRW rate, in %.';
fs.writeFileSync(PF, JSON.stringify(PD));
console.log('premium', JSON.stringify(prow));
process.exit(0);
