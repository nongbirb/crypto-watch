/* KMS Capital – Order flow tab (v94, v95: cost to trade now, live liquidations; v99: more venues, taker orders, feed health, prices across
   venues and premiums, from monte's venue notes: github.com/monad-xyz/monte, Apache-2.0). Live, in the browser, from the venues' public feeds.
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
      const bk = V.books.map((b) => ({ lv: b[lk], r: b.cap != null && b[lk].length ? Math.min(b.cap, reach(b[lk], V.mid, b.lim)) : reach(b[lk], V.mid, b.lim) })).filter((b) => b.lv.length);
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
  function flow(tr, now, w, since, pred) {
    const from = now - w; let buy = 0, sell = 0, n = 0;
    for (let i = tr.length - 1; i >= 0; i--) { const x = tr[i]; if (x.t < from) { if (x.t < from - 60e3) break; continue; } if (x.t > now || pred && !pred(x)) continue; n++; if (x.b) buy += x.usd; else sell += x.usd; }
    const seen = Math.max(0, Math.min(w, now - Math.max(from, since)));
    return { w, buy, sell, n, net: buy - sell, share: buy + sell > 0 ? buy / (buy + sell) * 100 : null, seen, full: seen >= w - 1e3 };
  }
  const q = (a, p) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
  /* a "big" trade: the largest 1 % of the last 15 minutes, never under $10k (a few hundred trades are needed for the percentile) */
  const bigCut = (tr, now) => { const u = tr.filter((x) => x.t >= now - KEEP).map((x) => x.usd); return Math.max(1e4, u.length >= 300 ? q(u, 0.99) : 0); };
  /* v99 taker orders (monte AggressorTradeImpulse): one market order that sweeps several resting orders prints one trade per fill. Fills with
     the same venue grouping key are one order: Hyperliquid tx hash + taker + side, Coinbase and Lighter the taker order id, the others venue
     time + side (two takers in the same millisecond on the same side are merged: rare, and monte's own fallback). x.g missing: the fill alone. */
  function orders(tr, from, to) {
    const m = new Map();
    for (const x of tr) { if (x.t < from || x.t > to) continue; const k = x.v + '|' + (x.g == null ? 'id' + x.id : x.g); let o = m.get(k);
      if (!o) m.set(k, (o = { v: x.v, t: x.t, t0: x.t, usd: 0, qty: 0, n: 0, b: x.b, tw: !!x.tw })); o.usd += x.usd; o.qty += x.usd / x.px; o.n++; if (x.t > o.t) o.t = x.t; if (x.t < o.t0) o.t0 = x.t; }
    return [...m.values()].map((o) => ({ ...o, px: o.usd / o.qty }));
  }
  const bigCutU = (u) => Math.max(1e4, u.length >= 300 ? q(u, 0.99) : 0);
  /* cumulative net taker volume and price, one point per step since max(now - span, since) */
  function cvd(tr, now, span, step, since) {
    const t0 = Math.max(now - span, since), n = Math.max(1, Math.ceil((now - t0) / step)), net = Array(n).fill(0), pv = Array(n).fill(0), vv = Array(n).fill(0);
    tr.forEach((x) => { if (x.t < t0 || x.t > now) return; const i = Math.min(n - 1, Math.floor((x.t - t0) / step)); net[i] += x.b ? x.usd : -x.usd; pv[i] += x.px * x.usd; vv[i] += x.usd; });
    let c = 0, lp = null; return net.map((v, i) => { c += v; if (vv[i] > 0) lp = pv[i] / vv[i]; return { t: t0 + (i + 1) * step, c, px: lp }; }).filter((p) => p.px != null);
  }
  /* v95 cost to trade now: the average fill of a market order of usd notional, walking best-first [px, usd] levels; slippage in % from mid,
     null when the levels run out before the order is filled */
  const SIZES = [1e4, 1e5, 1e6];
  /* v99: levels more than MAXBPS from the best price are not walked (monte PriceForNotional max_depth_bps): on books that reach near zero
     (Coinbase, Kraken) a stray far order would otherwise "fill" the rest of a large order at an absurd price; the order is then too big */
  const MAXBPS = 1000;
  function cost(lv, mid, usd, buy, maxBps = MAXBPS) {
    let rem = usd, qty = 0; const best = lv.length ? lv[0][0] : 0;
    for (const [p, u] of lv) { if (Math.abs(p / best - 1) * 1e4 > maxBps) break; const take = Math.min(rem, u); qty += take / p; rem -= take; if (rem <= 1e-9) break; }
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
  /* v99 feed health (monte feed-validity): a connected feed is "silent" when no trade came for 8x its own usual gap (at least 60 s); a book is
     "crossed" when its best bid is at or above its best ask, and "stale" when the last good read is older than 3 refreshes. Silent, crossed
     and stale venues are left out of the totals and named. */
  function health(v, now, every) {
    if (!v || v.state === 'bad') return { feed: 'down', book: 'none' };
    const feed = v.state !== 'ok' ? 'wait' : !v.last ? 'quiet' : now - v.last > Math.max(60e3, 8 * (v.gap || 0)) ? 'silent' : 'ok';
    const book = !v.book ? 'none' : v.book.crossed ? 'crossed' : now - v.book.at > 3 * every + 5e3 ? 'stale' : 'ok';
    return { feed, book };
  }
  /* v99 prices across venues: rows [{ v, usd }] (each venue's price in USD) -> the median and each venue's distance from it in bps */
  function basis(rows) {
    const s = rows.map((r) => r.usd).filter((x) => x > 0).sort((a, b) => a - b); if (!s.length) return null;
    const n = s.length, med = n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
    return { med, rows: rows.filter((r) => r.usd > 0).map((r) => ({ ...r, bps: (r.usd / med - 1) * 1e4 })) };
  }
  /* v99 premiums, in %. cb: Coinbase (USD) over the Binance spot price (USDT) converted at USDT's own USD price, so USDT's discount is not
     read as a premium (monte: the basis between quote currencies). kimFx: Upbit (KRW) over the USD price at the official USD/KRW rate (ECB,
     once a day). kimUsdt: Upbit's coin price over its own USDT price, i.e. the coin's premium in Korea net of the dollar premium; no FX rate
     needed. usdtFx: Upbit's USDT price over the official rate (the dollar premium in Korea). */
  function prem({ cb, ref, usdt, krw, ukrw, fx }) {
    const ok = (...a) => a.every((x) => x > 0 && Number.isFinite(x)), usd = ok(cb) ? cb : ok(ref, usdt) ? ref * usdt : null;
    return { cb: ok(cb, ref, usdt) ? (cb / (ref * usdt) - 1) * 100 : null, kimFx: ok(krw, usd, fx) ? (krw / (usd * fx) - 1) * 100 : null,
      kimUsdt: ok(krw, ref, ukrw) ? (krw / (ref * ukrw) - 1) * 100 : null, usdtFx: ok(ukrw, fx) ? (ukrw / fx - 1) * 100 : null };
  }
  return { BW, NB, WINS, KEEP, SIZES, MAXBPS, vbins, book, flow, bigCut, bigCutU, orders, cvd, reach, cost, vcost, liq, health, basis, prem };
})();
if (typeof module !== 'undefined') module.exports = OFC;

