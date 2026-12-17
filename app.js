/* KMS Capital – live client-side app. No backend. Data layer + UI. */
'use strict';
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const CG = 'https://api.coingecko.com/api/v3';
const VERSION = '2.1';
const S = { cfg: [], defaults: [], judg: null, cal: null, cg: {}, global: null, fng: null, sel: null, tab: 'chart', tf: '1D',
  errors: {}, lastOk: 0, ws: {}, charts: [], busy: false, route: 'markets', calView: 'list', calFilter: 'all', calMine: null, calPast: false, calMonth: null, calPick: null, jFilter: 'open' };
/* v82 language: a ?lang=th|en link wins (and is remembered), then the saved choice, then the device's own language order (first of
   Thai or English), else English. The switch is the globe in the header (phones, tablets) and beside the logo (desktop); Settings too. */
let LANG = (() => { try { const q = new URLSearchParams(location.search).get('lang'); if (q === 'th' || q === 'en') { try { localStorage.setItem('cw-lang', q); } catch (e) {} return q; } } catch (e) {}
  try { const s = localStorage.getItem('cw-lang'); if (s === 'th' || s === 'en') return s; } catch (e) {}
  const nl = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || '']).map((x) => String(x).slice(0, 2).toLowerCase()); return nl.find((x) => x === 'th' || x === 'en') || 'en'; })();
const T = (k) => (I18N[LANG] && I18N[LANG][k] !== undefined ? I18N[LANG][k] : I18N.en[k] !== undefined ? I18N.en[k] : k);
/* pick localized text from a judgment/calendar object: obj.th[key] (or obj['th_'+key]) when Thai */
const L = (o, k) => { if (!o) return ''; if (LANG === 'th') { const v = (o.th && o.th[k]) ?? o['th_' + k]; if (v != null && v !== '') return v; } return o[k]; };

/* ---------- formatting ---------- */
const px = (v) => v == null || isNaN(v) ? '–' : '$' + (v >= 1000 ? v.toLocaleString('en-US', { maximumFractionDigits: 0 }) : v >= 1 ? v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : v >= 0.01 ? v.toFixed(4) : v.toPrecision(4));
const big = (v) => v == null ? '–' : v >= 1e12 ? '$' + (v / 1e12).toFixed(2) + 'T' : v >= 1e9 ? '$' + (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? '$' + (v / 1e6).toFixed(1) + 'M' : '$' + Math.round(v).toLocaleString();
const pct = (v, d = 2) => v == null || isNaN(v) ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(d) + '%';
const usd = (v) => v == null || isNaN(v) ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + '$' + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const cls = (v) => v > 0 ? 'up' : v < 0 ? 'dn' : 'mut';
const loc = () => LANG === 'th' ? 'th-TH-u-ca-gregory' : 'en-US';
const tzL = (d = new Date()) => { try { const p = new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' }).formatToParts(d).find((x) => x.type === 'timeZoneName'); return p ? p.value : ''; } catch (e) { return ''; } };
const jst = (d = new Date()) => d.toLocaleString(loc(), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + ' ' + tzL(d);
const lTime = (d) => new Date(d).toLocaleTimeString(loc(), { hour: 'numeric', minute: '2-digit' }) + ' ' + tzL(new Date(d));
const lYmd = (d = new Date()) => { const z = new Date(d); return z.getFullYear() + '-' + String(z.getMonth() + 1).padStart(2, '0') + '-' + String(z.getDate()).padStart(2, '0'); };
const calLocal = (c) => { if (c && c.events) c.events.forEach((e) => { if (e.time && /^\d{4}-\d{2}-\d{2}$/.test(e.date) && /^\d{1,2}:\d{2}$/.test(e.time)) { const d = new Date(`${e.date}T${e.time.padStart(5, '0')}:00+09:00`); if (!isNaN(d)) { e.date = lYmd(d); e.time = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); } } }); return c; };
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toast = (m) => { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2200); };
const store = { get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }, set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
/* ---------- fetch helpers ---------- */
async function getJSON(url, opt = {}, ms = 12000) {
  const c = new AbortController(); const t = setTimeout(() => c.abort(), ms);
  try { const r = await fetch(url, { ...opt, signal: c.signal, cache: 'no-store' }); if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
  finally { clearTimeout(t); }
}
const IV = { binance: { '15m': '15m', '1h': '1h', '4h': '4h', '1d': '1d', '1w': '1w', '1M': '1M' }, bybit: { '15m': '15', '1h': '60', '4h': '240', '1d': 'D', '1w': 'W', '1M': 'M' },
  okx: { '15m': '15m', '1h': '1H', '4h': '4H', '1d': '1Dutc', '1w': '1Wutc', '1M': '1Mutc' }, hyperliquid: { '15m': '15m', '1h': '1h', '4h': '4h', '1d': '1d', '1w': '1w', '1M': '1M' } };
const TFMS = { '15m': 9e5, '1h': 36e5, '4h': 144e5, '1d': 864e5, '1w': 6048e5, '1M': 2592e6 }; // 1M: 30 days, used for spacing and freshness only (monthly candles start on the 1st)
const EXNAME = { binance: 'Binance', bybit: 'Bybit', okx: 'OKX', hyperliquid: 'Hyperliquid', bitget: 'Bitget', gate: 'Gate', lighter: 'Lighter' };
/** -> [{t,o,h,l,c,v,q}] ascending, t in ms */
/* end (ms, optional): only bars that open before it (paging back for the Price tab); without it, the newest bars */
async function klines(src, tf, limit, end) {
  const i = IV[src.ex][tf];
  if (src.ex === 'binance') {
    const e = end ? `&endTime=${end - 1}` : ''; limit = Math.min(limit, 1000);
    let r; try { r = await getJSON(`https://api.binance.com/api/v3/klines?symbol=${src.pair}&interval=${i}&limit=${limit}${e}`); }
    catch (x) { r = await getJSON(`https://data-api.binance.vision/api/v3/klines?symbol=${src.pair}&interval=${i}&limit=${limit}${e}`); }
    return r.map((x) => ({ t: x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4], v: +x[5], q: +x[7] }));
  }
  if (src.ex === 'bybit') {
    const r = await getJSON(`https://api.bybit.com/v5/market/kline?category=spot&symbol=${src.pair}&interval=${i}&limit=${Math.min(limit, 1000)}${end ? `&end=${end - 1}` : ''}`);
    if (r.retCode !== 0) throw new Error(r.retMsg);
    return r.result.list.map((x) => ({ t: +x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4], v: +x[5], q: +x[6] })).reverse();
  }
  if (src.ex === 'okx') {
    // newest 300 from /candles; older pages (100 each) from /history-candles with after = the oldest bar so far
    let all = [], after = end || 0;
    if (!end) { const r = await getJSON(`https://www.okx.com/api/v5/market/candles?instId=${src.pair}&bar=${i}&limit=${Math.min(limit, 300)}`); if (r.code !== '0') throw new Error(r.msg); all = r.data; if (all.length) after = +all[all.length - 1][0]; }
    while (all.length < limit && after) { const r = await getJSON(`https://www.okx.com/api/v5/market/history-candles?instId=${src.pair}&bar=${i}&limit=100&after=${after}`); if (r.code !== '0') throw new Error(r.msg); if (!r.data.length) break; all = all.concat(r.data); after = +r.data[r.data.length - 1][0]; if (r.data.length < 100) break; }
    const m = new Map(); all.forEach((x) => m.set(+x[0], { t: +x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4], v: +x[5], q: +x[7] }));
    return [...m.values()].sort((a, b) => a.t - b.t);
  }
  if (src.ex === 'hyperliquid') {
    /* v75: Hyperliquid's weekly candles start on Thursday and its monthly ones on odd days (30-day buckets), so its 1W / 1M bars never
       lined up with Binance / OKX / Bybit (Monday weeks, calendar months). Both are built here from its daily candles instead. */
    const agg = tf === '1w' || tf === '1M', ms = TFMS[tf] || 864e5, e = end || Date.now();
    const bStart = (t) => { const d = new Date(t); return tf === '1M' ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) : t - (t % 864e5) - ((d.getUTCDay() + 6) % 7) * 864e5; };
    const st = Math.max(0, e - limit * ms); // never negative (1,000 months back used to be, and the request failed)
    const r = await getJSON('https://api.hyperliquid.xyz/info', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'candleSnapshot', req: { coin: src.pair, interval: agg ? '1d' : i, startTime: agg ? bStart(st) : st, endTime: e - 1 } }) });
    const k = r.map((x) => ({ t: x.t, o: +x.o, h: +x.h, l: +x.l, c: +x.c, v: +x.v, q: +x.v * +x.c }));
    if (!agg) return k;
    const out = []; k.forEach((x) => { const t0 = bStart(x.t), b = out[out.length - 1];
      if (b && b.t === t0) { b.h = Math.max(b.h, x.h); b.l = Math.min(b.l, x.l); b.c = x.c; b.v += x.v; b.q += x.q; } else out.push({ ...x, t: t0 }); });
    return out;
  }
  throw new Error('unknown exchange ' + src.ex);
}
/* First source with fresh candles wins (rejects stale/delisted pairs). v63: with need = N, a source with fewer than N bars does not
   end the search: the remaining sources are tried and the one with the most bars is used for the history (e.g. HYPE: Binance lists
   it since Sep 2026 only, Hyperliquid has it since Dec 2024). `live` stays the first fresh source, which carries the live price feed. */
async function loadCandles(t, tf, limit, need = 0) {
  const errs = [], ok = [];
  const pref = t._hsrc && t._hsrc !== t._src ? [t._src, t._hsrc] : t._src ? [t._src] : [];
  const order = [...pref, ...t.sources.filter((s) => !pref.includes(s))];
  for (const s of order) {
    try {
      const k = await klines(s, tf, limit);
      const maxAge = tf === '1d' ? 3 * 864e5 : tf === '1w' ? 15 * 864e5 : 864e5;
      if (!k.length || Date.now() - k[k.length - 1].t > maxAge) throw new Error('stale data');
      ok.push({ k, src: s }); if (k.length >= need) break;
    } catch (e) { errs.push(`${EXNAME[s.ex]}: ${e.message}`); }
  }
  if (!ok.length) throw new Error(errs.join(' · '));
  const best = ok.reduce((a, b) => (b.k.length > a.k.length ? b : a), ok[0]), live = ok[0];
  return { k: best.k, src: best.src, live: live.src };
}

/* ---------- indicators + verdict rule: verdict-core.js (shared with the backtest and ledger builders) ---------- */
const { sma, ema, rsiSeries, bb, atr, swings, dedupe, stoch } = VC;
// The app always uses closed daily candles for indicators and the verdict; the live price only shows distance to levels.
const compute = (t, opt) => VC.compute(t, { closedOnly: true, ...opt });
function biasWhy(t) {
  const I = t.I, P = I.plan, p = t.price, q = P.close ?? p, r = [];
  if (!P.ready) return 'Insufficient data: this ruleset needs at least 200 daily candles and valid volatility inputs. No trade verdict is issued.';
  r.push(q > I.ma200 ? 'above its 200-day average (long-term trend up)' : 'not above its 200-day average');
  r.push(q > I.ma50 ? 'above the 50-day' : 'not above the 50-day');
  r.push(I.hist > 0 ? 'MACD momentum positive' : 'MACD momentum not positive');
  const mir = P.bias === 'Avoid' && typeof SUC !== 'undefined' && SUC.mirror(P); // audit M1: the long plan's TP1 is hidden when the levels are mirrored
  if (!mir) r.push(`TP1 pays ${P.tps[0].rr.toFixed(2)}× the risk`);
  const lead = P.bias === 'Long' ? 'Conditions line up: ' : P.bias === 'Avoid' ? 'Trend is down: ' : 'Mixed signals: ';
  return lead + r.join(', ') + (P.inZone ? '. Price is inside the entry zone now.' : p > P.entry[1] ? '. Price is above the entry zone.' : '. Price is below the entry zone.');
}

/* ---------- data loading ---------- */
async function loadToken(t) {
  try {
    const [D, H] = await Promise.all([loadCandles(t, '1d', 300, 220), loadCandles(t, '4h', 180).catch(() => null)]); // 220: the setup needs 200 closed days
    t._src = D.live; t._hsrc = D.src; t.d1 = D.k; t.h4 = H ? H.k : null; t.src4 = H ? H.src : null;
    if (!t.liveAt || Date.now() - t.liveAt > 90e3) t.price = D.k[D.k.length - 1].c;
    t.I = compute(t); t.err = null; t.at = Date.now(); S.lastOk = Date.now();
  } catch (e) { t.err = e.message; }
}
async function loadCG() {
  try {
    const ids = S.cfg.map((t) => t.coingecko).join(',');
    const r = await getJSON(`${CG}/coins/markets?vs_currency=usd&ids=${ids}&price_change_percentage=24h,7d,30d`);
    r.forEach((x) => S.cg[x.id] = x); S.errors.cg = null;
  } catch (e) { S.errors.cg = 'CoinGecko market data: ' + e.message; }
}
async function loadGlobal() {
  await Promise.all([
    getJSON(`${CG}/global`).then((r) => { S.global = r.data; S.errors.global = null; }).catch((e) => S.errors.global = 'CoinGecko global: ' + e.message),
    getJSON('https://api.alternative.me/fng/?limit=8').then((r) => { S.fng = r.data; S.errors.fng = null; }).catch((e) => S.errors.fng = 'Fear & Greed: ' + e.message),
  ]);
}
/* ---------- live ticks ---------- */
S.wsKey = {}; S.wsTry = {};
function syncWS() { // (re)connect one stream per exchange whenever the set of pairs changes
  for (const ex of ['binance', 'bybit', 'okx']) {
    const key = S.cfg.filter((t) => t._src && t._src.ex === ex).map((t) => t._src.pair).join(',');
    if (key === S.wsKey[ex] && S.ws[ex]) continue;
    S.wsKey[ex] = key; if (S.ws[ex]) { S.ws[ex].onclose = null; S.ws[ex].close(); S.ws[ex] = null; }
    if (key) connectWS(ex);
  }
}
function connectWS(ex) {
  const toks = S.cfg.filter((t) => t._src && t._src.ex === ex); if (!toks.length || ex === 'hyperliquid') return;
  let ws; const n = S.wsTry[ex] = (S.wsTry[ex] || 0) + 1;
  try {
    if (ex === 'binance') ws = new WebSocket((n % 2 ? 'wss://stream.binance.com:443' : 'wss://data-stream.binance.vision') + '/stream?streams=' + toks.map((t) => t._src.pair.toLowerCase() + '@miniTicker').join('/'));
    if (ex === 'bybit') ws = new WebSocket('wss://stream.bybit.com/v5/public/spot');
    if (ex === 'okx') ws = new WebSocket('wss://ws.okx.com/ws/v5/public');
  } catch (e) { return; }
  S.ws[ex] = ws; let ping;
  ws.onopen = () => { S.wsTry[ex] = n % 2 ? 0 : 1;
    if (ex === 'bybit') { ws.send(JSON.stringify({ op: 'subscribe', args: toks.map((t) => 'tickers.' + t._src.pair) })); ping = setInterval(() => ws.send('{"op":"ping"}'), 20000); }
    if (ex === 'okx') { ws.send(JSON.stringify({ op: 'subscribe', args: toks.map((t) => ({ channel: 'tickers', instId: t._src.pair })) })); ping = setInterval(() => ws.send('ping'), 25000); }
    renderStatus();
  };
  ws.onmessage = (ev) => {
    if (ev.data === 'pong') return; let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
    if (ex === 'binance' && m.data) tick(m.data.s, +m.data.c, (m.data.c / m.data.o - 1) * 100, ex, +m.data.q);
    if (ex === 'bybit' && m.data && m.data.symbol) tick(m.data.symbol, +m.data.lastPrice, +m.data.price24hPcnt * 100, ex, +m.data.turnover24h);
    if (ex === 'okx' && m.data) m.data.forEach((x) => tick(x.instId, +x.last, (x.last / x.open24h - 1) * 100, ex, +x.volCcy24h));
  };
  ws.onclose = () => { clearInterval(ping); if (S.ws[ex] !== ws) return; S.ws[ex] = null; renderStatus(); setTimeout(() => { if (!S.ws[ex]) connectWS(ex); }, Math.min(30000, 3000 * n)); };
  ws.onerror = () => ws.close();
}
function tick(pair, price, ch24, ex, qv) {
  const t = S.cfg.find((x) => x._src && x._src.ex === ex && x._src.pair === pair); if (!t || !price) return;
  const prev = t.price; t.price = price; t.ch24live = ch24; if (qv > 0) t.qv = qv; t.liveAt = Date.now(); S.lastOk = Date.now();
  if (ALERTS.length) alCheck(t, price); // v112 price alerts
  if (t.d1) { const l = t.d1[t.d1.length - 1]; if (!(l.t + 864e5 <= Date.now())) { l.c = price; l.h = Math.max(l.h, price); l.l = Math.min(l.l, price); } } // ticks never rewrite a closed daily candle (the verdict reads closed candles)
  document.querySelectorAll(`[data-px="${t.symbol}"]`).forEach((el) => {
    if (typeof moNum === 'function') moNum(el, px(price)); else el.textContent = px(price); // v106: digits roll to the new price when motion is on
    if (prev && price !== prev) { el.classList.remove('flash-up', 'flash-dn'); void el.offsetWidth; el.classList.add(price > prev ? 'flash-up' : 'flash-dn'); }
  });
  document.querySelectorAll(`[data-ch="${t.symbol}"]`).forEach((el) => { if (typeof moNum === 'function') moNum(el, pct(ch24)); else el.textContent = pct(ch24); el.className = el.className.replace(/\b(up|dn|mut)\b/g, '') + ' ' + cls(ch24); });
  onTick(t);
  if (S.sel === t.symbol && S.live && S.live.onTick) S.live.onTick(price);
  else if (S.sel === t.symbol && S.live && S.live.candle && t.d1) { const l = t.d1[t.d1.length - 1]; try { S.live.candle.update({ time: ts(l.t), open: l.o, high: l.h, low: l.l, close: l.c }); } catch (e) {} }
}

/* =====================================================================
   UI
   ===================================================================== */
