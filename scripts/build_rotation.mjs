// Rotation data (GitHub Action, once per closed UTC day): who is getting stronger or weaker against BTC and ETH.
// Universe: the Market-health top 100 (health.json; stablecoins, wrapped and staked tokens left out) plus every coin in tokens.json.
// Candles: closed daily bars, Binance vision -> OKX -> Gate (+ each watchlist coin's own venues), checked against CoinGecko's price so a
// same-ticker different token is dropped. Writes data/rotation.json: per benchmark (BTC, ETH) and timeframe (daily, weekly) the tail,
// quadrant, USD trend and changes of each coin; the coin's name, logo and sector; and the backtest of the groups the page shows.
// v82: runs every hour. The closed-bar files (data/rotation.json, data/vol.json) are rebuilt once per new closed day (or with ROT_FULL=1);
// every run writes data/rotation-live.json: the same maths with the bar still forming appended (today, and this week for the weekly
// view), so the page can draw a provisional "today, not closed yet" head. The closed tails never change during the day.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { candles } from './klines-lib.mjs';
import { PARAMS, ALPHA, STABLE, VOL, series, snapshot, backtest, weekly, weeklyLive, alphaBars, volSnap, volBacktest } from './rotation-lib.mjs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), iso = (t) => new Date(t).toISOString().replace('.000Z', 'Z');
async function getJ(u) { let e; for (let i = 0; i < 3; i++) { try { const r = await fetch(u, { headers: { 'user-agent': 'kms-capital-rotation' }, signal: AbortSignal.timeout(25000) }); if (r.ok) return await r.json(); throw new Error('HTTP ' + r.status); } catch (x) { e = x; await sleep(800 * (i + 1)); } } throw e; }
async function postJ(body) { const r = await fetch('https://api.hyperliquid.xyz/info', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(25000) }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }
// v85: coins Binance has delisted (scripts/fetch_delisted.py), for the backtests only: daily rows [close, high above close (bp),
// low below close (bp), round(20 log10 quote volume)], open = the previous close
export function delisted(file = 'data/rotation-delisted.json.gz') { let d; try { d = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString()); } catch (e) { return {}; }
  const out = {}; for (const [s, c] of Object.entries(d.coins || {})) { const k = []; let pc = null;
    c.k.forEach((r, i) => { if (!r) return; const [cl, hb, lb, lq] = r; k.push({ t: c.t0 + i * 864e5, o: pc || cl, h: cl * (1 + hb / 1e4), l: cl * (1 - lb / 1e4), c: cl, q: 10 ** (lq / 20) }); pc = cl; });
    if (k.length > 120) out[s] = k; } return out; }
