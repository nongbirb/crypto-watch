/* KMS Capital – Order flow tab (v94, v95: cost to trade now, live liquidations). Live, in the browser, from the venues' public feeds; nothing is stored.
   Taker flow: every trade on Binance USDⓈ-M, Bybit linear, OKX swap and Hyperliquid perps (WebSocket), with the buyer or seller as the
   aggressor; recent trades are read once (REST) so the first numbers are not empty, and each window says how much of it was seen.
   Book pressure: the resting bids and asks within ±0.5 / 1 / 2 % of each venue's own mid, from each venue's deepest public snapshot
   (Binance 1,000 levels, Bybit 500, OKX full book up to 5,000, Hyperliquid grouped levels at 4 and 3 significant figures, because its
   plain book is 20 levels: about ±0.05 % on BTC). A venue whose book does not reach a range is named on it, not guessed. */
'use strict';
const OFC = (() => {
  const BW = 0.25, NB = 8, WINS = [60e3, 300e3, 900e3], KEEP = 900e3;
  /* a snapshot side's reach in % from mid; a side that returned fewer levels than asked is the whole book */
  const reach = (lv, mid, lim) => (!lv.length ? 0 : lv.length < lim ? Infinity : Math.abs(lv[lv.length - 1][0] / mid - 1) * 100);
  /* venue = { mid, books: [{ lim, bids: [[px, usd]], asks }] } finest first -> per side NB bins of BW %, and how far it reaches */
  function vbins(V) {
    const out = { bid: Array(NB).fill(0), ask: Array(NB).fill(0), rBid: 0, rAsk: 0 };
    [['bid', 'bids', 'rBid'], ['ask', 'asks', 'rAsk']].forEach(([k, lk, rk]) => {
      const bk = V.books.map((b) => ({ lv: b[lk], r: reach(b[lk], V.mid, b.lim) })).filter((b) => b.lv.length);
      out[rk] = Math.max(0, ...bk.map((b) => b.r));
      for (let i = 0; i < NB; i++) {
        const lo = i * BW, hi = (i + 1) * BW, b = bk.find((x) => x.r >= hi) || null; if (!b) continue; // a bin is filled only by a snapshot that reaches past it
        b.lv.forEach(([p, usd]) => { const d = Math.round(Math.abs(p / V.mid - 1) * 100 * 1e9) / 1e9; if (d >= lo && d < hi) out[k][i] += usd; });
      }
    });
    return out;
  }
  /* venues: { name: { mid, books } } -> combined bins, per-venue bins, and which venues fall short of each range */
  function book(venues) {
    const per = {}, bid = Array(NB).fill(0), ask = Array(NB).fill(0);
    Object.entries(venues).forEach(([n, V]) => { if (!V || !V.mid || !V.books || !V.books.length) return; const b = vbins(V); per[n] = b; for (let i = 0; i < NB; i++) { bid[i] += b.bid[i]; ask[i] += b.ask[i]; } });
    const depth = (r) => { const k = Math.round(r / BW); const s = (a) => a.slice(0, k).reduce((x, y) => x + y, 0);
      return { r, bid: s(bid), ask: s(ask), short: Object.keys(per).filter((n) => Math.min(per[n].rBid, per[n].rAsk) < r - 1e-9) }; };
    const med = (a) => { const s = a.filter((x) => x > 0).sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : 0; }; // lower median: with two filled bins a wall is not compared with itself
    const walls = []; [['bid', bid], ['ask', ask]].forEach(([s, a]) => { const m = med(a), tot = a.reduce((x, y) => x + y, 0);
      a.forEach((v, i) => { if (tot > 0 && v >= 2 * m && v >= 0.2 * tot) walls.push({ s, i, usd: v, d: (i + 0.5) * BW }); }); });
    walls.sort((a, b) => a.d - b.d || b.usd - a.usd);
    return { bid, ask, per, depth, walls, venues: Object.keys(per) };
  }
  /* trades: [{ t, usd, b: 1 buy / 0 sell, px, v }] ascending-ish. since: time from which every connected venue was seen. */
  function flow(tr, now, w, since) {
    const from = now - w; let buy = 0, sell = 0, n = 0;
    for (let i = tr.length - 1; i >= 0; i--) { const x = tr[i]; if (x.t < from) { if (x.t < from - 60e3) break; continue; } if (x.t > now) continue; n++; if (x.b) buy += x.usd; else sell += x.usd; }
    const seen = Math.max(0, Math.min(w, now - Math.max(from, since)));
    return { w, buy, sell, n, net: buy - sell, share: buy + sell > 0 ? buy / (buy + sell) * 100 : null, seen, full: seen >= w - 1e3 };
  }
  const q = (a, p) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
  /* a "big" trade: the largest 1 % of the last 15 minutes, never under $10k (a few hundred trades are needed for the percentile) */
  const bigCut = (tr, now) => { const u = tr.filter((x) => x.t >= now - KEEP).map((x) => x.usd); return Math.max(1e4, u.length >= 300 ? q(u, 0.99) : 0); };
  /* cumulative net taker volume and price, one point per step since max(now - span, since) */
  function cvd(tr, now, span, step, since) {
    const t0 = Math.max(now - span, since), n = Math.max(1, Math.ceil((now - t0) / step)), net = Array(n).fill(0), pv = Array(n).fill(0), vv = Array(n).fill(0);
    tr.forEach((x) => { if (x.t < t0 || x.t > now) return; const i = Math.min(n - 1, Math.floor((x.t - t0) / step)); net[i] += x.b ? x.usd : -x.usd; pv[i] += x.px * x.usd; vv[i] += x.usd; });
    let c = 0, lp = null; return net.map((v, i) => { c += v; if (vv[i] > 0) lp = pv[i] / vv[i]; return { t: t0 + (i + 1) * step, c, px: lp }; }).filter((p) => p.px != null);
  }
  /* v95 cost to trade now: the average fill of a market order of usd notional, walking best-first [px, usd] levels; slippage in % from mid,
     null when the levels run out before the order is filled */
  const SIZES = [1e4, 1e5, 1e6];
  function cost(lv, mid, usd, buy) {
    let rem = usd, qty = 0;
    for (const [p, u] of lv) { const take = Math.min(rem, u); qty += take / p; rem -= take; if (rem <= 1e-9) break; }
    if (rem > 1e-6 || !qty) return null;
    const avg = usd / qty; return Math.max(0, (buy ? avg / mid - 1 : 1 - avg / mid) * 100);
  }
  /* a venue's slippage from its finest snapshot deep enough for the order; approx when only a grouped (coarser) snapshot was */
  function vcost(V, usd, buy) {
    if (!V || !V.mid || !V.books) return null;
    for (let i = 0; i < V.books.length; i++) { const r = cost(buy ? V.books[i].asks : V.books[i].bids, V.mid, usd, buy); if (r != null) return { slip: r, approx: i > 0 }; }
    return { slip: null };
  }
  /* v95 live liquidations [{ t, usd, long }] in a window; only those after since, when every liquidation feed was open, are counted */
  function liq(lq, now, w, since) {
    const from = Math.max(now - w, since); let long = 0, short = 0, n = 0;
    lq.forEach((x) => { if (x.t < from || x.t > now) return; n++; if (x.long) long += x.usd; else short += x.usd; });
    const seen = Math.max(0, Math.min(w, now - from));
    return { w, long, short, n, seen, full: seen >= w - 1e3 };
  }
  return { BW, NB, WINS, KEEP, SIZES, vbins, book, flow, bigCut, cvd, reach, cost, vcost, liq };
})();
if (typeof module !== 'undefined') module.exports = OFC;