const ICONS = {
  defimap: '<circle cx="5" cy="6" r="2.2" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="5" cy="18" r="2.2" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="19" cy="12" r="2.2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M7.2 6.5c5 .5 5.5 5 9.6 5.3M7.2 17.5c5-.5 5.5-5 9.6-5.3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  delta: '<path d="M12 4v16M5 8h14" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M5 8l-2.5 6a2.5 2.5 0 0 0 5 0L5 8zM19 8l-2.5 6a2.5 2.5 0 0 0 5 0L19 8z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M8.5 20h7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  bigpicture: '<path d="M3.5 18.5l5-6 4 3.5 7.5-9" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/><circle cx="20" cy="7" r="1.6" fill="currentColor"/><path d="M3.5 21h17" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" opacity=".5"/>',
  rotation: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 4v16M4 12h16" stroke="currentColor" stroke-width="1.2" opacity=".5"/><circle cx="15.5" cy="8.5" r="2" fill="currentColor"/>',
  smart: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="12" r="3.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  markets: '<path d="M4 19V5M4 19h16M8 15l3.5-4 3 2.5L20 7" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  watchlist: '<path d="M5 6h14M5 12h14M5 18h9" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M4 10h16M9 3v4M15 3v4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  journal: '<path d="M6 4h10a2 2 0 0 1 2 2v14H8a2 2 0 0 1-2-2V4z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M10 9h5M10 13h5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  learn: '<path d="M3 9l9-4 9 4-9 4-9-4z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M7 11v4.5c1.5 1.3 3.2 2 5 2s3.5-.7 5-2V11" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
  onchain: '<path d="M4 7h6v4H4zM14 13h6v4h-6zM10 9h2.5a1.5 1.5 0 0 1 1.5 1.5v4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/>',
  breadth: '<path d="M4 4h9v9H4zM15 4h5v5h-5zM15 11h5v9h-5zM4 15h9v5H4z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  status: '<path d="M3 12h4l2.5-6 5 12 2.5-6H21" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  settings: '<circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>',
};
const svg = (k, sz = 20) => `<svg viewBox="0 0 24 24" width="${sz}" height="${sz}" aria-hidden="true">${ICONS[k]}</svg>`;
const ROUTES = ['markets', 'portfolio', 'onchain', 'screener', 'smart', 'watchlist', 'calendar', 'journal', 'reports', 'record', 'bigpicture', 'breadth', 'rotation', 'defimap', 'delta', 'learn', 'status', 'settings'];
const SHOW_WALLETS = false; // feature flag: Wallets hidden from menus; #/portfolio route and wallets.js kept intact
const NAV = ['markets', ...(SHOW_WALLETS ? ['portfolio'] : []), 'onchain', 'screener', 'smart', 'calendar'];
const MORE = ['bigpicture', 'breadth', 'rotation', 'defimap', 'delta', 'journal', 'reports', 'record', 'learn', 'watchlist', 'status', 'settings'];
const J = (sym) => (S.judg && S.judg.tokens && S.judg.tokens[sym]) || {};
const ch24 = (t) => t.ch24live ?? (S.cg[t.coingecko] || {}).price_change_percentage_24h_in_currency;
const logo = (t, c = '') => { const src = t.logo || (S.cg[t.coingecko] || {}).image; const lt = `<span class="logo lt ${c}">${esc((t.symbol || '?').slice(0, 1))}</span>`;
  return src ? `<img class="logo ${c}" src="${esc(src)}" alt="" loading="lazy" onerror="this.outerHTML='${lt.replace(/'/g, '&#39;').replace(/"/g, '&quot;')}'">` : lt; };
const uiHelp = (text, label = XL('Explanation', 'คำอธิบาย')) => `<details class="ui-help"><summary aria-label="${esc(label)}">?</summary><div class="ui-help-body">${esc(text)}</div></details>`;
const vd = (b) => `<span class="vd ${b}">${esc(T(b))}</span>`;
const tokBySym = (s) => S.cfg.find((x) => x.symbol === s);

/* v62: the More items in three labelled groups (sidebar and the phone menu), in this order; anything not listed goes in the last group */
const MORE_GROUPS = [[['Research', 'วิเคราะห์'], ['bigpicture', 'screener', 'breadth', 'rotation', 'record', 'reports']], [['DeFi', 'DeFi'], ['defimap', 'delta']], [['Your tools', 'เครื่องมือของคุณ'], ['watchlist', 'journal']], [['App', 'แอป'], ['learn', 'status', 'settings']]];
function moreGroups() { const seen = new Set(), out = MORE_GROUPS.map(([[en, th], rs]) => { const a = rs.filter((r) => MORE.includes(r)); a.forEach((r) => seen.add(r)); return [XL(en, th), a]; });
  const rest = MORE.filter((r) => !seen.has(r)); if (rest.length) out[out.length - 1][1].unshift(...rest); return out.filter(([, a]) => a.length); }
function renderShell() {
  document.documentElement.lang = LANG;
  const href = (r) => r === 'onchain' ? '#/onchain/' + (S.sub || 'chains') : '#/' + r;
  const items = NAV.map((r) => `<a href="${href(r)}" data-route="${r}" ${S.route === r ? 'aria-current="page"' : ''}>${svg(r)}<span>${esc(T(r))}</span></a>`);
  $('#sideNav').innerHTML = NAV.map((r, i) => items[i] + (r === 'onchain' ? `<div class="subitems">${['chains', 'flows', 'health', 'bridges'].map((s) => `<a href="#/onchain/${s}" ${S.route === 'onchain' && S.sub === s ? 'aria-current="page"' : ''}>${esc(T(s))}</a>`).join('')}</div>` : '')).join('') + moreGroups().map(([g, rs]) => `<div class="nav-sep">${esc(g)}</div>` + rs.map((r) => `<a href="#/${r}" data-route="${r}" ${S.route === r ? 'aria-current="page"' : ''}>${svg(r)}<span>${esc(T(r))}</span></a>`).join('')).join('');
  $('#tabBar').innerHTML = items.join('') + `<button class="tb-more ${MORE.includes(S.route) ? 'on' : ''}" data-gear aria-haspopup="true" aria-expanded="false">${svg('more')}<span>${esc(T('more'))}</span></button>`;
  $('#pageTitle').textContent = T(S.route);
  $$('[data-srlbl]').forEach((x) => { x.textContent = XL('Search', 'ค้นหา'); const k = x.nextElementSibling; if (k && /Mac|iPhone|iPad/.test(navigator.platform || '')) k.textContent = '⌘K'; });
  $('#gearMenu').innerHTML = `${moreGroups().map(([g, rs]) => `<div class="gm-sep">${esc(g)}</div>` + rs.map((r) => `<a href="#/${r}" ${S.route === r ? 'aria-current="page"' : ''}>${svg(r, 18)}<span>${esc(T(r))}</span></a>`).join('')).join('')}<hr>
    <div class="gm-row"><span>${esc(T('theme'))}</span><div class="seg sm">${['auto', 'light', 'dark'].map((k) => `<button data-theme="${k}" aria-pressed="${store.get('cw-theme-v', 'auto') === k}">${esc(T(k))}</button>`).join('')}</div></div>`;
  $$('[data-langsw]').forEach((el) => el.innerHTML = `<button data-lang="en" aria-pressed="${LANG === 'en'}">EN</button><button data-lang="th" aria-pressed="${LANG === 'th'}">ไทย</button>`);
  $$('[data-i]').forEach((el) => el.textContent = T(el.dataset.i));
  $$('[data-langm] .lang-cur').forEach((el) => { el.textContent = LANG === 'th' ? 'TH' : 'EN'; }); $$('[data-langm]').forEach((b) => b.setAttribute('aria-label', LANG === 'th' ? 'ภาษา · Language: ไทย' : 'Language · ภาษา: English'));
  renderStatus();
}
function renderStatus() {
  const anyWS = Object.values(S.ws).some((w) => w && w.readyState === 1); const age = Date.now() - S.lastOk;
  let c = '', txt = T('connecting');
  if (!navigator.onLine) { c = 'off'; txt = T('offline'); } else if (!S.lastOk) { c = ''; } else if (age > 180e3) { c = 'stale'; txt = T('stale'); } else { c = 'live'; txt = anyWS ? T('live') : T('online'); }
  $$('.status').forEach((el) => { el.className = 'status ' + c; el.querySelector('span').textContent = txt; });
  $('#updS').textContent = S.lastOk ? T('updated') + ' ' + jst(new Date(S.lastOk)) : '';
}

/* ---------- data loading (UI side) ---------- */
async function loadJudgment() { try { S.judg = await getJSON('judgment.json?ts=' + Date.now()); S.errors.judg = null; } catch (e) { S.errors.judg = 'judgment.json: ' + e.message; } }
async function loadCalendar() {
  const [m, a] = await Promise.allSettled([getJSON('calendar.json?ts=' + Date.now()), getJSON('calendar_auto.json?ts=' + Date.now())]);
  if (m.status !== 'fulfilled' && a.status !== 'fulfilled') { S.errors.cal = 'calendar.json: ' + m.reason.message; return; }
  const man = m.status === 'fulfilled' ? m.value : { events: [] }, au = a.status === 'fulfilled' ? a.value : { events: [] };
  const kw = (e) => { const t = (e.title || '').toLowerCase(); const m = t.match(/\b(cpi|ppi|fomc|jobs|nfp|payrolls|gdp|pce)\b/); return e.type + '|' + (m ? (m[1] === 'nfp' || m[1] === 'payrolls' ? 'jobs' : m[1]) : (e.tokens || []).join(',') + '|' + (t.match(/[a-z0-9]+/) || [''])[0]); };
  const mk = new Set(man.events.map((e) => e.date + '|' + kw(e)));
  const ev = [...man.events.map((e) => ({ ...e, src: e.src || 'KMS' })), ...au.events.filter((e) => !mk.has(e.date + '|' + kw(e)) && !(e.type === 'unlock' && man.events.some((x) => x.type === 'unlock' && x.date === e.date && (x.tokens || []).some((t) => e.tokens.includes(t)))))];
  ev.forEach((e) => { e.tokens = e.tokens || []; });
  S.cal = calLocal({ updated: [man.updated, au.updated].filter(Boolean).sort().pop(), sources: au.sources || {}, events: ev }); S.errors.cal = null;
}
async function refreshAll(manual) {
  if (S.busy) return; S.busy = true; $$('[data-refresh]').forEach((b) => b.classList.add('spin'));
  await Promise.all([loadJudgment(), loadCalendar(), typeof loadNews === 'function' ? loadNews() : null, typeof prfLoad === 'function' ? prfLoad() : null, loadCG(), loadGlobal(), ...S.cfg.map(loadToken)]);
  syncWS(); S.busy = false; $$('[data-refresh]').forEach((b) => b.classList.remove('spin'));
  render(true); if (manual) toast(S.cfg.some((t) => t.err) ? T('refreshedErr') : T('refreshed'));
}
async function refreshCandles() { if (S.busy || document.hidden) return; await Promise.all(S.cfg.map(loadToken)); if (S.route === 'markets') render(true); else renderStatus(); }