/* ---------- venues: book snapshot (REST), recent trades (REST), live trades (WebSocket) ---------- */
const OFP = { headers: { 'content-type': 'application/json' }, method: 'POST' };
const hlPost = (b) => getJSON('https://api.hyperliquid.xyz/info', { ...OFP, body: JSON.stringify(b) });
const OFV = {
  binance: {
    book: async (p) => { const d = await getJSON(`https://fapi.binance.com/fapi/v1/depth?symbol=${p}&limit=1000`); const m = (a) => a.map(([x, y]) => [+x, +x * +y]); return [{ lim: 1000, bids: m(d.bids), asks: m(d.asks) }]; },
    back: async (p) => (await getJSON(`https://fapi.binance.com/fapi/v1/aggTrades?symbol=${p}&limit=1000`)).map((x) => ({ id: x.a, t: +x.T, px: +x.p, usd: +x.p * +x.q, b: x.m ? 0 : 1, g: x.T + (x.m ? 's' : 'b') })),
    // USDⓈ-M serves aggTrade from /market (combined-stream frames { stream, data }); the old /ws path is not relied on (monte's Binance notes, 2026-10)
    // liquidations: !forceOrder@arr on the same connection, filtered to the coin; Binance pushes at most the latest one per symbol each second
    ws: (p) => ({ url: `wss://fstream.binance.com/market/stream?streams=${p.toLowerCase()}@aggTrade/!forceOrder@arr`, parse: (f) => { const m = f && f.data ? f.data : f;
      if (m && m.e === 'forceOrder') { const o = m.o || {}, q = +o.z || +o.q, pr = +o.ap || +o.p; return o.s === p && q > 0 && pr > 0 ? [{ k: 'lq', id: `${o.T}:${o.S}:${q}`, t: +o.T, px: pr, usd: pr * q, long: o.S === 'SELL' }] : []; }
      return m && m.e === 'aggTrade' && +m.q > 0 ? [{ id: m.a, t: +m.T, px: +m.p, usd: +m.p * +m.q, b: m.m ? 0 : 1, g: m.T + (m.m ? 's' : 'b') }] : []; } }) },
  bybit: {
    book: async (p) => { const d = (await getJSON(`https://api.bybit.com/v5/market/orderbook?category=linear&symbol=${p}&limit=500`)).result; const m = (a) => a.map(([x, y]) => [+x, +x * +y]); return [{ lim: 500, bids: m(d.b), asks: m(d.a) }]; },
    back: async (p) => (await getJSON(`https://api.bybit.com/v5/market/recent-trade?category=linear&symbol=${p}&limit=1000`)).result.list.map((x) => ({ id: x.execId, t: +x.time, px: +x.price, usd: +x.price * +x.size, b: x.side === 'Buy' ? 1 : 0, g: x.time + x.side })),
    // allLiquidation: S 'Buy' means a long position was liquidated (Bybit v5 docs)
    ws: (p) => ({ url: 'wss://stream.bybit.com/v5/public/linear', sub: { op: 'subscribe', args: [`publicTrade.${p}`, `allLiquidation.${p}`] }, ping: { op: 'ping' }, every: 20e3,
      parse: (m) => (!m.topic || !Array.isArray(m.data) ? []
        : m.topic.startsWith('allLiquidation') ? m.data.map((x) => ({ k: 'lq', id: `${x.T}:${x.S}:${x.v}:${x.p}`, t: +x.T, px: +x.p, usd: +x.p * +x.v, long: x.S === 'Buy' }))
          : m.data.map((x) => ({ id: x.i, t: +x.T, px: +x.p, usd: +x.p * +x.v, b: x.S === 'Buy' ? 1 : 0, g: x.T + x.S }))) }) },
  okx: {
    ct: {}, // contract size: OKX books and trades count contracts
    ctv: async (p) => OFV.okx.ct[p] || (OFV.okx.ct[p] = +((await getJSON(`https://www.okx.com/api/v5/public/instruments?instType=SWAP&instId=${p}`)).data[0] || {}).ctVal || 1),
    book: async (p) => { const ct = await OFV.okx.ctv(p), d = (await getJSON(`https://www.okx.com/api/v5/market/books-full?instId=${p}&sz=5000`)).data[0]; const m = (a) => a.map((x) => [+x[0], +x[0] * +x[1] * ct]); return [{ lim: 5000, bids: m(d.bids), asks: m(d.asks) }]; },
    back: async (p) => { const ct = await OFV.okx.ctv(p); return (await getJSON(`https://www.okx.com/api/v5/market/trades?instId=${p}&limit=500`)).data.map((x) => ({ id: x.tradeId, t: +x.ts, px: +x.px, usd: +x.px * +x.sz * ct, b: x.side === 'buy' ? 1 : 0, g: x.ts + x.side })); },
    /* liquidation orders: sizes are contracts; a long was liquidated when posSide is long, or (one-way mode) the order sold */
    lq: (data, p, ct) => (data || []).filter((r) => r.instId === p).flatMap((r) => (r.details || []).map((d) => ({ k: 'lq', id: `${d.ts}:${d.side}:${d.sz}:${d.bkPx}`, t: +d.ts, px: +d.bkPx, usd: +d.bkPx * +d.sz * ct, long: d.posSide === 'long' || (d.posSide !== 'short' && d.side === 'sell') }))),
    lqBack: async (p) => { const ct = await OFV.okx.ctv(p); return OFV.okx.lq((await getJSON(`https://www.okx.com/api/v5/public/liquidation-orders?instType=SWAP&uly=${p.replace(/-SWAP$/, '')}&state=filled&limit=100`)).data, p, ct); },
    // the socket opens only once the contract size is known (ofStart), so no trade is counted in contracts
    ws: (p) => ({ url: 'wss://ws.okx.com/ws/v5/public', sub: { op: 'subscribe', args: [{ channel: 'trades', instId: p }, { channel: 'liquidation-orders', instType: 'SWAP' }] }, ping: 'ping', every: 25e3,
      parse: (m) => { const ct = OFV.okx.ct[p]; if (!ct || !m.arg || !Array.isArray(m.data)) return [];
        if (m.arg.channel === 'liquidation-orders') return OFV.okx.lq(m.data, p, ct);
        return m.arg.channel === 'trades' ? m.data.map((x) => ({ id: x.tradeId, t: +x.ts, px: +x.px, usd: +x.px * +x.sz * ct, b: x.side === 'buy' ? 1 : 0, g: x.ts + x.side })) : []; } }) },
  hyperliquid: {
    book: async (p) => { const m = (a) => a.map((x) => [+x.px, +x.px * +x.sz]);
      const r = await Promise.all([null, 4, 3].map((n) => hlPost({ type: 'l2Book', coin: p, ...(n ? { nSigFigs: n } : {}) }).catch(() => null)));
      return r.filter((x) => x && x.levels).map((x) => ({ lim: 20, bids: m(x.levels[0]), asks: m(x.levels[1]) })); },
    back: async (p) => (await hlPost({ type: 'recentTrades', coin: p })).map(OFV.hyperliquid.row),
    /* one taker order = one transaction: hash + taker + side. A zero hash is a slice of a TWAP order (monte's Hyperliquid notes): each slice
       is its own row, labelled, so a TWAP that buys for an hour is not read as one large market order */
    row: (x) => { const tw = /^0x0+$/.test(x.hash || ''), b = x.side === 'B' ? 1 : 0, u = x.users || [];
      return { id: x.tid, t: +x.time, px: +x.px, usd: +x.px * +x.sz, b, tw, g: tw || !x.hash ? null : x.hash + (u[b ? 0 : 1] || '') + x.side }; },
    ws: (p) => ({ url: 'wss://api.hyperliquid.xyz/ws', sub: { method: 'subscribe', subscription: { type: 'trades', coin: p } }, ping: { method: 'ping' }, every: 50e3,
      parse: (m) => (m.channel === 'trades' && Array.isArray(m.data) ? m.data.map(OFV.hyperliquid.row) : []) }) },
  /* ---- v99 venues, from monte's venue notes, each checked against the live feed (side of the trade vs the best bid/ask at that moment) ---- */
  bitget: { // USDT-M perps. Book: 100 levels exact (about ±0.04 % on BTC), then grouped at coarser steps
    kind: 'perp', q: 'USDT',
    list: async (s) => { const d = await getJSON(`https://api.bitget.com/api/v2/mix/market/ticker?symbol=${s}USDT&productType=USDT-FUTURES`); return d && d.data && d.data.length ? s + 'USDT' : null; },
    book: async (p) => { const m = (a) => a.map(([x, y]) => [+x, +x * +y]);
      const r = await Promise.all(['scale0', 'scale1', 'scale2'].map((pr) => getJSON(`https://api.bitget.com/api/v2/mix/market/merge-depth?symbol=${p}&productType=USDT-FUTURES&precision=${pr}&limit=max`).catch(() => null)));
      return r.filter((x) => x && x.data && x.data.bids).map((x) => ({ lim: 100, bids: m(x.data.bids), asks: m(x.data.asks) })); },
    row: (x) => ({ id: x.tradeId, t: +x.ts, px: +x.price, usd: +x.price * +x.size, b: x.side === 'buy' ? 1 : 0, g: x.ts + x.side }),
    back: async (p) => (await getJSON(`https://api.bitget.com/api/v2/mix/market/fills?symbol=${p}&productType=USDT-FUTURES&limit=100`)).data.map(OFV.bitget.row),
    ws: (p) => ({ url: 'wss://ws.bitget.com/v2/ws/public', sub: { op: 'subscribe', args: [{ instType: 'USDT-FUTURES', channel: 'trade', instId: p }] }, ping: 'ping', every: 25e3,
      parse: (m) => (m.arg && m.arg.channel === 'trade' && Array.isArray(m.data) ? m.data.map(OFV.bitget.row) : []) }) },
  gate: { // USDT perps; sizes are contracts (quanto_multiplier), signed: + bought, − sold
    kind: 'perp', q: 'USDT', ct: {},
    list: async (s) => { const d = await getJSON(`https://api.gateio.ws/api/v4/futures/usdt/contracts/${s}_USDT`); const c = +d.quanto_multiplier; if (!(c > 0) || d.in_delisting) return null; OFV.gate.ct[s + '_USDT'] = c; return s + '_USDT'; },
    book: async (p, v) => { const ct = OFV.gate.ct[p], m = (a) => a.map((x) => [+x.p, +x.p * x.s * ct]);
      const ex = await getJSON(`https://api.gateio.ws/api/v4/futures/usdt/order_book?contract=${p}&limit=300`), mid = (+ex.bids[0].p + +ex.asks[0].p) / 2;
      const iv = 10 ** Math.round(Math.log10(mid * 2e-4)), out = [{ lim: 300, bids: m(ex.bids), asks: m(ex.asks) }];
      try { const g = await getJSON(`https://api.gateio.ws/api/v4/futures/usdt/order_book?contract=${p}&limit=300&interval=${iv >= 1 ? iv : iv.toFixed(-Math.log10(iv))}`); if (g.bids && g.bids.length) out.push({ lim: 300, bids: m(g.bids), asks: m(g.asks) }); } catch (e) { /* exact book only */ }
      return out; },
    row: (x, p) => { const t = Math.round(+x.create_time_ms > 1e11 ? +x.create_time_ms : +x.create_time_ms * 1e3); // REST sends seconds with decimals, the socket milliseconds
      return { id: x.id, t, px: +x.price, usd: +x.price * Math.abs(x.size) * OFV.gate.ct[p], b: x.size > 0 ? 1 : 0, g: t + (x.size > 0 ? 'b' : 's') }; },
    back: async (p) => (await getJSON(`https://api.gateio.ws/api/v4/futures/usdt/trades?contract=${p}&limit=1000`)).map((x) => OFV.gate.row(x, p)),
    ws: (p) => ({ url: 'wss://fx-ws.gateio.ws/v4/ws/usdt', sub: () => ({ time: Math.floor(Date.now() / 1e3), channel: 'futures.trades', event: 'subscribe', payload: [p] }),
      ping: () => ({ time: Math.floor(Date.now() / 1e3), channel: 'futures.ping' }), every: 20e3,
      parse: (m) => (m.channel === 'futures.trades' && m.event === 'update' && Array.isArray(m.result) ? m.result.map((x) => OFV.gate.row(x, p)) : []) }) },
  lighter: { // perp DEX (USD). The book is kept from the socket: a full snapshot, then changed levels (size 0 removes one)
    kind: 'perp', q: 'USD', mk: null,
    list: async (s) => { const L = OFV.lighter.mk || (OFV.lighter.mk = (await getJSON('https://mainnet.zklighter.elliot.ai/api/v1/orderBooks')).order_books || []);
      const x = L.find((o) => o.symbol === s && o.market_type === 'perp' && o.status === 'active'); return x ? String(x.market_id) : null; },
    book: async (p, v) => { const b = v && v.lb; if (!b || !b.ok) throw new Error('book not received yet');
      const m = (M, d) => [...M.entries()].sort((x, y) => d * (x[0] - y[0])).map(([x, y]) => [x, x * y]); return [{ lim: Infinity, bids: m(b.b, -1), asks: m(b.a, 1) }]; },
    // the taker's order id is the bid when the maker was the ask; a liquidation closes a long when the liquidated (taker) side was long
    row: (x) => { const b = x.is_maker_ask ? 1 : 0; return { id: x.trade_id, t: +x.timestamp, px: +x.price, usd: +x.usd_amount || +x.price * +x.size, b, g: String(b ? x.bid_id : x.ask_id) }; },
    lq: (x) => { const pb = +x.taker_position_size_before; return { k: 'lq', id: x.trade_id, t: +x.timestamp, px: +x.price, usd: +x.usd_amount || +x.price * +x.size, long: pb ? pb > 0 : !x.is_maker_ask }; },
    back: async (p) => ((await getJSON(`https://mainnet.zklighter.elliot.ai/api/v1/recentTrades?market_id=${p}&limit=100`)).trades || []).map(OFV.lighter.row),
    ws: (p, v) => ({ url: 'wss://mainnet.zklighter.elliot.ai/stream?readonly=true', sub: [{ type: 'subscribe', channel: 'order_book/' + p }, { type: 'subscribe', channel: 'trade/' + p }], ping: { type: 'ping' }, every: 25e3,
      parse: (m) => { if (m.order_book) { if (m.type === 'subscribed/order_book' || !v.lb) v.lb = { b: new Map(), a: new Map(), ok: m.type === 'subscribed/order_book' };
          [['bids', 'b'], ['asks', 'a']].forEach(([k, s]) => (m.order_book[k] || []).forEach((x) => { const pr = +x.price, z = +x.size; if (z > 0) v.lb[s].set(pr, z); else v.lb[s].delete(pr); })); return []; }
        return [...(m.trades || []).map(OFV.lighter.row), ...(m.liquidation_trades || []).map(OFV.lighter.lq)]; } }) },
  coinbase: { // spot USD. Wire "side" is the maker's side (monte; 99 % of live trades priced at the other side of the book), so it is flipped
    kind: 'spot', q: 'USD', bookEvery: () => (matchMedia('(max-width: 700px)').matches ? 300e3 : 120e3), // the full book is a large download
    list: async (s) => { const d = await getJSON(`https://api.exchange.coinbase.com/products/${s}-USD`); return d && d.status === 'online' && !d.trading_disabled ? s + '-USD' : null; },
    book: async (p) => { const d = await getJSON(`https://api.exchange.coinbase.com/products/${p}/book?level=2`, {}, 20000), b0 = +d.bids[0][0], a0 = +d.asks[0][0];
      const m = (a, ok) => a.filter((x) => ok(+x[0])).map(([x, y]) => [+x, +x * +y]); // kept within 10 %: the rest of the book is not used
      return [{ lim: Infinity, bids: m(d.bids, (x) => x >= b0 * 0.9), asks: m(d.asks, (x) => x <= a0 * 1.1) }]; },
    back: async (p) => (await getJSON(`https://api.exchange.coinbase.com/products/${p}/trades?limit=1000`)).map((x) => ({ id: x.trade_id, t: Date.parse(x.time), px: +x.price, usd: +x.price * +x.size, b: x.side === 'sell' ? 1 : 0, g: x.time + x.side })),
    ws: (p) => ({ url: 'wss://ws-feed.exchange.coinbase.com', sub: { type: 'subscribe', product_ids: [p], channels: ['matches', 'heartbeat'] },
      parse: (m) => ((m.type === 'match' || m.type === 'last_match') && m.product_id === p ? [{ id: m.trade_id, t: Date.parse(m.time), px: +m.price, usd: +m.price * +m.size, b: m.side === 'sell' ? 1 : 0, g: m.taker_order_id }] : []) }) },
  kraken: { // spot USD. REST names BTC "XBT"; the v2 socket uses BTC/USD
    kind: 'spot', q: 'USD',
    list: async (s) => { const d = await getJSON(`https://api.kraken.com/0/public/AssetPairs?pair=${s}USD`); const k = d && d.result && Object.keys(d.result)[0]; if (!k) return null;
      const r = d.result[k]; if (r.quote !== 'ZUSD' && r.quote !== 'USD') return null; return r.altname + '|' + r.wsname.replace(/^XBT\//, 'BTC/').replace(/^XDG\//, 'DOGE/'); },
    book: async (p) => { const d = (await getJSON(`https://api.kraken.com/0/public/Depth?pair=${p.split('|')[0]}&count=500`)).result, b = d[Object.keys(d)[0]]; const m = (a) => a.map((x) => [+x[0], +x[0] * +x[1]]);
      return [{ lim: 500, bids: m(b.bids), asks: m(b.asks) }]; },
    back: async (p) => { const d = (await getJSON(`https://api.kraken.com/0/public/Trades?pair=${p.split('|')[0]}&count=1000`)).result, k = Object.keys(d).find((x) => x !== 'last');
      return d[k].map((x) => ({ id: x[6], t: Math.round(x[2] * 1e3), px: +x[0], usd: +x[0] * +x[1], b: x[3] === 'b' ? 1 : 0, g: x[2] + x[3] })); },
    ws: (p) => ({ url: 'wss://ws.kraken.com/v2', sub: { method: 'subscribe', params: { channel: 'trade', symbol: [p.split('|')[1]] } }, ping: { method: 'ping' }, every: 30e3,
      parse: (m) => (m.channel === 'trade' && Array.isArray(m.data) ? m.data.map((x) => ({ id: x.trade_id, t: Date.parse(x.timestamp), px: +x.price, usd: +x.price * +x.qty, b: x.side === 'buy' ? 1 : 0, g: x.timestamp + x.side })) : []) }) } };
['binance', 'bybit', 'okx', 'hyperliquid'].forEach((n) => Object.assign(OFV[n], { kind: 'perp', q: n === 'hyperliquid' ? 'USD' : 'USDT' }));
const OFX = ['bitget', 'gate', 'lighter', 'coinbase', 'kraken']; // listed per coin when the tab opens; a coin a venue does not list is left out
if (typeof module !== 'undefined') module.exports.OFV = OFV;

/* ---------- live state: one coin at a time, kept while that coin's page is open ---------- */
const OF = { sym: null, V: {}, tr: [], lq: [], ids: new Set(), om: new Map(), at: 0, opened: 0, bookAt: 0, hidAt: 0, drawAt: 0, loop: null }; // om: taker orders, grouped as fills arrive
const LQV = { binance: 1, bybit: 1, okx: 1, lighter: 1 }; // venues with a public liquidation feed (Hyperliquid has none)
const ofKey = (n, x) => n + ':' + (x.k === 'lq' ? 'lq:' : '') + x.id;
function ofStop() {
  Object.values(OF.V).forEach((v) => { v.dead = true; clearInterval(v.pinger); clearTimeout(v.retry); try { v.sock && v.sock.close(); } catch (e) { /* closed */ } });
  Object.assign(OF, { sym: null, V: {}, tr: [], lq: [], ids: new Set(), om: new Map(), at: 0, opened: 0, bookAt: 0, hidAt: 0 }); clearInterval(OF.loop); OF.loop = null;
}
function ofAdd(v, rows) {
  let add = 0;
  rows.forEach((x) => { if (!(x.usd > 0) || !(x.t > 0)) return; const k = ofKey(v.name, x); if (OF.ids.has(k)) return; OF.ids.add(k); x.v = v.name; if (x.k === 'lq') OF.lq.push(x); else { const L = OF.tr[OF.tr.length - 1]; if (L && x.t < L.t) OF.unsorted = true; OF.tr.push(x); add++; ofOrd(x); } });
  if (add) { const now = Date.now(); if (v.last && v.state === 'ok') v.gap = v.gap ? 0.9 * v.gap + 0.1 * (now - v.last) : now - v.last; v.last = now; }
  return add;
}
/* the same grouping as OFC.orders, kept up to date as fills arrive, so the 15-minute order list is not rebuilt from every fill each second */
function ofOrd(x) { const k = x.v + '|' + (x.g == null ? 'id' + x.id : x.g); let o = OF.om.get(k);
  if (!o) OF.om.set(k, (o = { v: x.v, t: x.t, t0: x.t, usd: 0, qty: 0, n: 0, b: x.b, tw: !!x.tw })); o.usd += x.usd; o.qty += x.usd / x.px; o.n++; if (x.t > o.t) o.t = x.t; if (x.t < o.t0) o.t0 = x.t; o.px = o.usd / o.qty; }
function ofTrim() {
  const oc = Date.now() - OFC.KEEP - 60e3; if (OF.om.size > 5e3) OF.om.forEach((o, k) => { if (o.t < oc) OF.om.delete(k); });
  if (OF.lq.length > 400) { OF.lq.sort((a, b) => a.t - b.t); OF.lq = OF.lq.slice(-300); }
  const cut = Date.now() - OFC.KEEP - 60e3; if (!OF.tr.length || OF.tr[0].t >= cut && OF.tr.length < 2e5) return;
  OF.tr.sort((a, b) => a.t - b.t); let i = 0; while (i < OF.tr.length && OF.tr[i].t < cut) i++; OF.tr = OF.tr.slice(i);
  if (OF.ids.size > 3e5) { OF.ids = new Set([...OF.tr, ...OF.lq].map((x) => ofKey(x.v, x))); }
}
function ofConnect(v) {
  if (v.dead) return; const cfg = OFV[v.name].ws(v.pair, v); let s; v.lb = null;
  const out = (x) => (typeof x === 'string' ? x : JSON.stringify(typeof x === 'function' ? x() : x));
  try { s = new WebSocket(cfg.url); } catch (e) { v.state = 'bad'; v.err = e.message; return; }
  v.sock = s;
  s.onopen = () => { if (cfg.sub) [].concat(cfg.sub).forEach((x) => s.send(out(x))); if (cfg.ping) v.pinger = setInterval(() => { try { s.send(out(cfg.ping)); } catch (e) { /* closing */ } }, cfg.every);
    if (!v.since) v.since = Date.now(); if (!v.lqSince) v.lqSince = Date.now(); v.state = 'ok'; v.tries = 0; };
  s.onmessage = (e) => { if (typeof e.data !== 'string' || e.data === 'pong') return; v.msgAt = Date.now(); let m; try { m = JSON.parse(e.data); } catch (x) { return; } const r = cfg.parse(m); if (r.length) ofAdd(v, r); };
  s.onclose = () => { clearInterval(v.pinger); if (v.dead || OF.V[v.name] !== v) return; v.state = v.state === 'ok' ? 'wait' : 'bad';
    if ((v.tries = (v.tries || 0) + 1) > 5) { v.state = 'bad'; return; } v.retry = setTimeout(() => { v.since = 0; v.lqSince = 0; v.back = false; ofConnect(v); }, 3e3 * v.tries); }; // after a gap, the window restarts at the reconnect
}
async function ofBackfill(v) { // recent trades, read once after the socket is open: they cover the minutes before the tab was opened
  try { const r = await OFV[v.name].back(v.pair); if (v.dead || !r.length) return; ofAdd(v, r); const t0 = Math.min(...r.map((x) => x.t)); if (v.since) v.since = Math.min(v.since, t0); v.back = true; } catch (e) { /* the live feed still counts */ }
  // OKX also lists its last 100 liquidations: they are contiguous, so its liquidation feed is complete from the oldest one
  try { if (!OFV[v.name].lqBack) return; const r = await OFV[v.name].lqBack(v.pair); if (v.dead || !r.length) return; ofAdd(v, r); if (v.lqSince) v.lqSince = Math.min(v.lqSince, ...r.map((x) => x.t)); } catch (e) { /* live only */ }
}
const ofEvery = (v, every) => (OFV[v.name].bookEvery ? Math.max(every, OFV[v.name].bookEvery()) : every);
async function ofBooks(every = 0) {
  const now = Date.now(); OF.bookAt = now;
  await Promise.all(Object.values(OF.V).map(async (v) => { if (v.state === 'bad' || v.bookTry && now - v.bookTry < ofEvery(v, every) - 500) return; v.bookTry = now;
    try { const b = await OFV[v.name].book(v.pair, v); if (v.dead) return;
      const bb = b.find((x) => x.bids.length && x.asks.length); if (!bb) throw new Error('empty book');
      // a crossed book (best bid at or above best ask) is not used: a feed out of order (monte feed-validity); Lighter's socket book is re-read
      const crossed = bb.bids[0][0] >= bb.asks[0][0]; if (crossed && v.name === 'lighter') try { v.sock.close(); } catch (e) { /* reconnects */ }
      v.book = { mid: (bb.bids[0][0] + bb.asks[0][0]) / 2, books: b.filter((x) => x.bids.length && x.asks.length), at: Date.now(), crossed }; v.bookErr = null; }
    catch (e) { v.bookErr = e.message; } }));
}
function ofStart(t) {
  if (OF.sym === t.symbol) return; ofStop(); OF.sym = t.symbol; OF.at = Date.now();
  (typeof perpVenues === 'function' ? perpVenues(t) : []).forEach(([name, pair]) => { if (!OFV[name]) return; const v = OF.V[name] = { name, pair, state: 'wait', since: 0 };
    if (name === 'okx') OFV.okx.ctv(pair).then(() => ofConnect(v), () => { v.state = 'bad'; v.err = 'contract size'; }); else ofConnect(v);
    ofWatch(v); });
  const sym = t.symbol; OFX.forEach((name) => OFV[name].list(sym.toUpperCase()).then((pair) => { if (OF.sym !== sym || !pair || OF.V[name]) return;
    const v = OF.V[name] = { name, pair, state: 'wait', since: 0, extra: true }; ofConnect(v); ofWatch(v); }, () => { /* not listed or not reachable: left out */ }));
  ofBooks();
  OF.loop = setInterval(ofTick, 1e3);
}
const ofBookEvery = () => (Date.now() - OF.opened < 300e3 ? 10e3 : 30e3);
/* v99 premiums: polled every 15 s while the tab is open. USDT's own USD price (Coinbase USDT-USD) converts the USDT-quoted venues to USD;
   Binance spot (USDT) is the reference price; Upbit (KRW) and the official USD/KRW rate (ECB via frankfurter, once a day) give the Korea
   premium. Each source that fails is left blank; nothing is guessed. */
const OFQ = { fx: null, fxAt: 0, up: {} };
/* v100 Upbit: one request for the coin and USDT (its limit is strict: a refused request, 429, is not "not listed"). Only a 404 marks the coin
   as not on Upbit; a refused or failed read keeps the last good prices for up to 2 minutes, then leaves them blank. */
async function ofUpbit(S, P) {
  const px = (d, m) => { const x = (d || []).find((r) => r.market === m); return x ? +x.trade_price : null; }, prev = OF.prem && OF.prem.up;
  try { const d = await getJSON(`https://api.upbit.com/v1/ticker?markets=${OFQ.up[S] === false ? '' : `KRW-${S},`}KRW-USDT`); P.krw = px(d, 'KRW-' + S); P.ukrw = px(d, 'KRW-USDT'); P.up = { at: Date.now(), krw: P.krw, ukrw: P.ukrw }; }
  catch (e) { if (/HTTP 404/.test(e.message) && OFQ.up[S] !== false) { OFQ.up[S] = false; return ofUpbit(S, P); }
    if (prev && Date.now() - prev.at < 120e3) { P.krw = prev.krw; P.ukrw = prev.ukrw; P.up = prev; } }
}
async function ofPrem() {
  const sym = OF.sym; if (!sym) return; OF.premAt = Date.now(); const S = sym.toUpperCase(), mid = (b, a) => (+b > 0 && +a > 0 ? (+b + +a) / 2 : null), P = { at: Date.now() };
  const cb = OF.V.coinbase ? OF.V.coinbase.pair : S + '-USD';
  await Promise.all([
    getJSON('https://api.exchange.coinbase.com/products/USDT-USD/ticker').then((d) => { P.usdt = mid(d.bid, d.ask); }, () => {}),
    getJSON(`https://data-api.binance.vision/api/v3/ticker/bookTicker?symbol=${S}USDT`).then((d) => { P.ref = mid(d.bidPrice, d.askPrice); P.refV = 'Binance'; },
      () => getJSON(`https://www.okx.com/api/v5/market/ticker?instId=${S}-USDT`).then((d) => { const x = d.data[0]; P.ref = mid(x.bidPx, x.askPx); P.refV = 'OKX'; }, () => {})),
    getJSON(`https://api.exchange.coinbase.com/products/${cb}/ticker`).then((d) => { P.cb = mid(d.bid, d.ask); }, () => {}),
    ofUpbit(S, P),
    OFQ.fx && Date.now() - OFQ.fxAt < 6 * 3600e3 ? null : getJSON('https://api.frankfurter.dev/v1/latest?base=USD&symbols=KRW').then((d) => { OFQ.fx = +d.rates.KRW; OFQ.fxDate = d.date; OFQ.fxAt = Date.now(); }, () => {})]);
  if (OF.sym !== sym) return; P.fx = OFQ.fx; P.fxDate = OFQ.fxDate; P.v = OFC.prem(P); OF.prem = P;
}
function ofWatch(v) { const w = setInterval(() => { if (v.dead || v.state === 'bad') return clearInterval(w); if (v.since) { clearInterval(w); ofBackfill(v); } }, 300); }
function ofTick() {
  if (!OF.sym) return;
  if (S.route !== 'markets' || S.sel !== OF.sym) return ofStop(); // left the coin: stop every feed
  if (document.hidden) { OF.hidAt = OF.hidAt || Date.now(); if (Date.now() - OF.hidAt > 120e3) ofStop(); return; } OF.hidAt = 0;
  ofTrim(); const box = $('#ofBox'); if (S.tab !== 'flow' || !box) return;
  const every = ofBookEvery(); if (Date.now() - OF.bookAt > 2e3) ofBooks(every); // 10 s for the first 5 minutes on the tab, then 30 s; each venue on its own clock
  if (Date.now() - (OF.premAt || 0) > 15e3) ofPrem();
  if (Date.now() - (OF.pmAt || 0) > 60e3 && typeof pmCoin === 'function') { OF.pmAt = Date.now(); pmCoin(tokBySym(OF.sym)); }
  ofDraw(box);
}

/* ---------- drawing ---------- */
const OFN = { binance: 'Binance', bybit: 'Bybit', okx: 'OKX', hyperliquid: 'Hyperliquid', bitget: 'Bitget', gate: 'Gate', lighter: 'Lighter', coinbase: 'Coinbase', kraken: 'Kraken' };
const ofSt = (h) => (h.mis ? 'bad' : h.feed === 'down' ? 'bad' : h.feed === 'silent' || h.feed === 'quiet' || h.book === 'crossed' || h.book === 'stale' ? 'idle' : h.feed === 'ok' ? 'ok' : 'wait');
const ofStTxt = (h) => (h.mis ? X('price far from the others: left out', 'ราคาห่างจากกระดานอื่นเกิน 3%: ไม่นับ') : h.feed === 'down' ? X('not connected', 'เชื่อมไม่ได้')
  : h.feed === 'silent' ? X('no trades for unusually long: left out', 'ไม่มีรายการนานผิดปกติ: ไม่นับ') : h.feed === 'quiet' ? X('connected, no trades yet', 'เชื่อมแล้ว ยังไม่มีรายการ') : h.book === 'crossed' ? X('book crossed: left out', 'book ผิดปกติ (ราคาซื้อ ≥ ขาย): ไม่นับ')
    : h.book === 'stale' ? X('book not refreshed: left out', 'book ไม่อัปเดต: ไม่นับ') : h.feed === 'ok' ? X('live', 'ปกติ') : X('connecting…', 'กำลังเชื่อม…'));
const ofWin = (ms) => (ms >= 60e3 ? X(`${Math.round(ms / 6e4)} min`, `${Math.round(ms / 6e4)} นาที`) : X(`${Math.round(ms / 1e3)} s`, `${Math.round(ms / 1e3)} วินาที`));
const ofLive = () => Object.values(OF.V).filter((v) => v.state === 'ok' && v.since && v.last); // connected and has sent a trade: a feed that opens but stays silent does not shorten the windows
const ofSince = () => { const vs = ofLive(); return vs.length ? Math.max(...vs.map((v) => v.since)) : Date.now(); };
/* v99 health and prices: each venue's state, its price in USD (USDT venues at USDT's own price), and its distance from the median of its kind.
   A venue more than 3 % from the others is a different market (another token with the same ticker, or a scaled contract) and is left out. */
function ofHealth(now = Date.now()) {
  const every = ofBookEvery(), usdt = (OF.prem && OF.prem.usdt) || 1, H = {};
  Object.values(OF.V).forEach((v) => { const h = OFC.health(v, now, ofEvery(v, every)); h.kind = OFV[v.name].kind; h.usd = v.book && !v.book.crossed ? v.book.mid * (OFV[v.name].q === 'USDT' ? usdt : 1) : null; H[v.name] = h; });
  const rows = Object.entries(H).filter(([, h]) => h.usd && h.book === 'ok').map(([v, h]) => ({ v, kind: h.kind, usd: h.usd }));
  if (OF.prem && OF.prem.ref) rows.push({ v: 'ref', kind: 'spot', usd: OF.prem.ref * usdt, ref: true });
  const all = OFC.basis(rows);
  if (all) all.rows.forEach((r) => { if (H[r.v]) H[r.v].mis = Math.abs(r.bps) > 300; });
  const ok = rows.filter((r) => !(H[r.v] && H[r.v].mis)), P = OFC.basis(ok.filter((r) => r.kind === 'perp')), Sp = OFC.basis(ok.filter((r) => r.kind === 'spot'));
  [P, Sp].forEach((b) => b && b.rows.forEach((r) => { if (H[r.v]) H[r.v].bps = r.bps; else if (r.ref) OF.refBps = r.bps; }));
  return { H, perp: P && P.med, spot: Sp && Sp.med, basis: P && Sp ? (P.med / Sp.med - 1) * 100 : null, usdt: OF.prem && OF.prem.usdt };
}
function ofModel(now = Date.now()) {
  // kept sorted (fills arrive almost in order: sorted only when one came late); the full list is copied only when a venue is left out
  if (OF.unsorted) { OF.tr.sort((a, b) => a.t - b.t); OF.unsorted = false; }
  const Q = ofHealth(now), H = Q.H, since = ofSince(), live = ofLive().map((v) => v.name).filter((n) => H[n].feed === 'ok' && !H[n].mis), lvs = new Set(live);
  const tr = Object.keys(OF.V).every((n) => lvs.has(n) || !OF.V[n].last) ? OF.tr : OF.tr.filter((x) => lvs.has(x.v));
  const kinds = new Set(live.map((n) => OFV[n].kind)), isP = (x) => OFV[x.v].kind === 'perp', isS = (x) => OFV[x.v].kind === 'spot';
  const W = OFC.WINS.map((w) => OFC.flow(tr, now, w, since)), two = kinds.has('perp') && kinds.has('spot');
  const WK = OFC.WINS.map((w) => ({ perp: two ? OFC.flow(tr, now, w, since, isP) : null, spot: two ? OFC.flow(tr, now, w, since, isS) : null }));
  const ord = [], lv2 = new Set(live); OF.om.forEach((o) => { if (o.t >= now - OFC.KEEP && o.t <= now && lv2.has(o.v)) ord.push(o); }); const cut = OFC.bigCutU(ord.map((o) => o.usd));
  const bk = {}; Object.values(OF.V).forEach((v) => { if (v.book && H[v.name].book === 'ok' && !H[v.name].mis) bk[v.name] = v.book; });
  // books change every 10-30 s: their bins and costs are recomputed only then, not every second
  const bkKey = Object.entries(bk).map(([n, V]) => n + V.at).join(), fresh = bkKey !== OF.bkKey; const B = fresh ? OFC.book(bk) : OF.bkB;
  const lv = ofLive().filter((v) => LQV[v.name] && !H[v.name].mis), lqv = lv.map((v) => v.name), lqSince = lv.length ? Math.max(...lv.map((v) => v.lqSince || now)) : now;
  const lq = OF.lq.filter((x) => lqv.includes(x.v)).sort((a, b) => a.t - b.t);
  const L = lv.length ? OFC.WINS.map((w) => OFC.liq(lq, now, w, lqSince)) : [];
  const C = !fresh ? OF.bkC : OFC.SIZES.map((usd) => ({ usd, buy: Object.fromEntries(Object.entries(bk).map(([n, V]) => [n, OFC.vcost(V, usd, true)])), sell: Object.fromEntries(Object.entries(bk).map(([n, V]) => [n, OFC.vcost(V, usd, false)])) }));
  if (fresh) Object.assign(OF, { bkKey, bkB: B, bkC: C });
  const bookAge = Object.keys(bk).length ? now - Math.min(...Object.values(bk).map((V) => V.at || now)) : null;
  let bigFill = 0, bigOrd = 0; for (let i = tr.length - 1; i >= 0 && tr[i].t >= now - OFC.KEEP; i--) if (tr[i].usd > bigFill) bigFill = tr[i].usd; // no Math.max(...list): a long list overflows the stack
  ord.forEach((o) => { if (o.usd > bigOrd) bigOrd = o.usd; });
  return { now, since, live, W, WK, cut, big: ord.filter((o) => o.usd >= cut).sort((a, b) => a.t - b.t).slice(-10).reverse(), bigOrd, bigFill,
    cvd: OFC.cvd(tr, now, OFC.KEEP, 10e3, since), B, lqv, L, lqList: lq.slice(-10).reverse(), C, bookAge, Q };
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
  const vchip = Object.values(OF.V).map((v) => { const h = M.Q.H[v.name], st = ofSt(h);
    return `<span class="ofv ${st}" data-ofv="${v.name}" data-ofst="${st}" title="${esc(v.pair.split('|')[0] + ' · ' + ofStTxt(h) + (v.err ? ' · ' + v.err : ''))}"><i></i>${esc(OFN[v.name])}</span>`; }).join('');
  const wcard = (w) => { const s = w.share; const nt = w.net >= 0 ? '+' : '−';
    return `<div class="of-card" data-ofwin="${w.w / 1e3}"><div class="eyebrow">${esc(ofWin(w.w))}${w.full ? '' : ` <span class="mut" data-ofpart>· ${esc(X(`seen ${ofWin(w.seen)}`, `เก็บได้ ${ofWin(w.seen)}`))}</span>`}</div>
      <div class="v num ${s == null ? '' : s >= 50 ? 'up' : 'dn'}">${s == null ? '–' : esc(X(`${Math.round(s)}% buy`, `ซื้อ ${Math.round(s)}%`))}</div>
      <div class="of-bar"><i class="b" style="width:${s == null ? 50 : s.toFixed(1)}%"></i></div>
      <div class="d num">${esc(X('Buy', 'ซื้อ'))} ${big(w.buy)} · ${esc(X('Sell', 'ขาย'))} ${big(w.sell)}<br>${esc(X('Net', 'สุทธิ'))} ${nt}${big(Math.abs(w.net))}${ofKs(M.WK[M.W.indexOf(w)])}</div></div>`; };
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
  const bigs = M.big.length ? M.big.map((x) => `<tr data-ofbig data-ofn="${x.n}"><td class="num mut">${new Date(x.t).toLocaleTimeString(LANG === 'th' ? 'th-TH' : 'en-GB', { hour12: false })}</td><td>${esc(OFN[x.v])}</td><td class="${x.b ? 'up' : 'dn'}">${esc(x.b ? X('Buy', 'ซื้อ') : X('Sell', 'ขาย'))}${x.tw ? ' <b class="of-wt" title="' + esc(X('A slice of a TWAP order: the order is spread over time', 'ส่วนหนึ่งของคำสั่ง TWAP ที่ทยอยซื้อขายตามเวลา')) + '">TWAP</b>' : ''}</td><td class="num">${big(x.usd)}</td><td class="num">${px(x.px)}</td><td class="num mut">${x.n > 1 ? esc(X(`${x.n} fills`, `${x.n} ไม้ย่อย`)) : ''}</td></tr>`).join('') : `<tr><td colspan="6" class="mut">${esc(X('No large orders yet', 'ยังไม่มีไม้ใหญ่'))}</td></tr>`;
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
  const cv = Object.values(OF.V).filter((v) => M.B.per[v.name]).map((v) => v.name), spotTag = (n) => (OFV[n].kind === 'spot' ? ` <small class="mut">${esc(X('spot', 'spot'))}</small>` : '');
  const pct = (s) => (s < 0.0005 ? '<0.001%' : s >= 1 ? s.toFixed(2) + '%' : s.toFixed(3) + '%');
  const crow = (c, side) => { const r = c[side], ok = cv.filter((n) => r[n] && r[n].slip != null && !r[n].approx), best = ok.length ? Math.min(...ok.map((n) => r[n].slip)) : null;
    return `<tr data-ofcost="${c.usd / 1e3}k-${side}"><td>${esc(side === 'buy' ? X('Buy', 'ซื้อ') : X('Sell', 'ขาย'))} ${big(c.usd)}</td>${cv.map((n) => { const x = r[n];
      const isBest = x && x.slip != null && !x.approx && x.slip === best;
      return `<td class="num${isBest ? ' best' : ''}" data-ofc="${n}">${!x ? '–' : x.slip == null ? esc(X('too thin', 'ไม่พอ')) : (x.approx ? '≈' : '') + pct(x.slip)}</td>`; }).join('')}</tr>`; };
  const costsec = cv.length ? `<div class="tbl-wrap"><table class="of-ven of-cost"><thead><tr><th>${esc(X('Market order', 'กดทันที'))}</th>${cv.map((n) => `<th>${esc(OFN[n])}${spotTag(n)}</th>`).join('')}</tr></thead>
    <tbody>${M.C.map((c) => crow(c, 'buy') + crow(c, 'sell')).join('')}</tbody></table></div>
    <p class="of-note mut">${esc(X(`Price slip of the average fill from each venue's mid, before fees. Books read up to ${Math.round((M.bookAge || 0) / 1e3)} s ago (Coinbase every 2 min, 5 on phones: its full book is large). ≈: from grouped price levels (Hyperliquid, Bitget, Gate past their exact levels). Levels more than 10 % from the best price are not used. Highlighted: cheapest.`,
      `ราคาเฉลี่ยที่ได้ห่างจากราคากลางของกระดานนั้นกี่ % ยังไม่รวมค่าธรรมเนียม · อ่าน order book ล่าสุดไม่เกิน ${Math.round((M.bookAge || 0) / 1e3)} วินาทีก่อน (Coinbase ทุก 2 นาที บนมือถือทุก 5 นาที เพราะไฟล์ใหญ่) · ≈ คือคำนวณจากระดับราคาแบบรวมกลุ่ม (Hyperliquid, Bitget, Gate ส่วนที่เกินระดับละเอียด) · ไม่ใช้คำสั่งที่ห่างจากราคาดีสุดเกิน 10% · ตัวเน้นคือถูกสุด`))}</p>`
    : `<div class="of-cvd-e">${esc(X('Reading order books…', 'กำลังอ่าน order book…'))}</div>`;
  const y = window.scrollY;
  box.innerHTML = `<div class="of-st"><span class="mut of-live"><i class="dot"></i>${esc(X('Live', 'สด'))}</span>${vchip}</div>
    <p class="of-read" data-ofread>${esc(ofRead(M))}</p>
    <h3 class="of-h">${esc(X('Taker flow', 'แรงซื้อขายจริง'))} <span class="mut">${esc(X('market orders that traded', 'คำสั่งที่กดซื้อหรือขายทันที'))}</span></h3>
    <div class="of-cards">${M.W.map(wcard).join('')}</div>
    <div class="of-cvd">${ofCvdSVG(M.cvd)}</div>
    <h4 class="of-h4">${esc(X(`Large orders (≥ ${big(M.cut)}, the largest 1% of the last 15 min)`, `ไม้ใหญ่ล่าสุด (≥ ${big(M.cut)} คือ 1% ที่ใหญ่สุดใน 15 นาที)`))}</h4>
    <div class="tbl-wrap"><table class="of-big"><tbody>${bigs}</tbody></table></div>
    <p class="of-note mut" data-ofgroup>${esc(X(`A market order that sweeps several resting orders prints one trade per fill; fills of the same order are added up (largest order in 15 min ${big(M.bigOrd)}, largest single fill ${big(M.bigFill)}). TWAP: Hyperliquid orders spread over time, each slice shown on its own.`,
      `คำสั่งที่กดทันทีหนึ่งครั้งอาจกินคำสั่งที่รออยู่หลายตัว กระดานจะแสดงเป็นหลายรายการ ที่นี่รวมกลับเป็นคำสั่งเดียว (คำสั่งใหญ่สุดใน 15 นาที ${big(M.bigOrd)} รายการเดี่ยวใหญ่สุด ${big(M.bigFill)}) · TWAP คือคำสั่งบน Hyperliquid ที่ทยอยซื้อขายตามเวลา แสดงทีละส่วน`))}</p>
    <h3 class="of-h">${esc(X('Liquidations', 'การโดนล้างสด'))} <span class="mut">${esc(X('forced closes, as they happen', 'สถานะที่โดนบังคับปิด ตามเวลาจริง'))}</span></h3>
    <div data-oflqsec>${lqsec}</div>
    <p class="of-note mut">${esc(X('Binance, Bybit, OKX and Lighter (where the coin is listed). Hyperliquid has no public liquidation feed. Binance sends at most one per second, so its total can be lower than the real one.', 'จาก Binance, Bybit, OKX และ Lighter (ถ้ามีเหรียญนี้) · Hyperliquid ไม่มีฟีดสาธารณะ · Binance ส่งแค่รายการล่าสุดต่อวินาที ยอดจึงอาจต่ำกว่าจริง'))}</p>
    <h3 class="of-h">${esc(X('Order book pressure', 'แรงกดใน order book'))} <span class="mut">${esc(X('orders waiting, by distance from price', 'คำสั่งที่รออยู่ ตามระยะห่างจากราคา'))}</span></h3>
    <div class="of-cards">${[0.5, 1, 2].map(dcard).join('')}</div>
    <div class="of-lad" data-oflad>${lad}</div>
    <div class="tbl-wrap"><table class="of-ven"><thead><tr><th>${esc(X('Venue', 'กระดาน'))}</th><th>${esc(X('Bids ±1%', 'ซื้อ ±1%'))}</th><th>${esc(X('Asks ±1%', 'ขาย ±1%'))}</th><th>${esc(X('Book reaches', 'book ถึง'))}</th></tr></thead><tbody>${vrow}</tbody></table></div>
    <h3 class="of-h">${esc(X('Prices across venues', 'ราคาข้ามกระดาน'))} <span class="mut">${esc(X('premiums, and each feed\'s state', 'พรีเมียม และสถานะฟีดแต่ละกระดาน'))}</span></h3>
    <div data-ofpremsec>${ofPremSec(M)}</div>
    <h3 class="of-h">${esc(X('Cost to trade now', 'ต้นทุนการซื้อขายทันที'))} <span class="mut">${esc(X('price slip of a market order, by venue', 'ราคาลื่นถ้ากดซื้อหรือขายทันที แยกตามกระดาน'))}</span></h3>
    <div data-ofcostsec>${costsec}</div>${ofCostHist(OF.sym)}`;
  if (Math.abs(window.scrollY - y) > 1) window.scrollTo(0, y);
}
const ofKs = (k) => { if (!k || !k.perp || !k.spot || k.perp.share == null || k.spot.share == null) return '';
  return `<br><span class="mut" data-ofkind>${esc(X(`Perps ${Math.round(k.perp.share)}% · spot ${Math.round(k.spot.share)}% buy`, `Perp ซื้อ ${Math.round(k.perp.share)}% · Spot ซื้อ ${Math.round(k.spot.share)}%`))}</span>`; };
const ofPct = (x, d = 2) => (x == null || !Number.isFinite(x) ? '–' : (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(d) + '%');
/* v99 hourly history (data/liqhist/<COIN>.json, data/premium.json, built by GitHub Actions every hour): read once per coin, kept 10 min */
const OFHC = ['#3b82f6', '#f59e0b', '#22c55e', '#a855f7', '#ef4444', '#14b8a6', '#ec4899', '#84cc16', '#64748b'];
const OFHV = ['binance', 'bybit', 'okx', 'hyperliquid', 'bitget', 'gate', 'lighter', 'coinbase', 'kraken'];
const OFH = { c: {} };
function ofHist(f) { const c = OFH.c[f]; if (c && Date.now() - c.at < 600e3) return c.d;
  OFH.c[f] = { at: Date.now(), d: null }; getJSON(`data/${f}?v=${Math.floor(Date.now() / 600e3)}`).then((d) => { OFH.c[f].d = d; }, () => { OFH.c[f].d = { rows: [], err: 1 }; }); return null; }
const ofMed = (a) => { const s = a.filter((x) => x != null && Number.isFinite(x)).sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
/* series [{ k, label, col, pts: [[t, v]] }] -> a small multi-line chart with a legend (latest and median) */
function ofLines(series, o) {
  const S2 = series.filter((s) => s.pts.length >= 2); if (!S2.length) return `<div class="of-cvd-e">${esc(o.empty)}</div>`;
  const W = 600, H = o.h || 120, ts = S2.flatMap((s) => s.pts.map((p) => p[0])), vs = S2.flatMap((s) => s.pts.map((p) => p[1]));
  const t0 = Math.min(...ts), t1 = Math.max(...ts), lo = Math.min(0, ...vs), hi0 = o.cap ? Math.min(Math.max(...vs), o.cap) : Math.max(...vs), hi = hi0 === lo ? lo + 1 : hi0;
  const x = (t) => ((t - t0) / Math.max(1, t1 - t0)) * W, y = (v) => 6 + (1 - (Math.min(v, hi) - lo) / (hi - lo)) * (H - 12);
  const path = (s) => { let d = '', prev = null; s.pts.forEach(([t, v]) => { d += (prev != null && t - prev <= 3 * 3600e3 ? 'L' : 'M') + x(t).toFixed(1) + ',' + y(v).toFixed(1); prev = t; }); return d; };
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" class="of-svg" role="img" aria-label="${esc(o.aria)}">${lo < 0 ? `<line x1="0" x2="${W}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}" class="of-zero"/>` : ''}
    ${S2.map((s) => `<path d="${path(s)}" fill="none" stroke="${s.col}" stroke-width="1.6" vector-effect="non-scaling-stroke"/>`).join('')}</svg>
    <div class="of-leg">${S2.map((s) => `<span data-ofhl="${s.k}"><i style="background:${s.col}"></i>${esc(s.label)} <b class="num">${o.fmt(s.pts[s.pts.length - 1][1])}</b> <span class="mut">${esc(X('median', 'ค่ากลาง'))} ${o.fmt(ofMed(s.pts.map((p) => p[1])))}</span></span>`).join('')}
    <span class="mut">${esc(o.span(t1 - t0))}${o.cap && Math.max(...vs) > o.cap ? ' · ' + esc(X(`clipped at ${o.fmt(o.cap)}`, `ตัดที่ ${o.fmt(o.cap)}`)) : ''}</span></div>`;
}
const ofDays = (ms) => (ms >= 864e5 ? X(`${(ms / 864e5).toFixed(ms < 3 * 864e5 ? 1 : 0)} days, hourly`, `${(ms / 864e5).toFixed(ms < 3 * 864e5 ? 1 : 0)} วัน รายชั่วโมง`) : X(`${Math.round(ms / 3600e3)} h, hourly`, `${Math.round(ms / 3600e3)} ชม. รายชั่วโมง`));
function ofCostHist(sym) {
  const D = ofHist(`liqhist/${sym}.json`); if (!D) return `<div class="of-cvd-e">${esc(X('Loading the history…', 'กำลังโหลดประวัติ…'))}</div>`;
  if (!D.rows || !D.rows.length) return '';
  const ser = OFHV.map((n, i) => ({ k: n, label: OFN[n], col: OFHC[i], pts: D.rows.filter((r) => r.v[n] && r.v[n][2] != null).map((r) => [r.t, r.v[n][2] / 100]) }));
  const errs = Object.entries(D.errors || {}).filter(([, e]) => e !== 'not listed').map(([n]) => OFN[n] || n);
  return `<h4 class="of-h4">${esc(X('Cost of a $100k market order, hourly history', 'ต้นทุนคำสั่ง $100k ย้อนหลัง รายชั่วโมง'))}</h4>
    <div class="of-cvd" data-ofhist="cost">${ofLines(ser, { h: 130, cap: 0.2, fmt: (v) => (v == null ? '–' : v < 0.0005 ? '<0.001%' : v.toFixed(3) + '%'), aria: X('Cost of a $100k order by venue', 'ต้นทุนคำสั่ง $100k แยกกระดาน'), empty: X('History starts collecting this hour', 'เริ่มเก็บประวัติตั้งแต่ชั่วโมงนี้'), span: ofDays })}</div>
    <p class="of-note mut">${esc(X(`One book snapshot per hour (not an hourly average), buy and sell averaged, before fees. Read from GitHub's US servers${errs.length ? `: ${errs.join(', ')} refuse US requests, so they are missing here (the live table above has them)` : ''}.`,
      `ภาพ order book ชั่วโมงละครั้ง (ไม่ใช่ค่าเฉลี่ยทั้งชั่วโมง) เฉลี่ยฝั่งซื้อกับขาย ยังไม่รวมค่าธรรมเนียม · ดึงจากเครื่องของ GitHub ในสหรัฐฯ${errs.length ? ` ซึ่ง ${errs.join(', ')} ไม่ให้ดึง จึงไม่มีในกราฟนี้ (ตารางสดด้านบนมีครบ)` : ''}`))}</p>`;
}
function ofPremHist(sym) {
  const D = ofHist('premium.json'); if (!D || !D.rows || !D.rows.length) return '';
  const pick = (i) => D.rows.filter((r) => r.c && r.c[sym] && r.c[sym][i] != null).map((r) => [r.t, r.c[sym][i]]);
  const ser = [{ k: 'cb', label: 'Coinbase premium', col: OFHC[0], pts: pick(0) }, { k: 'kim', label: X('Korea premium', 'Kimchi premium'), col: OFHC[4], pts: pick(1) }, { k: 'basis', label: X('Perps over spot', 'Perp เทียบ Spot'), col: OFHC[2], pts: pick(3) }];
  return `<h4 class="of-h4">${esc(X('Premiums, hourly history', 'พรีเมียมย้อนหลัง รายชั่วโมง'))}</h4><div class="of-cvd" data-ofhist="prem">${ofLines(ser, { h: 120, fmt: (v) => ofPct(v), aria: X('Premiums over time', 'พรีเมียมย้อนหลัง'), empty: X('History starts collecting this hour', 'เริ่มเก็บประวัติตั้งแต่ชั่วโมงนี้'), span: ofDays })}</div>`;
}
function ofPremSec(M) {
  const P = OF.prem, v = (P && P.v) || {}, Q = M.Q;
  const card = (key, title, val, sub) => `<div class="of-card" data-ofprem="${key}"><div class="eyebrow">${esc(title)}</div><div class="v num ${val == null ? '' : val >= 0 ? 'up' : 'dn'}">${ofPct(val)}</div><div class="d">${esc(sub)}</div></div>`;
  const cards = [
    card('cb', X('Coinbase premium', 'Coinbase premium'), v.cb, X(`Coinbase (USD) over ${(P && P.refV) || 'Binance'} spot (USDT at USDT's own price ${P && P.usdt ? '$' + P.usdt.toFixed(4) : '–'})`, `Coinbase (USD) เทียบ ${(P && P.refV) || 'Binance'} spot (แปลง USDT ด้วยราคาจริงของ USDT ${P && P.usdt ? '$' + P.usdt.toFixed(4) : '–'})`)),
    card('kim', X('Korea premium', 'Kimchi premium'), v.kimFx, X(`Upbit (KRW) at the official rate ${P && P.fx ? P.fx.toFixed(2) : '–'} KRW/USD (ECB ${(P && P.fxDate) || ''})`, `Upbit (KRW) เทียบอัตราแลกเปลี่ยนทางการ ${P && P.fx ? P.fx.toFixed(2) : '–'} วอน/ดอลลาร์ (ECB ${(P && P.fxDate) || ''})`)),
    card('kimu', X('Korea premium, net of USDT', 'Kimchi สุทธิ (หัก USDT)'), v.kimUsdt, X(`Upbit's price over its own USDT price: the coin's premium beyond the dollar premium (USDT ${ofPct(v.usdtFx)} vs the official rate)`, `ราคาบน Upbit เทียบราคา USDT บน Upbit เอง: ส่วนที่เกินพรีเมียมของเงินดอลลาร์ (USDT ${ofPct(v.usdtFx)} เทียบอัตราทางการ)`)),
    card('basis', X('Perps over spot', 'Perp เทียบ Spot'), Q.basis, X('Median perp price over median spot price, all in USD', 'ราคากลางของ perp เทียบราคากลางของ spot แปลงเป็น USD ทั้งหมด'))].join('');
  const rows = Object.values(OF.V).map((x) => { const h = Q.H[x.name];
    return `<tr data-ofh="${x.name}" data-ofst="${ofSt(h)}"><td><span class="ofv ${ofSt(h)}"><i></i>${esc(OFN[x.name])}</span></td><td class="mut">${esc(OFV[x.name].kind === 'spot' ? 'Spot ' + OFV[x.name].q : 'Perp ' + OFV[x.name].q)}</td>
      <td class="num">${h.usd ? px(h.usd) : '–'}</td><td class="num">${h.bps == null ? '–' : (h.bps >= 0 ? '+' : '−') + Math.abs(h.bps).toFixed(1)}</td><td class="mut">${esc(ofStTxt(h))}</td></tr>`; }).join('')
    + (P && P.ref ? `<tr data-ofh="ref"><td>${esc((P.refV || 'Binance') + ' spot')}</td><td class="mut">Spot USDT</td><td class="num">${px(P.ref * (P.usdt || 1))}</td><td class="num">${OF.refBps == null ? '–' : (OF.refBps >= 0 ? '+' : '−') + Math.abs(OF.refBps).toFixed(1)}</td><td class="mut">${esc(X('reference, every 15 s', 'ราคาอ้างอิง ทุก 15 วินาที'))}</td></tr>` : '');
  return `<div class="of-cards of-c4">${cards}</div>
    ${ofPremHist(OF.sym)}
    <div class="tbl-wrap"><table class="of-ven" data-ofhealth><thead><tr><th>${esc(X('Venue', 'กระดาน'))}</th><th>${esc(X('Type', 'ประเภท'))}</th><th>${esc(X('Price (USD)', 'ราคา (USD)'))}</th><th>${esc(X('vs median, bps', 'ห่างจากค่ากลาง (bps)'))}</th><th>${esc(X('Feed', 'สถานะ'))}</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="of-note mut">${esc(X('Each venue\'s mid from its latest book read, against the median of venues of the same type (1 bps = 0.01 %). USDT prices are converted at USDT\'s own price on Coinbase, so a USDT discount is not read as a premium. A feed is left out of every total when it goes silent for much longer than usual, when its book is crossed or not refreshed, or when its price is more than 3 % from the others (another token with the same ticker).',
      'ราคากลางของแต่ละกระดานจาก order book รอบล่าสุด เทียบค่ากลางของกระดานประเภทเดียวกัน (1 bps = 0.01%) · ราคาที่เป็น USDT แปลงด้วยราคาจริงของ USDT บน Coinbase ส่วนลดของ USDT จึงไม่ถูกนับเป็นพรีเมียม · กระดานที่ไม่มีรายการนานผิดปกติ book ผิดปกติหรือไม่อัปเดต หรือราคาห่างจากที่อื่นเกิน 3% (อาจเป็นเหรียญอื่นที่ชื่อซ้ำ) จะไม่ถูกนับในยอดรวมทุกส่วน'))}</p>`;
}
function renderFlow(t, b) {
  b.innerHTML = `<div id="ofBox" class="of"><div class="sk" style="height:16px;width:40%"></div><div class="sk" style="height:220px;margin-top:14px"></div></div><div id="pmBox" class="of pm"></div>`;
  OF.pmAt = Date.now(); loadJS('odds').then(() => pmCoin(t)).catch(() => { /* odds are optional */ });
  ofStart(t); OF.opened = Date.now(); if (Date.now() - OF.bookAt > 5e3) ofBooks();
  setTimeout(() => { const box = $('#ofBox'); if (box && S.tab === 'flow' && S.sel === t.symbol) ofDraw(box); }, 600);
}