/* ---------- venues: book snapshot (REST), recent trades (REST), live trades (WebSocket) ---------- */
const OFP = { headers: { 'content-type': 'application/json' }, method: 'POST' };
const hlPost = (b) => getJSON('https://api.hyperliquid.xyz/info', { ...OFP, body: JSON.stringify(b) });
const OFV = {
  binance: {
    book: async (p) => { const d = await getJSON(`https://fapi.binance.com/fapi/v1/depth?symbol=${p}&limit=1000`); const m = (a) => a.map(([x, y]) => [+x, +x * +y]); return [{ lim: 1000, bids: m(d.bids), asks: m(d.asks) }]; },
    back: async (p) => (await getJSON(`https://fapi.binance.com/fapi/v1/aggTrades?symbol=${p}&limit=1000`)).map((x) => ({ id: x.a, t: +x.T, px: +x.p, usd: +x.p * +x.q, b: x.m ? 0 : 1 })),
    // USDⓈ-M serves aggTrade from /market (combined-stream frames { stream, data }); the old /ws path is not relied on (monte's Binance notes, 2026-10)
    // liquidations: !forceOrder@arr on the same connection, filtered to the coin; Binance pushes at most the latest one per symbol each second
    ws: (p) => ({ url: `wss://fstream.binance.com/market/stream?streams=${p.toLowerCase()}@aggTrade/!forceOrder@arr`, parse: (f) => { const m = f && f.data ? f.data : f;
      if (m && m.e === 'forceOrder') { const o = m.o || {}, q = +o.z || +o.q, pr = +o.ap || +o.p; return o.s === p && q > 0 && pr > 0 ? [{ k: 'lq', id: `${o.T}:${o.S}:${q}`, t: +o.T, px: pr, usd: pr * q, long: o.S === 'SELL' }] : []; }
      return m && m.e === 'aggTrade' && +m.q > 0 ? [{ id: m.a, t: +m.T, px: +m.p, usd: +m.p * +m.q, b: m.m ? 0 : 1 }] : []; } }) },
  bybit: {
    book: async (p) => { const d = (await getJSON(`https://api.bybit.com/v5/market/orderbook?category=linear&symbol=${p}&limit=500`)).result; const m = (a) => a.map(([x, y]) => [+x, +x * +y]); return [{ lim: 500, bids: m(d.b), asks: m(d.a) }]; },
    back: async (p) => (await getJSON(`https://api.bybit.com/v5/market/recent-trade?category=linear&symbol=${p}&limit=1000`)).result.list.map((x) => ({ id: x.execId, t: +x.time, px: +x.price, usd: +x.price * +x.size, b: x.side === 'Buy' ? 1 : 0 })),
    // allLiquidation: S 'Buy' means a long position was liquidated (Bybit v5 docs)
    ws: (p) => ({ url: 'wss://stream.bybit.com/v5/public/linear', sub: { op: 'subscribe', args: [`publicTrade.${p}`, `allLiquidation.${p}`] }, ping: { op: 'ping' }, every: 20e3,
      parse: (m) => (!m.topic || !Array.isArray(m.data) ? []
        : m.topic.startsWith('allLiquidation') ? m.data.map((x) => ({ k: 'lq', id: `${x.T}:${x.S}:${x.v}:${x.p}`, t: +x.T, px: +x.p, usd: +x.p * +x.v, long: x.S === 'Buy' }))
          : m.data.map((x) => ({ id: x.i, t: +x.T, px: +x.p, usd: +x.p * +x.v, b: x.S === 'Buy' ? 1 : 0 }))) }) },
  okx: {
    ct: {}, // contract size: OKX books and trades count contracts
    ctv: async (p) => OFV.okx.ct[p] || (OFV.okx.ct[p] = +((await getJSON(`https://www.okx.com/api/v5/public/instruments?instType=SWAP&instId=${p}`)).data[0] || {}).ctVal || 1),
    book: async (p) => { const ct = await OFV.okx.ctv(p), d = (await getJSON(`https://www.okx.com/api/v5/market/books-full?instId=${p}&sz=5000`)).data[0]; const m = (a) => a.map((x) => [+x[0], +x[0] * +x[1] * ct]); return [{ lim: 5000, bids: m(d.bids), asks: m(d.asks) }]; },
    back: async (p) => { const ct = await OFV.okx.ctv(p); return (await getJSON(`https://www.okx.com/api/v5/market/trades?instId=${p}&limit=500`)).data.map((x) => ({ id: x.tradeId, t: +x.ts, px: +x.px, usd: +x.px * +x.sz * ct, b: x.side === 'buy' ? 1 : 0 })); },
    /* liquidation orders: sizes are contracts; a long was liquidated when posSide is long, or (one-way mode) the order sold */
    lq: (data, p, ct) => (data || []).filter((r) => r.instId === p).flatMap((r) => (r.details || []).map((d) => ({ k: 'lq', id: `${d.ts}:${d.side}:${d.sz}:${d.bkPx}`, t: +d.ts, px: +d.bkPx, usd: +d.bkPx * +d.sz * ct, long: d.posSide === 'long' || (d.posSide !== 'short' && d.side === 'sell') }))),
    lqBack: async (p) => { const ct = await OFV.okx.ctv(p); return OFV.okx.lq((await getJSON(`https://www.okx.com/api/v5/public/liquidation-orders?instType=SWAP&uly=${p.replace(/-SWAP$/, '')}&state=filled&limit=100`)).data, p, ct); },
    // the socket opens only once the contract size is known (ofStart), so no trade is counted in contracts
    ws: (p) => ({ url: 'wss://ws.okx.com/ws/v5/public', sub: { op: 'subscribe', args: [{ channel: 'trades', instId: p }, { channel: 'liquidation-orders', instType: 'SWAP' }] }, ping: 'ping', every: 25e3,
      parse: (m) => { const ct = OFV.okx.ct[p]; if (!ct || !m.arg || !Array.isArray(m.data)) return [];
        if (m.arg.channel === 'liquidation-orders') return OFV.okx.lq(m.data, p, ct);
        return m.arg.channel === 'trades' ? m.data.map((x) => ({ id: x.tradeId, t: +x.ts, px: +x.px, usd: +x.px * +x.sz * ct, b: x.side === 'buy' ? 1 : 0 })) : []; } }) },
  hyperliquid: {
    book: async (p) => { const m = (a) => a.map((x) => [+x.px, +x.px * +x.sz]);
      const r = await Promise.all([null, 4, 3].map((n) => hlPost({ type: 'l2Book', coin: p, ...(n ? { nSigFigs: n } : {}) }).catch(() => null)));
      return r.filter((x) => x && x.levels).map((x) => ({ lim: 20, bids: m(x.levels[0]), asks: m(x.levels[1]) })); },
    back: async (p) => (await hlPost({ type: 'recentTrades', coin: p })).map((x) => ({ id: x.tid, t: +x.time, px: +x.px, usd: +x.px * +x.sz, b: x.side === 'B' ? 1 : 0 })),
    ws: (p) => ({ url: 'wss://api.hyperliquid.xyz/ws', sub: { method: 'subscribe', subscription: { type: 'trades', coin: p } }, ping: { method: 'ping' }, every: 50e3,
      parse: (m) => (m.channel === 'trades' && Array.isArray(m.data) ? m.data.map((x) => ({ id: x.tid, t: +x.time, px: +x.px, usd: +x.px * +x.sz, b: x.side === 'B' ? 1 : 0 })) : []) }) } };