/* ---------- router ---------- */
function route() {
  const m = location.hash.match(/^#\/(\w+)(?:\/(\w+))?/) || [];
  S.route = ROUTES.includes(m[1]) ? m[1] : 'markets'; if (S.route === 'onchain') S.sub = m[2] || S.sub || 'chains';
  deepLink(m); closeGear();
  const go = () => { render(); scrollTo(0, 0); if (S.jump) { S.jump = false; const d = $('#detail'); if (d) d.scrollIntoView({ block: 'start' }); } };
  if (typeof moNav === 'function') moNav(go); else go(); // v105: motion.js animates the page change (it simply calls go when motion is off)
}
// v59 deep links (used by the bell): #/markets/BTC opens that watchlist token's page, #/screener/momo opens that screener preset.
function deepLink(m) {
  if (S.route === 'markets' && m[2] && S.cfg) { const t = tokBySym(m[2].toUpperCase()); if (t) { S.sel = t.symbol; try { localStorage.setItem('cw-sel', t.symbol); } catch (e) {} S.jump = true; } }
  if (S.route === 'screener' && m[2] && typeof PRESETS !== 'undefined' && PRESETS[m[2]] && S.sc) { S.sc.preset = m[2]; scSave(); }
}
/* Lazy-loaded modules (Flows map, Wallets): fetched on first use only. */
const ASSETV = 115, LAZY = {};
const loadJS = (name) => LAZY[name] || (LAZY[name] = new Promise((ok, no) => { const s = document.createElement('script'); s.src = `min/${name}.js?v=${ASSETV}`; s.onload = ok; s.onerror = () => { delete LAZY[name]; no(new Error(name + '.js failed to load')); }; document.body.appendChild(s); }));
const pStatusL = () => loadJS('status').then(() => { if (S.route === 'status') pStatus(); }).catch((e) => { $('#main').innerHTML = `<p class="err">${esc(e.message)}</p>`; });
const pBreadthL = () => loadJS('health-core').then(() => loadJS('health')).then(() => { if (S.route === 'breadth') pBreadth(); }).catch((e) => { $('#main').innerHTML = `<p class="err">${esc(e.message)}</p>`; });
const pBigPictureL = (soft) => loadJS('bigpicture').then(() => { if (S.route === 'bigpicture') pBigPicture(soft); }).catch((e) => { $('#main').innerHTML = `<p class="err">${esc(e.message)}</p>`; }); // v83 Big Picture page
const pDefiMapL = (soft) => loadJS('defimap').then(() => loadJS('dmlego')).then(() => { if (S.route === 'defimap') pDefiMap(soft); }).catch((e) => { $('#main').innerHTML = `<p class="err">${esc(e.message)}</p>`; }); // v87 DeFi map
const pDeltaL = (soft) => loadJS('delta').then(() => { if (S.route === 'delta') pDelta(soft); }).catch((e) => { $('#main').innerHTML = `<p class="err">${esc(e.message)}</p>`; }); // v86 Delta-neutral
const pRotationL = (soft) => loadJS('rotation').then(() => { if (S.route === 'rotation') pRotation(soft); }).catch((e) => { $('#main').innerHTML = `<p class="err">${esc(e.message)}</p>`; }); // v78 Rotation page
const pLearnL = () => loadJS('learn').then(() => { if (S.route === 'learn') pLearn2(); }).catch((e) => { $('#main').innerHTML = `<p class="err">${esc(e.message)}</p>`; }); // v66 lessons live in learn.js
const pPortfolioL = (soft) => loadJS('wallets').then(() => { if (S.route === 'portfolio') pPortfolio(soft); }).catch((e) => { $('#main').innerHTML = `<p class="err">${esc(e.message)}</p>`; });
function render(soft) {
  renderShell();
  const y = scrollY;
  if (S.route !== 'markets') killCharts();
  const pg = { markets: () => pMarkets, portfolio: () => pPortfolioL, screener: () => pScreener, smart: () => pSmart, reports: () => pReports, record: () => pRecord, breadth: () => pBreadthL, status: () => pStatusL, rotation: () => pRotationL, bigpicture: () => pBigPictureL, delta: () => pDeltaL, defimap: () => pDefiMapL, watchlist: () => pWatchlist, calendar: () => pCalendar, journal: () => pJournal, learn: () => pLearnL, settings: () => pSettings, onchain: () => pOnchain }[S.route];
  let fn; try { fn = pg && pg(); } catch (e) { fn = null; } // a page script that failed to load must not crash the app
  if (typeof fn !== 'function') { $('#main').innerHTML = `<div class="page"><div class="empty empty-cat"><img class="cat-quiet" src="icons/favicon.png" alt="" width="40" height="40" decoding="async"><p class="err">${esc(XL('This page did not load.', 'หน้านี้โหลดไม่สำเร็จ'))}</p><button class="btn" type="button" onclick="location.reload()">${esc(T('retry'))}</button></div></div>`; return; }
  const kept = $('#main').firstElementChild; // v85: a page that keeps itself on a soft refresh (Big Picture) must not have its scroll reset, which cancelled a smooth scroll in progress
  try { const r = fn(soft); if (r && r.catch) r.catch((e) => console.warn('page', e)); } catch (e) { console.warn('page', e); }
  if (soft && !(kept && kept === $('#main').firstElementChild && ['bpPg', 'dmPg', 'dnPg'].includes(kept.id))) scrollTo(0, y); // v87: the DeFi pages keep themselves too
}
const pageHead = (title, right = '') => `<div class="page-h"><h1>${esc(title)}</h1>${right}</div>`;

/* ---------- MARKETS ---------- */
function pMarkets(soft) {
  const m = $('#main');
  const chg = () => { if (typeof prfChanged === 'function') prfChanged(); }; // Proof Layer "What changed" strip (proof.js)
  if (soft && $('#mk')) { renderMarketTop(); chg(); renderOverview(); renderDetail(true); return; }
  m.innerHTML = `<div class="page" id="mk">${pageHead(T('markets'), `<span class="sub" id="mkUpd"></span>`)}
    <div id="mtop"></div><div id="chg"></div><div class="sec" id="ovSec"></div><section class="detail" id="detail"></section><span id="srcErr" class="err"></span></div>`;
  renderMarketTop(); chg(); renderOverview(); renderDetail();
}
/* ---------- v84 "Today at a glance" (Markets) and the coin's Rotation / volatility line (coin detail) ----------
   Reads the files the Big Picture, Rotation and Screener pages already use (no new source): data/bigpicture.json, data/vol.json,
   data/rotation.json + data/rotation-live.json (the live head only when it sits on the same closed bars and is under 3 hours old,
   the same rule as the Rotation page). Loaded once after the page shows, again after 10 minutes. */
const TD = { at: 0, req: null, bp: null, vol: null, rot: null, live: null };
function tdLoad() { if (TD.req) return TD.req; if (TD.at && Date.now() - TD.at < 6e5) return Promise.resolve(); const t = Math.floor(Date.now() / 3e5), g = (u) => getJSON(u + '?t=' + t).catch(() => null);
  return (TD.req = Promise.all([g('data/bigpicture.json'), g('data/vol.json'), g('data/rotation.json'), g('data/rotation-live.json')]).then(([bp, vol, rot, live]) => { Object.assign(TD, { bp, vol, rot, live, at: Date.now() }); }).finally(() => { TD.req = null; })); }
const TDQ = { L: ['Leading', 'นำ', '#22c55e'], W: ['Weakening', 'แผ่ว', '#f59e0b'], G: ['Lagging', 'ตาม', '#f05252'], I: ['Improving', 'ฟื้น', '#7c9cff'] };
// Rotation vs BTC, daily: each coin's newest point (live when fresh) -> { s, r, m, q, up, chg, lv }
function tdRot() { const v = TD.rot && TD.rot.views && TD.rot.views['BTC.d']; if (!v) return null; const L = TD.live && TD.live.views && TD.live.views['BTC.d'];
  const ok = L && L.base === v.asof && L.t > v.asof && Date.now() - Date.parse(TD.live.updated) < 3 * 36e5;
  return { asof: v.asof, lv: ok ? Date.parse(TD.live.updated) : 0, coins: v.coins.map((c) => { const x = ok && L.coins[c.s]; const h = c.tail[c.tail.length - 1], r = x ? x[0] : h[0], m = x ? x[1] : h[1];
    return { s: c.s, r, m, q: r >= 100 && m >= 100 ? 'L' : r >= 100 ? 'W' : m < 100 ? 'G' : 'I', up: x ? !!x[4] : c.up, chg: x ? x[2] : c.chg, sc: r - 100 + m - 100, lv: !!x }; }).sort((a, b) => b.sc - a.sc) }; }
const tdImg = (s) => { const m = TD.rot && TD.rot.coins && TD.rot.coins[s]; return m && m.img ? `<img class="td-lg" src="${esc(m.img)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">` : `<span class="td-lg lt">${esc(s.slice(0, 1))}</span>`; };
const tdP = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}%`;
function renderToday() { const el = $('#today'); if (!el) return;
  if (!TD.at) { el.innerHTML = `<div class="td"><div class="sk" style="height:56px"></div></div>`; tdLoad().then(() => { if (S.route === 'markets') { renderToday(); tdLinks(); } }); return; }
  if (Date.now() - TD.at > 6e5) tdLoad().then(() => { if (S.route === 'markets') { renderToday(); tdLinks(); } });
  const items = [];
  const bp = TD.bp; if (bp && bp.lights) { const nm = { liq: XL('Liquidity', 'สภาพคล่อง'), macro: XL('Dollar & rates', 'ดอลลาร์'), stable: XL('Stablecoins', 'สเตเบิล'), cycle: XL('BTC value', 'มูลค่า BTC'), inst: XL('Institutions', 'สถาบัน') }, st = { g: XL('supportive', 'หนุน'), y: XL('neutral', 'กลางๆ'), r: XL('headwind', 'กดดัน') };
    const cnt = { g: 0, y: 0, r: 0 }; bp.lights.forEach((l) => { if (l.c) cnt[l.c]++; });
    items.push(`<a class="td-i" href="#/bigpicture" data-tdgo="bp"><span class="td-l">${esc(XL('Big Picture', 'ภาพใหญ่'))} <span class="td-c">${['g', 'y', 'r'].filter((c) => cnt[c]).map((c) => `${cnt[c]} ${esc(st[c])}`).join(' · ')}</span></span>
      <span class="td-dots">${bp.lights.map((l) => `<span class="td-d ${l.c || 'na'}" title="${esc(nm[l.k] + ': ' + (l.c ? st[l.c] : XL('no data', 'ไม่มีข้อมูล')))}"><i></i>${esc(nm[l.k])}</span>`).join('')}</span></a>`); }
  const vb = TD.vol && TD.vol.coins && TD.vol.coins.BTC; if (vb) { const sq = Object.values(TD.vol.coins).filter((x) => x.sqz).length, lvl = vb.rvp == null ? '' : vb.rvp >= 80 ? XL('high', 'สูง') : vb.rvp <= 20 ? XL('low', 'ต่ำ') : XL('normal', 'ปกติ');
    const wk = vb.rv7 < vb.rv30 * 0.6 ? XL('last 7 days much calmer', '7 วันล่าสุดเงียบลงมาก') : vb.rv7 > vb.rv30 * 1.4 ? XL('last 7 days much wilder', '7 วันล่าสุดแกว่งแรงขึ้น') : '';
    items.push(`<a class="td-i" href="#/screener" data-tdgo="vol"><span class="td-l">${esc(XL('BTC volatility', 'ความผันผวน BTC'))}</span><span class="td-v num">${vb.rv30.toFixed(0)}% <small>${esc(XL('a year', 'ต่อปี'))}${vb.rvp != null ? ` · ${esc(XL(`rank ${vb.rvp}/100, ${lvl}`, `อันดับ ${vb.rvp}/100 ${lvl}`))}` : ''}</small></span>
      <span class="td-s">${esc([wk, sq ? XL(`${sq} coin${sq > 1 ? 's' : ''} in a squeeze`, `บีบตัว ${sq} เหรียญ`) : XL('no coin in a squeeze', 'ไม่มีเหรียญบีบตัว')].filter(Boolean).join(' · '))}</span></a>`); }
  const R0 = tdRot(); if (R0) { const top = R0.coins.filter((c) => c.q === 'L' && c.up).slice(0, 3), alt = top.length ? null : R0.coins.filter((c) => c.q === 'L').slice(0, 3), show = top.length ? top : alt;
    items.push(`<a class="td-i" href="#/rotation" data-tdgo="rot"><span class="td-l">${esc(top.length ? XL('Rotation · leading, rising in USD', 'Rotation · นำและราคาขึ้น') : XL('Rotation · leading (USD still falling)', 'Rotation · นำ (ราคายังลง)'))}</span>
      <span class="td-coins">${show.length ? show.map((c) => `<span class="td-coin">${tdImg(c.s)}<b>${esc(c.s)}</b><small class="${c.chg >= 0 ? 'up' : 'dn'}">${esc(tdP(c.chg))}</small></span>`).join('') : `<span class="mut">${esc(XL('none right now', 'ตอนนี้ไม่มี'))}</span>`}</span>
      <span class="td-s">${esc(R0.lv ? XL(`vs BTC, 7 days · incl. today to ${lTime(R0.lv)}`, `เทียบ BTC 7 วัน · รวมวันนี้ถึง ${lTime(R0.lv)}`) : XL('vs BTC, 7 days · closed bars', 'เทียบ BTC 7 วัน · แท่งที่ปิดแล้ว'))}</span></a>`); }
  el.innerHTML = items.length ? `<section class="td" aria-label="${esc(XL('Today at a glance', 'ภาพรวมวันนี้'))}"><div class="td-h">${esc(XL('Today at a glance', 'ภาพรวมวันนี้'))}</div><div class="td-g">${items.join('')}</div></section>` : '';
}
// the coin's line under its name: Rotation quadrant vs BTC (live when fresh) and its 30-day volatility rank; each opens its page
function tdLinksHTML(sym) {
  const R0 = tdRot(), c = R0 && R0.coins.find((x) => x.s === sym), v = TD.vol && TD.vol.coins && TD.vol.coins[sym], out = [];
  if (c) out.push(`<a class="dl" href="#/rotation" data-roto="${esc(sym)}"><span class="dl-k">Rotation</span><span class="dl-q" style="--q:${TDQ[c.q][2]}">${esc(c.q === 'L' && !c.up ? XL('Leading, falling less', 'นำ (ลงน้อยกว่า)') : XL(TDQ[c.q][0], TDQ[c.q][1]))}</span><span class="dl-x">${esc(XL(`vs BTC 7d ${tdP(c.chg)}`, `เทียบ BTC 7 วัน ${tdP(c.chg)}`))}${c.lv ? ` · ${esc(XL('live', 'สด'))}` : ''}</span><span class="dl-a" aria-hidden="true">›</span></a>`);
  else if (sym === 'BTC') out.push(`<a class="dl" href="#/bigpicture"><span class="dl-k">${esc(XL('Big Picture', 'ภาพใหญ่'))}</span><span class="dl-x">${esc(XL('the backdrop for BTC', 'ภาพรวมของ BTC'))}</span><span class="dl-a" aria-hidden="true">›</span></a>`);
  if (v) { const lvl = v.rvp == null ? '' : v.rvp >= 80 ? XL('high for it', 'สูงสำหรับตัวมัน') : v.rvp <= 20 ? XL('low for it', 'ต่ำสำหรับตัวมัน') : XL('normal for it', 'ปกติสำหรับตัวมัน');
    const rk = v.rvp != null ? ` · ${esc(XL(`rank ${v.rvp}/100 (${lvl})`, `อันดับ ${v.rvp}/100 (${lvl})`))}` : v.rvx != null ? ` · ${esc(XL(`rank ${v.rvx}/100 among all coins`, `อันดับ ${v.rvx}/100 เทียบทุกเหรียญ`))}` : ''; // v85: a coin under a year old is ranked against the others
    out.push(`<a class="dl" href="#/screener" data-volto="${v.sqz ? 'sqz' : 'all'}"><span class="dl-k">${esc(XL('Volatility', 'ความผันผวน'))}</span><span class="dl-x num">${v.rv30.toFixed(0)}%${rk}</span>${v.sqz ? `<span class="dl-sq">${esc(XL(`squeeze ${v.sqd}d`, `บีบตัว ${v.sqd} วัน`))}</span>` : ''}<span class="dl-a" aria-hidden="true">›</span></a>`); }
  return out.join('');
}
function tdLinks() { const el = $('#dLinks'); if (!el) return; if (!TD.at) { tdLoad().then(() => { if (S.route === 'markets') tdLinks(); }); return; } el.innerHTML = tdLinksHTML(el.dataset.sym); }
function briefNow() {
  const g = S.global, f = S.fng, b = S.cfg.find((t) => t.symbol === 'BTC'); const parts = [];
  if (f) parts.push(`F&G ${f[0].value}`);
  if (g) parts.push(`${XL('market cap', 'มาร์เก็ตแคป')} ${big(g.total_market_cap.usd)} (${pct(g.market_cap_change_percentage_24h_usd, 1)})`);
  if (b && b.price) parts.push(`BTC ${px(b.price)} (${pct(ch24(b), 1)})`);
  return parts.length ? esc(XL('Live now: ', 'ตอนนี้: ') + parts.join(' · ')) : '';
}
function renderMarketTop() {
  const g = S.global, f = S.fng;
  const st = (l, v, d, ex = '') => `<div class="mstat"><div class="eyebrow">${l}</div><div class="v num">${v}</div><div class="d">${d}</div>${ex}</div>`;
  const sk = '<div class="mstat"><div class="sk" style="height:10px;width:50%"></div><div class="sk" style="height:18px;width:70%;margin-top:8px"></div></div>';
  let h = '';
  h += g ? st(esc(T('totalCap')), big(g.total_market_cap.usd), `<span class="${cls(g.market_cap_change_percentage_24h_usd)}">${pct(g.market_cap_change_percentage_24h_usd)}</span> ${esc(T('d24'))}`) : sk;
  h += g ? st(esc(T('btcDom')), g.market_cap_percentage.btc.toFixed(1) + '%', 'BTC') : sk;
  if (f) { const v = +f[0].value; const lbl = LANG === 'th' ? ({ 'Extreme Fear': 'กลัวสุด ๆ', Fear: 'กลัว', Neutral: 'กลาง ๆ', Greed: 'โลภ', 'Extreme Greed': 'โลภสุด ๆ' }[f[0].value_classification] || f[0].value_classification) : f[0].value_classification;
    h += st(esc(T('fng')), `${v} <span style="font-size:13px;font-weight:500;color:var(--tx2)">${esc(lbl)}</span>`, `${esc(T('yesterday'))} ${f[1]?.value ?? '–'} · ${esc(T('weekAgo'))} ${f[7]?.value ?? '–'}`, `<div class="fngbar"><b style="left:${v}%"></b></div>`); }
  else if (S.errors.fng) h += st(esc(T('fng')), `<span style="font-size:15px;font-weight:500;color:var(--tx2)">${esc(T('unavail'))}</span>`, `<button class="btn ghost" data-fngretry style="padding:2px 8px;font-size:12px">${esc(T('retry'))}</button>`);
  else h += sk;
  const j = S.judg;
  const brief = j ? `<div class="brief"><span class="bar"></span><div><div class="eyebrow">${esc(T('brief'))} · ${esc(XL('written ', 'เขียนเมื่อ ') + fmtUpdated(j.updated))} ${fresh(j.updated, 24)}</div>${briefHTML(L(j, 'market_note'))}</div></div>` : (S.errors.judg ? `<p class="err" style="margin-top:16px">${esc(T('analysisFail'))}</p>` : '');
  $('#mtop').innerHTML = `<div class="mstats">${h}</div><div id="today"></div>${brief}`; renderToday(); // v84: the glance strip right under the three numbers, above the brief
  const u = $('#mkUpd'); if (u) u.textContent = S.lastOk ? T('updated') + ' ' + jst(new Date(S.lastOk)) : '';
  const errs = Object.values(S.errors).filter(Boolean); const se = $('#srcErr'); if (se) se.textContent = errs.join(' · ');
}
const XL = (en, th) => (LANG === 'th' ? th : en);
/* Shared freshness badge: amber + "stale" when older than 2x the expected refresh interval (hrs). */
/* v59: the daily brief as one bullet per topic. Lines come from judgment.json market_note (one topic per line, see update_judgment.md).
   A note with no line breaks (older English notes) is split at sentence ends; abbreviations such as "U.S." or "Nov." never split.
   The trailing "Not financial advice" sentence becomes a footer, never a bullet; one unsplittable sentence stays a paragraph. */
const BRIEF_NFA = /\s*(?:Not financial advice\.?|ไม่ใช่คำแนะนำการลงทุน)\s*$/i;
const BRIEF_ABBR = /^(?:(?:[A-Z]\.)+|.*\b(?:vs|etc|e\.g|i\.e|Inc|Corp|Ltd|Co|Mr|Ms|Dr|St|No|approx|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)\.)$/;
function briefItems(note) {
  const s = String(note || '').replace(BRIEF_NFA, '').trim(); if (!s) return [];
  const lines = s.split(/\n+/).map((x) => x.replace(BRIEF_NFA, '').trim()).filter(Boolean);
  if (lines.length > 1) return lines;
  return s.replace(/(\S+)([.!?])\s+(?=[A-Z~$("“])/g, (m, w, p) => (BRIEF_ABBR.test(w + p) ? m : w + p + '\n')).split('\n').map((x) => x.trim()).filter(Boolean);
}
const briefHTML = (note) => { const it = briefItems(note); const nfa = `<p class="brief-nfa">${esc(XL('Not financial advice.', 'ไม่ใช่คำแนะนำการลงทุน'))}</p>`;
  if (!it.length) return nfa; return (it.length === 1 ? `<p>${esc(it[0])}</p>` : `<ul class="brief-list">${it.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`) + nfa; };
const fresh = (iso, hrs, label = '') => { if (!iso) return ''; const d = new Date(iso); if (isNaN(d)) return '';
  const age = (Date.now() - d) / 36e5, st = age > 2 * hrs, ev = hrs >= 24 ? XL(`every ${Math.round(hrs / 24)}d`, `ทุก ${Math.round(hrs / 24)} วัน`).replace(/every 1d|ทุก 1 วัน/, XL('daily', 'รายวัน')) : hrs < 1 ? XL(`every ${Math.round(hrs * 60)} min`, `ทุก ${Math.round(hrs * 60)} นาที`) : XL(`every ${hrs}h`, `ทุก ${hrs} ชม.`);
  const ago = age < 1 ? XL(`${Math.max(1, Math.round(age * 60))}m ago`, `${Math.max(1, Math.round(age * 60))} นาทีที่แล้ว`) : age < 36 ? XL(`${Math.round(age)}h ago`, `${Math.round(age)} ชม.ที่แล้ว`) : XL(`${Math.round(age / 24)}d ago`, `${Math.round(age / 24)} วันที่แล้ว`);
  return `<span class="fresh${st ? ' stale' : ''}" title="${esc(XL('Updated ', 'อัปเดต ') + jst(d) + ' · ' + XL('refreshes ', 'อัปเดต ') + ev + (st ? XL(' · late: older than 2× the usual interval', ' · ล่าช้า: เก่ากว่า 2 เท่าของรอบปกติ') : ''))}"><i aria-hidden="true"></i>${label ? esc(label) + ' · ' : ''}${esc(ago)}${st ? ' · ' + esc(XL('stale', 'ข้อมูลเก่า')) : ''}</span>`; };
/* Column-header tooltips: units, timeframe and source for every data table. */
const TIPS = () => ({
  ov: [XL('Your watchlist tokens', 'เหรียญที่ติดตาม'), XL('Last trade, exchange spot USDT pair (Binance, else Bybit/OKX/Hyperliquid), live', 'ราคาซื้อขายล่าสุด คู่ USDT บนกระดาน (Binance หรือ Bybit/OKX/Hyperliquid) แบบสด'), XL('Rolling 24h % change, exchange ticker', '% เปลี่ยนแปลง 24 ชม. ล่าสุด จากกระดาน'), XL('Technical rules from chart data, not the daily research or a win probability. Tap ? for the reason.', 'กฎเทคนิคจากข้อมูลกราฟ ไม่ใช่บทวิเคราะห์รายวันหรือโอกาสชนะ แตะ ? เพื่อดูเหตุผล'), XL('Daily closes, last 30 days (exchange candles)', 'ราคาปิดรายวัน 30 วันล่าสุด'), XL('7-day % change, CoinGecko', '% เปลี่ยนแปลง 7 วัน จาก CoinGecko'), XL('30-day % change, CoinGecko', '% เปลี่ยนแปลง 30 วัน จาก CoinGecko'), XL('RSI(14) on daily closes. Below 30 = oversold, above 70 = overbought', 'RSI(14) จากราคาปิดรายวัน ต่ำกว่า 30 = ขายมากเกิน สูงกว่า 70 = ซื้อมากเกิน'), XL('Price vs 50/200-day moving averages', 'ราคาเทียบเส้นค่าเฉลี่ย 50/200 วัน'), XL('Formula zone from nearest daily supports. Not advice', 'โซนจากสูตร อิงแนวรับรายวันที่ใกล้ที่สุด ไม่ใช่คำแนะนำ'), XL('Market cap, USD, CoinGecko', 'มาร์เก็ตแคป USD จาก CoinGecko')],
  sc: { rank: XL('Market-cap rank, CoinGecko', 'อันดับมาร์เก็ตแคป CoinGecko'), p: XL('USD. CoinGecko at build time; watchlist rows use the live exchange price', 'USD จาก CoinGecko ตอนสร้างข้อมูล แถวที่ติดตามใช้ราคาสด'), c24: XL('Rolling 24h % change, CoinGecko', '% 24 ชม. จาก CoinGecko'), c7: XL('7-day % change, CoinGecko', '% 7 วัน จาก CoinGecko'), rsi: XL('RSI(14), daily candles (Binance spot, else Bybit)', 'RSI(14) แท่งรายวัน (Binance หรือ Bybit)'), dsup: XL('% price is above the nearest daily swing-low support (last 120 days)', '% ที่ราคาอยู่เหนือแนวรับ swing-low รายวันที่ใกล้ที่สุด (120 วัน)'), d50: XL('% from the 50-day simple moving average', '% ห่างจากเส้นค่าเฉลี่ย 50 วัน'), vs: XL('Rolling 24h volume ÷ average daily volume of the last 20 completed days (exchange USDT pair). 2× or more = spike', 'วอลุ่ม 24 ชม. ล่าสุด ÷ วอลุ่มเฉลี่ยรายวัน 20 วันที่ปิดแล้ว (คู่ USDT) 2 เท่าขึ้นไป = พุ่ง'), f: XL('Perp funding rate, % per 8h (Binance USDT-M, else Bybit, else Hyperliquid ×8). Positive = longs pay shorts', 'Funding ของ perp % ต่อ 8 ชม. (Binance USDT-M หรือ Bybit หรือ Hyperliquid ×8) บวก = ฝั่ง long จ่าย'), mc: XL('Market cap, USD, CoinGecko', 'มาร์เก็ตแคป USD จาก CoinGecko') },
  oc: { name: XL('Chain', 'เชน'), tvl: XL('Total value locked, USD, DefiLlama daily snapshot', 'มูลค่าที่ล็อก (TVL) USD จาก DefiLlama รายวัน'), d1: XL('TVL % change, 1 day', '% เปลี่ยนแปลง TVL 1 วัน'), d7: XL('TVL % change, 7 days', '% เปลี่ยนแปลง TVL 7 วัน'), d30: XL('TVL % change, 30 days', '% เปลี่ยนแปลง TVL 30 วัน'), st: XL('Stablecoin supply on the chain, USD, DefiLlama', 'อุปทานสเตเบิลบนเชน USD จาก DefiLlama'), st7: XL('Stablecoin supply % change, 7 days', '% เปลี่ยนแปลงสเตเบิล 7 วัน'), br1: XL('Bridged in minus out, past 24h, USD. Source: L2BEAT interop', 'ไหลเข้าลบไหลออก 24 ชม. USD ที่มา: L2BEAT'), br7: XL('Bridged in minus out, past 7 days, USD. Our Wormhole + LayerZero + Across tracker', 'ไหลเข้าลบไหลออก 7 วัน USD จากตัวติดตาม Wormhole + LayerZero + Across ของเรา'), fees: XL('Fees paid by users, past 24h, USD, DefiLlama', 'ค่าธรรมเนียมที่ผู้ใช้จ่าย 24 ชม. USD จาก DefiLlama'), rev: XL('Revenue kept by the chain/protocols, past 24h, USD, DefiLlama', 'รายได้ที่เชน/โปรโตคอลเก็บไว้ 24 ชม. USD จาก DefiLlama'), dex: XL('DEX trading volume, past 24h, USD, DefiLlama', 'วอลุ่ม DEX 24 ชม. USD จาก DefiLlama'), dex7: XL('DEX volume, last 7 days vs the 7 days before, %', 'วอลุ่ม DEX 7 วันล่าสุดเทียบ 7 วันก่อนหน้า %') },
  rp: [XL('Watchlist token', 'เหรียญที่ติดตาม'), XL('Close of the last day of the week, USD (UTC daily candle)', 'ราคาปิดวันสุดท้ายของสัปดาห์ USD (แท่งรายวัน UTC)'), XL('Change over the week, Monday to Sunday UTC, close to close', '% เปลี่ยนแปลงตลอดสัปดาห์ จันทร์–อาทิตย์ UTC'), XL('Lowest low to highest high of the week', 'ต่ำสุดถึงสูงสุดของสัปดาห์')],
  ix: [XL('Chain', 'เชน'), XL('USD bridged into the chain, past 24h, L2BEAT', 'USD ที่บริดจ์เข้า 24 ชม. จาก L2BEAT'), XL('USD bridged out of the chain, past 24h, L2BEAT', 'USD ที่บริดจ์ออก 24 ชม. จาก L2BEAT'), XL('Inflow minus outflow, USD', 'ไหลเข้าลบไหลออก USD'), XL('Number of transfers, past 24h', 'จำนวนรายการ 24 ชม.'), XL('Average transfer time', 'เวลาโอนเฉลี่ย'), XL('Token with the most volume', 'เหรียญที่มีวอลุ่มสูงสุด'), XL('Bridge protocol with the most volume', 'บริดจ์ที่มีวอลุ่มสูงสุด')],
});
function applyTips(root = document) {
  const t = TIPS(); const set = (th, tip) => { if (!th || !tip || th.dataset.tipd === LANG) return; th.title = tip; th.dataset.tipd = LANG; th.classList.add('tipd'); };
  root.querySelectorAll('#ovSec thead th').forEach((th, i) => set(th, t.ov[i]));
  root.querySelectorAll('table.sc th[data-scsort]').forEach((th) => set(th, t.sc[th.dataset.scsort]));
  root.querySelectorAll('th[data-ocsort]').forEach((th) => set(th, t.oc[th.dataset.ocsort]));
  root.querySelectorAll('table.rpt thead th').forEach((th, i) => set(th, t.rp[i]));
  root.querySelectorAll('#ixTbl thead th').forEach((th, i) => set(th, t.ix[i]));
}
const fmtUpdated = (iso) => { if (!iso) return ''; const d = new Date(iso); return isNaN(d) ? iso : jst(d); };
function spark(t) {
  if (!t.d1) return ''; const c = t.d1.slice(-30).map((x) => x.c); const mn = Math.min(...c), mx = Math.max(...c);
  const pts = c.map((v, i) => `${(i / (c.length - 1) * 100).toFixed(1)},${(23 - (v - mn) / (mx - mn || 1) * 21).toFixed(1)}`).join(' ');
  return `<svg class="spark" viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true"><polyline fill="none" stroke="${c[c.length - 1] >= c[0] ? 'var(--up)' : 'var(--dn)'}" stroke-width="1.4" vector-effect="non-scaling-stroke" points="${pts}"/></svg>`;
}
function renderOverview() {
  const rows = S.cfg.map((t) => {
    const cg = S.cg[t.coingecko] || {}, I = t.I, sel = S.sel === t.symbol ? 'sel' : '';
    const tok = `<div class="tok">${logo(t)}<div><b>${esc(t.symbol)}</b><small>${esc(t.name)}</small></div></div>`;
    if (!I) return `<tr class="${sel}" data-sel="${t.symbol}"><td>${tok}</td><td colspan="10" class="l">${t.err ? `<span class="err">${esc(T('feedFail'))}</span> <button class="link" data-retry="${t.symbol}">${esc(T('retry'))}</button>` : '<div class="sk" style="height:12px;width:200px"></div>'}</td></tr>`;
    return `<tr class="${sel}" data-sel="${t.symbol}"><td>${tok}</td>
      <td class="num px" data-px="${t.symbol}">${px(t.price)}</td><td class="num ${cls(ch24(t))}" data-ch="${t.symbol}">${pct(ch24(t))}</td>
      <td class="l">${vd(I.plan.bias)} ${uiHelp(biasWhyL(t), XL('Why this technical verdict?', 'ทำไมได้มุมมองนี้'))}</td><td>${spark(t)}</td>
      <td class="num ${cls(cg.price_change_percentage_7d_in_currency)}">${pct(cg.price_change_percentage_7d_in_currency)}</td>
      <td class="num ${cls(cg.price_change_percentage_30d_in_currency)}">${pct(cg.price_change_percentage_30d_in_currency)}</td>
      <td class="num">${I.rsi?.toFixed(0) ?? '–'}</td><td class="l">${esc(T(I.trend))}</td>
      <td class="num">${I.plan.ready ? px(I.plan.entry[0]) + ' – ' + px(I.plan.entry[1]) : '–'}</td><td class="num">${big(cg.market_cap)}</td></tr>`;
  }).join('');
  const prev = $('#ovSec .tbl-wrap'); const sx = prev ? prev.scrollLeft : 0;
  $('#ovSec').innerHTML = `<div class="tbl-wrap"><table class="ov"><thead><tr><th>${esc(T('token'))}</th><th>${esc(T('price'))}</th><th>${esc(T('d24'))}</th><th class="l">${esc(T('setup'))}</th><th>${esc(XL('30d chart', 'กราฟ 30 วัน'))}</th><th>${esc(T('d7'))}</th><th>${esc(XL('30d %', '30 วัน %'))}</th><th>${esc(T('rsi'))}</th><th class="l">${esc(T('trend'))}</th><th>${esc(T('entryZone'))}</th><th>${esc(T('mcap'))}</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  const w = $('#ovSec .tbl-wrap'); w.scrollLeft = sx; const f = () => w.classList.toggle('scrolled', w.scrollLeft > 2); w.addEventListener('scroll', f, { passive: true }); f();
}
const TABS = ['chart', 'pat', 'plan', 'lev', 'flow', 'pos', 'opt'];
/* v111 Options tab (options.js, Deribit): only for coins Deribit lists options on */
const OPT_COINS = { BTC: 1, ETH: 1, SOL: 1, XRP: 1, HYPE: 1, AVAX: 1, TRX: 1 };
const tabsFor = (sym) => TABS.filter((x) => x !== 'opt' || OPT_COINS[sym]);
/* v62/v63: RSI, MACD, Volume, Bollinger, Stochastic and Fibonacci live on the Price tab (price.js). The old tab ids open it. */
const OLD_TABS = { mom: 'chart', vol: 'chart', bb: 'chart' };
function renderDetail(soft) {
  if (OLD_TABS[S.tab]) S.tab = OLD_TABS[S.tab];
  const t = tokBySym(S.sel), el = $('#detail'); if (!t || !el) return;
  if (S.tab === 'opt' && !OPT_COINS[t.symbol]) S.tab = 'chart';
  const chips = `<div class="chips" role="tablist">${S.cfg.map((x) => `<button class="chip" role="tab" data-sel="${x.symbol}" data-chip aria-pressed="${x.symbol === S.sel}">${logo(x, 'sm')}${esc(x.symbol)}</button>`).join('')}</div>`;
  if (!t.I) { killCharts(); el.innerHTML = chips + (t.err ? `<p class="err">${esc(T('feedFail'))}: ${esc(t.err)} <button data-retry="${t.symbol}">${esc(T('retry'))}</button></p>` : `<div class="sk" style="height:40px;width:50%"></div><div class="sk" style="height:320px;margin-top:16px"></div>`); return; }
  if (soft && el.dataset.sym === t.symbol && $('#tabBody')) { // light refresh: keep charts, update numbers
    $('#planBox').innerHTML = planHTML(t); $('#kv').innerHTML = kvHTML(t); $('#indBox').innerHTML = indHTML(t); return;
  }
  el.dataset.sym = t.symbol;
  const j = J(t.symbol), I = t.I, P = I.plan;
  el.innerHTML = chips + `<div class="dh">${logo(t, 'lg')}<div><div class="nm">${esc(t.name)} · ${esc(t.symbol)}</div>
      <div><span class="big num" data-px="${t.symbol}">${px(t.price)}</span><span class="chg num ${cls(ch24(t))}" data-ch="${t.symbol}">${pct(ch24(t))}</span></div></div>
      <div class="dh-act"><button type="button" class="dh-btn" data-alert="${esc(t.symbol)}" aria-label="${esc(XL('Price alert', 'แจ้งเตือนราคา'))}" title="${esc(XL('Price alert', 'แจ้งเตือนราคา'))}"><svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/></svg><span class="lb">${esc(XL('Alert', 'เตือนราคา'))}</span><i class="n"></i></button>
        <button type="button" class="dh-btn" data-share="${esc(t.symbol)}" aria-label="${esc(XL('Share as image', 'แชร์เป็นรูป'))}" title="${esc(XL('Share as image', 'แชร์เป็นรูป'))}"><svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M12 4v11M7.5 8.5L12 4l4.5 4.5M5 13v5.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V13" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="lb">${esc(XL('Share', 'แชร์'))}</span></button></div></div>
    ${L(j, 'what') ? `<p class="what">${esc(L(j, 'what'))}</p>` : ''}
    <div class="meta dmeta"><span>${esc(T('trend'))} <b>${esc(T(I.trend))}</b></span><span>${esc(T('setup'))} ${vd(P.bias)}</span>${j.risk ? `<span>${esc(T('risk'))} <b>${esc(T(j.risk))}</b></span>` : ''}${j.sentiment ? `<span>X <b>${esc(T(j.sentiment))}</b></span>` : ''}</div>
    <div class="dlinks" id="dLinks" data-sym="${esc(t.symbol)}">${TD.at ? tdLinksHTML(t.symbol) : ''}</div>
    <div class="dgrid"><div style="min-width:0"><div class="tabs" role="tablist">${tabsFor(t.symbol).map((x) => `<button class="tab" role="tab" aria-selected="${S.tab === x}" data-tab="${x}">${esc(T('tabs')[x])}</button>`).join('')}</div><div id="tabBody"></div></div>
      <div class="plan" id="planBox">${planHTML(t)}</div></div>
    <div class="sec"><div class="sec-h"><h2>${esc(T('stats'))}</h2></div><div class="kv" id="kv">${kvHTML(t)}</div></div>
    ${typeof puHTML === 'function' ? `<div class="sec" id="pulseBox">${puHTML(t)}</div>` : ''}
    <div class="sec"><div class="sec-h"><h2>${esc(T('indicators'))}</h2><span class="sub" data-indasof>${esc(T('asOfClose'))} · ${esc(EXNAME[(t._hsrc || t._src).ex])}</span></div><div class="ind" id="indBox">${indHTML(t)}</div></div>
    ${analysisHTML(t)}`;
  renderTab(t); if (!TD.at) tdLinks(); alMark();
}
function biasWhyL(t) {
  const I = t.I, P = I.plan, p = t.price, q = P.close ?? p, th = LANG === 'th', r = [];
  if (!P.ready) return th ? 'ข้อมูลไม่พอ ต้องมีแท่งรายวันอย่างน้อย 200 แท่งและข้อมูลความผันผวนครบ จึงจะประเมินด้วยกฎนี้ได้' : biasWhy(t);
  const mir = P.bias === 'Avoid' && typeof SUC !== 'undefined' && SUC.mirror(P); // audit M1: the long plan's TP1 is hidden when the levels are mirrored
  if (th) {
    r.push(q > I.ma200 ? 'อยู่เหนือเส้น 200 วัน (ภาพใหญ่ยังขาขึ้น)' : 'ยังไม่อยู่เหนือเส้น 200 วัน');
    r.push(q > I.ma50 ? 'เหนือเส้น 50 วัน' : 'ยังไม่อยู่เหนือเส้น 50 วัน'); r.push(I.hist > 0 ? 'MACD เป็นบวก' : 'MACD ยังไม่เป็นบวก');
    if (!mir) r.push(`TP1 ได้ ${P.tps[0].rr.toFixed(2)} เท่าของความเสี่ยง`);
    const lead = P.bias === 'Long' ? 'สัญญาณเข้าทาง: ' : P.bias === 'Avoid' ? 'เทรนด์ยังเป็นขาลง: ' : 'สัญญาณยังปนกัน: ';
    return lead + r.join(' · ') + (mir ? ' ระดับราคาด้านล่างกลับด้านจากแผนรายวัน' : P.inZone ? ' ตอนนี้ราคาอยู่ในโซนเข้าซื้อพอดี' : p > P.entry[1] ? ' ราคายังอยู่เหนือโซนเข้าซื้อ' : ' ราคาอยู่ต่ำกว่าโซนเข้าซื้อ');
  }
  r.push(q > I.ma200 ? 'above its 200-day average (long-term trend up)' : 'not above its 200-day average');
  r.push(q > I.ma50 ? 'above the 50-day' : 'not above the 50-day'); r.push(I.hist > 0 ? 'MACD positive' : 'MACD not positive');
  if (!mir) r.push(`TP1 pays ${P.tps[0].rr.toFixed(2)}× the risk`);
  const lead = P.bias === 'Long' ? 'Conditions line up: ' : P.bias === 'Avoid' ? 'Trend is down: ' : 'Mixed signals: ';
  return lead + r.join(', ') + (mir ? '. The levels below are mirrored from the daily plan.' : P.inZone ? '. Price is inside the entry zone now.' : p > P.entry[1] ? '. Price is above the entry zone.' : '. Price is below the entry zone.');
}
const LC = { tp: 'var(--up)', stop: 'var(--dn)', entry: 'var(--ac)', sup: 'var(--tx3)', res: 'var(--tx3)' };
function planHTML(t) {
  const I = t.I, P = I.plan, p = t.price, j = J(t.symbol), em = (P.entry[0] + P.entry[1]) / 2;
  const su = typeof suHTML === 'function' ? suHTML(t) : ''; // Phase 3 Setup card: evidence lines under the state (setup.js)
  if (!P.ready) return `<div class="verdict"><div class="eyebrow">${esc(T('setup'))}</div>${vd(P.bias)}<p>${esc(biasWhyL(t))}</p><p class="sub">${esc(XL('No entry, stop or target is issued with incomplete inputs.', 'ยังไม่ให้โซนเข้า SL หรือเป้าหมาย เมื่อข้อมูลไม่ครบ'))}</p>${su}</div>`;
  const d = (x) => pct((x - p) / p * 100, 1);
  const row = (k, c, v, dd, cl = '') => `<tr class="${cl}"><td class="k"><i style="background:${c}"></i>${k}</td><td class="num">${v}</td><td class="num">${dd}</td></tr>`;
  const rows = [
    ...P.tps.map((x, i) => [i, x]).reverse().map(([i, x]) => row(`TP${i + 1} <span class="mut" style="font-size:11px">${x.rr.toFixed(1)}R</span>`, LC.tp, px(x.price), d(x.price))),
    ...P.res.filter((r) => !P.tps.some((x) => x.price === r)).map((r) => row(esc(T('resistance')), LC.res, px(r), d(r))),
    row(esc(T('now')), 'var(--tx)', `<span data-px="${t.symbol}">${px(p)}</span>`, '', 'now'),
    row(esc(T('entryZone')), LC.entry, `${px(P.entry[0])} – ${px(P.entry[1])}`, d(em)),
    ...P.sup.filter((s) => s !== P.entry[0]).map((s, i) => row(`${esc(T('support'))} ${i + 1}`, LC.sup, px(s), d(s))),
    row(esc(T('stop')), LC.stop, px(P.stop), d(P.stop))].join('');
  // Phase 3: a Downtrend (stored code Avoid) shows the mirrored levels instead, labelled on the card itself
  const mir = P.bias === 'Avoid' && typeof suMirrorRows === 'function' ? suMirrorRows(t, row, d) : null;
  const note = L(j, 'verdict_note');
  return `<div class="verdict"><div class="eyebrow">${esc(T('tradePlan'))}</div><div style="margin-top:4px">${vd(P.bias)}</div><p>${esc(biasWhyL(t))}</p>${typeof prfRecordHTML === 'function' ? prfRecordHTML(t) : `<p class="sub">${esc(XL('Technical checklist, not a validated trading edge.', 'เช็กลิสต์เทคนิค ยังไม่ผ่านการทดสอบว่าให้ความได้เปรียบในการเทรด'))}</p>`}${note ? `<details><summary>${esc(T('analysisAt'))} · ${esc(fmtUpdated(S.judg?.updated))}</summary><p>${esc(note)}</p></details>` : ''}${su}</div>
    <table class="lv${mir ? ' lv-mir' : ''}"><tbody>${mir ? mir.rows : rows}</tbody></table>
    <div class="fair"><div class="eyebrow">${esc(T('fair'))}</div><div class="v num">${px(P.fair)} <span class="${cls(P.fair - p)}" style="font-size:13px;font-weight:500">${pct((P.fair - p) / p * 100, 1)} ${esc(T('vsNow'))}</span></div><p>${esc(T('fairHow')(px(I.ma50), px(I.ma200), px(P.vwap)))}</p></div>`;
}
function kvHTML(t) {
  const cg = S.cg[t.coingecko] || {}, I = t.I;
  const k = (l, v, d = '', c = '') => `<div><div class="eyebrow">${esc(l)}</div><div class="v num ${c}">${v}</div><div class="d">${d || '&nbsp;'}</div></div>`;
  return k(T('d7'), pct(cg.price_change_percentage_7d_in_currency), '', cls(cg.price_change_percentage_7d_in_currency)) + k(T('d30'), pct(cg.price_change_percentage_30d_in_currency), '', cls(cg.price_change_percentage_30d_in_currency))
    + k(T('mcap'), big(cg.market_cap), cg.fully_diluted_valuation ? T('fdv') + ' ' + big(cg.fully_diluted_valuation) : '') + k(XL('Volume 24h · all exchanges · CoinGecko', 'วอลุ่ม 24 ชม. · ทุกกระดาน · CoinGecko'), big(cg.total_volume), 'CoinGecko') + k(XL('Volume 24h · ', 'วอลุ่ม 24 ชม. · ') + (t._src ? t._src.ex[0].toUpperCase() + t._src.ex.slice(1) : '') + XL(' pair', ''), t.qv ? big(t.qv) : '–', t._src ? t._src.pair + (t.qv ? '' : XL(' · waiting for live ticker', ' · รอข้อมูลสด')) : '')
    + k(T('ath'), px(cg.ath), cg.ath_change_percentage != null ? pct(cg.ath_change_percentage, 1) + ' ' + T('fromAth') : '')
    + k(T('volat'), I.vol30 ? I.vol30.toFixed(0) + T('perYr') : '–', I.vol30 > 80 ? T('wild') : I.vol30 > 50 ? T('choppy') : T('calm'));
}
function indHTML(t) {
  const I = t.I, r = I.rsi, th = LANG === 'th', bbp = (t.price - I.bbLo) / (I.bbUp - I.bbLo) * 100;
  const ST = stoch(t.d1, ...STOCH), sk = ST.k[ST.k.length - 1], sd = ST.d[ST.d.length - 1], skv = sk == null ? '–' : `${sk.toFixed(0)} / ${sd == null ? '–' : sd.toFixed(0)}`;
  const rows = th ? [
    ['RSI (14)', r.toFixed(1), r > 70 ? 'ขึ้นมาเร็วไป (overbought) ระวังย่อ' : r < 30 ? 'โดนเทขายหนัก (oversold) มักมีเด้ง' : r > 50 ? 'ฝั่งซื้อคุมเกมนิด ๆ' : 'ฝั่งขายคุมเกมนิด ๆ'],
    [T('trend') + ' (MA50 / MA200)', T(I.trend), `เทียบราคากับ MA50 ${px(I.ma50)} และ MA200 ${I.ma200 ? px(I.ma200) : '–'}`],
    ['MACD', I.hist > 0 ? 'บวก' : 'ลบ', I.hist > 0 ? 'แรงซื้อกำลังมา' : 'แรงส่งกำลังแผ่ว'],
    ['Bollinger', bbp.toFixed(0) + '%', 'ตำแหน่งราคาในกรอบปกติ 20 วัน (0% = ขอบล่าง, 100% = ขอบบน)'],
    [`Stochastic (${STOCH.join('/')})`, skv, sk == null ? '–' : sk > 80 ? `ปิดใกล้จุดสูงสุดของ ${STOCH[0]} วัน` : sk < 20 ? `ปิดใกล้จุดต่ำสุดของ ${STOCH[0]} วัน` : sk > sd ? '%K เหนือ %D แรงส่งระยะสั้นเป็นขาขึ้น' : '%K ใต้ %D แรงส่งระยะสั้นเป็นขาลง'],
    [T('volat'), I.vol30 ? I.vol30.toFixed(0) + T('perYr') : '–', 'ยิ่งสูงยิ่งเหวี่ยงแรง ควรลดขนาดไม้ลง']]
  : [
    ['RSI (14)', r.toFixed(1), r > 70 ? 'Overbought: ran up fast, pullbacks are common.' : r < 30 ? 'Oversold: sold off hard, bounces are common.' : r > 50 ? 'Buyers slightly in control.' : 'Sellers slightly in control.'],
    ['Trend (MA50 / MA200)', T(I.trend), `Price vs MA50 ${px(I.ma50)} and MA200 ${I.ma200 ? px(I.ma200) : 'n/a'}.`],
    ['MACD', I.hist > 0 ? 'Positive' : 'Negative', I.hist > 0 ? 'Momentum building up.' : 'Momentum fading.'],
    ['Bollinger', bbp.toFixed(0) + '%', 'Where price sits in its normal 20-day range (0% bottom, 100% top).'],
    [`Stochastic (${STOCH.join('/')})`, skv, sk == null ? '–' : sk > 80 ? `Closing near the top of its ${STOCH[0]}-day range.` : sk < 20 ? `Closing near the bottom of its ${STOCH[0]}-day range.` : sk > sd ? '%K above %D: short-term momentum up.' : '%K below %D: short-term momentum down.'],
    ['Volatility', I.vol30 ? I.vol30.toFixed(0) + '%/yr' : '–', 'How violently it swings. Size smaller when this is high.']];
  return rows.map(([n, v, s]) => `<div><span class="n">${esc(n)}</span><b class="num">${esc(v)}</b><span class="s">${esc(s)}</span></div>`).join('');
}
function analysisHTML(t) {
  if (S.errors.judg) return `<p class="err sec">${esc(T('analysisFail'))}</p>`;
  const j = J(t.symbol); const arr = (k) => (LANG === 'th' && j.th && Array.isArray(j.th[k]) && j.th[k].length ? j.th[k] : j[k]) || [];
  const list = (a, c = '') => `<ul class="bl ${c}">${a.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>`;
  return `<div class="sec"><div class="sec-h"><h2>${esc(T('proTake'))}</h2><span class="sub">${esc(T('analysisAt'))} · ${esc(fmtUpdated(S.judg && S.judg.updated))} ${fresh(S.judg && S.judg.updated, 24)}</span></div><p class="take">${esc(L(j, 'take') || T('noAnalysis'))}</p></div>
    <div class="sec two"><div><div class="h3 up">${esc(T('bull'))}</div>${list(arr('bull'), 'g')}</div><div><div class="h3 dn">${esc(T('bear'))}</div>${list(arr('bear'), 'r')}</div></div>
    <div class="sec"><div class="sec-h"><h2>${esc(T('watchFor'))}</h2></div>${list(arr('watch'))}</div>
    ${xHTML(t, j)}${newsHTML(t, j)}`;
}
function renderTab(t) {
  const I = t.I, P = I.plan, b = $('#tabBody'); if (!b) return; killCharts();
  const lg = (items) => `<div class="legend">${items.map(([n, c]) => `<span><i style="background:${c}"></i>${esc(n)}</span>`).join('')}</div>`;
  const C = chartColors(); const src = `${EXNAME[t._src.ex]} ${t._src.pair}`; const th = LANG === 'th';
  const bar = (right = '') => `<div class="chartbar"><span class="sub">${esc(T('dailyCandles'))} · ${esc(src)}</span>${right}</div>`;
  if (S.tab === 'lev') return renderLev(t, b);
  if (S.tab === 'pos') return renderPos(t, b);
  if (S.tab === 'flow') return loadJS('flow').then(() => { if (S.tab === 'flow' && S.sel === t.symbol && b.isConnected) renderFlow(t, b); }).catch((e) => { b.innerHTML = `<p class="err">${esc(e.message)}</p>`; }); // v94 Order flow
  if (S.tab === 'opt') { b.innerHTML = '<div class="sk" style="height:16px;width:40%"></div><div class="sk" style="height:240px;margin-top:14px"></div>'; return loadJS('options').then(() => { if (S.tab === 'opt' && S.sel === t.symbol && b.isConnected) renderOpt(t, b); }).catch((e) => { b.innerHTML = `<p class="err">${esc(e.message)}</p>`; }); } // v111 Options (Deribit)
  if (S.tab === 'pat') return renderPat(t, b);
  if (S.tab === 'chart') return renderPriceTab(t, b);
  if (S.tab === 'plan') {
    b.innerHTML = `<div class="chartbar"><div class="seg sm">${['1D', '4H'].map((x) => `<button aria-pressed="${S.tf === x}" data-tf="${x}">${x}</button>`).join('')}</div></div>
      <div class="chart" id="ch1"></div>${P.bias === 'Avoid' && typeof SUC !== 'undefined' && SUC.mirror(P) ? lg([[XL('Resistance zone', 'โซนแนวต้าน'), C.ac], [XL('Invalidation', 'จุดที่ภาพนี้เสีย'), C.dn], [XL('Targets', 'เป้า'), C.up], [T('support') + ' / ' + T('resistance'), C.mut]]) + `<p class="sub su-mir-c">${esc(XL('Levels, not a short call', 'เป็นแค่ระดับราคา ไม่ใช่สัญญาณ Short'))}</p>` : lg([[T('entryZone'), C.ac], [T('stop'), C.dn], ['TP', C.up], [T('support') + ' / ' + T('resistance'), C.mut]])}`;
    const k = S.tf === '1D' ? t.d1 : (t.h4 || t.d1);
    const c = mkChart('#ch1'); const cs = candles(c, k); S.live = S.tf === '1D' ? { candle: cs } : {};
    const pl = (price, color, title, style = 0, w = 1) => cs.createPriceLine({ price, color, lineWidth: w, lineStyle: style, axisLabelVisible: true, title });
    const mir = P.ready && P.bias === 'Avoid' && typeof SUC !== 'undefined' ? SUC.mirror(P) : null; // Phase 3: Downtrend = mirrored levels
    if (mir) { pl(mir.zone[0], C.ac, '', 2); pl(mir.zone[1], C.ac, LANG === 'th' ? 'โซนต้าน' : 'Res. zone', 2); pl(mir.inv, C.dn, LANG === 'th' ? 'ยกเลิก' : 'Invalid.');
      mir.tps.forEach((x, i) => pl(x.price, C.up, 'T' + (i + 1))); }
    else if (P.ready) { pl(P.entry[1], C.ac, '', 2); pl(P.entry[0], C.ac, LANG === 'th' ? 'โซนเข้า' : 'Entry', 2); pl(P.stop, C.dn, 'SL');
    P.tps.forEach((x, i) => pl(x.price, C.up, 'TP' + (i + 1))); }
    P.sup.forEach((s, i) => { if (s !== P.entry[0]) pl(s, C.mut, 'S' + (i + 1), 1); });
    P.res.filter((r) => !P.tps.some((x) => x.price === r)).forEach((r) => pl(r, C.mut, 'R', 1));
    fit(c, k, S.tf === '1D' ? 90 : 120);
  }
}

/* ---------- charts ---------- */
const ts = (ms, intra) => Math.floor(ms / 1000) + (intra || ms % 864e5 !== 0 ? -new Date().getTimezoneOffset() * 60 : 0); // one current offset for every bar: DST changes can't make duplicate/out-of-order times // local wall-clock; daily/weekly bars keep their UTC date, intraday bars always shift
const isIntra = (k) => !!(k && k.length > 1 && k[1].t - k[0].t < 864e5);
function chartColors() {
  const cs = getComputedStyle(document.documentElement), g = (k) => cs.getPropertyValue(k).trim();
  const up = g('--up'), dn = g('--dn'); const a = (hex, al) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${al})`; };
  return { bg: g('--bg'), tx: g('--tx3'), line: g('--line'), up, dn, upA: a(up, .45), dnA: a(dn, .45), ac: g('--ac'), mut: g('--tx3'), ma20: g('--ac'), ma50: '#d4a017', ma200: g('--tx2') };
}
function mkChart(sel) {
  const el = $(sel), C = chartColors();
  const c = LightweightCharts.createChart(el, { autoSize: true, layout: { background: { color: 'transparent' }, textColor: C.tx, fontSize: 11, fontFamily: getComputedStyle(document.body).fontFamily },
    grid: { vertLines: { visible: false }, horzLines: { color: C.line } }, rightPriceScale: { borderVisible: false }, timeScale: { borderVisible: false, timeVisible: S.tab === 'plan' && S.tf === '4H' },
    crosshair: { mode: 0, vertLine: { color: C.mut, labelBackgroundColor: C.tx }, horzLine: { color: C.mut, labelBackgroundColor: C.tx } }, handleScroll: { vertTouchDrag: false },
    localization: { priceFormatter: (v) => Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('en-US') : Math.abs(v) >= 1 ? v.toFixed(2) : v.toPrecision(4) } });
  S.charts.push(c); return c;
}
function candles(c, k) { const C = chartColors(); const s = c.addSeries(LightweightCharts.CandlestickSeries, { upColor: C.up, downColor: C.dn, borderVisible: false, wickUpColor: C.up, wickDownColor: C.dn, priceLineVisible: false }); const ii = isIntra(k); s.setData(k.map((x) => ({ time: ts(x.t, ii), open: x.o, high: x.h, low: x.l, close: x.c }))); return s; }
function line(c, k, vals, color, w = 2) { const s = c.addSeries(LightweightCharts.LineSeries, { color, lineWidth: w, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false }); const ii = isIntra(k); s.setData(k.map((x, i) => vals[i] == null ? null : { time: ts(x.t, ii), value: vals[i] }).filter(Boolean)); return s; }
function fit(c, k, n) { const a = k.length; c.timeScale().setVisibleLogicalRange({ from: Math.max(0, a - n), to: a + 2 }); }
function syncCharts(a, b) { let lock = false; const f = (s, d) => s.timeScale().subscribeVisibleLogicalRangeChange((r) => { if (lock || !r) return; lock = true; d.timeScale().setVisibleLogicalRange(r); lock = false; }); f(a, b); f(b, a); }
function killCharts() { S.charts.forEach((c) => { try { if (c._ro) c._ro.disconnect(); if (c._offUp) c._offUp(); c.remove(); } catch (e) {} }); S.charts = []; S.live = null; }

