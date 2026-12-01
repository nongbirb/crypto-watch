// Rotation data (GitHub Action, once per closed UTC day): who is getting stronger or weaker against BTC and ETH.
// Universe: the Market-health top 100 (health.json; stablecoins, wrapped and staked tokens left out) plus every coin in tokens.json.
// Candles: closed daily bars, Binance vision -> OKX -> Gate (+ each watchlist coin's own venues), checked against CoinGecko's price so a
// same-ticker different token is dropped. Writes data/rotation.json: per benchmark (BTC, ETH) and timeframe (daily, weekly) the tail,
// quadrant, USD trend and changes of each coin; the coin's name, logo and sector; and the backtest of the groups the page shows.
import fs from 'node:fs';
import { candles } from './klines-lib.mjs';
import { PARAMS, ALPHA, STABLE, series, snapshot, backtest, weekly, alphaBars } from './rotation-lib.mjs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), iso = (t) => new Date(t).toISOString().replace('.000Z', 'Z');
async function getJ(u) { let e; for (let i = 0; i < 3; i++) { try { const r = await fetch(u, { headers: { 'user-agent': 'kms-capital-rotation' }, signal: AbortSignal.timeout(25000) }); if (r.ok) return await r.json(); throw new Error('HTTP ' + r.status); } catch (x) { e = x; await sleep(800 * (i + 1)); } } throw e; }
async function postJ(body) { const r = await fetch('https://api.hyperliquid.xyz/info', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(25000) }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }
const LIQ = 5e6; // CoinGecko 24h volume (all markets) below this: left off the chart (thin markets swing for no reason); your own coins always stay
export async function build(now = Date.now()) {
  const H = JSON.parse(fs.readFileSync('health.json', 'utf8')), TOK = JSON.parse(fs.readFileSync('tokens.json', 'utf8')).tokens, cg = new Map(H.coins.map((c) => [c.id, c]));
  const closedEnd = Math.floor(now / 864e5) * 864e5; // bars that opened before today 00:00 UTC are closed
  const want = [], seen = new Set();
  for (const t of TOK) { const c = cg.get(t.coingecko); want.push({ s: t.symbol, n: t.name, img: c ? c.img : null, cat: c ? c.cat : null, mc: c ? c.mc : null, vol: c ? c.v : null, px: c ? c.p : null, src: t.sources, mine: true }); seen.add(t.symbol); }
  for (const c of H.coins) { const s = c.s.toUpperCase(); if (seen.has(s) || STABLE.test(s) || !/^[A-Z0-9]{2,10}$/.test(s)) continue; seen.add(s); want.push({ s, n: c.n, img: c.img, cat: c.cat, mc: c.mc, vol: c.v, px: c.p, src: [{ ex: 'binance' }, { ex: 'gate' }] }); }
  const bars = {}, meta = {}, skipped = {};
  for (const w of want) {
    const check = (k) => { const last = k.filter((x) => x.t < closedEnd).pop(); if (!last || closedEnd - last.t > 864e5) return 'no candle for the last closed day'; return w.px && Math.abs(last.c / w.px - 1) > 0.25 ? 'price differs from CoinGecko by more than 25% (another token?)' : ''; };
    try { const r = await candles({ symbol: w.s, sources: w.src }, '1d', { getJ, postJ }, { limit: 1000, min: 120, check });
      if (/^Binance/.test(r.src) && r.k.length >= 999) try { // one older page: about 5.5 years in all, for the backtest
        const o = await getJ(`https://data-api.binance.vision/api/v3/klines?symbol=${w.s}USDT&interval=1d&limit=1000&endTime=${r.k[0].t - 1}`); r.k = o.map((x) => ({ t: +x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4], v: +x[5], q: +x[7] })).concat(r.k); } catch (e) { /* the newer 1000 days are enough for the chart */ }
      bars[w.s] = r.k.filter((x) => x.t < closedEnd).map((x) => ({ t: x.t, o: x.o, h: x.h, l: x.l, c: x.c, q: x.q != null ? x.q : x.v * x.c }));
      meta[w.s] = { n: w.n, img: w.img, cat: w.cat, mc: w.mc, src: r.src, mine: !!w.mine, vol: w.vol }; }
    catch (e) { skipped[w.s] = String(e.message).slice(0, 160); }
    await sleep(150);
  }
  if (!bars.BTC) throw new Error('no BTC candles: ' + skipped.BTC);
  const asof = bars.BTC[bars.BTC.length - 1].t, views = {}, bt = {};
  // lenses: BTC = price / BTC; ALPHA = alpha index vs BTC (beta-adjusted, v79). Both against BTC's bars; BTC itself is not drawn.
  const AB = Object.fromEntries(Object.entries(bars).filter(([s]) => s !== 'BTC').map(([s, k]) => [s, alphaBars(k, bars.BTC)]));
  for (const lens of ['BTC', 'ALPHA']) for (const tf of ['d', 'w']) {
    const p = PARAMS[tf], bench = 'BTC', B = tf === 'd' ? bars.BTC : weekly(bars.BTC, now), all = {}, coins = [];
    for (const [s, k0] of Object.entries(bars)) { if (s === bench) continue; const k = lens === 'ALPHA' ? AB[s] : k0; const S = series(tf === 'd' ? k : weekly(k, now), B, p, lens === 'ALPHA' ? 'alpha' : 'btc'); if (!S) continue;
      const snap = snapshot(S, p); if (!snap || snap.t !== B[B.length - 1].t) continue; // a coin without the latest bar is not drawn with stale data
      all[s] = S; if (!(meta[s].vol >= LIQ) && !meta[s].mine) continue; coins.push({ s, ...snap }); }
    views[`${lens}.${tf}`] = { asof: B[B.length - 1].t, coins: coins.sort((a, b) => b.sc - a.sc) };
    bt[`${lens}.${tf}`] = backtest(all, tf === 'd' ? 7 : 1, tf === 'd' ? 7 : 1);
  }
  const out = { schema: 2, updated: iso(now), asof: iso(asof), params: PARAMS, alpha: ALPHA, liq: LIQ, coins: meta, views, bt, skipped };
  fs.mkdirSync('data', { recursive: true }); fs.writeFileSync('data/rotation.json.tmp', JSON.stringify(out) + '\n'); fs.renameSync('data/rotation.json.tmp', 'data/rotation.json');
  console.log(`rotation: ${Object.keys(bars).length} coins with candles, ${Object.keys(skipped).length} skipped; daily vs BTC ${views['BTC.d'].coins.length} drawn; backtest daily`, JSON.stringify({ btc: bt['BTC.d'], alpha: bt['ALPHA.d'] }));
  return out;
}
if (process.argv[1] && process.argv[1].endsWith('build_rotation.mjs')) build().catch((e) => { console.error(e.message || e); process.exitCode = 1; });