/* ---------- live state: one coin at a time, kept while that coin's page is open ---------- */
const OF = { sym: null, V: {}, tr: [], lq: [], ids: new Set(), at: 0, opened: 0, bookAt: 0, hidAt: 0, drawAt: 0, loop: null };
const LQV = { binance: 1, bybit: 1, okx: 1 }; // venues with a public liquidation feed (Hyperliquid has none)
const ofKey = (n, x) => n + ':' + (x.k === 'lq' ? 'lq:' : '') + x.id;
function ofStop() {
  Object.values(OF.V).forEach((v) => { v.dead = true; clearInterval(v.pinger); clearTimeout(v.retry); try { v.sock && v.sock.close(); } catch (e) { /* closed */ } });
  Object.assign(OF, { sym: null, V: {}, tr: [], lq: [], ids: new Set(), at: 0, opened: 0, bookAt: 0, hidAt: 0 }); clearInterval(OF.loop); OF.loop = null;
}
function ofAdd(v, rows) {
  let add = 0;
  rows.forEach((x) => { if (!(x.usd > 0) || !(x.t > 0)) return; const k = ofKey(v.name, x); if (OF.ids.has(k)) return; OF.ids.add(k); x.v = v.name; if (x.k === 'lq') OF.lq.push(x); else { OF.tr.push(x); add++; } });
  if (add) v.last = Date.now();
  return add;
}
function ofTrim() {
  if (OF.lq.length > 400) { OF.lq.sort((a, b) => a.t - b.t); OF.lq = OF.lq.slice(-300); }
  const cut = Date.now() - OFC.KEEP - 60e3; if (!OF.tr.length || OF.tr[0].t >= cut && OF.tr.length < 2e5) return;
  OF.tr.sort((a, b) => a.t - b.t); let i = 0; while (i < OF.tr.length && OF.tr[i].t < cut) i++; OF.tr = OF.tr.slice(i);
  if (OF.ids.size > 3e5) { OF.ids = new Set([...OF.tr, ...OF.lq].map((x) => ofKey(x.v, x))); }
}
function ofConnect(v) {
  if (v.dead) return; const cfg = OFV[v.name].ws(v.pair); let s;
  try { s = new WebSocket(cfg.url); } catch (e) { v.state = 'bad'; v.err = e.message; return; }
  v.sock = s;
  s.onopen = () => { if (cfg.sub) s.send(JSON.stringify(cfg.sub)); if (cfg.ping) v.pinger = setInterval(() => { try { s.send(typeof cfg.ping === 'string' ? cfg.ping : JSON.stringify(cfg.ping)); } catch (e) { /* closing */ } }, cfg.every);
    if (!v.since) v.since = Date.now(); if (!v.lqSince) v.lqSince = Date.now(); v.state = 'ok'; v.tries = 0; };
  s.onmessage = (e) => { if (typeof e.data !== 'string' || e.data === 'pong') return; let m; try { m = JSON.parse(e.data); } catch (x) { return; } const r = cfg.parse(m); if (r.length) ofAdd(v, r); };
  s.onclose = () => { clearInterval(v.pinger); if (v.dead || OF.V[v.name] !== v) return; v.state = v.state === 'ok' ? 'wait' : 'bad';
    if ((v.tries = (v.tries || 0) + 1) > 5) { v.state = 'bad'; return; } v.retry = setTimeout(() => { v.since = 0; v.lqSince = 0; v.back = false; ofConnect(v); }, 3e3 * v.tries); }; // after a gap, the window restarts at the reconnect
}
async function ofBackfill(v) { // recent trades, read once after the socket is open: they cover the minutes before the tab was opened
  try { const r = await OFV[v.name].back(v.pair); if (v.dead || !r.length) return; ofAdd(v, r); const t0 = Math.min(...r.map((x) => x.t)); if (v.since) v.since = Math.min(v.since, t0); v.back = true; } catch (e) { /* the live feed still counts */ }
  // OKX also lists its last 100 liquidations: they are contiguous, so its liquidation feed is complete from the oldest one
  try { if (!OFV[v.name].lqBack) return; const r = await OFV[v.name].lqBack(v.pair); if (v.dead || !r.length) return; ofAdd(v, r); if (v.lqSince) v.lqSince = Math.min(v.lqSince, ...r.map((x) => x.t)); } catch (e) { /* live only */ }
}
async function ofBooks() {
  OF.bookAt = Date.now();
  await Promise.all(Object.values(OF.V).map(async (v) => { try { const b = await OFV[v.name].book(v.pair); if (v.dead) return;
    const bb = b.find((x) => x.bids.length && x.asks.length); if (!bb) throw new Error('empty book');
    v.book = { mid: (bb.bids[0][0] + bb.asks[0][0]) / 2, books: b.filter((x) => x.bids.length && x.asks.length), at: Date.now() }; v.bookErr = null; }
  catch (e) { v.bookErr = e.message; } }));
}
function ofStart(t) {
  if (OF.sym === t.symbol) return; ofStop(); OF.sym = t.symbol; OF.at = Date.now();
  (typeof perpVenues === 'function' ? perpVenues(t) : []).forEach(([name, pair]) => { if (!OFV[name]) return; const v = OF.V[name] = { name, pair, state: 'wait', since: 0 };
    if (name === 'okx') OFV.okx.ctv(pair).then(() => ofConnect(v), () => { v.state = 'bad'; v.err = 'contract size'; }); else ofConnect(v);
    const w = setInterval(() => { if (v.dead || v.state === 'bad') return clearInterval(w); if (v.since) { clearInterval(w); ofBackfill(v); } }, 300); });
  ofBooks();
  OF.loop = setInterval(ofTick, 1e3);
}
function ofTick() {
  if (!OF.sym) return;
  if (S.route !== 'markets' || S.sel !== OF.sym) return ofStop(); // left the coin: stop every feed
  if (document.hidden) { OF.hidAt = OF.hidAt || Date.now(); if (Date.now() - OF.hidAt > 120e3) ofStop(); return; } OF.hidAt = 0;
  ofTrim(); const box = $('#ofBox'); if (S.tab !== 'flow' || !box) return;
  const every = Date.now() - OF.opened < 300e3 ? 10e3 : 30e3; if (Date.now() - OF.bookAt > every) ofBooks(); // 10 s for the first 5 minutes on the tab, then 30 s
  ofDraw(box);
}