/* ---------- WATCHLIST ---------- */
const cfgOnly = (t) => ({ symbol: t.symbol, name: t.name, coingecko: t.coingecko, logo: t.logo, sources: t.sources });
function saveCfg() { store.set('cw-tokens', S.cfg.map(cfgOnly)); }
function pWatchlist() {
  const rows = S.cfg.map((t, i) => { const c = ch24(t); return `<div class="wl-row"><a class="tok" href="#/markets/${encodeURIComponent(t.symbol)}">${logo(t)}<div><b>${esc(t.symbol)}</b><small>${esc(t.name)} · ${esc(EXNAME[(t._src || t.sources[0]).ex])}</small></div></a>
    <span class="wl-px num">${px(t.price)}<small class="${cls(c)}">${c == null ? '' : pct(c, 2)}</small></span>
    <div class="wl-act"><button data-mv="${i}:-1" aria-label="${esc(T('moveUp'))}" ${i === 0 ? 'disabled' : ''}><svg viewBox="0 0 24 24" width="16" height="16"><path d="M6 15l6-6 6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>
    <button data-mv="${i}:1" aria-label="${esc(T('moveDown'))}" ${i === S.cfg.length - 1 ? 'disabled' : ''}><svg viewBox="0 0 24 24" width="16" height="16"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button>
    <button class="x" data-rm="${t.symbol}" aria-label="${esc(T('remove'))}"><svg viewBox="0 0 24 24" width="16" height="16"><path d="M7 7l10 10M17 7L7 17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button></div></div>`; }).join(''); // v104: price and 24h change on each row; the name opens the coin
  $('#main').innerHTML = `<div class="page narrow">${pageHead(T('watchlist'))}
    <div class="wl">${rows}</div>
    <div class="sec"><div class="sec-h"><h2>${esc(T('addToken'))}</h2></div><div class="search"><input id="q" type="search" autocomplete="off" placeholder="${esc(T('searchPh'))}"></div><div class="results" id="res"></div></div>
    <div class="sec"><button class="btn ghost" data-reset>${esc(T('reset'))}</button></div></div>`;
  let tmr; $('#q').addEventListener('input', (e) => { clearTimeout(tmr); const q = e.target.value.trim(); if (q.length < 2) { $('#res').innerHTML = ''; return; } tmr = setTimeout(() => searchCoins(q), 300); });
}
async function searchCoins(q) {
  try { const r = await getJSON(`${CG}/search?query=${encodeURIComponent(q)}`);
    $('#res').innerHTML = r.coins.slice(0, 8).map((c) => `<button data-add='${esc(JSON.stringify({ id: c.id, symbol: c.symbol.toUpperCase(), name: c.name, logo: c.large || c.thumb }))}'><img class="logo" src="${esc(c.thumb)}" alt=""><div class="tok"><div><b>${esc(c.symbol.toUpperCase())}</b><small>${esc(c.name)}${c.market_cap_rank ? ' · #' + c.market_cap_rank : ''}</small></div></div><span class="add">+ ${esc(T('addToken'))}</span></button>`).join('');
  } catch (e) { $('#res').innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}
async function addToken(c) {
  if (tokBySym(c.symbol)) return toast(T('already'));
  toast(T('checking'));
  const t = { symbol: c.symbol, name: c.name, coingecko: c.id, logo: c.logo, sources: [{ ex: 'binance', pair: c.symbol + 'USDT' }, { ex: 'bybit', pair: c.symbol + 'USDT' }, { ex: 'okx', pair: c.symbol + '-USDT' }] };
  try { await loadCandles(t, '1d', 5); } catch (e) { return toast(T('noPair')); }
  S.cfg.push(t); saveCfg(); toast(T('added')(c.symbol)); if (S.route === 'watchlist') pWatchlist();
  await Promise.all([loadToken(t), loadCG()]); syncWS();
}

/* ---------- CALENDAR ---------- */
const ymd = (d) => d.toLocaleDateString('en-CA', { timeZone: 'Asia/Tokyo' });
const todayJ = () => ymd(new Date()); // JST day key used for stored portfolio history
const todayL = () => lYmd();
const dayDiff = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5);
const CAT = (e) => e.type === 'macro' ? 'macro' : e.type === 'unlock' ? 'unlock' : e.type === 'airdrop' ? 'airdrop' : (e.type === 'listing' || e.type === 'exchange') ? 'listing' : 'other';
function calEvents(all) {
  const ev = (S.cal && S.cal.events) || []; const f = S.calFilter; const mine = new Set(S.cfg.map((t) => t.symbol));
  return ev.filter((e) => (all || f === 'all' || CAT(e) === f) && (all || !S.calMine || (e.type === 'macro' && !e.tokens.length || e.tokens.some((x) => mine.has(x))))).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));
}
const evTs = (e) => e.time ? new Date(`${e.date}T${e.time}:00`).getTime() : null; // e.date/time already local
function cdown(e) {
  const td = todayL(), n = dayDiff(e.date, td); const ts = evTs(e);
  if (ts && n === 0) { const ms = ts - Date.now(); if (ms <= 0) return { t: T('cNow'), c: 'past' }; const h = Math.floor(ms / 36e5), mi = Math.floor(ms % 36e5 / 6e4); return { t: T('cIn')(h ? `${h}h ${mi}m` : `${mi}m`), c: 'soon' }; }
  return n >= 0 ? { t: T('inDays')(n), c: n <= 1 ? 'soon' : '' } : { t: T('ago')(-n), c: 'past' };
}
function pCalendar() {
  if (!S.calMonth) S.calMonth = todayL().slice(0, 7);
  if (S.calMine === null) S.calMine = store.get('cw-calmine', false);
  const mine = new Set(S.cfg.map((t) => t.symbol)); const allEv = calEvents(true).filter((e) => dayDiff(e.date, todayL()) >= 0 && (!S.calMine || (e.type === 'macro' && !e.tokens.length || e.tokens.some((x) => mine.has(x))))); const cnt = (k) => allEv.filter((e) => k === 'all' || CAT(e) === k).length;
  const cats = [['all', T('all')], ['macro', T('macro')], ['unlock', T('etype').unlock], ['airdrop', T('etype').airdrop], ['listing', T('cListings')], ['other', T('cOther')]];
  if (!cats.some(([k]) => k === S.calFilter)) S.calFilter = 'all';
  const filt = `<div class="filters calf">${cats.map(([k, n]) => `<button class="chip np" data-cf="${k}" aria-pressed="${S.calFilter === k}">${k !== 'all' ? `<i class="cdot ${k}"></i>` : ''}${esc(n)}<small class="num">${cnt(k)}</small></button>`).join('')}<span class="fsep"></span><button class="chip np" data-cmine aria-pressed="${!!S.calMine}">★ ${esc(T('cMine'))}</button></div>`;
  const [y, m] = S.calMonth.split('-').map(Number); const mName = new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString(loc(), { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const tools = `<div class="cal-tools"><div class="cal-nav"><button class="icon-btn" data-cm="-1" aria-label="prev"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button><h2>${esc(mName)}</h2><button class="icon-btn" data-cm="1" aria-label="next"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button><button class="btn ghost" data-cm="0">${esc(T('today'))}</button></div><button class="btn ghost" data-cpast aria-pressed="${!!S.calPast}">${esc(S.calPast ? T('cHidePast') : T('cShowPast'))}</button></div>`;
  const evs = calEvents(); let body = '';
  {
    const first = new Date(Date.UTC(y, m - 1, 1)); const off = (first.getUTCDay() + 6) % 7; const start = new Date(first - off * 864e5);
    const cells = []; for (let i = 0; i < 42; i++) { const d = new Date(start.getTime() + i * 864e5); cells.push(d); if (i >= 34 && d.getUTCMonth() !== m - 1 && (i + 1) % 7 === 0) break; }
    const td = todayL();
    body = `<div class="grid">${T('dows').map((d) => `<div class="dow">${esc(d)}</div>`).join('')}${cells.map((d) => { const k = d.toISOString().slice(0, 10); const de = evs.filter((e) => e.date === k);
      return `<button class="day ${d.getUTCMonth() !== m - 1 ? 'out' : ''} ${k === td ? 'today' : ''} ${S.calPick === k ? 'pick' : ''}" data-day="${k}"><span class="dn_ num">${d.getUTCDate()}</span>${de.slice(0, 3).map((e) => `<span class="ev ${e.impact}">${esc(e.tokens[0] || '')}${e.tokens.length ? ' · ' : ''}${esc(L(e, 'title'))}</span>`).join('')}${de.length > 3 ? `<span class="ev more">+${de.length - 3}</span>` : ''}${de.length ? `<span class="dots">${de.slice(0, 3).map((e) => `<i class="${e.impact}"></i>`).join('')}</span>` : ''}</button>`; }).join('')}</div>`;
    const lo = S.calPast ? -7 : 0; const pk = S.calPick && dayDiff(S.calPick, td) < lo ? S.calPick : null;
    body += `<div class="sec cagenda">${eventList(evs.filter((e) => dayDiff(e.date, td) >= lo || e.date === pk))}</div>`;
  }
  const src = S.cal && S.cal.sources ? Object.entries(S.cal.sources).map(([k, v]) => `<span class="${v.ok ? '' : 'dn'}" title="${esc(v.err || '')}">${esc(k)} <b class="num">${v.n}</b></span>`).join('') : '';
  $('#main').innerHTML = `<div class="page cal2">${pageHead(T('calendar'), `<span class="sub">${esc(T('jst'))} ${esc(tzL())} ${fresh(S.cal && S.cal.updated, 24)}</span>`)}${filt}${tools}${body}${src ? `<div class="csrc"><span>${esc(T('cSources'))}</span>${src}</div>` : ''}</div>`;
}
function eventList(list, flat) {
  if (!list.length) return `<div class="empty cempty empty-cat"><img class="cat-quiet" src="icons/favicon.png" alt="" width="40" height="40" decoding="async"><div>${esc(T('noEvents'))}</div>${S.calFilter !== 'all' || S.calMine ? `<button class="btn ghost" data-creset>${esc(T('cReset'))}</button>` : ''}</div>`;
  const td = todayL(); let out = '', lastG = '', lastD = '';
  const grp = (n, d) => n < 0 ? T('cPast') : n === 0 ? T('today') : n === 1 ? T('cTomorrow') : n < 7 ? T('cWeek') : n < 14 ? T('cNextWeek') : d.toLocaleDateString(loc(), { month: 'long', year: 'numeric', timeZone: 'UTC' });
  list.forEach((e) => {
    const d = new Date(e.date + 'T00:00:00Z'); const n = dayDiff(e.date, td);
    if (!flat) { const g = grp(n, d); if (g !== lastG) { out += `<div class="cgrp ${n === 0 ? 'now' : ''}">${esc(g)}</div>`; lastG = g; lastD = ''; } }
    const dk = e.date; const newDay = dk !== lastD; lastD = dk;
    const toks = e.tokens.map((s) => { const t = tokBySym(s); return t ? `<span class="tok">${logo(t, 'sm')}${esc(s)}</span>` : `<span class="tok">${esc(s)}</span>`; }).join('');
    const cd = cdown(e); const c = CAT(e);
    out += `<div class="crow ${n < 0 ? 'past' : ''} ${newDay ? 'nd' : ''} ${S.calPick === dk ? 'hl' : ''}" data-cday="${dk}"><div class="cdt">${newDay ? `<b class="num">${d.getUTCDate()}</b><small>${esc(d.toLocaleDateString(loc(), { weekday: 'short', month: 'short', timeZone: 'UTC' }))}</small>` : ''}</div>
      <div class="ctm num">${e.time ? esc(e.time) : `<span>${esc(T('allDay'))}</span>`}</div>
      <div class="cbody"><div class="t"><i class="idot ${e.impact}" title="${esc(T('impact')[e.impact] || '')}"></i>${esc(L(e, 'title'))}</div>${L(e, 'note') ? `<div class="n">${esc(L(e, 'note'))}</div>` : ''}
      <div class="m">${typeof evChain === 'function' ? evChain(e) : ''}<span class="ctag ${c}">${esc(c === 'listing' ? T('cListings') : c === 'other' ? (T('etype')[e.type] || T('cOther')) : T('etype')[c] || c)}</span>${toks}${e.type === 'unlock' && e.supply_pct != null ? `<span class="num">${esc(TF('ulSup', e.supply_pct))}</span>` : ''}${e.vs_vol != null ? `<span class="num ${e.vs_vol >= 1 ? 'dn' : ''}">${esc(TF('ulVol', e.vs_vol))}</span>` : ''}${e.url ? `<a class="link" href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.src && e.src !== 'KMS' ? e.src : T('source'))} ↗</a>` : ''}</div></div>
      <div class="ccd ${cd.c}">${esc(cd.t)}</div></div>`;
  });
  return `<div class="clist">${out}</div>`;
}