const LIQ = 5e6; // CoinGecko 24h volume (all markets) below this: left off the chart (thin markets swing for no reason); your own coins always stay
export async function build(now = Date.now()) {
  const H = JSON.parse(fs.readFileSync('health.json', 'utf8')), TOK = JSON.parse(fs.readFileSync('tokens.json', 'utf8')).tokens, cg = new Map(H.coins.map((c) => [c.id, c]));
  const closedEnd = Math.floor(now / 864e5) * 864e5; // bars that opened before today 00:00 UTC are closed
  let old = null; try { old = JSON.parse(fs.readFileSync('data/rotation.json', 'utf8')); } catch (e) {}
  const full = !old || Date.parse(old.asof) !== closedEnd - 864e5 || !fs.existsSync('data/vol.json') || process.env.ROT_FULL === '1'; // a new closed day: rebuild everything
  const want = [], seen = new Set();
  for (const t of TOK) { const c = cg.get(t.coingecko); want.push({ s: t.symbol, id: t.coingecko, n: t.name, img: c ? c.img : null, cat: c ? c.cat : null, mc: c ? c.mc : null, vol: c ? c.v : null, px: c ? c.p : null, src: t.sources, mine: true }); seen.add(t.symbol); }
  for (const c of H.coins) { const s = c.s.toUpperCase(); if (seen.has(s) || STABLE.test(s) || !/^[A-Z0-9]{2,10}$/.test(s)) continue; seen.add(s); want.push({ s, id: c.id, n: c.n, img: c.img, cat: c.cat, mc: c.mc, vol: c.v, px: c.p, src: [{ ex: 'binance' }, { ex: 'gate' }] }); }
  const bars = {}, forming = {}, meta = {}, skipped = {};
  for (const w of want) {
    const check = (k) => { const last = k.filter((x) => x.t < closedEnd).pop(); if (!last || closedEnd - last.t > 864e5) return 'no candle for the last closed day'; return w.px && Math.abs(last.c / w.px - 1) > 0.25 ? 'price differs from CoinGecko by more than 25% (another token?)' : ''; };
    try { const r = await candles({ symbol: w.s, sources: w.src }, '1d', { getJ, postJ }, { limit: 1000, min: 120, check });
      if (full && /^Binance/.test(r.src) && r.k.length >= 999) try { // one older page: about 5.5 years in all, for the backtest
        const o = await getJ(`https://data-api.binance.vision/api/v3/klines?symbol=${w.s}USDT&interval=1d&limit=1000&endTime=${r.k[0].t - 1}`); r.k = o.map((x) => ({ t: +x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4], v: +x[5], q: +x[7] })).concat(r.k); } catch (e) { /* the newer 1000 days are enough for the chart */ }
      const row = (x) => ({ t: x.t, o: x.o, h: x.h, l: x.l, c: x.c, q: x.q != null ? x.q : x.v * x.c }), fm = r.k.find((x) => x.t === closedEnd);
      bars[w.s] = r.k.filter((x) => x.t < closedEnd).map(row); if (fm) forming[w.s] = row(fm);
      meta[w.s] = { id: w.id, n: w.n, img: w.img, cat: w.cat, mc: w.mc, src: r.src, mine: !!w.mine, vol: w.vol }; }
    catch (e) { skipped[w.s] = String(e.message).slice(0, 160); }
    await sleep(150);
  }
  if (!bars.BTC) throw new Error('no BTC candles: ' + skipped.BTC);
  const asof = bars.BTC[bars.BTC.length - 1].t;
  // lenses: BTC = price / BTC; ALPHA = alpha index vs BTC (beta-adjusted, v79). Both against BTC's bars; BTC itself is not drawn.
  const lensBars = (B) => ({ BTC: B, ALPHA: Object.fromEntries(Object.entries(B).filter(([s]) => s !== 'BTC').map(([s, k]) => [s, alphaBars(k, B.BTC)])) });
  let out = old;
  if (full) {
    const L = lensBars(bars), views = {}, bt = {}, DL = Object.fromEntries(Object.entries(delisted()).filter(([s]) => !bars[s])), dead = new Set(Object.keys(DL)), LD = lensBars({ ...DL, BTC: bars.BTC });
    for (const lens of ['BTC', 'ALPHA']) for (const tf of ['d', 'w']) {
      const p = PARAMS[tf], B = tf === 'd' ? bars.BTC : weekly(bars.BTC, now), all = {}, coins = [];
      for (const s of Object.keys(bars)) { if (s === 'BTC') continue; const k = L[lens][s]; const S = series(tf === 'd' ? k : weekly(k, now), B, p, lens === 'ALPHA' ? 'alpha' : 'btc'); if (!S) continue;
        const snap = snapshot(S, p); if (!snap || snap.t !== B[B.length - 1].t) continue; // a coin without the latest bar is not drawn with stale data
        all[s] = S; if (!(meta[s].vol >= LIQ) && !meta[s].mine) continue; coins.push({ s, ...snap }); }
      views[`${lens}.${tf}`] = { asof: B[B.length - 1].t, coins: coins.sort((a, b) => b.sc - a.sc) };
      for (const s of dead) { const k = LD[lens][s]; if (!k || k.length < 120) continue; const S = series(tf === 'd' ? k : weekly(k, now), B, p, lens === 'ALPHA' ? 'alpha' : 'btc'); if (S && S.length > 10) all[s] = S; }
      bt[`${lens}.${tf}`] = backtest(all, tf === 'd' ? 7 : 1, tf === 'd' ? 7 : 1, dead);
    }
    out = { schema: 2, updated: iso(now), asof: iso(asof), params: PARAMS, alpha: ALPHA, liq: LIQ, coins: meta, views, bt, skipped, delisted: dead.size };
    // v82 volatility of every coin with candles (Screener columns and the squeeze preset), with its backtest
    const vc = {}; for (const [s, k] of Object.entries(bars)) { const v = volSnap(k); if (v && v.t === asof) vc[s] = { id: meta[s].id, ...(({ t, ...x }) => x)(v) }; }
    // v85: a coin with under a year of history gets rvx = its rank against every coin today (0 = calmest), instead of no rank at all
    const all30 = Object.values(vc).map((x) => x.rv30).sort((a, b) => a - b); for (const x of Object.values(vc)) if (x.rvp == null) x.rvx = Math.round((all30.filter((v) => v <= x.rv30).length / all30.length) * 100);
    const vol = { schema: 2, updated: iso(now), asof: iso(asof), params: VOL, coins: vc, bt: volBacktest({ ...bars, ...DL }, VOL, dead), delisted: dead.size };
    write('data/rotation.json', out); write('data/vol.json', vol);
    console.log(`rotation: ${Object.keys(bars).length} coins with candles, ${Object.keys(skipped).length} skipped; daily vs BTC ${views['BTC.d'].coins.length} drawn; backtest daily`, JSON.stringify({ btc: bt['BTC.d'], alpha: bt['ALPHA.d'] }));
    console.log(`vol: ${Object.keys(vc).length} coins, ${Object.values(vc).filter((v) => v.sqz).length} in a squeeze; backtest`, JSON.stringify(vol.bt));
  }
  // v82 live: closed bars + the bar still forming (today; this week for the weekly view). Only coins drawn in the closed views.
  const live = { schema: 1, updated: iso(now), day: iso(closedEnd), views: {}, px: {} };
  if (forming.BTC) {
    const LB = Object.fromEntries(Object.entries(bars).filter(([s]) => forming[s]).map(([s, k]) => [s, k.concat([forming[s]])])), L = lensBars(LB);
    for (const [s, k] of Object.entries(LB)) live.px[s] = k[k.length - 1].c;
    for (const lens of ['BTC', 'ALPHA']) for (const tf of ['d', 'w']) {
      const key = `${lens}.${tf}`, p = PARAMS[tf], B = tf === 'd' ? LB.BTC : weeklyLive(LB.BTC, now), cv = (out.views[key] || { coins: [] }).coins, o = {};
      for (const { s } of cv) { const k = L[lens][s]; if (!k) continue; const S = series(tf === 'd' ? k : weeklyLive(k, now), B, p, lens === 'ALPHA' ? 'alpha' : 'btc'), n = S && snapshot(S, p);
        if (!n || n.t !== B[B.length - 1].t) continue; const h = n.tail[n.tail.length - 1]; o[s] = [h[0], h[1], n.chg, n.usd, n.up ? 1 : 0]; }
      live.views[key] = { base: out.views[key] ? out.views[key].asof : null, t: B[B.length - 1].t, coins: o, ...(tf === 'w' ? { n: B[B.length - 1].n } : {}) }; // v85: n = days of the week so far
    }
  }
  write('data/rotation-live.json', live);
  console.log(`rotation live: ${full ? 'full build' : 'live only'}; daily vs BTC ${Object.keys((live.views['BTC.d'] || {}).coins || {}).length} coins at ${live.updated}`);
  return { out, live };
}
const write = (f, o) => { fs.mkdirSync('data', { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(o) + '\n'); fs.renameSync(f + '.tmp', f); };
if (process.argv[1] && process.argv[1].endsWith('build_rotation.mjs')) build().catch((e) => { console.error(e.message || e); process.exitCode = 1; });