/* ---------- drawing ---------- */
const OFN = { binance: 'Binance', bybit: 'Bybit', okx: 'OKX', hyperliquid: 'Hyperliquid' };
const ofWin = (ms) => (ms >= 60e3 ? X(`${Math.round(ms / 6e4)} min`, `${Math.round(ms / 6e4)} นาที`) : X(`${Math.round(ms / 1e3)} s`, `${Math.round(ms / 1e3)} วินาที`));
const ofLive = () => Object.values(OF.V).filter((v) => v.state === 'ok' && v.since && v.last); // connected and has sent a trade: a feed that opens but stays silent does not shorten the windows
const ofSince = () => { const vs = ofLive(); return vs.length ? Math.max(...vs.map((v) => v.since)) : Date.now(); };
function ofModel(now = Date.now()) {
  OF.tr.sort((a, b) => a.t - b.t); const since = ofSince(), live = ofLive().map((v) => v.name);
  const tr = OF.tr.filter((x) => live.includes(x.v));
  const W = OFC.WINS.map((w) => OFC.flow(tr, now, w, since)), cut = OFC.bigCut(tr, now);
  const bk = {}; Object.values(OF.V).forEach((v) => { if (v.book) bk[v.name] = v.book; }); const B = OFC.book(bk);
  const lv = ofLive().filter((v) => LQV[v.name]), lqv = lv.map((v) => v.name), lqSince = lv.length ? Math.max(...lv.map((v) => v.lqSince || now)) : now;
  const lq = OF.lq.filter((x) => lqv.includes(x.v)).sort((a, b) => a.t - b.t);
  const L = lv.length ? OFC.WINS.map((w) => OFC.liq(lq, now, w, lqSince)) : [];
  const C = OFC.SIZES.map((usd) => ({ usd, buy: Object.fromEntries(Object.entries(bk).map(([n, V]) => [n, OFC.vcost(V, usd, true)])), sell: Object.fromEntries(Object.entries(bk).map(([n, V]) => [n, OFC.vcost(V, usd, false)])) }));
  const bookAge = Object.keys(bk).length ? now - Math.min(...Object.values(bk).map((V) => V.at || now)) : null;
  return { now, since, live, W, cut, big: tr.filter((x) => x.usd >= cut && x.t >= now - OFC.KEEP).slice(-10).reverse(), cvd: OFC.cvd(tr, now, OFC.KEEP, 10e3, since), B,
    lqv, L, lqList: lq.slice(-10).reverse(), C, bookAge };
}
const ofRange = (s, i) => { const lo = i * OFC.BW, hi = (i + 1) * OFC.BW, sg = s === 'ask' ? '+' : '−'; return `${lo ? sg + lo.toFixed(2) : '0'}–${sg}${hi.toFixed(2)}%`; };
function ofRead(M) {
  const w = M.W.find((x) => x.w === 300e3 && x.seen >= 60e3) || M.W[0], d1 = M.B.depth(1), out = [];
  if (w.share != null) { const s = Math.round(w.share), nt = `${w.net >= 0 ? '+' : '−'}${big(Math.abs(w.net))}${w.full ? '' : X(`, seen ${ofWin(w.seen)}`, ` เก็บได้ ${ofWin(w.seen)}`)}`, win = ofWin(w.w);
    out.push(s >= 55 ? X(`Takers are buying: ${s}% of the last ${win} was bought at market (net ${nt}).`, `ฝั่งกดซื้อคุมอยู่: ${win}ล่าสุดเป็นการกดซื้อ ${s}% (สุทธิ ${nt})`)
      : s <= 45 ? X(`Takers are selling: ${100 - s}% of the last ${win} was sold at market (net ${nt}).`, `ฝั่งกดขายคุมอยู่: ${win}ล่าสุดเป็นการกดขาย ${100 - s}% (สุทธิ ${nt})`)
        : X(`Market buys and sells are close over the last ${win} (${s}% bought).`, `แรงกดซื้อกับกดขาย${win}ล่าสุดใกล้กัน (กดซื้อ ${s}%)`)); }
  if (d1.bid > 0 && d1.ask > 0) { const r = d1.bid / d1.ask;
    out.push(r >= 1.25 ? X(`Resting bids within ±1% are ${r.toFixed(1)}× the asks.`, `ในระยะ ±1% คำสั่งซื้อที่รออยู่หนากว่าฝั่งขาย ${r.toFixed(1)} เท่า`)
      : r <= 0.8 ? X(`Resting asks within ±1% are ${(1 / r).toFixed(1)}× the bids.`, `ในระยะ ±1% คำสั่งขายที่รออยู่หนากว่าฝั่งซื้อ ${(1 / r).toFixed(1)} เท่า`)
        : X('Resting bids and asks within ±1% are about even.', 'ในระยะ ±1% คำสั่งซื้อกับขายที่รออยู่ใกล้เคียงกัน')); }
  const l = M.L.find((x) => x.w === 900e3); if (l && l.long + l.short > 0) { const pt = l.full ? '' : X(`, seen ${ofWin(l.seen)}`, ` เก็บได้ ${ofWin(l.seen)}`), r = l.long / Math.max(1, l.short);
    out.push(r >= 2 ? X(`Liquidations, last 15 min${pt}: mostly longs (${big(l.long)} vs ${big(l.short)} shorts).`, `โดนล้าง 15 นาทีล่าสุด${pt}: ฝั่ง Long มากกว่า (${big(l.long)} เทียบ Short ${big(l.short)})`)
      : r <= 0.5 ? X(`Liquidations, last 15 min${pt}: mostly shorts (${big(l.short)} vs ${big(l.long)} longs).`, `โดนล้าง 15 นาทีล่าสุด${pt}: ฝั่ง Short มากกว่า (${big(l.short)} เทียบ Long ${big(l.long)})`)
        : X(`Liquidations, last 15 min${pt}: longs ${big(l.long)}, shorts ${big(l.short)}.`, `โดนล้าง 15 นาทีล่าสุด${pt}: Long ${big(l.long)} · Short ${big(l.short)}`)); }
  const wl = M.B.walls[0]; if (wl) { const rg = ofRange(wl.s, wl.i); out.push(X(`Nearest wall: ${wl.s === 'ask' ? 'asks' : 'bids'} ${big(wl.usd)} at ${rg}.`, `กำแพงใกล้สุด: ${wl.s === 'ask' ? 'คำสั่งขาย' : 'คำสั่งซื้อ'} ${big(wl.usd)} ที่ ${rg}`)); }
  return out.join(' · ');
}
function ofCvdSVG(P) {
  if (P.length < 2) return `<div class="of-cvd-e">${esc(X('Collecting trades…', 'กำลังเก็บรายการซื้อขาย…'))}</div>`;
  const W = 600, H = 130, x = (i) => (i / (P.length - 1)) * W, rng = (a) => { const lo = Math.min(...a), hi = Math.max(...a); return [lo, hi === lo ? lo + 1 : hi]; };
  const [cl, ch] = rng([0, ...P.map((p) => p.c)]), [pl, ph] = rng(P.map((p) => p.px)), yc = (v) => 8 + (1 - (v - cl) / (ch - cl)) * (H - 16), yp = (v) => 8 + (1 - (v - pl) / (ph - pl)) * (H - 16);
  const last = P[P.length - 1];
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" class="of-svg" role="img" aria-label="${esc(X('Net taker volume and price, last 15 minutes', 'แรงซื้อสุทธิสะสมกับราคา 15 นาทีล่าสุด'))}">
    <line x1="0" x2="${W}" y1="${yc(0).toFixed(1)}" y2="${yc(0).toFixed(1)}" class="of-zero"/>
    <polyline class="of-px" points="${P.map((p, i) => `${x(i).toFixed(1)},${yp(p.px).toFixed(1)}`).join(' ')}"/>
    <polyline class="of-c ${last.c >= 0 ? 'up' : 'dn'}" points="${P.map((p, i) => `${x(i).toFixed(1)},${yc(p.c).toFixed(1)}`).join(' ')}"/></svg>
    <div class="of-leg"><span><i class="c ${last.c >= 0 ? 'up' : 'dn'}"></i>${esc(X('Net taker volume (CVD)', 'แรงซื้อสุทธิสะสม (CVD)'))} <b class="num">${last.c >= 0 ? '+' : '−'}${big(Math.abs(last.c))}</b></span><span><i class="p"></i>${esc(X('Price', 'ราคา'))} <b class="num">${px(last.px)}</b></span><span class="mut">${esc(ofWin(P[P.length - 1].t - P[0].t + 10e3))}</span></div>`;
}
function ofDraw(box) {
  const M = ofModel(), t = tokBySym(OF.sym), p = (t && t.price) || null; OF.drawAt = M.now;
  const vchip = Object.values(OF.V).map((v) => { const ok = v.state === 'ok', st = ok ? (v.last && M.now - v.last < 60e3 ? 'ok' : 'idle') : v.state;
    return `<span class="ofv ${st}" data-ofv="${v.name}" data-ofst="${st}" title="${esc(v.pair + (v.err ? ' · ' + v.err : ''))}"><i></i>${esc(OFN[v.name])}</span>`; }).join('');
  const wcard = (w) => { const s = w.share; const nt = w.net >= 0 ? '+' : '−';
    return `<div class="of-card" data-ofwin="${w.w / 1e3}"><div class="eyebrow">${esc(ofWin(w.w))}${w.full ? '' : ` <span class="mut" data-ofpart>· ${esc(X(`seen ${ofWin(w.seen)}`, `เก็บได้ ${ofWin(w.seen)}`))}</span>`}</div>
      <div class="v num ${s == null ? '' : s >= 50 ? 'up' : 'dn'}">${s == null ? '–' : esc(X(`${Math.round(s)}% buy`, `ซื้อ ${Math.round(s)}%`))}</div>
      <div class="of-bar"><i class="b" style="width:${s == null ? 50 : s.toFixed(1)}%"></i></div>
      <div class="d num">${esc(X('Buy', 'ซื้อ'))} ${big(w.buy)} · ${esc(X('Sell', 'ขาย'))} ${big(w.sell)}<br>${esc(X('Net', 'สุทธิ'))} ${nt}${big(Math.abs(w.net))}</div></div>`; };
  const dcard = (r) => { const d = M.B.depth(r), tot = d.bid + d.ask, s = tot > 0 ? d.bid / tot * 100 : null;
    return `<div class="of-card" data-ofdep="${r}"><div class="eyebrow">±${r}%</div>
      <div class="v num ${s == null ? '' : s >= 50 ? 'up' : 'dn'}">${s == null ? '–' : esc(X(`${Math.round(s)}% bids`, `ฝั่งซื้อ ${Math.round(s)}%`))}</div>
      <div class="of-bar"><i class="b" style="width:${s == null ? 50 : s.toFixed(1)}%"></i></div>
      <div class="d num">${esc(X('Bids', 'ซื้อ'))} ${big(d.bid)} · ${esc(X('Asks', 'ขาย'))} ${big(d.ask)}${d.short.length ? `<br><span class="mut" data-ofshort>${esc(X(`${d.short.map((n) => OFN[n]).join(', ')}: book ends sooner`, `${d.short.map((n) => OFN[n]).join(', ')}: book ไม่ถึงระยะนี้`))}</span>` : ''}</div></div>`; };
  const mx = Math.max(1, ...M.B.bid, ...M.B.ask), wl = new Set(M.B.walls.map((w) => w.s + w.i));
  const lrow = (s, i) => { const v = M.B[s][i], lo = i * OFC.BW, hi = (i + 1) * OFC.BW, edge = p ? px(p * (1 + (s === 'ask' ? hi : -hi) / 100)) : '';
    return `<div class="of-lr ${s}${wl.has(s + i) ? ' wall' : ''}" data-oflad="${s}${i}"><span class="k num">${ofRange(s, i)}<small>${edge}</small></span><span class="of-lb"><i style="width:${(v / mx * 100).toFixed(1)}%"></i></span><span class="num">${v > 0 ? big(v) : '–'}${wl.has(s + i) ? ` <b class="of-wt">${esc(X('wall', 'กำแพง'))}</b>` : ''}</span></div>`; };
  const lad = M.B.venues.length ? [...Array(OFC.NB).keys()].reverse().map((i) => lrow('ask', i)).join('') + `<div class="of-lr mid"><span class="k num">${esc(X('Now', 'ตอนนี้'))}</span><span class="num">${p ? px(p) : ''}</span></div>` + [...Array(OFC.NB).keys()].map((i) => lrow('bid', i)).join('') : `<div class="of-cvd-e">${esc(X('Reading order books…', 'กำลังอ่าน order book…'))}</div>`;
  const vrow = Object.values(OF.V).map((v) => { const b = M.B.per[v.name], d = (a) => a ? a.slice(0, 4).reduce((x, y) => x + y, 0) : 0, rr = b ? Math.min(b.rBid, b.rAsk) : null;
    return `<tr data-ofvr="${v.name}"><td>${esc(OFN[v.name])} <span class="mut">${esc(v.pair)}</span></td><td class="num">${b ? big(d(b.bid)) : '–'}</td><td class="num">${b ? big(d(b.ask)) : '–'}</td><td class="num">${rr == null ? esc(v.bookErr ? X('unavailable', 'ดึงไม่ได้') : '…') : rr === Infinity ? esc(X('whole book', 'ทั้งเล่ม')) : '±' + rr.toFixed(2) + '%'}</td></tr>`; }).join('');
  const bigs = M.big.length ? M.big.map((x) => `<tr data-ofbig><td class="num mut">${new Date(x.t).toLocaleTimeString(LANG === 'th' ? 'th-TH' : 'en-GB', { hour12: false })}</td><td>${esc(OFN[x.v])}</td><td class="${x.b ? 'up' : 'dn'}">${esc(x.b ? X('Buy', 'ซื้อ') : X('Sell', 'ขาย'))}</td><td class="num">${big(x.usd)}</td><td class="num">${px(x.px)}</td></tr>`).join('') : `<tr><td colspan="5" class="mut">${esc(X('No large trades yet', 'ยังไม่มีไม้ใหญ่'))}</td></tr>`;
  const tm = (t) => new Date(t).toLocaleTimeString(LANG === 'th' ? 'th-TH' : 'en-GB', { hour12: false });
  const lcard = (l) => { const tot = l.long + l.short, s = tot > 0 ? l.short / tot * 100 : null;
    return `<div class="of-card" data-oflq="${l.w / 1e3}"><div class="eyebrow">${esc(ofWin(l.w))}${l.full ? '' : ` <span class="mut">· ${esc(X(`seen ${ofWin(l.seen)}`, `เก็บได้ ${ofWin(l.seen)}`))}</span>`}</div>
      <div class="v num ${tot > 0 ? (l.long >= l.short ? 'dn' : 'up') : ''}">${tot > 0 ? big(tot) : '$0'}</div>
      <div class="of-bar${s == null ? ' z' : ''}">${s == null ? '' : `<i class="b" style="width:${s.toFixed(1)}%"></i>`}</div>
      <div class="d num">Long ${big(l.long)} · Short ${big(l.short)}</div></div>`; };
  const lqrows = M.lqList.length ? M.lqList.map((x) => `<tr data-oflqr><td class="num mut">${tm(x.t)}</td><td>${esc(OFN[x.v])}</td><td class="${x.long ? 'dn' : 'up'}">${esc(x.long ? X('Long liquidated', 'Long โดนล้าง') : X('Short liquidated', 'Short โดนล้าง'))}</td><td class="num">${big(x.usd)}</td><td class="num">${px(x.px)}</td></tr>`).join('')
    : `<tr><td colspan="5" class="mut">${esc(X('No liquidations since the tab opened', 'ยังไม่มีการโดนล้างตั้งแต่เปิดแท็บ'))}</td></tr>`;
  const lqsec = M.lqv.length ? `<div class="of-cards">${M.L.map(lcard).join('')}</div>
    <h4 class="of-h4">${esc(X('Latest liquidations (OKX also lists its last 100, about the past hour on BTC)', 'รายการล่าสุด (OKX ย้อนหลังได้ 100 รายการ)'))}</h4>
    <div class="tbl-wrap"><table class="of-big"><tbody>${lqrows}</tbody></table></div>`
    : `<div class="of-cvd-e">${esc(X('Connecting to the liquidation feeds…', 'กำลังเชื่อมฟีดการโดนล้าง…'))}</div>`;
  const cv = Object.values(OF.V).filter((v) => M.B.per[v.name]).map((v) => v.name);
  const pct = (s) => (s < 0.0005 ? '<0.001%' : s >= 1 ? s.toFixed(2) + '%' : s.toFixed(3) + '%');
  const crow = (c, side) => { const r = c[side], ok = cv.filter((n) => r[n] && r[n].slip != null && !r[n].approx), best = ok.length ? Math.min(...ok.map((n) => r[n].slip)) : null;
    return `<tr data-ofcost="${c.usd / 1e3}k-${side}"><td>${esc(side === 'buy' ? X('Buy', 'ซื้อ') : X('Sell', 'ขาย'))} ${big(c.usd)}</td>${cv.map((n) => { const x = r[n];
      const isBest = x && x.slip != null && !x.approx && x.slip === best;
      return `<td class="num${isBest ? ' best' : ''}" data-ofc="${n}">${!x ? '–' : x.slip == null ? esc(X('too thin', 'ไม่พอ')) : (x.approx ? '≈' : '') + pct(x.slip)}</td>`; }).join('')}</tr>`; };
  const costsec = cv.length ? `<div class="tbl-wrap"><table class="of-ven of-cost"><thead><tr><th>${esc(X('Market order', 'กดทันที'))}</th>${cv.map((n) => `<th>${esc(OFN[n])}</th>`).join('')}</tr></thead>
    <tbody>${M.C.map((c) => crow(c, 'buy') + crow(c, 'sell')).join('')}</tbody></table></div>
    <p class="of-note mut">${esc(X(`Price slip of the average fill from each venue's mid, before fees. Books read ${Math.round((M.bookAge || 0) / 1e3)} s ago. ≈: Hyperliquid's grouped levels. Highlighted: cheapest.`,
      `ราคาเฉลี่ยที่ได้ห่างจากราคากลางของกระดานนั้นกี่ % ยังไม่รวมค่าธรรมเนียม · อ่าน order book เมื่อ ${Math.round((M.bookAge || 0) / 1e3)} วินาทีก่อน · ≈ คือคำนวณจากระดับราคาแบบรวมกลุ่มของ Hyperliquid · ตัวเน้นคือถูกสุด`))}</p>`
    : `<div class="of-cvd-e">${esc(X('Reading order books…', 'กำลังอ่าน order book…'))}</div>`;
  const y = window.scrollY;
  box.innerHTML = `<div class="of-st"><span class="mut of-live"><i class="dot"></i>${esc(X('Live', 'สด'))}</span>${vchip}</div>
    <p class="of-read" data-ofread>${esc(ofRead(M))}</p>
    <h3 class="of-h">${esc(X('Taker flow', 'แรงซื้อขายจริง'))} <span class="mut">${esc(X('market orders that traded', 'คำสั่งที่กดซื้อหรือขายทันที'))}</span></h3>
    <div class="of-cards">${M.W.map(wcard).join('')}</div>
    <div class="of-cvd">${ofCvdSVG(M.cvd)}</div>
    <h4 class="of-h4">${esc(X(`Large trades (≥ ${big(M.cut)}, the largest 1% of the last 15 min)`, `ไม้ใหญ่ล่าสุด (≥ ${big(M.cut)} คือ 1% ที่ใหญ่สุดใน 15 นาที)`))}</h4>
    <div class="tbl-wrap"><table class="of-big"><tbody>${bigs}</tbody></table></div>
    <h3 class="of-h">${esc(X('Liquidations', 'การโดนล้างสด'))} <span class="mut">${esc(X('forced closes, as they happen', 'สถานะที่โดนบังคับปิด ตามเวลาจริง'))}</span></h3>
    <div data-oflqsec>${lqsec}</div>
    <p class="of-note mut">${esc(X('Binance, Bybit and OKX. Hyperliquid has no public liquidation feed. Binance sends at most one per second, so its total can be lower than the real one.', 'จาก Binance, Bybit, OKX · Hyperliquid ไม่มีฟีดสาธารณะ · Binance ส่งแค่รายการล่าสุดต่อวินาที ยอดจึงอาจต่ำกว่าจริง'))}</p>
    <h3 class="of-h">${esc(X('Order book pressure', 'แรงกดใน order book'))} <span class="mut">${esc(X('orders waiting, by distance from price', 'คำสั่งที่รออยู่ ตามระยะห่างจากราคา'))}</span></h3>
    <div class="of-cards">${[0.5, 1, 2].map(dcard).join('')}</div>
    <div class="of-lad" data-oflad>${lad}</div>
    <div class="tbl-wrap"><table class="of-ven"><thead><tr><th>${esc(X('Venue', 'กระดาน'))}</th><th>${esc(X('Bids ±1%', 'ซื้อ ±1%'))}</th><th>${esc(X('Asks ±1%', 'ขาย ±1%'))}</th><th>${esc(X('Book reaches', 'book ถึง'))}</th></tr></thead><tbody>${vrow}</tbody></table></div>
    <h3 class="of-h">${esc(X('Cost to trade now', 'ต้นทุนการซื้อขายทันที'))} <span class="mut">${esc(X('price slip of a market order, by venue', 'ราคาลื่นถ้ากดซื้อหรือขายทันที แยกตามกระดาน'))}</span></h3>
    <div data-ofcostsec>${costsec}</div>`;
  if (Math.abs(window.scrollY - y) > 1) window.scrollTo(0, y);
}
function renderFlow(t, b) {
  b.innerHTML = `<div id="ofBox" class="of"><div class="sk" style="height:16px;width:40%"></div><div class="sk" style="height:220px;margin-top:14px"></div></div>`;
  ofStart(t); OF.opened = Date.now(); if (Date.now() - OF.bookAt > 5e3) ofBooks();
  setTimeout(() => { const box = $('#ofBox'); if (box && S.tab === 'flow' && S.sel === t.symbol) ofDraw(box); }, 600);
}