/* ---------- JOURNAL (v41: Perp + Spot) ---------- */
Object.assign(I18N.en, { jAll: 'All', jPerp: 'Perp', jSpot: 'Spot', jRealF: 'Realized P&L after fees', jOpenF: 'Open P&L after fees', jWinAll: 'Win rate (across all trade types)', jBest: 'Best trade', jWorst: 'Worst trade', jExcl: (n) => `excludes ${n} trade${n > 1 ? 's' : ''} without a price`, jAllTok: 'All tokens', jKind: 'Type', jBuy: 'Buy', jQty: 'Quantity', jUsd: 'Size (USD)', jFeeIn: 'Entry fee (USD)', jFeeOut: 'Exit fee (USD)', jSellPx: 'Sell price', jManual: 'manual', jNoLive: 'No live price. Type it in (marked manual).', jNoLiveP: 'live P&L unavailable', jPickTok: 'Pick a token', jCurve: 'Equity curve (realized P&L by close date)', jCurveNone: 'Close at least two trades to draw the curve.', jSplit: 'Split', jCdate: 'Close date', jQuick: 'Your watchlist', jFees: 'Fees', jSpotNote: 'Spot: one buy and one sell per trade. Averaging and partial sells come later.' });
Object.assign(I18N.th, { jAll: 'ทั้งหมด', jPerp: 'Perp', jSpot: 'Spot', jRealF: 'กำไร/ขาดทุนที่ปิดแล้ว หลังหักค่าธรรมเนียม', jOpenF: 'กำไร/ขาดทุนที่ยังเปิด หลังหักค่าธรรมเนียม', jWinAll: 'อัตราชนะ (รวมทุกประเภทเทรด)', jBest: 'เทรดที่ดีที่สุด', jWorst: 'เทรดที่แย่ที่สุด', jExcl: (n) => `ไม่รวม ${n} เทรดที่ไม่มีราคา`, jAllTok: 'ทุกเหรียญ', jKind: 'ประเภท', jBuy: 'ซื้อ', jQty: 'จำนวนเหรียญ', jUsd: 'มูลค่า (USD)', jFeeIn: 'ค่าธรรมเนียมตอนเข้า (USD)', jFeeOut: 'ค่าธรรมเนียมตอนออก (USD)', jSellPx: 'ราคาขาย', jManual: 'ใส่เอง', jNoLive: 'ไม่มีราคาสด พิมพ์ราคาเอง (จะติดป้าย "ใส่เอง")', jNoLiveP: 'ไม่มีกำไร/ขาดทุนแบบสด', jPickTok: 'เลือกเหรียญ', jCurve: 'กราฟผลสะสม (กำไร/ขาดทุนที่ปิดแล้ว ตามวันปิด)', jCurveNone: 'ปิดเทรดอย่างน้อย 2 รายการเพื่อแสดงกราฟ', jSplit: 'แยกตามประเภท', jCdate: 'วันที่ปิด', jQuick: 'รายการเหรียญของคุณ', jFees: 'ค่าธรรมเนียม', jSpotNote: 'Spot: ซื้อหนึ่งครั้ง ขายหนึ่งครั้งต่อเทรด การถัวเฉลี่ยและขายบางส่วนจะมาในเวอร์ชันถัดไป' });
const JR = () => store.get('cw-journal', []).map(jMig);
const JRset = (a) => store.set('cw-journal', a);
const isOpenT = (x) => x.close == null || x.close === '';
const livePx = (sym) => { const t = tokBySym(sym); if (!t) return null; const c = t.coingecko && S.cg[t.coingecko]; return t.price || (c && c.current_price) || null; };
const pxById = (id) => { if (!id) return null; const t = S.cfg.find((x) => x.coingecko === id); if (t && t.price) return t.price; const c = (S.pfPx || {})[id]; if (c && c.p) return c.p; return (S.cg[id] && S.cg[id].current_price) || null; };
const jLive = (x) => x.cg ? pxById(x.cg) : livePx(x.token);
async function fetchPxId(id) { const p = pxById(id); if (p) return p; if (!id) return null;
  try { const r = await getJSON(`${CG}/simple/price?ids=${encodeURIComponent(id)}&vs_currencies=usd&include_24hr_change=true`); const v = r[id]; if (v && v.usd) { (S.pfPx = S.pfPx || {})[id] = { p: v.usd, c: v.usd_24h_change }; return v.usd; } } catch (e) {} return null; }
async function fetchPx(sym) { const t = tokBySym(sym); return t && t.coingecko ? fetchPxId(t.coingecko) : livePx(sym); }
const jMig = (x) => { x.kind = x.kind === 'spot' ? 'spot' : 'perp'; x.feeIn = +x.feeIn || 0; x.feeOut = +x.feeOut || 0;
  if (!x.cg) { const t = tokBySym(x.token); if (t && t.coingecko) x.cg = t.coingecko; }
  if (x.kind === 'perp') { if (x.margin == null) { x.margin = +x.size || 0; x.lev = 1; } x.lev = +x.lev || 1; x.size = x.margin * x.lev; }
  else { x.side = 'long'; x.qty = +x.qty || 0; x.size = x.qty * (+x.entry || 0); }
  return x; };
const liqPx = (entry, lev, side) => lev > 1 ? (side === 'short' ? entry * (1 + 1 / lev - 0.005) : entry * (1 - 1 / lev + 0.005)) : null; // 0.5% maintenance margin, same as Leverage tab
function tradePnl(tr) {
  const exit = !isOpenT(tr) ? +tr.close : tr.manual ? null : jLive(tr); if (!exit || !tr.entry) return { pnl: null, pct: null, r: null };
  const spot = tr.kind === 'spot', dir = !spot && tr.side === 'short' ? -1 : 1, fee = (+tr.feeIn || 0) + (isOpenT(tr) ? 0 : (+tr.feeOut || 0));
  const r = !spot && tr.sl ? (dir * (exit - tr.entry)) / Math.abs(tr.entry - tr.sl) : null; let gross, base;
  if (spot) { gross = tr.qty * (exit - tr.entry); base = tr.qty * tr.entry; }
  else { const lev = +tr.lev || 1, margin = tr.margin != null ? +tr.margin : +tr.size; gross = dir * (exit / tr.entry - 1) * margin * lev; base = margin; }
  const pnl = gross - fee; return { pnl, pct: base ? pnl / base * 100 : null, r, exit };
}
function jStats(list) {
  const open = list.filter(isOpenT), done = list.filter((x) => !isOpenT(x)); let unreal = 0, excl = 0;
  open.forEach((x) => { const p = tradePnl(x).pnl; if (p == null) excl++; else unreal += p; });
  const dp = done.map((x) => ({ x, p: tradePnl(x).pnl })).filter((o) => o.p != null); const realized = dp.reduce((s, o) => s + o.p, 0);
  const wins = dp.filter((o) => o.p > 0).length; const rs = done.map((x) => tradePnl(x).r).filter((v) => v != null);
  const srt = dp.slice().sort((a, b) => b.p - a.p);
  return { open, done, unreal, excl, realized, wins, win: dp.length ? wins / dp.length * 100 : null, avgR: rs.length ? rs.reduce((a, b) => a + b, 0) / rs.length : null, best: srt[0] || null, worst: srt[srt.length - 1] || null, n: list.length };
}
const jCurve = (done) => { let c = 0; const pts = done.map((x) => ({ d: x.cdate || x.date || '', p: tradePnl(x).pnl })).filter((o) => o.p != null).sort((a, b) => a.d.localeCompare(b.d)).map((o) => ({ d: o.d, v: +(c += o.p).toFixed(2) })); return pts.length ? [{ d: pts[0].d, v: 0 }, ...pts] : []; };
const kTag = (k) => `<span class="side-tag ktag ${k}">${k === 'spot' ? 'SPOT' : 'PERP'}</span>`;
function pJournal() {
  const raw = store.get('cw-journal', []); const all = JR(); if (raw.some((x) => !x.kind || x.feeIn == null)) JRset(all); // one-time migration: old trades become perp, fees 0
  if (!['all', 'perp', 'spot'].includes(S.jView)) S.jView = store.get('cw-jview', 'all');
  const inView = all.filter((x) => S.jView === 'all' || x.kind === S.jView);
  const toks = [...new Map(inView.map((x) => [x.cg || x.token, x.token])).entries()]; if (S.jTok && !toks.some(([k]) => k === S.jTok)) S.jTok = '';
  const vis = inView.filter((x) => !S.jTok || (x.cg || x.token) === S.jTok); const s = jStats(vis);
  if (all.some((x) => isOpenT(x) && x.cg && !x.manual && !pxById(x.cg)) && !S.jFetching) { S.jFetching = 1; const ids = [...new Set(all.filter((x) => isOpenT(x) && x.cg && !pxById(x.cg)).map((x) => x.cg))];
    getJSON(`${CG}/simple/price?ids=${ids.map(encodeURIComponent).join(',')}&vs_currencies=usd&include_24hr_change=true`).then((r) => { Object.entries(r).forEach(([k, v]) => { (S.pfPx = S.pfPx || {})[k] = { p: v.usd, c: v.usd_24h_change }; }); if (S.route === 'journal') pJournal(); }).catch(() => {}); }
  const st = (l, v, c = '', id = '', sub = '') => `<div><div class="eyebrow">${esc(l)}</div><div class="v num ${c}" ${id ? `id="${id}"` : ''}>${v}</div>${sub}</div>`;
  const exN = (n) => `<small class="sub" id="jExcl">${n ? esc(TF('jExcl', n)) : ''}</small>`;
  const bw = (o) => o ? `${usd(o.p)} <small class="sub">${esc(o.x.token)}</small>` : '–';
  let stats;
  if (S.jView === 'all') { const sp = (k) => jStats(vis.filter((x) => x.kind === k));
    const P = sp('perp'), Q = sp('spot'); const ln = (n, z) => `<span><b>${esc(n)}</b> ${esc(T('realized'))} <b class="num ${cls(z.realized)}">${usd(z.realized)}</b> · ${esc(T('unreal'))} <b class="num ${cls(z.unreal)}">${usd(z.unreal)}</b> · ${esc(T('winRate'))} <b class="num">${z.win != null ? Math.round(z.win) + '%' : '–'}</b></span>`;
    stats = `<div class="jstats j6">${st(T('jRealF'), usd(s.realized), cls(s.realized))}${st(T('jOpenF'), usd(s.unreal), cls(s.unreal), 'jUnreal', exN(s.excl))}${st(T('trades'), `${s.n}`)}${st(T('jWinAll'), s.win != null ? Math.round(s.win) + '%' : '–')}${st(T('jBest'), bw(s.best), s.best ? cls(s.best.p) : '')}${st(T('jWorst'), bw(s.worst), s.worst ? cls(s.worst.p) : '')}</div>
      <div class="jsplit"><span class="eyebrow">${esc(T('jSplit'))}</span>${ln(T('jPerp'), P)}${ln(T('jSpot'), Q)}</div>`; }
  else stats = `<div class="jstats">${st(T('jRealF'), usd(s.realized), cls(s.realized))}${st(T('jOpenF'), usd(s.unreal), cls(s.unreal), 'jUnreal', exN(s.excl))}${st(T('winRate'), s.win != null ? Math.round(s.win) + '%' : '–')}${S.jView === 'perp' && s.avgR != null ? st(T('avgR'), s.avgR.toFixed(2) + 'R') : st(T('trades'), `${s.n}`)}</div>`;
  const cv = jCurve(s.done);
  const curve = `<div class="card jcurve"><div class="sec-h"><h2>${esc(T('jCurve'))}</h2></div>${cv.length > 1 ? sparkSVG(cv) + `<div class="sub" style="display:flex;justify-content:space-between"><span>${esc(cv[0].d)}</span><span class="num ${cls(cv[cv.length - 1].v)}">${usd(cv[cv.length - 1].v)}</span><span>${esc(cv[cv.length - 1].d)}</span></div>` : `<p class="sub">${esc(T('jCurveNone'))}</p>`}</div>`;
  const list = (S.jFilter === 'open' ? s.open : s.done).slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const rows = list.map((x) => { const t = (x.cg && S.cfg.find((c) => c.coingecko === x.cg)) || tokBySym(x.token) || { symbol: x.token, name: x.name || '', logo: x.logo }; const p = tradePnl(x); const op = isOpenT(x);
    const na = op && p.pnl == null ? `<span class="sub" style="display:block">${esc(T('jNoLiveP'))}</span>` : '';
    const meta = x.kind === 'spot' ? `<span>${esc(T('jQty'))} <b class="num">${(+x.qty).toLocaleString('en-US', { maximumFractionDigits: 8 })}</b></span><span>${esc(T('jUsd'))} <b class="num">$${(+x.size).toLocaleString('en-US', { maximumFractionDigits: 2 })}</b></span>`
      : `<span>${esc(T('margin'))} <b class="num">$${(+x.margin).toLocaleString('en-US')}</b></span><span>${esc(T('lev'))} <b class="num">${+x.lev}x</b></span><span>${esc(T('posSize'))} <b class="num">$${(+x.size).toLocaleString('en-US', { maximumFractionDigits: 2 })}</b></span>${x.sl ? `<span>SL <b class="num">${px(+x.sl)}</b></span>` : ''}${x.tp ? `<span>TP <b class="num">${px(+x.tp)}</b></span>` : ''}`;
    const fees = x.feeIn || x.feeOut ? `<span>${esc(T('jFees'))} <b class="num">$${(x.feeIn + x.feeOut).toLocaleString('en-US', { maximumFractionDigits: 2 })}</b></span>` : '';
    return `<div class="jrow" data-jedit="${x.id}"><div class="tok">${logo(t)}<div><b>${esc(x.token)}${kTag(x.kind)}${x.kind === 'perp' ? `<span class="side-tag">${x.side === 'short' ? 'SHORT' : 'LONG'}</span>` : ''}${x.manual ? `<span class="side-tag">${esc(T('jManual'))}</span>` : ''}</b><small>${esc(x.date || '')} · ${px(+x.entry)} → ${p.exit ? `<span>${px(p.exit)}</span>` : '–'}</small></div></div>
      <div class="r"><b class="num ${cls(p.pnl)}" data-jp="${x.id}">${usd(p.pnl)}</b><span class="num sub ${cls(p.pct)}" data-jq="${x.id}">${pct(p.pct)}${p.r != null ? ' · ' + p.r.toFixed(2) + 'R' : ''}</span>${na}</div>
      <div class="meta">${meta}${fees}${x.notes ? `<span>${esc(x.notes)}</span>` : ''}</div></div>`; }).join('');
  if (!all.length) { // v104: an empty journal shows one clear start, not $0.00 totals and an empty curve
    $('#main').innerHTML = `<div class="page">${pageHead(T('journal'))}
    <div class="card jempty"><svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true"><path d="M5 4h11l3 3v13H5z M9 10h7 M9 14h7 M9 18h4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></svg><p>${esc(T('jEmpty'))}</p>
      <div class="jempty-a"><button class="btn pri" data-jnew>+ ${esc(T('newTrade'))}</button><label class="btn ghost" style="cursor:pointer">${esc(T('imp'))}<input type="file" accept="application/json,.json" id="jimp" hidden></label></div>
      <p class="sub">${esc(T('jSaved'))}</p></div></div>`;
    $('#jimp').addEventListener('change', importJ); return; }
  const views = [['all', T('jAll'), all.length], ['perp', T('jPerp'), all.filter((x) => x.kind === 'perp').length], ['spot', T('jSpot'), all.filter((x) => x.kind === 'spot').length]];
  $('#main').innerHTML = `<div class="page">${pageHead(T('journal'), `<button class="btn pri" data-jnew>+ ${esc(T('newTrade'))}</button>`)}
    <div class="jtools jviews"><div class="seg">${views.map(([k, n, c]) => `<button data-jv="${k}" aria-pressed="${S.jView === k}">${esc(n)} · ${c}</button>`).join('')}</div></div>
    ${stats}${curve}
    <div class="jtools"><div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center"><div class="seg"><button data-jf="open" aria-pressed="${S.jFilter === 'open'}">${esc(T('openPos'))} · ${s.open.length}</button><button data-jf="closed" aria-pressed="${S.jFilter === 'closed'}">${esc(T('closed'))} · ${s.done.length}</button></div>
      <select class="input jtok" id="jtok" aria-label="${esc(T('token'))}"><option value="">${esc(T('jAllTok'))}</option>${toks.map(([k, n]) => `<option value="${esc(k)}" ${S.jTok === k ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></div>
      <div style="display:flex;gap:6px"><button class="btn pri jnew-m" data-jnew style="display:none">+ ${esc(T('newTrade'))}</button><button class="btn ghost" data-jexp>${esc(T('exp'))}</button><label class="btn ghost" style="cursor:pointer">${esc(T('imp'))}<input type="file" accept="application/json,.json" id="jimp" hidden></label></div></div>
    <div>${rows || `<div class="empty">${esc(T('jEmpty'))}<div style="margin-top:14px"><button class="btn pri" data-jnew>+ ${esc(T('newTrade'))}</button></div></div>`}</div>
    <p class="sub" style="margin-top:16px">${esc(T('jSaved'))}</p></div>`;
  if (matchMedia('(max-width:1023px)').matches) $$('.jnew-m').forEach((b) => b.style.display = '');
  $('#jimp').addEventListener('change', importJ);
  $('#jtok').addEventListener('change', (e) => { S.jTok = e.target.value; pJournal(); });
}
function onTick() {
  if (S.route !== 'journal') return;
  const all = JR(); const vis = all.filter((x) => (S.jView === 'all' || !S.jView || x.kind === S.jView) && (!S.jTok || (x.cg || x.token) === S.jTok)); let unreal = 0, excl = 0;
  vis.forEach((x) => { if (!isOpenT(x)) return; const p = tradePnl(x); if (p.pnl == null) excl++; else unreal += p.pnl;
    const a = $(`[data-jp="${x.id}"]`), b = $(`[data-jq="${x.id}"]`);
    if (a) { a.textContent = usd(p.pnl); a.className = 'num ' + cls(p.pnl); } if (b) { b.textContent = pct(p.pct) + (p.r != null ? ' · ' + p.r.toFixed(2) + 'R' : ''); b.className = 'num sub ' + cls(p.pct); } });
  const u = $('#jUnreal'); if (u) { u.textContent = usd(unreal); u.className = 'v num ' + cls(unreal); }
  const ex = $('#jExcl'); if (ex) ex.textContent = excl ? TF('jExcl', excl) : '';
}
function tradeDialog(id) {
  const all = JR(); const t0 = tokBySym(S.sel) || S.cfg[0] || {};
  const x = all.find((r) => r.id === id) || { kind: S.jView === 'spot' ? 'spot' : 'perp', token: t0.symbol, cg: t0.coingecko, name: t0.name, logo: t0.logo, side: 'long', entry: '', margin: 100, lev: 1, qty: '', feeIn: 0, feeOut: 0, date: lYmd() };
  let pick = x.token ? { id: x.cg || null, sym: x.token, name: x.name || '', logo: x.logo } : null, kind = x.kind;
  const f = (k, lbl, type = 'number', opt = false, full = false, cl = '') => `<div class="fld ${full ? 'full' : ''} ${cl}"><label>${esc(lbl)}${opt ? ` <small>(${esc(T('optional'))})</small>` : ''}</label><input class="input" name="${k}" type="${type}" ${type === 'number' ? 'step="any" inputmode="decimal"' : ''} value="${esc(x[k] ?? '')}"></div>`;
  const qp = (t) => `<button type="button" class="res" data-jpick='${esc(JSON.stringify({ id: t.coingecko, sym: t.symbol, name: t.name, logo: t.logo }))}'>${logo(t, 'sm')}<b>${esc(t.symbol)}</b><span class="sub">${esc(t.name || '')}</span></button>`;
  const d = $('#dlg');
  d.innerHTML = `<form method="dialog" id="jform"><div class="dlg-h"><h2>${esc(id ? T('edit') : T('newTrade'))}</h2><button class="icon-btn" value="cancel" aria-label="close"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M7 7l10 10M17 7L7 17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button></div>
    <div class="dlg-b"><div class="fld full"><label>${esc(T('jKind'))}</label><div class="seg" style="display:flex;height:42px"><button type="button" style="flex:1" data-jk="perp" aria-pressed="${kind === 'perp'}" ${id ? 'disabled' : ''}>Perp</button><button type="button" style="flex:1" data-jk="spot" aria-pressed="${kind === 'spot'}" ${id ? 'disabled' : ''}>Spot</button></div></div>
      <div class="fld full"><label>${esc(T('token'))}</label><div id="jPick" class="pfpick"></div><input class="input" id="jq" placeholder="${esc(T('pfSearch'))}" autocomplete="off"><div class="results" id="jres"><div class="sub" style="padding:4px 0">${esc(T('jQuick'))}</div>${S.cfg.map(qp).join('')}</div></div>
      <div class="fld kp"><label>${esc(T('side'))}</label><div class="seg" style="display:flex;height:42px"><button type="button" style="flex:1" data-side="long" aria-pressed="${x.side !== 'short'}">Long</button><button type="button" style="flex:1" data-side="short" aria-pressed="${x.side === 'short'}">Short</button></div><input type="hidden" name="side" value="${x.side || 'long'}"></div>
      <div class="fld ks"><label>${esc(T('side'))}</label><div class="seg" style="display:flex;height:42px"><button type="button" style="flex:1" aria-pressed="true">${esc(T('jBuy'))}</button></div></div>
      <div class="fld full"><label>${esc(T('entry'))} <small id="jlive"></small></label><input class="input" name="entry" type="number" step="any" inputmode="decimal" value="${esc(x.entry ?? '')}"></div>
      ${f('margin', T('margin'), 'number', false, false, 'kp')}<div class="fld kp"><label>${esc(T('lev'))}</label><input class="input" name="lev" type="number" step="any" min="1" inputmode="decimal" value="${esc(x.lev ?? 1)}"></div>
      <div class="fld full kp"><div class="levp">${[1, 2, 3, 5, 10, 20].map((n) => `<button type="button" data-lev="${n}">${n}x</button>`).join('')}</div></div>
      ${f('qty', T('jQty'), 'number', false, false, 'ks')}<div class="fld ks"><label>${esc(T('jUsd'))}</label><input class="input" name="usdsz" type="number" step="any" inputmode="decimal" value="${x.kind === 'spot' && x.qty && x.entry ? +(x.qty * x.entry).toFixed(2) : ''}"></div>
      <div class="fld full jcalc" id="jcalc"></div>
      ${f('sl', T('sl'), 'number', true, false, 'kp')}${f('tp', T('tp'), 'number', true, false, 'kp')}${f('feeIn', T('jFeeIn'))}${f('feeOut', T('jFeeOut'))}${f('date', T('date'), 'date')}
      <div class="fld"><label><span class="kp">${esc(T('closePx'))}</span><span class="ks">${esc(T('jSellPx'))}</span> <small>(${esc(T('optional'))})</small></label><input class="input" name="close" type="number" step="any" inputmode="decimal" value="${esc(x.close ?? '')}"></div>
      <div class="fld full"><label>${esc(T('notes'))} <small>(${esc(T('optional'))})</small></label><textarea class="input" name="notes">${esc(x.notes || '')}</textarea></div>
      <p class="sub full ks" style="grid-column:1/-1">${esc(T('jSpotNote'))}</p></div>
    <div class="dlg-f">${id ? `<button type="button" class="btn ghost danger sp" data-jdel="${id}">${esc(T('del'))}</button>` : ''}${id && isOpenT(x) ? `<button type="button" class="btn" data-jclose>${esc(T('closeTrade'))}</button>` : ''}<button class="btn ghost" value="cancel">${esc(T('cancel'))}</button><button class="btn pri" value="ok">${esc(T('save'))}</button></div></form>`;
  const fm = $('#jform'); let curLive = null, tokChanged = false, tmr;
  const showKind = () => { $$('.kp', fm).forEach((e) => e.style.display = kind === 'perp' ? '' : 'none'); $$('.ks', fm).forEach((e) => e.style.display = kind === 'spot' ? '' : 'none'); $$('[data-jk]', fm).forEach((b) => b.setAttribute('aria-pressed', b.dataset.jk === kind)); };
  const calc = () => { const e = +fm.entry.value, ex = +fm.close.value || curLive, fee = (+fm.feeIn.value || 0) + (+fm.close.value ? (+fm.feeOut.value || 0) : 0); let pl = '–', ro = '–', c = '';
    if (kind === 'spot') { const q = +fm.qty.value;
      if (e > 0 && q > 0 && ex) { const p = q * (ex - e) - fee; pl = usd(p); ro = pct(p / (q * e) * 100); c = cls(p); }
      $('#jcalc').innerHTML = `<div><span>${esc(T('jUsd'))}</span><b class="num">${e > 0 && q > 0 ? '$' + (q * e).toLocaleString('en-US', { maximumFractionDigits: 2 }) : '–'}</b></div><div><span>${esc(T('pnl'))} (${esc(T('jFees'))} −)</span><b class="num ${c}">${pl}</b></div><div><span>%</span><b class="num ${c}">${ro}</b></div>`; return; }
    const m = +fm.margin.value, l = Math.max(1, +fm.lev.value || 1), sd = fm.side.value; const sz = m * l;
    $$('[data-lev]', fm).forEach((b) => b.setAttribute('aria-pressed', +b.dataset.lev === l));
    if (e > 0 && m > 0 && ex) { const p = (sd === 'short' ? -1 : 1) * (ex / e - 1) * sz - fee; pl = usd(p); ro = pct(p / m * 100); c = cls(p); }
    const lq = e > 0 ? liqPx(e, l, sd) : null;
    $('#jcalc').innerHTML = `<div><span>${esc(T('posSize'))}</span><b class="num">${m > 0 ? '$' + sz.toLocaleString('en-US', { maximumFractionDigits: 2 }) : '–'}</b></div><div><span>${esc(T('estLiq'))}</span><b class="num">${lq ? px(lq) : '–'}</b></div><div><span>${esc(T('pnl'))}</span><b class="num ${c}">${pl}</b></div><div><span>ROE</span><b class="num ${c}">${ro}</b></div>`; };
  const setLive = async (fill) => { if (!pick) return; const id0 = pick.id; $('#jlive').textContent = '…'; const p = id0 ? await fetchPxId(id0) : livePx(pick.sym); if (!pick || pick.id !== id0) return; curLive = p;
    $('#jlive').textContent = p ? `· ${T('liveHint')} ${px(p)}` : `· ${T('jNoLive')}`; if (fill && p) fm.entry.value = +p.toPrecision(6); calc(); };
  const setPick = (p, fill) => { pick = p; $('#jPick').innerHTML = p ? `<b>${esc(p.sym)}</b> ${esc(p.name || '')}` : `<span class="sub">${esc(T('jPickTok'))}</span>`; $$('[data-jpick]', fm).forEach((b) => b.setAttribute('aria-pressed', JSON.parse(b.dataset.jpick).id === (p && p.id))); setLive(fill); };
  const syncUsd = () => { const e = +fm.entry.value, q = +fm.qty.value; if (e > 0 && q > 0) fm.usdsz.value = +(q * e).toFixed(2); };
  fm.entry.addEventListener('input', () => { syncUsd(); calc(); });
  fm.qty.addEventListener('input', () => { syncUsd(); calc(); });
  fm.usdsz.addEventListener('input', () => { const e = +fm.entry.value, u = +fm.usdsz.value; if (e > 0 && u > 0) fm.qty.value = +(u / e).toPrecision(10); calc(); });
  ['margin', 'lev', 'close', 'feeIn', 'feeOut'].forEach((k) => fm[k].addEventListener('input', calc));
  $('#jq').addEventListener('input', (e) => { clearTimeout(tmr); const q = e.target.value.trim(); if (q.length < 2) return; tmr = setTimeout(async () => {
    try { const r = await getJSON(`${CG}/search?query=${encodeURIComponent(q)}`); $('#jres').innerHTML = r.coins.slice(0, 8).map((c) => `<button type="button" class="res" data-jpick='${esc(JSON.stringify({ id: c.id, sym: c.symbol.toUpperCase(), name: c.name, logo: c.large || c.thumb }))}'><img class="logo sm" src="${esc(c.thumb)}" alt=""><b>${esc(c.symbol.toUpperCase())}</b><span class="sub">${esc(c.name)}</span></button>`).join('') || `<p class="sub">–</p>`; } catch (er) {} }, 350); });
  showKind(); setPick(pick, !id && !x.entry); calc();
  fm.addEventListener('click', (e) => { const lv = e.target.closest('[data-lev]'); if (lv) { fm.lev.value = lv.dataset.lev; calc(); }
    const jp = e.target.closest('[data-jpick]'); if (jp) { tokChanged = true; setPick(JSON.parse(jp.dataset.jpick), !fm.entry.value || !id); }
    const k = e.target.closest('[data-jk]'); if (k && !id) { kind = k.dataset.jk; showKind(); calc(); }
    const s = e.target.closest('[data-side]'); if (s) { fm.side.value = s.dataset.side; $$('[data-side]', fm).forEach((b) => b.setAttribute('aria-pressed', b === s)); calc(); }
    if (e.target.closest('[data-jclose]')) { const p = curLive || jLive(x); if (p) fm.close.value = +p.toPrecision(6); fm.close.focus(); }
    const del = e.target.closest('[data-jdel]'); if (del && confirm(T('confirmDel'))) { JRset(JR().filter((r) => r.id !== id)); d.close(); pJournal(); } });
  d.onclose = () => { if (d.returnValue !== 'ok' || !pick) return; const v = Object.fromEntries(new FormData(fm)); if (!(+v.entry > 0)) return;
    const base = { id: id || Date.now().toString(36), kind, token: pick.sym, cg: pick.id || null, name: pick.name || '', logo: pick.logo || '', entry: +v.entry, feeIn: Math.max(0, +v.feeIn || 0), feeOut: Math.max(0, +v.feeOut || 0), date: v.date, close: v.close ? +v.close : null, notes: v.notes.trim(),
      manual: id && !tokChanged ? !!x.manual : !curLive };
    base.cdate = base.close != null ? (x.cdate && x.close != null ? x.cdate : lYmd()) : null;
    let rec;
    if (kind === 'spot') { if (!(+v.qty > 0)) return; rec = { ...base, side: 'long', qty: +v.qty, size: +v.qty * base.entry }; }
    else { if (!(+v.margin > 0)) return; const lev = Math.max(1, +v.lev || 1); rec = { ...base, side: v.side, margin: +v.margin, lev, size: +v.margin * lev, sl: v.sl ? +v.sl : null, tp: v.tp ? +v.tp : null }; }
    const a = JR(); const i = a.findIndex((r) => r.id === rec.id); if (i >= 0) a[i] = rec; else a.push(rec); JRset(a); if (rec.close) S.jFilter = 'closed'; pJournal(); };
  d.returnValue = ''; d.showModal();
}
function exportJ() { const b = new Blob([JSON.stringify({ app: 'kms-capital', version: 2, trades: JR() }, null, 1)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `kms-capital-journal-${lYmd()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
function importJData(j) { const tr = Array.isArray(j) ? j : j && j.trades; if (!Array.isArray(tr)) throw 0;
  const a = JR(); const ids = new Set(a.map((x) => x.id)); const add = tr.filter((x) => x && x.token && x.entry && !ids.has(x.id)).map(jMig); JRset(a.concat(add)); return add.length; }
async function importJ(e) {
  const f = e.target.files[0]; if (!f) return;
  try { const n = importJData(JSON.parse(await f.text())); toast(T('imported')(n)); pJournal(); } catch (err) { toast(T('badFile')); }
}

/* ---------- LEARN / SETTINGS ---------- */
function pSettings() {
  const th = store.get('cw-theme-v', 'auto');
  $('#main').innerHTML = `<div class="page narrow">${pageHead(T('settings'))}<div class="set">
    <div><div class="l"><b>${esc(T('language'))}</b><small>English · ภาษาไทย</small></div><div class="seg"><button data-lang="en" aria-pressed="${LANG === 'en'}">English</button><button data-lang="th" aria-pressed="${LANG === 'th'}">ไทย</button></div></div>
    <div><div class="l"><b>${esc(T('theme'))}</b></div><div class="seg">${['auto', 'light', 'dark'].map((k) => `<button data-theme="${k}" aria-pressed="${th === k}">${esc(T(k))}</button>`).join('')}</div></div>
    <div><div class="l"><b>${esc(T('about'))}</b><small>${esc(T('aboutTxt'))}</small></div></div>
    <div><div class="l"><b>${esc(T('sources'))}</b><small>${esc(T('srcLine'))}</small></div></div>
    <div><div class="l"><b>${esc(XL('Something wrong?', 'เจอปัญหา?'))}</b><small>${esc(XL('Opens a GitHub issue with this page, the site version and your browser filled in. You can read and edit it before sending.', 'เปิดหน้าแจ้งปัญหาบน GitHub โดยกรอกหน้าเว็บ เวอร์ชัน และเบราว์เซอร์ไว้ให้ อ่านและแก้ไขได้ก่อนส่ง'))}</small></div>${reportBtn()}</div>
    <div><div class="l"><b>${esc(T('version'))}</b><small>${VERSION} · ${esc(T('analysisAt'))} ${esc(fmtUpdated(S.judg && S.judg.updated))}</small></div></div></div>
    <p class="nfa" style="margin-top:20px">${esc(T('nfa'))}</p></div>`;
}
function applyTheme(k) {
  const r = document.documentElement; if (k === 'auto') delete r.dataset.theme; else r.dataset.theme = k;
  try { localStorage.setItem('cw-theme', k); } catch (e) {} store.set('cw-theme-v', k);
  const dark = k === 'dark' || (k === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  $('#tcLight').content = $('#tcDark').content = dark ? '#0c0c0d' : '#fafaf9'; if (k === 'auto') { $('#tcLight').content = '#fafaf9'; $('#tcDark').content = '#0c0c0d'; }
}

/* ---------- events ---------- */
function select(sym) {
  S.sel = sym; try { localStorage.setItem('cw-sel', sym); } catch (e) {}
  $$('.ov tbody tr').forEach((r) => r.classList.toggle('sel', r.dataset.sel === sym)); renderDetail();
}
document.addEventListener('click', (e) => {
  if (e.target.closest('.ui-help')) return;
  const q = (s) => e.target.closest(s);
  let el;
  if ((el = q('[data-gear]'))) { closeLang(); const m = $('#gearMenu'); if (m.hidden) openGear(el); else closeGear(); return; }
  if (!q('#gearMenu') && !$('#gearMenu').hidden) closeGear();
  if ((el = q('p.what')) && matchMedia('(max-width:767px)').matches) { el.classList.toggle('open'); return; } // v104: the coin blurb is two lines on a phone; a tap shows the rest
  if ((el = q('[data-langm]'))) { const m = $('#langMenu'); if (m.hidden) openLang(el); else closeLang(); return; }
  if (!q('#langMenu') && !$('#langMenu').hidden) closeLang();
  if ((el = q('[data-sel]'))) { const fromTable = !el.hasAttribute('data-chip'); select(el.dataset.sel); if (fromTable) $('#detail').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  if ((el = q('[data-tab]'))) { S.tab = el.dataset.tab; $$('[data-tab]').forEach((x) => x.setAttribute('aria-selected', x.dataset.tab === S.tab)); return renderTab(tokBySym(S.sel)); }
  if ((el = q('[data-tf]'))) { S.tf = el.dataset.tf; return renderTab(tokBySym(S.sel)); }
  if (q('[data-fngretry]')) { S.errors.fng = null; renderMarketTop(); loadGlobal().then(() => { if (S.route === 'markets') renderMarketTop(); }); return; }
  if ((el = q('[data-retry]'))) { const t = tokBySym(el.dataset.retry); t.err = null; render(); loadToken(t).then(() => render(true)); return; }
  if ((el = q('[data-refresh]'))) return refreshAll(true);
  if ((el = q('[data-roto]'))) { S.roPick = el.dataset.roto; return; } // v84: Rotation opens with this coin picked (rotation.js reads S.roPick)
  if ((el = q('[data-volto]'))) { if (S.sc) { S.sc.preset = el.dataset.volto; store.set('kms-screener', S.sc); } return; }
  if ((el = q('[data-tdgo="vol"]'))) { const sq = TD.vol && Object.values(TD.vol.coins || {}).some((x) => x.sqz); if (S.sc && sq) { S.sc.preset = 'sqz'; store.set('kms-screener', S.sc); } return; }
  if ((el = q('[data-lang]'))) { const fromMenu = !!q('#langMenu'), btn = LANG_BTN; closeLang(); LANG = el.dataset.lang; try { localStorage.setItem('cw-lang', LANG); } catch (er) {} const d = $('#detail'); if (d) d.dataset.sym = ''; render(); if (fromMenu && btn && btn.isConnected) btn.focus(); return; }
  if ((el = q('[data-theme]')) && el.tagName === 'BUTTON') { const k = el.dataset.theme, go = () => { applyTheme(k); render(); }; if (typeof moTheme === 'function') moTheme(go); else go(); return; }
  if ((el = q('[data-mv]'))) { const [i, dd] = el.dataset.mv.split(':').map(Number); const a = S.cfg; [a[i], a[i + dd]] = [a[i + dd], a[i]]; saveCfg(); pWatchlist(); return; }
  if ((el = q('[data-rm]'))) { const s = el.dataset.rm; if (S.cfg.length <= 1) return; S.cfg = S.cfg.filter((t) => t.symbol !== s); if (S.sel === s) S.sel = S.cfg[0].symbol; saveCfg(); syncWS(); toast(T('removed')(s)); pWatchlist(); return; }
  if ((el = q('[data-add]'))) return addToken(JSON.parse(el.dataset.add));
  if ((el = q('[data-reset]'))) { S.cfg = S.defaults.map((t) => ({ ...t })); try { localStorage.removeItem('cw-tokens'); } catch (er) {} toast(T('resetDone')); pWatchlist(); Promise.all(S.cfg.map(loadToken)).then(syncWS); return; }
  if ((el = q('[data-cf]'))) { S.calFilter = el.dataset.cf; return pCalendar(); }
  if (q('[data-cmine]')) { S.calMine = !S.calMine; store.set('cw-calmine', S.calMine); return pCalendar(); }
  if (q('[data-cpast]')) { S.calPast = !S.calPast; return pCalendar(); }
  if (q('[data-creset]')) { S.calFilter = 'all'; S.calMine = false; store.set('cw-calmine', false); return pCalendar(); }
    if ((el = q('[data-cm]'))) { const n = +el.dataset.cm; if (!n) { S.calMonth = lYmd().slice(0, 7); S.calPick = null; } else { const [y, m] = S.calMonth.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); S.calMonth = d.toISOString().slice(0, 7); S.calPick = null; } return pCalendar(); }
  if ((el = q('[data-day]'))) { const k = el.dataset.day; S.calPick = S.calPick === k ? null : k; if (k.slice(0, 7) !== S.calMonth) S.calMonth = k.slice(0, 7); pCalendar(); if (S.calPick) { const r = $(`[data-cday="${k}"]`); if (r) r.scrollIntoView({ behavior: 'smooth', block: 'center' }); else toast(T('noEvents')); } return; }
  if ((el = q('[data-jf]'))) { S.jFilter = el.dataset.jf; return pJournal(); }
  if ((el = q('[data-jv]'))) { S.jView = el.dataset.jv; store.set('cw-jview', S.jView); return pJournal(); }
  if ((el = q('[data-jnew]'))) return tradeDialog(null);
  if ((el = q('[data-jedit]'))) return tradeDialog(el.dataset.jedit);
  if ((el = q('[data-jexp]'))) return exportJ();
});
function openGear(btn) { const m = $('#gearMenu'), r = btn.getBoundingClientRect(); m.hidden = false; m.style.top = (r.bottom + 6 > innerHeight - 260 ? Math.max(8, r.top - m.offsetHeight - 6) : r.bottom + 6) + 'px'; m.style.left = Math.max(8, Math.min(innerWidth - m.offsetWidth - 8, r.right - m.offsetWidth)) + 'px'; $$('[data-gear]').forEach((b) => b.setAttribute('aria-expanded', 'true')); }
function closeGear() { const m = $('#gearMenu'); if (m) m.hidden = true; $$('[data-gear]').forEach((b) => b.setAttribute('aria-expanded', 'false')); }
/* v112 price alerts: kept on this device (localStorage cw-alerts), checked on every live price tick, so they work while the site is open in a
   tab (it may be in the background). A hit shows a toast and, with permission, a system notification; it fires once. UI: coinact.js. */
const alLoad = () => { try { const a = JSON.parse(localStorage.getItem('cw-alerts') || '[]'); return Array.isArray(a) ? a.filter((x) => x && x.sym && x.px > 0 && (x.dir === 'above' || x.dir === 'below')) : []; } catch (e) { return []; } };
let ALERTS = alLoad();
const alSave = () => { try { localStorage.setItem('cw-alerts', JSON.stringify(ALERTS)); } catch (e) { /* private mode: kept for this visit */ } alMark(); };
addEventListener('storage', (e) => { if (e.key === 'cw-alerts') { ALERTS = alLoad(); alMark(); } });
const alHits = (a, price) => (a.dir === 'above' ? price >= a.px : price <= a.px);
function alCheck(t, price) {
  let hit = false;
  ALERTS.forEach((a) => { if (a.hit || a.sym !== t.symbol || !alHits(a, price)) return; a.hit = Date.now(); a.hitPx = price; hit = true; alFire(a, price); });
  if (hit) alSave();
}
function alFire(a, price) {
  const msg = `${a.sym} ${a.dir === 'above' ? XL('rose above', 'ขึ้นเหนือ') : XL('fell below', 'ลงต่ำกว่า')} ${px(a.px)} · ${XL('now', 'ตอนนี้')} ${px(price)}`;
  toast('🔔 ' + msg);
  try { if (navigator.vibrate) navigator.vibrate([90, 50, 90]); } catch (e) { /* no vibration */ }
  try {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const opt = { body: msg, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'cw-al-' + a.id, data: { url: location.href.split('#')[0] + '#/markets/' + a.sym } };
    if (navigator.serviceWorker && navigator.serviceWorker.controller) navigator.serviceWorker.ready.then((r) => r.showNotification('KMS Capital', opt)).catch(() => { /* blocked */ });
    else new Notification('KMS Capital', opt);
  } catch (e) { /* notifications not available */ }
}
/* the Alert button on a coin page shows how many alerts are waiting */
function alMark() { $$('[data-alert]').forEach((b) => { const n = ALERTS.filter((a) => a.sym === b.dataset.alert && !a.hit).length; b.classList.toggle('on', n > 0); const i = b.querySelector('.n'); if (i) i.textContent = n ? String(n) : ''; }); }
const coinActL = (fn) => loadJS('coinact').then(fn).catch((e) => toast(e.message));
document.addEventListener('click', (e) => { const el = e.target.closest && e.target.closest('[data-share],[data-alert]'); if (!el) return; e.preventDefault();
  if (el.dataset.share) coinActL(() => shOpen(el.dataset.share)); else coinActL(() => alOpen(el.dataset.alert, el)); });
/* v111 report a problem: opens a prefilled GitHub issue (the visitor sees and can edit everything before sending; a GitHub account is needed).
   It carries the page, site version, language, theme, screen, browser and the last few script errors on this page, nothing else. */
const ERRS = [];
const errPush = (m) => { m = String(m || '').replace(/https?:\/\/[^\s)]+\/(min\/)?/g, '').slice(0, 200); if (m && ERRS[ERRS.length - 1] !== m) { ERRS.push(m); if (ERRS.length > 5) ERRS.shift(); } };
addEventListener('error', (e) => { if (e.message) errPush(`${e.message} (${(e.filename || '').split('/').pop().split('?')[0]}:${e.lineno || 0})`); });
addEventListener('unhandledrejection', (e) => errPush('Unhandled: ' + ((e.reason && e.reason.message) || e.reason)));
function reportURL() {
  const pg = location.hash || '#/markets', tab = S.route === 'markets' ? ` (${S.sel || ''} · ${S.tab})` : '';
  const body = `**What happened?** (ภาษาไทยได้)\n\n\n**What did you expect?**\n\n\n---\n- Page: ${pg}${tab}\n- Site version: v${ASSETV}\n- Language: ${LANG} · theme: ${store.get('cw-theme-v', 'auto')}\n- Screen: ${innerWidth}×${innerHeight} @${devicePixelRatio || 1}x\n- Browser: ${navigator.userAgent}\n- Recent errors on this page: ${ERRS.length ? '\n' + ERRS.map((x) => '  - `' + x.replace(/`/g, "'") + '`').join('\n') : 'none'}\n`;
  return 'https://github.com/nongbirb/crypto-watch/issues/new?' + new URLSearchParams({ title: `Problem on ${pg.replace(/^#\//, '') || 'markets'}: `, body });
}
document.addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('a[data-report]'); if (a) a.href = reportURL(); });
const reportBtn = (cls = 'btn') => `<a class="${cls}" data-report href="https://github.com/nongbirb/crypto-watch/issues/new" target="_blank" rel="noopener">${esc(XL('Report a problem', 'แจ้งปัญหา'))}</a>`;
/* v111 search (search.js, loaded on first use): header button, Ctrl+K / Cmd+K, or "/" outside a text field */
const srOpenL = () => loadJS('search').then(() => srOpen()).catch((e) => toast(e.message));
document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('[data-search]')) { e.preventDefault(); srOpenL(); } });
addEventListener('keydown', (e) => { const typing = /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '') || (document.activeElement || {}).isContentEditable;
  if (((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') || (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey)) { if (typeof SR !== 'undefined' && SR.open) return; e.preventDefault(); srOpenL(); } });
addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeGear(); if (!$('#langMenu').hidden) { closeLang(); if (LANG_BTN) LANG_BTN.focus(); } } });
/* v82 language menu: native names, the current one checked; arrow keys move, Esc closes and returns focus to the globe */
let LANG_BTN = null;
function openLang(btn) { closeGear(); const m = $('#langMenu'); LANG_BTN = btn;
  const it = [['en', 'English', XL('English', 'อังกฤษ')], ['th', 'ไทย', XL('Thai', 'ภาษาไทย')]];
  m.innerHTML = `<div class="lm-h">${esc(XL('Language', 'ภาษา'))}</div>` + it.map(([k, n, sub]) => `<button type="button" role="menuitemradio" aria-checked="${LANG === k}" data-lang="${k}" lang="${k}"><span class="lm-n">${n}</span><span class="lm-s">${esc(sub)}</span><svg class="lm-c" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`).join('');
  m.hidden = false; const r = btn.getBoundingClientRect(), side = !!btn.closest('.side');
  m.style.top = r.bottom + 6 + 'px'; m.style.left = Math.max(8, Math.min(innerWidth - m.offsetWidth - 8, side ? r.left : r.right - m.offsetWidth)) + 'px';
  btn.setAttribute('aria-expanded', 'true'); const cur = m.querySelector('[aria-checked="true"]'); if (cur) cur.focus(); }
function closeLang() { const m = $('#langMenu'); if (m) m.hidden = true; $$('[data-langm]').forEach((b) => b.setAttribute('aria-expanded', 'false')); }
document.addEventListener('keydown', (e) => { const m = $('#langMenu'); if (!m || m.hidden || !m.contains(document.activeElement)) return; const b = [...m.querySelectorAll('[data-lang]')], i = b.indexOf(document.activeElement);
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); b[(i + (e.key === 'ArrowDown' ? 1 : -1) + b.length) % b.length].focus(); } else if (e.key === 'Tab') closeLang(); });
addEventListener('resize', closeLang, { passive: true });
addEventListener('hashchange', route);
addEventListener('scroll', () => $('#top').classList.toggle('scrolled', scrollY > 4), { passive: true });
addEventListener('online', () => { renderStatus(); refreshAll(); });
addEventListener('offline', renderStatus);
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - S.lastOk > 60e3) refreshAll(); });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (S.route === 'markets') { const d = $('#detail'); if (d) d.dataset.sym = ''; renderDetail(); } });

/* ---------- boot ---------- */
(async function boot() {
  applyTheme(store.get('cw-theme-v', (() => { try { return localStorage.getItem('cw-theme') || 'auto'; } catch (e) { return 'auto'; } })()));
  { const m = location.hash.match(/^#\/(\w+)(?:\/(\w+))?/) || []; S.route = ROUTES.includes(m[1]) ? m[1] : 'markets'; if (S.route === 'onchain') S.sub = m[2] || 'chains'; }
  try { S.defaults = (await getJSON('tokens.json?ts=' + Date.now())).tokens.map((t) => ({ ...t, logo: t.logo || `icons/tokens/${t.symbol.toLowerCase()}.png` })); }
  catch (e) { $('#main').innerHTML = `<p class="err">tokens.json: ${esc(e.message)} <button onclick="location.reload()">Reload</button></p>`; return; }
  const saved = store.get('cw-tokens', null);
  S.cfg = (Array.isArray(saved) && saved.length ? saved : S.defaults).map((t) => ({ ...t }));
  // v49: one-time add of ETH (directly below BTC) to customised lists saved before ETH joined tokens.json; a later removal sticks.
  if (Array.isArray(saved) && saved.length && !store.get('cw-mig-eth', false)) { const e = S.defaults.find((t) => t.symbol === 'ETH');
    if (e && !S.cfg.some((t) => t.symbol === 'ETH')) { S.cfg.splice(S.cfg.findIndex((t) => t.symbol === 'BTC') + 1, 0, { ...e }); saveCfg(); } store.set('cw-mig-eth', true); }
  const ss = (() => { try { return localStorage.getItem('cw-sel'); } catch (e) { return null; } })();
  S.sel = tokBySym(ss) ? ss : S.cfg[0]?.symbol; deepLink(location.hash.match(/^#\/(\w+)(?:\/(\w+))?/) || []); S.jump = false;
  render(); await refreshAll();
  setInterval(refreshCandles, 60e3);
  setInterval(() => { if (!document.hidden) Promise.all([loadCG(), loadGlobal()]).then(() => { if (S.route === 'markets') { renderMarketTop(); } }); }, 5 * 60e3);
  setInterval(renderStatus, 5e3);
  if ('serviceWorker' in navigator && location.protocol !== 'file:') { const had = !!navigator.serviceWorker.controller; let rl = false; navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !rl) { rl = true; const b = document.createElement('button'); b.className = 'upd-bar'; b.type = 'button'; b.textContent = XL('New version available — tap to refresh', 'มีเวอร์ชันใหม่ — แตะเพื่อรีเฟรช'); b.onclick = () => location.reload(); document.body.appendChild(b); } }); navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => { r.update().catch(() => {}); document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); }); }).catch(() => {}); }
})();
/* a1: header tooltips on every render; chip rows lose their edge fade once scrolled to the end. */
{ let raf = 0; const mainEl = document.getElementById('main');
  const chipEnds = () => document.querySelectorAll('#main .filters, #main .chips').forEach((el) => el.classList.toggle('end', el.scrollLeft + el.clientWidth >= el.scrollWidth - 4));
  if (mainEl) new MutationObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { applyTips(mainEl); chipEnds(); }); }).observe(mainEl, { childList: true, subtree: true });
  document.addEventListener('scroll', (e) => { const t = e.target; if (t && t.classList && (t.classList.contains('filters') || t.classList.contains('chips'))) t.classList.toggle('end', t.scrollLeft + t.clientWidth >= t.scrollWidth - 4); }, { capture: true, passive: true });
  addEventListener('resize', chipEnds, { passive: true }); }

// Tap/focus disclosures, also usable without a mouse.
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') document.querySelectorAll('.ui-help[open]').forEach((d) => d.removeAttribute('open')); });
document.addEventListener('click', (e) => { document.querySelectorAll('.ui-help[open]').forEach((d) => { if (!d.contains(e.target)) d.removeAttribute('open'); }); });
