/* KMS Capital – Leverage tab (derivatives). Free public APIs: Binance USDⓈ-M, Bybit v5, OKX v5, Hyperliquid; v101 adds Bitget, Gate and Lighter. */
'use strict';
const LEV = {}; // cache per symbol
const HL = { ctx: null, at: 0 };
const num = (x) => x == null || x === '' ? null : +x;
function perpVenues(t) {
  const s = t.symbol, ex = new Set(t.sources.map((x) => x.ex)), o = t.perps || {};
  const v = [];
  if (o.binance !== false) v.push(['binance', o.binance || s + 'USDT']);
  if (o.bybit !== false) v.push(['bybit', o.bybit || s + 'USDT']);
  if (o.okx !== false) v.push(['okx', o.okx || s + '-USDT-SWAP']);
  if (o.hyperliquid !== false) v.push(['hyperliquid', o.hyperliquid || s]);
  return v;
}
/* v101: three more perp venues for open interest, funding and account ratios (keyless, CORS-ok). They join the totals and the maps.
   A venue that doesn't list the coin, doesn't answer, or prices it more than 15% away from the core venues (same ticker, different token)
   is simply left out, not shown as an error: the four core venues above stay the reference. */
function extraVenues(t) {
  const s = t.symbol, o = t.perps || {}, v = [];
  if (o.bitget !== false) v.push(['bitget', o.bitget || s + 'USDT']);
  if (o.gate !== false) v.push(['gate', o.gate || s + '_USDT']);
  if (o.lighter !== false) v.push(['lighter', o.lighter || s]);
  return v;
}
const intervalH = (hist) => { if (hist.length < 3) return 8; const d = (hist[hist.length - 1].t - hist[hist.length - 2].t) / 36e5; return [1, 2, 4, 8].reduce((a, b) => Math.abs(b - d) < Math.abs(a - d) ? b : a, 8); };
async function vBinance(p) {
  const B = 'https://fapi.binance.com';
  const [pi, oi, fr, ls, tk, kl] = await Promise.all([getJSON(`${B}/fapi/v1/premiumIndex?symbol=${p}`), getJSON(`${B}/futures/data/openInterestHist?symbol=${p}&period=1h&limit=168`),
    getJSON(`${B}/fapi/v1/fundingRate?symbol=${p}&limit=90`), getJSON(`${B}/futures/data/globalLongShortAccountRatio?symbol=${p}&period=1h&limit=48`).catch(() => []), getJSON(`${B}/fapi/v1/ticker/24hr?symbol=${p}`), getJSON(`${B}/fapi/v1/klines?symbol=${p}&interval=1h&limit=170`).catch(() => [])]);
  const hl = new Map(kl.map((k) => [+k[0], [+k[2], +k[3]]])); // hourly high/low by open time
  const sv = !has(await listed('bnSpot'), p) ? null : await getJSON(`https://api.binance.com/api/v3/ticker/24hr?symbol=${p}`).then((x) => Math.abs(+x.lastPrice / +pi.markPrice - 1) < 0.15 ? +x.quoteVolume : null).catch(() => null); // same ticker, different token (e.g. old Litentry LITUSDT) -> ignored
  const fh = fr.map((x) => ({ t: +x.fundingTime, r: +x.fundingRate })); const ih = intervalH(fh);
  return { venue: 'binance', pair: p, mark: +pi.markPrice, index: +pi.indexPrice, f8: +pi.lastFundingRate * 8 / ih, fh: fh.map((x) => ({ t: x.t, r: x.r * 8 / ih })),
    oiHist: oi.map((x) => { const t = +x.timestamp, k = hl.get(Math.round(t / 36e5) * 36e5 - 36e5); return { t, usd: +x.sumOpenInterestValue, c: +x.sumOpenInterest, px: +x.sumOpenInterestValue / +x.sumOpenInterest, hi: k ? k[0] : null, lo: k ? k[1] : null }; }), oiUsd: oi.length ? +oi[oi.length - 1].sumOpenInterestValue : null,
    ls: ls.map((x) => ({ t: +x.timestamp, r: +x.longShortRatio })), vol: +tk.quoteVolume, svol: sv, ih, next: +pi.lastFundingRate };
}
async function vBybit(p) {
  const B = 'https://api.bybit.com/v5/market';
  const tk = (await getJSON(`${B}/tickers?category=linear&symbol=${p}`)).result.list[0]; if (!tk) throw new Error('no pair');
  const [oi, kl, fr, ls] = await Promise.all([getJSON(`${B}/open-interest?category=linear&symbol=${p}&intervalTime=1h&limit=168`), getJSON(`${B}/kline?category=linear&symbol=${p}&interval=60&limit=168`),
    getJSON(`${B}/funding/history?category=linear&symbol=${p}&limit=90`), getJSON(`${B}/account-ratio?category=linear&symbol=${p}&period=1h&limit=48`).catch(() => null)]);
  const rl = await getJSON(`${B}/risk-limit?category=linear&symbol=${p}`).then((x) => x.result.list.find((y) => +y.isLowestRisk === 1) || x.result.list[0]).catch(() => null);
  const sv = await getJSON(`${B}/tickers?category=spot&symbol=${p}`).then((x) => { if (x.retCode !== 0) throw 0; return x; }).then((x) => +x.result.list[0].turnover24h).catch(() => null);
  const pxAt = new Map(kl.result.list.map((k) => [+k[0], +k[4]])), hlAt = new Map(kl.result.list.map((k) => [+k[0], [+k[2], +k[3]]]));
  const fh = fr.result.list.map((x) => ({ t: +x.fundingRateTimestamp, r: +x.fundingRate })).reverse(); const ih = +tk.fundingIntervalHour || intervalH(fh);
  const oiHist = oi.result.list.map((x) => { const t = +x.timestamp, px_ = pxAt.get(t) ?? +tk.markPrice; const k = hlAt.get(t); return { t, usd: +x.openInterest * px_, c: +x.openInterest, px: px_, hi: k ? k[0] : null, lo: k ? k[1] : null }; }).reverse();
  return { venue: 'bybit', pair: p, mark: +tk.markPrice, index: +tk.indexPrice, f8: +tk.fundingRate * 8 / ih, fh: fh.map((x) => ({ t: x.t, r: x.r * 8 / ih })), oiHist, oiUsd: +tk.openInterestValue,
    ls: ls && ls.result ? ls.result.list.map((x) => ({ t: +x.timestamp, r: +x.buyRatio / Math.max(1e-9, +x.sellRatio) })).reverse() : [], vol: +tk.turnover24h, svol: sv, ih, next: +tk.fundingRate, maxLev: rl ? +rl.maxLeverage || null : null, mm: rl ? +rl.maintenanceMargin || null : null };
}
async function vOkx(id) {
  const B = 'https://www.okx.com/api/v5'; const uly = id.replace('-SWAP', ''), ccy = id.split('-')[0];
  const ls = null; const [oi, fr, fh, tk, ins, liq] = await Promise.all([getJSON(`${B}/public/open-interest?instType=SWAP&instId=${id}`), getJSON(`${B}/public/funding-rate?instId=${id}`), getJSON(`${B}/public/funding-rate-history?instId=${id}&limit=90`),
    getJSON(`${B}/market/ticker?instId=${id}`), getJSON(`${B}/public/instruments?instType=SWAP&instId=${id}`), getJSON(`${B}/public/liquidation-orders?instType=SWAP&uly=${uly}&state=filled&limit=100`).catch(() => null)]);
  const spotOk = has(await listed('okSpot'), uly);
  const [oh, st, pt] = await Promise.all([null /* OKX rubik OI history is CORS-blocked in browsers: OKX is added flat */, spotOk ? getJSON(`${B}/market/ticker?instId=${uly}`).catch(() => null) : null, getJSON(`${B}/public/position-tiers?instType=SWAP&tdMode=cross&instFamily=${uly}`).catch(() => null)]);
  const t1 = pt && pt.data && pt.data.find((x) => x.tier === '1');
  if (!oi.data || !oi.data[0]) throw new Error('no pair');
  const f = fr.data[0], ih = f.nextFundingTime && f.fundingTime ? Math.max(1, Math.round((+f.nextFundingTime - +f.fundingTime) / 36e5)) : 8;
  const ct = +(ins.data[0] || {}).ctVal || 1, last = +tk.data[0].last;
  let lq = null; if (liq && liq.data && liq.data[0]) { const d = liq.data[0].details || []; let L = 0, Sh = 0, t0 = Infinity; d.forEach((x) => { const u = +x.sz * ct * +x.bkPx; if (x.posSide === 'long' || (x.posSide === 'net' && x.side === 'sell')) L += u; else Sh += u; t0 = Math.min(t0, +x.ts); }); lq = { long: L, short: Sh, since: t0, n: d.length }; }
  return { venue: 'okx', pair: id, mark: last, index: null, f8: +f.fundingRate * 8 / ih, fh: fh.data.map((x) => ({ t: +x.fundingTime, r: +x.realizedRate * 8 / ih })).reverse(), oiHist: oh && oh.data ? oh.data.map((x) => ({ t: +x[0], usd: +x[3] })).reverse() : [], oiUsd: +oi.data[0].oiUsd, ih, next: +f.fundingRate, svol: st && st.data && st.data[0] ? +st.data[0].volCcy24h : null,
    ls: ls && ls.data ? ls.data.slice(0, 48).map((x) => ({ t: +x[0], r: +x[1] })).reverse() : [], vol: +tk.data[0].volCcy24h * last, liq: lq, maxLev: +(ins.data[0] || {}).lever || (t1 ? +t1.maxLever : null) || null, mm: t1 ? +t1.mmr || null : null };
}
async function vHyper(coin) {
  if (!HL.ctx || Date.now() - HL.at > 60e3) { HL.ctx = await getJSON('https://api.hyperliquid.xyz/info', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"type":"metaAndAssetCtxs"}' }); HL.at = Date.now(); }
  const [m, c] = HL.ctx; const i = m.universe.findIndex((u) => u.name === coin); if (i < 0) throw new Error('no pair'); const x = c[i];
  const fh = await getJSON('https://api.hyperliquid.xyz/info', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'fundingHistory', coin, startTime: Date.now() - 20 * 864e5 }) }).catch(() => []);
  // hourly funding -> 8h equivalent; downsample to 8h buckets
  const b = fh.map((y) => ({ t: +y.time, r: +y.fundingRate * 8 }));
  return { venue: 'hyperliquid', pair: coin, mark: +x.markPx, index: +x.oraclePx, f8: +x.funding * 8, fh: b, oiHist: [], oiUsd: +x.openInterest * +x.markPx / 2 /* v108: HL counts both sides */, ls: [], vol: +x.dayNtlVlm, svol: null, ih: 1, next: +x.funding, maxLev: +m.universe[i].maxLeverage || null, mm: +m.universe[i].maxLeverage ? 1 / (2 * m.universe[i].maxLeverage) : null };
}
async function vBitget(p) {
  const B = 'https://api.bitget.com/api/v2/mix/market', P = 'productType=USDT-FUTURES';
  const [tk, fr, ls, ct] = await Promise.all([getJSON(`${B}/ticker?symbol=${p}&${P}`), getJSON(`${B}/history-fund-rate?symbol=${p}&${P}&pageSize=90`).catch(() => null),
    getJSON(`${B}/account-long-short?symbol=${p}&period=1h`).catch(() => null), getJSON(`${B}/contracts?symbol=${p}&${P}`).catch(() => null)]);
  const x = tk && tk.data && tk.data[0], c = ct && ct.data && ct.data[0]; if (!x || !(+x.markPrice > 0) || !(+x.holdingAmount > 0)) throw new Error('no pair');
  const ih = (c && +c.fundInterval) || 8, mark = +x.markPrice; // holdingAmount = open interest in coins, longs + shorts (Bitget's docs: "the sum of long and short positions"; CoinGecko lists half) -> halved to one side (v109)
  const fh = ((fr && fr.data) || []).map((y) => ({ t: +y.fundingTime, r: +y.fundingRate * 8 / ih })).sort((a, b) => a.t - b.t);
  return { venue: 'bitget', pair: p, mark, index: +x.indexPrice || null, f8: +x.fundingRate * 8 / ih, fh, oiHist: [], oiUsd: +x.holdingAmount * mark / 2,
    ls: ((ls && ls.data) || []).map((y) => ({ t: +y.ts, r: +y.longShortAccountRatio })).filter((y) => y.r > 0).sort((a, b) => a.t - b.t).slice(-48), vol: +x.usdtVolume || null, svol: null, ih, next: +x.fundingRate, maxLev: c ? +c.maxLever || null : null, mm: null };
}
async function vGate(p) {
  const B = 'https://api.gateio.ws/api/v4/futures/usdt';
  const [ct, st, kl, fr, tk] = await Promise.all([getJSON(`${B}/contracts/${p}`), getJSON(`${B}/contract_stats?contract=${p}&interval=1h&limit=170`).catch(() => []), getJSON(`${B}/candlesticks?contract=${p}&interval=1h&limit=171`).catch(() => []),
    getJSON(`${B}/funding_rate?contract=${p}&limit=90`).catch(() => []), getJSON(`${B}/tickers?contract=${p}`).catch(() => [])]);
  if (!ct || ct.name !== p || ct.in_delisting || (ct.status && ct.status !== 'trading')) throw new Error('no pair');
  const q = +ct.quanto_multiplier || 1, mark = +ct.mark_price, ih = Math.max(1, Math.round((+ct.funding_interval || 28800) / 3600)), hl = new Map((kl || []).map((k) => [k.t * 1e3, [+k.h, +k.l]]));
  // contract_stats counts open interest on both sides: its open_interest is exactly twice the contract's position_size (checked on BTC, ETH and SOL), so it is halved
  const rows = (Array.isArray(st) ? st : []).filter((x) => +x.open_interest > 0 && +x.mark_price > 0).sort((a, b) => a.time - b.time);
  const steady = rows.length >= 150 && rows.every((x, i) => !i || x.time - rows[i - 1].time === 3600); // a short or gappy history would cut the shared timeline: added flat instead
  const oiHist = steady ? rows.map((x) => { const t = x.time * 1e3, k = hl.get(t - 36e5), c = x.open_interest * q / 2; return { t, usd: c * +x.mark_price, c, px: +x.mark_price, hi: k ? k[0] : null, lo: k ? k[1] : null }; }) : [];
  const fh = (Array.isArray(fr) ? fr : []).map((y) => ({ t: y.t * 1e3, r: +y.r * 8 / ih })).sort((a, b) => a.t - b.t), lr = rows[rows.length - 1], t0 = Array.isArray(tk) && tk[0];
  return { venue: 'gate', pair: p, mark, index: +ct.index_price || null, f8: +ct.funding_rate * 8 / ih, fh, oiHist, oiUsd: +ct.position_size * q * mark,
    ls: rows.slice(-48).map((x) => ({ t: x.time * 1e3, r: +x.lsr_account })).filter((y) => y.r > 0), topLs: lr && +lr.top_lsr_size > 0 ? +lr.top_lsr_size : null, vol: t0 ? +t0.volume_24h_quote || null : null, svol: null, ih, next: +ct.funding_rate,
    maxLev: +ct.leverage_max || null, mm: +ct.maintenance_rate || null };
}
const LTAPI = 'https://mainnet.zklighter.elliot.ai/api/v1';
async function vLighter(sym) {
  const L = await listed('ltPerp'), e = L && [...L].find((x) => x.split(':')[0] === sym); if (!e) throw new Error('no pair');
  const id = +e.split(':')[1], now = Math.floor(Date.now() / 1e3);
  const [d, fu] = await Promise.all([getJSON(`${LTAPI}/orderBookDetails?market_id=${id}`), getJSON(`${LTAPI}/fundings?market_id=${id}&resolution=1h&start_timestamp=${now - 20 * 86400}&end_timestamp=${now}&count_back=480`).catch(() => null)]);
  const x = d && d.order_book_details && d.order_book_details[0]; if (!x || x.symbol !== sym || !(+x.mark_price > 0)) throw new Error('no pair');
  // hourly funding in percent with a direction ("long" = longs pay); open_interest is coins on one side (its open_interest_usd counts both sides), so coins × mark
  const fh = ((fu && fu.fundings) || []).map((y) => ({ t: y.timestamp * 1e3, r: (y.direction === 'short' ? -1 : 1) * +y.rate / 100 * 8 })).filter((y) => Number.isFinite(y.r)).sort((a, b) => a.t - b.t);
  if (!fh.length) throw new Error('no funding');
  const h = fh[fh.length - 1].r / 8;
  return { venue: 'lighter', pair: sym, mark: +x.mark_price, index: +x.index_price || null, f8: h * 8, fh, oiHist: [], oiUsd: +x.open_interest * +x.mark_price, ls: [], vol: +x.daily_quote_token_volume || null, svol: null, ih: 1, next: h,
    maxLev: +x.min_initial_margin_fraction ? Math.round(1e4 / +x.min_initial_margin_fraction) : null, mm: +x.maintenance_margin_fraction ? +x.maintenance_margin_fraction / 1e4 : null };
}
const VF = { binance: vBinance, bybit: vBybit, okx: vOkx, hyperliquid: vHyper, bitget: vBitget, gate: vGate, lighter: vLighter };
/* venue listings: one small public list per venue (cached 12h) so we never request a symbol a venue doesn't list (that was the stray HTTP 400s, e.g. Binance spot ticker for MON/LIT). null = list unreachable -> try anyway. */
const LST = {};
async function listed(key) {
  if (LST[key]) return LST[key];
  try { const c = JSON.parse(localStorage.getItem('cw-lst-' + key) || 'null'); if (c && Date.now() - c.at < 432e5) return (LST[key] = new Set(c.s)); } catch (e) {}
  const F = {
    bnPerp: () => getJSON('https://fapi.binance.com/fapi/v1/premiumIndex').then((r) => r.map((x) => x.symbol)),
    bnSpot: () => getJSON('https://api.binance.com/api/v3/ticker/price').catch(() => getJSON('https://data-api.binance.vision/api/v3/ticker/price')).then((r) => r.map((x) => x.symbol)),
    byPerp: () => getJSON('https://api.bybit.com/v5/market/instruments-info?category=linear&limit=1000').then((r) => r.result.list.filter((x) => x.status === 'Trading').map((x) => x.symbol)),
    okPerp: () => getJSON('https://www.okx.com/api/v5/public/instruments?instType=SWAP').then((r) => r.data.filter((x) => x.state === 'live').map((x) => x.instId)),
    okSpot: () => getJSON('https://www.okx.com/api/v5/public/instruments?instType=SPOT').then((r) => r.data.filter((x) => x.state === 'live').map((x) => x.instId)),
    ltPerp: () => getJSON(LTAPI + '/orderBooks').then((r) => r.order_books.filter((x) => x.status === 'active' && x.market_type === 'perp').map((x) => x.symbol + ':' + x.market_id)) };
  try { const a = await F[key](); if (!a || !a.length) return null; try { localStorage.setItem('cw-lst-' + key, JSON.stringify({ at: Date.now(), s: a })); } catch (e) {} return (LST[key] = new Set(a)); } catch (e) { return null; }
}
const has = (set, sym) => !set || set.has(sym);
const PERPLIST = { binance: 'bnPerp', bybit: 'byPerp', okx: 'okPerp' };
/* Phase 4 (docs/architect-proof-layer.md §5): stored history from scripts/lev_hist.py. data/lev/daily-YYYY.json (this and last year)
   and data/lev/recent.json (hourly OKX + Hyperliquid OI, 8 days). Loaded once per 10 min; missing files = "not enough history". */
const LEVH = { at: 0, req: null, files: [], recent: null };
function levHist() {
  if (LEVH.req && Date.now() - LEVH.at < 6e5) return LEVH.req;
  const y = new Date().getUTCFullYear(), q = '?t=' + Math.floor(Date.now() / 6e5); LEVH.at = Date.now();
  return (LEVH.req = Promise.allSettled([getJSON(`data/lev/daily-${y - 1}.json${q}`), getJSON(`data/lev/daily-${y}.json${q}`), getJSON('data/lev/recent.json' + q)]).then(([a, b, r]) => {
    LEVH.files = [a, b].filter((x) => x.status === 'fulfilled').map((x) => levHl1(x.value, true)); LEVH.recent = r.status === 'fulfilled' ? levHl1(r.value, false) : null; return LEVH; }));
}
/* v108: files written before carry Hyperliquid's two-sided open interest (longs + shorts); halve it until the builder has converted them */
function levHl1(o, daily) { if (!o || o.hlOneSide) return o;
  if (daily) Object.values(o.days || {}).forEach((row) => Object.values(row).forEach((v) => { const h = Array.isArray(v) && v[3]; if (Array.isArray(h) && h[3] > 0) h[3] = Math.max(1, Math.round(h[3] / 2)); }));
  else Object.values(o.hours || {}).forEach((row) => Object.values(row).forEach((v) => { if (Array.isArray(v) && v[1] > 0) v[1] = Math.max(1, Math.round(v[1] / 2)); }));
  o.hlOneSide = true; return o;
}
/* recorded hourly OI of a venue that has no history in the browser (OKX: CORS-blocked; Hyperliquid: no endpoint), as [{t, usd}] */
function recOi(sym, venue) { const R = LEVH.recent, i = venue === 'okx' ? 0 : venue === 'hyperliquid' ? 1 : -1; if (!R || !R.hours || i < 0) return [];
  return Object.entries(R.hours).map(([h, row]) => ({ t: Date.parse(h + ':00:00Z'), usd: row[sym] && row[sym][i] ? row[sym][i] * 1e3 : null })).filter((x) => x.usd).sort((a, b) => a.t - b.t); }
async function loadLev(t, force) {
  const c = LEV[t.symbol]; if (c && !force && Date.now() - c.at < 60e3) return c;
  const all = perpVenues(t); const lists = await Promise.all(all.map(([v]) => PERPLIST[v] ? listed(PERPLIST[v]) : null));
  const na = all.filter(([v, p], i) => !has(lists[i], p)).map(([v]) => v); // venue does not list this perp: shown as "not listed", never requested
  const vs = all.filter(([v, p], i) => has(lists[i], p)), xv = extraVenues(t);
  const [res, xr] = await Promise.all([Promise.allSettled(vs.map(([v, p]) => VF[v](p))), Promise.allSettled(xv.map(([v, p]) => VF[v](p)))]);
  const ok = res.map((r, i) => r.status === 'fulfilled' && r.value && r.value.oiUsd > 0 ? r.value : null).filter(Boolean);
  const ref = ok.map((v) => v.mark).filter((m) => m > 0).sort((a, b) => a - b), mid = ref.length ? ref[ref.length >> 1] : null;
  xr.forEach((r) => { const v = r.status === 'fulfilled' && r.value; if (v && v.oiUsd > 0 && Number.isFinite(v.f8) && mid && Math.abs(v.mark / mid - 1) < 0.15) ok.push(v); });
  const errs = res.map((r, i) => r.status === 'rejected' ? `${EXNAME[vs[i][0]]}: ${r.reason && r.reason.message}` : null).filter(Boolean);
  await levHist().catch(() => null);
  ok.forEach((v) => { if (!v.oiHist.length) v.oiRec = recOi(t.symbol, v.venue); });
  const o = { at: Date.now(), venues: ok, errs, na }; LEV[t.symbol] = o; return o;
}
function levModel(t, D) {
  const vs = D.venues; if (!vs.length) return null;
  const prim = vs.find((v) => v.venue === 'binance' && v.oiHist.length > 24) || vs.find((v) => v.oiHist.length > 24) || vs[0];
  const agg = aggOi(vs, prim); const day = Date.now() - 864e5;
  vs.forEach((v) => { const r = v.fh.filter((x) => x.t >= day); v.last = v.fh.length ? v.fh[v.fh.length - 1] : null; v.avg24 = r.length ? r.reduce((a, x) => a + x.r, 0) / r.length : null; v.floor = Math.abs(v.next - 1e-4 * v.ih / 8) < 2e-8; });
  const oiTot = vs.reduce((s, v) => s + v.oiUsd, 0), volTot = vs.reduce((s, v) => s + (v.vol || 0), 0);
  const wf = vs.reduce((s, v) => s + v.f8 * v.oiUsd, 0) / oiTot; // OI-weighted next (predicted) 8h funding
  const wA = (k) => { const a = vs.filter((v) => v[k] != null); const w = a.reduce((s, v) => s + v.oiUsd, 0); return w ? a.reduce((s, v) => s + (k === 'last' ? v.last.r : v[k]) * v.oiUsd, 0) / w : null; };
  const wLast = wA('last'), wAvg = wA('avg24'), floorN = vs.filter((v) => v.floor).length; const fhAgg = aggFund(vs);
  const h = agg.length > 2 ? agg : prim.oiHist, last = h[h.length - 1];
  const ago = (n) => h.length > n ? h[h.length - 1 - n] : null;
  const w7 = h.length && last.t - h[0].t >= 7 * 864e5 - 2 * 36e5 ? h.find((x) => x.t >= last.t - 7 * 864e5 - 36e5) : null; // 7d only over a real 7-day span
  const oi24 = ago(24) ? (last.usd / ago(24).usd - 1) * 100 : null, oi7 = w7 ? (last.usd / w7.usd - 1) * 100 : null;
  const px24 = ago(24) ? (last.px / ago(24).px - 1) * 100 : (ch24(t) ?? null);
  const lsA = vs.filter((v) => v.ls.length); const lsW = lsA.reduce((s, v) => s + v.oiUsd, 0); const ls = lsW ? Math.exp(lsA.reduce((s, v) => s + Math.log(v.ls[v.ls.length - 1].r) * v.oiUsd, 0) / lsW) : null; const lsV = lsA.slice().sort((a, b) => b.oiUsd - a.oiUsd)[0];
  const basisV = vs.slice().sort((a, b) => b.oiUsd - a.oiUsd).find((v) => v.index); const basis = basisV ? (basisV.mark / basisV.index - 1) * 100 : null;
  const cg = S.cg[t.coingecko] || {}, mcap = cg.market_cap; const vsv = vs.filter((v) => v.svol > 0); const spot = vsv.reduce((s, v) => s + v.svol, 0) || null, volLike = vsv.reduce((s, v) => s + (v.vol || 0), 0);
  const liqV = vs.find((v) => v.liq);
  const apr = (wAvg ?? wf) * 3 * 365 * 100;
  // Phase 4: funding, leverage-vs-size and OI build-up are ranked against this token's own last 90 closed days (data/lev), not fixed
  // bounds; funding is measured against the venue default of 0.01 % / 8h (rate - default, audit M3). Under 30 days: "not enough history".
  const live = vs.filter((v) => LEVC.VEN.includes(v.venue)), byV = (f) => Object.fromEntries(live.map((v) => [v.venue, f(v)]));
  const P = typeof LEVC !== 'undefined' && LEVH.files.length ? LEVC.percentiles(LEVH.files, t.symbol, { fx: byV((v) => LEVC.liveExcess(v.fh, Date.now())), oiUsd: byV((v) => v.oiUsd), mcap,
    oi24: recOi24(live.filter((v) => LEVC.oiVenues(LEVC.merge(LEVH.files).slice(-LEVC.WIN), t.symbol).includes(v.venue))), px24 }, live.map((v) => v.venue)) : { days: 0, fundVenues: [], oiVenues: [] };
  const sgn = (x) => (x > 0 ? 1 : x < 0 ? -1 : 0);
  const comp = [
    ['fund', X('Funding (vs own 90d)', 'Funding (เทียบ 90 วันของตัวเอง)'), P.fund ?? null, 25, 'hist'],
    ['crowd', X('Crowding (L/S accounts)', 'คนแห่ฝั่งเดียว (L/S บัญชี)'), ls ? lin(Math.abs(Math.log(ls)), 0.05, Math.log(3)) : null, 20],
    ['mom', X('OI build-up (vs own 90d)', 'OI สะสมเพิ่ม (เทียบ 90 วันของตัวเอง)'), P.mom ?? null, 20, 'hist'],
    ['lev', X('OI ÷ market cap (vs own 90d)', 'OI ÷ มาร์เก็ตแคป (เทียบ 90 วันของตัวเอง)'), P.lev ?? null, 25, 'hist'],
    ['basis', X('Basis', 'Basis (Perp vs Spot)'), basis != null ? lin(Math.abs(basis), 0.02, 0.3) : null, 10]];
  // two readings instead of one score: how much leverage (size), which side is crowded (direction). Never summed into one number.
  const mean = (a) => { const b = a.filter((x) => x != null); return b.length ? b.reduce((s, x) => s + x, 0) / b.length : null; };
  const how = mean([P.lev, P.mom]);
  const sideParts = [P.fundSigned != null ? 2 * (P.fundSigned - 50) : null, ls ? sgn(Math.log(ls)) * lin(Math.abs(Math.log(ls)), 0.05, Math.log(3)) : null, basis != null ? sgn(basis) * lin(Math.abs(basis), 0.02, 0.3) : null];
  const side = mean(sideParts);
  const oiFlat = vs.filter((v) => v.oiFlat), oiRec = vs.filter((v) => v.oiRecorded);
  // audit M4: share of today's open interest held by the venues each reading is ranked on (Binance and Bybit have no stored history)
  const cov = (ven) => (oiTot > 0 ? 100 * vs.filter((v) => ven.includes(v.venue)).reduce((s, v) => s + v.oiUsd, 0) / oiTot : null);
  const covHow = P.oiVenues && P.oiVenues.length ? cov(P.oiVenues) : null, covSide = P.fundSigned != null && P.fundVenues && P.fundVenues.length ? cov(P.fundVenues) : null;
  return { vs, prim, agg: h, lsA, basisV, wLast, wAvg, floorN, fhAgg, volLike, vsv, oiTot, volTot, wf, apr, oi24, oi7, px24, ls, lsV, basis, spot, mcap, liqV, comp, P, how, side, sideN: sideParts.filter((x) => x != null).length, oiFlat, oiRec, covHow, covSide, hrs: h.length > 1 ? Math.round((h[h.length - 1].t - h[0].t) / 36e5) : 0, heat: heatmap(t, { ...prim, oiHist: h, oiUsd: oiTot }, lsV, vs), reheat: () => heatmap(t, { ...prim, oiHist: h, oiUsd: oiTot }, lsV, vs) }; // v65: reheat = the same model at the live price
}
const REC_TOL = 2 * 36e5;
const recAt = (rec, t) => { let b = null; for (const x of rec) { if (x.t > t) break; b = x; } return b && t - b.t <= REC_TOL ? b.usd : null; };
function aggOi(vs, prim) { // hourly sum across venues with history; recorded OKX / Hyperliquid OI joins where it covers the hours; the rest is added flat (and named)
  // v60: every row carries usd and c (coins). Binance / Bybit give coin OI natively; recorded venues (USD) are converted with that hour's price.
  // A recorded venue that starts later (Hyperliquid's record began Nov 14) or has a gap is held at its nearest recorded coin amount there,
  // instead of trimming every venue's timeline to its hours: held flat it adds no fake opening/closing, and the map keeps the full window.
  const H = vs.filter((v) => v.oiHist.length > 24), hr = (t) => Math.round(t / 36e5) * 36e5, maps = H.map((v) => new Map(v.oiHist.map((x) => [hr(x.t), x])));
  // timeline: hours every browser-side history shares; with none (e.g. only OKX + Hyperliquid reachable), the recorded hours themselves
  const recBase = vs.filter((v) => v.oiRec && v.oiRec.length > 24).sort((a, b) => b.oiRec.length - a.oiRec.length)[0];
  const ts = H.length ? [...maps[0].keys()].filter((t) => maps.every((m) => m.has(t))).sort((a, b) => a - b) : recBase ? recBase.oiRec.map((x) => x.t) : [];
  if (!ts.length) { vs.forEach((v) => { v.oiFlat = true; v.oiRecorded = false; }); return []; }
  const ph = new Map(prim.oiHist.map((x) => [hr(x.t), x.px]));
  const last = ts[ts.length - 1], ago = ts.find((t) => t >= last - 864e5);
  const Rv = vs.filter((v) => v.oiHist.length <= 24 && v.oiRec && v.oiRec.length && recAt(v.oiRec, last) != null && recAt(v.oiRec, ago) != null);
  const Fv = vs.filter((v) => v.oiHist.length <= 24 && !Rv.includes(v)), F = Fv.reduce((s, v) => s + v.oiUsd, 0), Fc = Fv.reduce((s, v) => s + (v.mark ? v.oiUsd / v.mark : 0), 0);
  vs.forEach((v) => { v.oiFlat = Fv.includes(v); v.oiRecorded = Rv.includes(v); v.oiPxKnown = H.length > 0; });
  const pAt = (t) => ph.get(t) || ((H.find((v) => v.oiHist.some((x) => x.px)) || {}).mark) || prim.mark || null;
  const coinOf = (x, px_) => (x.c != null && Number.isFinite(x.c) ? x.c : px_ ? x.usd / px_ : 0);
  // recorded venues in coins per timeline hour: recorded value / that hour's price; held at the nearest recorded amount before the first record and across gaps
  const recC = Rv.map((v) => { const out = ts.map((t) => { const u = recAt(v.oiRec, t), q = pAt(t); return u != null && q ? u / q : null; });
    let k = out.findIndex((x) => x != null); const first = k >= 0 ? out[k] : 0; let prev = first; for (let i = 0; i < out.length; i++) { if (out[i] == null) out[i] = prev; else prev = out[i]; } return out; });
  return ts.map((t, i) => { const q = pAt(t) || prim.mark, rc = recC.reduce((s, a) => s + a[i], 0);
    return { t, usd: maps.reduce((s, m) => s + m.get(t).usd, 0) + rc * q + F, c: maps.reduce((s, m) => s + coinOf(m.get(t), m.get(t).px || q), 0) + rc + Fc, px: q }; }); }
/* 24h change of the recorded OI of venues `vs` (the venue set the history percentiles use), from data/lev/recent.json */
function recOi24(vs) { const a = vs.map((v) => v.oiRec || []); if (!vs.length || a.some((x) => !x.length)) return null;
  const now = Math.min(...a.map((x) => x[x.length - 1].t)), n = a.map((x) => recAt(x, now)), p = a.map((x) => recAt(x, now - 864e5));
  return n.every((x) => x) && p.every((x) => x) ? (n.reduce((s, x) => s + x, 0) / p.reduce((s, x) => s + x, 0) - 1) * 100 : null; }
function aggFund(vs) { // settled funding, 8h-equivalent, bucketed to UTC 00/08/16 slots; OI-weighted across venues
  const S8 = 8 * 36e5, slots = new Map();
  vs.forEach((v) => v.fh.forEach((x) => { const k = Math.floor((x.t - 1) / S8) * S8 + S8; const o = slots.get(k) || {}; (o[v.venue] = o[v.venue] || []).push(x.r); slots.set(k, o); }));
  const now = Date.now(); return [...slots.entries()].filter(([k]) => k <= now + 6e4).sort((a, b) => a[0] - b[0]).map(([t, o]) => { const per = {}; let w = 0, s = 0;
    vs.forEach((v) => { const a = o[v.venue]; if (!a) return; const r = a.reduce((x, y) => x + y, 0) / a.length; per[v.venue] = r; s += r * v.oiUsd; w += v.oiUsd; }); return { t, r: s / w, per, n: Object.keys(per).length }; }).filter((x) => x.n >= Math.min(2, vs.length)); }
const LT = [[3, .12], [5, .2], [10, .3], [25, .23], [50, .1], [100, .05]], MM0 = 0.005;
function levMix(vs) { // assumed tier mix, capped at each venue's real max leverage and renormalised; venues weighted by current OI share
  const tot = vs.reduce((a, v) => a + (v.oiUsd || 0), 0) || 1, out = [];
  vs.forEach((v) => { const cap = v.maxLev || 100; let ts = LT.filter(([L]) => L <= cap); if (!ts.length) ts = [[cap, 1]];
    const ws = ts.reduce((a, x) => a + x[1], 0), sh = (v.oiUsd || 0) / tot, mm = v.mm || MM0;
    ts.forEach(([L, w]) => out.push([L, w / ws * sh, mm])); });
  return out.length ? out : LT.map(([L, w]) => [L, w, MM0]); }
function heatmap(t, prim, lsV, vs) { // ESTIMATE: new OI each hour opened at that hour's price, split by long/short accounts, across common leverage tiers
  const h = prim.oiHist; const p = t.price || (h.length ? h[h.length - 1].px : prim.mark); if (!p) return null;
  const tiers = levMix(vs || []), span = 0.3, N = 40;
  const bins = Array.from({ length: N }, (_, i) => ({ lo: p * (1 - span + 2 * span * i / N), hi: p * (1 - span + 2 * span * (i + 1) / N), long: 0, short: 0 }));
  const lsAt = (tm) => { if (!lsV || !lsV.ls.length) return 0.5; let r = lsV.ls[0].r; for (const x of lsV.ls) if (x.t <= tm) r = x.r; return r / (1 + r); };
  const src = h.length > 2 ? h : [{ t: Date.now() - 1, usd: 0, px: p }, { t: Date.now(), usd: prim.oiUsd, px: prim.mark || p }];
  // v60 (audit 2026-11-17): changes are counted in coins (c, or usd / px), so a price move alone neither opens nor closes clusters. OI that
  // was already open before the window is an unmodelled pool that shares every drop with the modelled clusters: k = max(0, 1 + d / (pool + open)).
  // Before, a single hourly drop larger than the in-window notional (open) set k = 0 and emptied the whole map (BTC, MON on Nov 17).
  const cn = (x) => (x.c != null && Number.isFinite(x.c) ? x.c : x.px ? x.usd / x.px : 0);
  let pool = Math.max(0, cn(src[0])), open = 0; // coins: pool = open before the window, open = modelled coins still open (liquidated tiers already left it)
  for (let i = 1; i < src.length; i++) { const dc = cn(src[i]) - cn(src[i - 1]);
    if (dc < 0) { const tot = pool + open; if (tot > 0) { const k = Math.max(0, 1 + dc / tot); bins.forEach((b) => { b.long *= k; b.short *= k; }); pool *= k; open *= k; } continue; }
    if (!(dc > 0)) continue; const e = src[i].px, d = dc * e, lf = lsAt(src[i].t); // d = USD at the entry price
    let mn = src[i].px, mx = src[i].px; for (let j = i + 1; j < src.length; j++) { mn = Math.min(mn, src[j].lo || src[j].px); mx = Math.max(mx, src[j].hi || src[j].px); } // wicks: hourly high/low when the venue gives them
    // Phase 4 audit L3: a tier already liquidated by a later wick is closed, so it is neither drawn nor counted in `open`
    let alive = 0;
    tiers.forEach(([L, w, mm]) => { const lp = e * (1 - 1 / L + mm), sp = e * (1 + 1 / L - mm);
      if (lp < mn) { alive += w * lf; if (lp < p) { const b = Math.floor((lp / p - (1 - span)) / (2 * span) * N); if (b >= 0 && b < N) bins[b].long += d * w * lf; } }
      if (sp > mx) { alive += w * (1 - lf); if (sp > p) { const b = Math.floor((sp / p - (1 - span)) / (2 * span) * N); if (b >= 0 && b < N) bins[b].short += d * w * (1 - lf); } } });
    open += dc * alive; }
  const max = Math.max(...bins.map((b) => b.long + b.short), 1);
  const topL = bins.filter((b) => b.hi < p).sort((a, b) => b.long - a.long)[0], topS = bins.filter((b) => b.lo > p).sort((a, b) => b.short - a.short)[0];
  const hrs = h.length > 2 ? Math.round((h[h.length - 1].t - h[0].t) / 36e5) : 0;
  return { bins, max, p, topL: topL && topL.long ? topL : null, topS: topS && topS.short ? topS : null, est: h.length <= 2, empty: bins.every((b) => !(b.long + b.short > 0)), hrs };
}
function levInsights(M) {
  const out = [], f = M.apr, ls = M.ls, oi = M.oi24, px_ = M.px24 ?? 0;
  const P = (en, th, tone = '') => out.push([X(en, th), tone]);
  if (f > 15 && ls && ls > 1.4 && (oi ?? 0) > 0) P('Crowded longs and expensive funding: if price slips, forced selling can snowball (squeeze-down risk).', 'คน Long กันเยอะและจ่าย Funding แพง ถ้าราคาย่อ อาจโดนบังคับขายต่อเนื่องจนร่วงแรง (เสี่ยงโดนทุบล้าง Long)', 'dn');
  else if (f > 15) P('Funding is rich: longs are paying up to stay in. Rallies may be fragile.', 'Funding สูง ฝั่ง Long ยอมจ่ายแพงเพื่อถือต่อ ขาขึ้นอาจเปราะ', 'dn');
  if (f < -5 && ls && ls < 0.9) P('Crowded shorts with negative funding: a pop higher can force shorts to buy back (short-squeeze risk).', 'คน Short กันเยอะและ Funding ติดลบ ถ้าราคาเด้งขึ้น อาจบีบให้ Short ต้องซื้อคืน (เสี่ยง Short squeeze)', 'up');
  else if (f < -5) P('Negative funding: shorts are paying longs. Sentiment is bearish, which often marks local lows.', 'Funding ติดลบ ฝั่ง Short จ่ายให้ Long แปลว่าตลาดมองลบ ซึ่งมักเกิดใกล้จุดต่ำระยะสั้น', 'up');
  if (oi != null) {
    if (oi > 5 && px_ > 1) P('Open interest and price are rising together: new money is chasing the move.', 'OI กับราคาขึ้นพร้อมกัน มีเงินใหม่ตามเข้ามา');
    else if (oi > 5 && Math.abs(px_) <= 1) P('Open interest is building while price stalls: leverage is piling up, so expect a sharp move either way.', 'OI เพิ่มแต่ราคาไม่ไปไหน เลเวอเรจกำลังสะสม เตรียมรับการเหวี่ยงแรงทางใดทางหนึ่ง', 'dn');
    else if (oi > 5 && px_ < -1) P('Open interest up while price falls: new shorts are pressing.', 'OI เพิ่มขณะที่ราคาลง มี Short ใหม่เข้ามากด', 'dn');
    else if (oi < -5 && px_ < -1) P('Open interest is falling with price: longs are being flushed out. Selling may be close to exhausted.', 'OI ลดลงพร้อมราคา Long กำลังถูกล้างออก แรงขายอาจใกล้หมด', 'up');
    else if (oi < -5 && px_ > 1) P('Price is up while open interest drops: a short-covering rally that may lack follow-through.', 'ราคาขึ้นแต่ OI ลด เป็นการปิด Short มากกว่าแรงซื้อใหม่ อาจไปต่อได้ไม่ไกล');
    else if (Math.abs(oi) <= 5) P('Open interest is steady: no big leverage shift in the last 24h.', 'OI ทรงตัว 24 ชม. ที่ผ่านมาไม่มีการเปลี่ยนแปลงเลเวอเรจมาก');
  }
  if (M.spot && M.volTot / M.spot < 0.25) P('Perp volume on these venues is small next to total market volume: price is mostly spot-led, so leverage matters less.', 'วอลุ่ม Perp บนกระดานเหล่านี้ยังน้อยเมื่อเทียบกับวอลุ่มรวมทั้งตลาด ราคาขับเคลื่อนด้วย Spot เป็นหลัก เลเวอเรจมีผลน้อย', 'up');
  else if (M.spot && M.volTot / M.spot > 1) P(`Perp volume on ${M.vs.length} venues is ${(M.volTot / M.spot).toFixed(1)}× total market volume: price is driven by leverage.`, `วอลุ่ม Perp แค่ ${M.vs.length} กระดานก็มากกว่าวอลุ่มรวมทั้งตลาด ${(M.volTot / M.spot).toFixed(1)} เท่า ราคาถูกขับด้วยเลเวอเรจ`, 'dn');
  const H = M.heat; if (H && H.topL) P(`Largest estimated long-liquidation cluster near ${px((H.topL.lo + H.topL.hi) / 2)} (${pct(((H.topL.lo + H.topL.hi) / 2 / H.p - 1) * 100, 1)}).`, `กลุ่ม Long ที่น่าจะโดนล้างพอร์ตมากที่สุด (ประมาณ) อยู่แถว ${px((H.topL.lo + H.topL.hi) / 2)} (${pct(((H.topL.lo + H.topL.hi) / 2 / H.p - 1) * 100, 1)})`);
  if (H && H.topS) P(`Largest estimated short-liquidation cluster near ${px((H.topS.lo + H.topS.hi) / 2)} (${pct(((H.topS.lo + H.topS.hi) / 2 / H.p - 1) * 100, 1)}).`, `กลุ่ม Short ที่น่าจะโดนล้างพอร์ตมากที่สุด (ประมาณ) อยู่แถว ${px((H.topS.lo + H.topS.hi) / 2)} (${pct(((H.topS.lo + H.topS.hi) / 2 / H.p - 1) * 100, 1)})`);
  return out;
}
/* v60 Liquidation map tabs: Estimated (model, heatmap() below) and Hyperliquid On-chain (real liquidationPx of the
   Smart Money fixed panel, levReal()). Two methods, two tabs, never summed. WAI-ARIA tabs: roving tabindex,
   Left/Right/Home/End move and select, the choice is kept for the session. */
const LVTABS = [['heat', 'Heatmap', 'Heatmap'], ['est', 'Estimated', 'Estimated'], ['real', 'On-chain', 'On-chain']]; // v96: Heatmap (liqheat.js) first; v101: On-chain = Hyperliquid + Lighter real positions
const lvTabSel = () => (S.lvTab === 'real' || S.lvTab === 'est' ? S.lvTab : 'heat');
// v60: the window actually used (hours between the first and last hourly OI row), shown instead of a fixed "7 days"
// v60: how each venue's OI change is put in coins (so a price move alone opens or closes nothing), named per venue in the limits text
function lvCoinNote(M, l) {
  const vn = (v) => EXNAME[v.venue], nat = M.vs.filter((v) => v.oiHist.length > 24).map(vn), rec = M.oiRec.map(vn), flat = M.oiFlat.map(vn), pxk = M.vs.some((v) => v.oiPxKnown), j = (a) => a.join(', '), e = l === 'en', out = [];
  out.push(e ? 'Open-interest changes are counted in coins, not dollars, so a price move alone does not open or close clusters.' : 'การเปลี่ยนของ OI นับเป็นจำนวนเหรียญ ไม่ใช่ดอลลาร์ ราคาขยับอย่างเดียวจึงไม่ถูกนับว่าเป็นการเปิดหรือปิดโพซิชัน');
  if (nat.length) out.push(e ? `${j(nat)}: coin OI as the venue reports it.` : `${j(nat)}: ใช้ OI เป็นจำนวนเหรียญตามที่กระดานให้มา`);
  if (rec.length) out.push(pxk ? (e ? `${j(rec)}: stored hourly in USD and converted with that hour's price, so it is approximate (the snapshot and the hourly price are a few minutes apart). Before its first stored hour, or across a gap, it is held flat.` : `${j(rec)}: เก็บไว้เป็นดอลลาร์ทุกชั่วโมง แล้วแปลงเป็นเหรียญด้วยราคาชั่วโมงนั้น จึงเป็นค่าประมาณ (เวลาเก็บกับราคารายชั่วโมงห่างกันไม่กี่นาที) ช่วงก่อนมีข้อมูลชั่วโมงแรก หรือช่วงที่ข้อมูลขาด จะถือว่าคงที่`)
    : (e ? `${j(rec)}: stored hourly in USD; with no hourly price from Binance or Bybit it is converted at the current price, so a price move can look like positions opening or closing.` : `${j(rec)}: เก็บไว้เป็นดอลลาร์ทุกชั่วโมง แต่ตอนนี้ไม่มีราคารายชั่วโมงจาก Binance หรือ Bybit จึงแปลงด้วยราคาปัจจุบัน ราคาที่ขยับอาจดูเหมือนมีการเปิดหรือปิดโพซิชัน`));
  if (flat.length) out.push(e ? `${j(flat)}: no hourly history, held flat at today's coin amount.` : `${j(flat)}: ไม่มีประวัติรายชั่วโมง จึงถือว่าจำนวนเหรียญคงที่เท่าวันนี้`);
  return out.join(e ? ' ' : ' ');
}
const lvHrs = (n) => X(`${n} hours`, `${n} ชม.`);
function lvTabsWire(root) {
  const list = root.querySelector('.lvtabs'); if (!list) return;
  const tabs = [...list.querySelectorAll('[role=tab]')];
  const pick = (k, focus) => { S.lvTab = k; if (k === 'real' && HLQ.cur && !(HLQ.cur.live && Date.now() - HLQ.cur.live.at < 25e3)) hlqLive(); tabs.forEach((x) => { const on = x.dataset.lvtab === k; x.setAttribute('aria-selected', String(on)); x.tabIndex = on ? 0 : -1; if (on && focus) x.focus(); });
    root.querySelectorAll('[data-lvpan]').forEach((p) => { p.hidden = p.dataset.lvpan !== k; }); if (k === 'heat' && typeof lxDraw === 'function') lxDraw(); };
  list.addEventListener('click', (e) => { const x = e.target.closest('[role=tab]'); if (x) pick(x.dataset.lvtab, true); });
  list.addEventListener('keydown', (e) => { const i = tabs.indexOf(document.activeElement); if (i < 0) return;
    const j = e.key === 'ArrowRight' ? (i + 1) % tabs.length : e.key === 'ArrowLeft' ? (i - 1 + tabs.length) % tabs.length : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : -1;
    if (j < 0) return; e.preventDefault(); pick(tabs[j].dataset.lvtab, true); });
}
async function renderLev(t, b) {
  b.innerHTML = `<div class="sk" style="height:16px;width:40%"></div><div class="sk" style="height:220px;margin-top:14px"></div>`;
  let D; try { D = await loadLev(t); } catch (e) { D = { venues: [], errs: [e.message] }; }
  if (S.tab !== 'lev' || S.sel !== t.symbol || !b.isConnected) return;
  const M = levModel(t, D);
  if (!M) { b.innerHTML = `<p class="err">${esc(X('No perpetual market data found for this token.', 'ไม่พบข้อมูลตลาด Perp ของเหรียญนี้'))}</p><p class="sub">${esc(D.errs.join(' · '))}</p>`; return; }
  const band = M.how == null ? null : M.how >= 60 ? ['Avoid', X('High', 'สูง')] : M.how >= 35 ? ['Wait', X('Elevated', 'ปานกลาง')] : ['Long', X('Low', 'ต่ำ')];
  const sd = M.side == null ? null : M.side > 20 ? ['dn', X('Longs crowded', 'คน Long กันเยอะ')] : M.side < -20 ? ['up', X('Shorts crowded', 'คน Short กันเยอะ')] : ['', X('Balanced', 'สมดุล')];
  const nh = X(`not enough history (${M.P.days} of 30 days)`, `ประวัติยังไม่พอ (${M.P.days} จาก 30 วัน)`);
  const LOWCOV = 50, low = (c) => c != null && c < LOWCOV, lowTag = (c, k) => low(c) ? ` <span class="tagest lvlow" data-lvlow="${k}">${esc(X(`Low coverage: ${c.toFixed(0)}% of open interest`, `ครอบคลุมน้อย: ${c.toFixed(0)}% ของ OI`))}</span>` : '';
  const histNote = M.P.days >= 30 ? X(`Ranked against this token's own last ${M.P.days} closed days (${M.P.from} → ${M.P.to}). Funding: ${M.P.fundVenues.map((v) => EXNAME[v]).join(' + ') || '–'} (plain mean of the venues); open interest: ${M.P.oiVenues.map((v) => EXNAME[v]).join(' + ') || '–'}${M.P.oiVenues.length > 1 && M.P.oiDays < M.P.days ? `, ranked on the ${M.P.oiDays} days where every one of them has a reading (since ${M.P.oiFrom}), not all ${M.P.days}` : ''}. Binance and Bybit have no stored history (blocked from the data servers), so they are not in these ranks.`, `จัดอันดับเทียบกับ ${M.P.days} วันที่ปิดแล้วล่าสุดของเหรียญนี้เอง (${M.P.from} → ${M.P.to}) Funding: ${M.P.fundVenues.map((v) => EXNAME[v]).join(' + ') || '–'} (ค่าเฉลี่ยตรง ๆ ของกระดาน) · OI: ${M.P.oiVenues.map((v) => EXNAME[v]).join(' + ') || '–'}${M.P.oiVenues.length > 1 && M.P.oiDays < M.P.days ? ` จัดอันดับบน ${M.P.oiDays} วันที่ทุกกระดานมีข้อมูล (ตั้งแต่ ${M.P.oiFrom}) ไม่ใช่ทั้ง ${M.P.days} วัน` : ''} · Binance และ Bybit ไม่มีประวัติที่เก็บไว้ (เซิร์ฟเวอร์ข้อมูลเข้าไม่ได้) จึงไม่อยู่ในอันดับนี้`) : nh;
  const k = (l, v, d = '') => `<div><div class="eyebrow">${esc(l)}</div><div class="v">${v}</div><div class="d">${d || '&nbsp;'}</div></div>`;
  const vn = (v) => EXNAME[v.venue]; const fp = (r) => r == null ? '–' : (r >= 0 ? '+' : '−') + Math.abs(r * 100).toFixed(4) + '%';
  const hm = (t) => lTime(t);
  const srcs = (a) => a.map(vn).join('+'); const withH = M.vs.filter((v) => v.oiHist.length > 24), flat = M.vs.filter((v) => v.oiHist.length <= 24);
  const oiSrc = srcs(withH) + (flat.length ? ' + ' + srcs(flat) + ' ' + X('(flat)', '(คงที่)') : '');
  const lq = M.liqV && M.liqV.liq;
  const H = M.heat;
  b.innerHTML = `<div class="lev">
    <div class="levscore lev2" data-lev2><div class="lvread"><div class="eyebrow">${esc(X('How much leverage', 'เลเวอเรจมากแค่ไหน'))}</div>${M.how == null ? `<div class="sub" data-lvhow="none">${esc(nh)}</div>` : `<div class="sc-n${low(M.covHow) ? ' lvgrey' : ''}" data-lvhow>${cu('lv-' + t.symbol, M.how, 'int')}<small>/100</small></div><span class="vd ${band[0]}">${esc(band[1])}</span>${lowTag(M.covHow, 'how')}`}</div>
      <div class="lvread"><div class="eyebrow">${esc(X('Which side is crowded', 'ฝั่งไหนคนเยอะกว่า'))}</div>${sd ? `<div class="sc-n ${low(M.covSide) ? 'lvgrey' : sd[0]}" data-lvside="${M.side > 20 ? 'L' : M.side < -20 ? 'S' : '0'}">${esc(sd[1])} <small>${Math.abs(M.side).toFixed(0)}/100</small></div>${lowTag(M.covSide, 'side')}` : `<div class="sub" data-lvside="none">${esc(X('not available', 'ไม่มีข้อมูล'))}</div>`}</div>
      <div class="bars">${M.comp.map(([id, n, v, w, hist]) => `<div class="bar-r" data-comp="${id}"><span>${esc(n)} <small class="mut">${w}%</small></span><div class="bt"><i style="width:${v == null ? 0 : v.toFixed(0)}%"></i></div><b class="num">${v == null ? (hist ? `<small class="mut">${esc(X('n/a', 'ไม่มี'))}</small>` : '–') : v.toFixed(0)}</b></div>`).join('')}</div>
      </div>
    <ul class="insights">${levInsights(M).map(([s, c]) => `<li class="${c}">${esc(s)}</li>`).join('')}</ul>
    <div class="kv lkv">${k(X('Open interest', 'Open interest'), cu('lo-' + t.symbol, M.oiTot, 'big'), (M.oi24 != null ? `<span class="${cls(M.oi24)}">${pct(M.oi24, 1)}</span> 24h${M.oi7 != null ? ` · <span class="${cls(M.oi7)}">${pct(M.oi7, 1)}</span> 7d` : ''}<br>` : '') + (M.oi24 != null && M.oiFlat.length ? `<small class="warn" data-oiexcl>${esc(X(`% excludes ${srcs(M.oiFlat)} (no history for these hours)`, `% ไม่รวม ${srcs(M.oiFlat)} (ไม่มีประวัติช่วงนี้)`))}</small><br>` : '') + (M.oiRec.length ? `<small class="mut" data-oirec>${esc(X(`${srcs(M.oiRec)} from recorded hourly history`, `${srcs(M.oiRec)} จากประวัติรายชั่วโมงที่เก็บไว้`))}</small><br>` : '') + `<small class="mut">${esc(X('All venues', 'ทุกกระดาน'))} · ${esc(hm(D.at))}</small>`)}
      ${k(X('Funding 24h avg (8h)', 'Funding เฉลี่ย 24 ชม. (ต่อ 8 ชม.)'), `<span class="num ${cls(M.wAvg ?? M.wf)}">${fp(M.wAvg ?? M.wf)}</span>`, `${esc(X('Last settled', 'รอบล่าสุด'))} <span class="num ${cls(M.wLast)}">${fp(M.wLast)}</span> · ${esc(X('Next', 'รอบถัดไป'))} <span class="num ${cls(M.wf)}">${fp(M.wf)}</span>${M.floorN ? ` <span class="tagest" title="${esc(X('Exchange default rate when the market is calm', 'อัตราพื้นฐานของกระดานตอนตลาดนิ่ง'))}">${esc(X('default', 'ค่าพื้นฐาน'))} ${M.floorN}/${M.vs.length}</span>` : ''}<br><small class="mut">${pct(M.apr, 1)} ${esc(X('a year', 'ต่อปี'))} · ${esc(X('OI-weighted', 'ถ่วงด้วย OI'))} · ${esc(hm(D.at))}</small>`)}
      ${k(X('Long / short accounts', 'Long / Short (จำนวนบัญชี)'), M.ls ? `<span class="num">${M.ls.toFixed(2)}</span>` : '–', M.ls ? `${(M.ls / (1 + M.ls) * 100).toFixed(0)}% ${X('of accounts long (share of accounts, not of money)', 'ของบัญชีถือ Long (สัดส่วนบัญชี ไม่ใช่สัดส่วนเงิน)')} · ${srcs(M.lsA)}${M.lsA.length > 1 ? ' ' + X('OI-weighted', 'ถ่วงด้วย OI') : ''}` : X('not available', 'ไม่มีข้อมูล'))}
      ${k(X('Perp vol / spot vol', 'วอลุ่ม Perp / วอลุ่ม Spot'), M.spot ? `<span class="num">${(M.volLike / M.spot).toFixed(1)}×</span>` : '–', M.spot ? `${big(M.volLike)} / ${big(M.spot)} · 24h · ${srcs(M.vsv)}` : X('no spot market on these venues', 'ไม่มีตลาด Spot ในกระดานเหล่านี้'))}
      ${k(X('Basis', 'Basis (Perp−Spot)'), M.basis != null ? `<span class="num ${cls(M.basis)}">${pct(M.basis, 3)}</span>` : '–', X('mark vs index', 'ราคา Mark เทียบ Index') + (M.basisV ? ' · ' + vn(M.basisV) : ''))}
      ${k(X('Liquidations', 'โดนล้างพอร์ต'), lq ? `<span class="num">${big(lq.long + lq.short)}</span>` : '–', lq ? `${X('long', 'Long')} ${big(lq.long)} · ${X('short', 'Short')} ${big(lq.short)} <br><small class="mut">OKX · ${X('last', 'ล่าสุด')} ${lq.n} ${X('fills since', 'รายการ ตั้งแต่')} ${hm(lq.since)}</small>` : X('no free REST feed for this pair', 'ไม่มีข้อมูลฟรีสำหรับคู่นี้'))}</div>
    <div class="two sec">
      <div><div class="chartbar"><b>${esc(X('Open interest', 'Open interest'))}</b><span class="sub" data-lvoispan>${esc(lvHrs(M.hrs))} · ${esc(oiSrc)}</span></div><div class="mchart" id="lvOi"></div></div>
      <div><div class="chartbar"><b>${esc(X('Funding history', 'ประวัติ Funding'))}</b></div><div id="lvF" class="fbars"></div></div></div>
    <section class="sec lvmap" data-lvmap aria-labelledby="lvMapH">
      <div class="chartbar"><h3 class="lvmap-h" id="lvMapH">${esc(X('Liquidation map', 'Liquidation map'))}</h3></div>
      <div class="lvmap-grid">
        <div class="lvmap-main">
          <div class="lvtabs" role="tablist" aria-label="${esc(X('Liquidation map source', 'แหล่งข้อมูล Liquidation map'))}">${LVTABS.map(([k, en, th]) => `<button type="button" role="tab" class="lvtab" id="lvTab-${k}" data-lvtab="${k}" aria-controls="lvPan-${k}" aria-selected="${lvTabSel() === k}" tabindex="${lvTabSel() === k ? 0 : -1}">${esc(X(en, th))}</button>`).join('')}</div>
          <div class="lvpan" role="tabpanel" id="lvPan-heat" aria-labelledby="lvTab-heat" tabindex="0" data-lvpan="heat" ${lvTabSel() === 'heat' ? '' : 'hidden'}>
            <div class="lhx" id="lvX"></div>
            <details class="lvhow"><summary>${esc(X('How it\'s calculated and limits', 'วิธีคำนวณและข้อจำกัด'))}</summary>
              <p class="expl">${esc(X(`The same estimate as the Estimated map, over time. Each hour's open-interest increase (Binance, Bybit, OKX, Hyperliquid, last ${lvHrs(M.hrs)}) is opened at that hour's price, split long / short by the venue's account ratio, across leverage tiers capped at each venue's max leverage. A decrease removes the same share from every open level. A level is drawn from the hour it formed until an hourly candle's high or low reaches it. Brighter = more USD would be liquidated at that price. The last column follows the live price.`,
                `ค่าประมาณแบบเดียวกับแผนที่ Estimated แต่แสดงตามเวลา OI ที่เพิ่มขึ้นแต่ละชั่วโมง (Binance, Bybit, OKX, Hyperliquid ย้อนหลัง ${lvHrs(M.hrs)}) ถือว่าเปิดที่ราคาชั่วโมงนั้น แบ่ง Long/Short ตามอัตราส่วนบัญชีของกระดาน และกระจายตามระดับเลเวอเรจที่จำกัดไม่เกินเลเวอเรจสูงสุดของแต่ละกระดาน ถ้า OI ลด จะลดทุกระดับในสัดส่วนเท่ากัน แต่ละระดับแสดงตั้งแต่ชั่วโมงที่เกิดจนกว่าไส้เทียนรายชั่วโมงจะแตะ สีสว่าง = ยอดที่จะโดนล้างที่ราคานั้นมาก คอลัมน์ขวาสุดขยับตามราคาสด`))}</p>
              <p class="sub lvcap"><span class="tagest">${esc(X('Model estimate, not real positions. Numbers will not match other sites: each uses its own leverage assumptions and venues.', 'ค่าประมาณจากแบบจำลอง ไม่ใช่พอร์ตจริง ตัวเลขจะไม่ตรงกับเว็บอื่น เพราะแต่ละเว็บสมมติเลเวอเรจและใช้กระดานต่างกัน'))}</span></p>
            </details>
          </div>
          <div class="lvpan" role="tabpanel" id="lvPan-est" aria-labelledby="lvTab-est" tabindex="0" data-lvpan="est" ${lvTabSel() === 'est' ? '' : 'hidden'}>
            
            <div class="lhm" id="lvH"></div>
            
            <details class="lvhow"><summary>${esc(X('How it\'s calculated and limits', 'วิธีคำนวณและข้อจำกัด'))}</summary>
              <p class="expl">${esc(X(`Estimated from hourly open-interest changes over the last ${lvHrs(M.hrs)}: an increase is opened at that hour's price, a decrease removes the same share from every open cluster and from the open interest that was already open before the window. `+'New positions are split by the long/short share of accounts (not of money), with an assumed leverage mix (3–100×), capped at each venue\'s max leverage and weighted by its share of open interest. Maintenance margin comes from each venue\'s public tiers where available (Hyperliquid: half the initial margin at max leverage); Binance has no keyless leverage data, so 100× and 0.5% are assumed there. Clusters already crossed by price are removed. Not actual liquidation orders. ' + lvCoinNote(M, 'en'), `ประมาณจาก OI ที่เปลี่ยนรายชั่วโมงใน ${lvHrs(M.hrs)} ล่าสุด OI เพิ่ม = เปิดที่ราคาชั่วโมงนั้น OI ลด = ตัดออกจากทุกกลุ่มในสัดส่วนเท่ากัน รวมถึง OI ที่เปิดค้างไว้ก่อนช่วงนี้ด้วย `+'แบ่งฝั่งตามสัดส่วนบัญชี Long/Short (ไม่ใช่สัดส่วนเงิน) และสัดส่วนเลเวอเรจที่สมมติ (3–100 เท่า) จำกัดไม่เกินเลเวอเรจสูงสุดของแต่ละกระดานและถ่วงด้วยสัดส่วน OI ค่า Maintenance margin ใช้ข้อมูลสาธารณะของแต่ละกระดานถ้ามี (Hyperliquid: ครึ่งหนึ่งของ initial margin ที่เลเวอเรจสูงสุด) Binance ไม่มีข้อมูลเลเวอเรจแบบไม่ใช้คีย์ จึงสมมติ 100 เท่าและ 0.5% จุดที่ราคาวิ่งผ่านไปแล้วจะถูกตัดออก ไม่ใช่คำสั่งล้างพอร์ตจริง ' + lvCoinNote(M, 'th')))}</p>
              <p class="sub lvcap"><span class="tagest">${esc(X('Model estimate · assumed leverage mix capped at max leverage', 'ค่าประมาณจากแบบจำลอง · สมมติสัดส่วนเลเวอเรจ จำกัดไม่เกินเลเวอเรจสูงสุดจริง'))}</span> ${M.vs.map((v) => `${esc(vn(v))} ${v.maxLev ? esc(X('max', 'สูงสุด')) + ' ' + v.maxLev + '×' : esc(X('max 100× assumed', 'สมมติสูงสุด 100×'))} · MM ${v.mm ? (v.mm * 100).toFixed(2) + '%' : '0.5% ' + esc(X('assumed', 'สมมติ'))}`).join(' | ')}</p>
            </details>
          </div>
          <div class="lvpan" role="tabpanel" id="lvPan-real" aria-labelledby="lvTab-real" tabindex="0" data-lvpan="real" ${lvTabSel() === 'real' ? '' : 'hidden'}>
            
            <div class="lvreal" id="lvR"></div>
          </div>
        </div>
        <aside class="lvmap-side" aria-label="${esc(X('Open interest and funding', 'OI และ Funding'))}">
          <div class="chartbar"><b>${esc(X('Open interest by venue', 'OI แยกตามกระดาน'))}</b></div><div class="venues">${M.vs.slice().sort((a, b) => b.oiUsd - a.oiUsd).map((v) => `<div class="bar-r"><span>${esc(vn(v))} <small class="mut">${esc(v.pair)}</small></span><div class="bt"><i style="width:${(v.oiUsd / M.oiTot * 100).toFixed(1)}%"></i></div><b class="num">${big(v.oiUsd)}</b></div>`).join('')}</div>
          <div class="ftab"><div class="fh"><span>${esc(X('Funding (8h-eq.)', 'Funding (เทียบ 8 ชม.)'))}</span><span>${esc(X('Next', 'ถัดไป'))}</span><span>${esc(X('Last', 'ล่าสุด'))}</span><span>24h</span></div>${M.vs.map((v) => `<div><span>${esc(vn(v))} <small class="mut">${v.ih}${esc(X('h', ' ชม.'))}</small></span><span class="num ${cls(v.f8)}">${fp(v.f8)}${v.floor ? '<sup class="mut" title="default">●</sup>' : ''}</span><span class="num ${cls(v.last && v.last.r)}">${fp(v.last && v.last.r)}</span><span class="num ${cls(v.avg24)}">${fp(v.avg24)}</span></div>`).join('')}</div>
          <div class="lvinterp" id="lvHRead" hidden><div class="eyebrow">${esc(X('Estimated map reading', 'อ่านแผนที่ประมาณการ'))}</div><p></p></div>
          
          ${D.errs.length ? `<p class="sub mt">${esc(X('Unavailable: ', 'ดึงไม่ได้: '))}${esc(D.errs.map((e) => e.split(':')[0]).join(', '))}</p>` : ''}${D.na && D.na.length ? `<p class="sub">${esc(X('No perp market for this token on: ', 'ไม่มีตลาด Perp ของเหรียญนี้บน: '))}${esc(D.na.map((v) => EXNAME[v]).join(', '))}</p>` : ''}
        </aside>
      </div>
    </section>
    </div>`;
  const oiP = M.agg.length > 2 ? M.agg.map((x) => ({ t: x.t / 1000, v: x.usd })) : null;
  if (oiP) mchart($('#lvOi'), oiP, { h: 190, id: 'oi' }); else $('#lvOi').innerHTML = `<p class="mut">${esc(X('No OI history from this venue.', 'กระดานนี้ไม่มีประวัติ OI'))}</p>`;
  const fv = M.fhAgg.length ? { fh: M.fhAgg } : null; if (fv) { const a = fv.fh.slice(innerWidth < 600 ? -36 : -60), mx = Math.max(...a.map((x) => Math.abs(x.r)), 1e-9);
    $('#lvF').innerHTML = `<div class="fb">${a.map((x) => `<i class="${x.r >= 0 ? 'p' : 'n'}" style="--h:${(Math.abs(x.r) / mx * 50).toFixed(1)}%" title="${new Date(x.t).toLocaleString(loc(), { month: 'short', day: 'numeric', hour: 'numeric' })}: ${fp(x.r)}${Object.entries(x.per).map(([e, r]) => `&#10;${EXNAME[e]} ${fp(r)}`).join('')}"></i>`).join('')}</div><div class="fb-ax"><span>${new Date(a[0].t).toLocaleDateString(loc(), { month: 'short', day: 'numeric' })}</span><span>±${(mx * 100).toFixed(4)}%</span><span>${new Date(a[a.length - 1].t).toLocaleDateString(loc(), { month: 'short', day: 'numeric' })}</span></div>`; }
  if (H) liqHeat($('#lvH'), H, M.agg); else $('#lvH').innerHTML = `<p class="sub">${esc(X('Estimated map: unavailable for this token right now.', 'แผนที่ประมาณการ: ตอนนี้ยังไม่พร้อมใช้งานสำหรับเหรียญนี้'))}</p>`;
  lvTabsWire(b);
  levReal(t, M);
  S.lvM = M; S.live = { onTick: (price) => lvTick(t, price) }; // v65: both maps follow the live price
  loadJS('liqheat').then(() => { if (S.lvM === M && S.sel === t.symbol) lxStart(t, M); }).catch(() => { const x = $('#lvX'); if (x) x.innerHTML = `<p class="err">${esc(X('Heatmap could not load.', 'โหลด Heatmap ไม่ได้'))}</p>`; }); // v96
  countUps(b);
}

/* v65 Hyperliquid On-chain map: data/hlliq.json (scripts/build_hl_liq.py, hourly) holds every open position of the largest
   5,000 Hyperliquid accounts, binned at its real liquidationPx. Bins are stored as % from the snapshot mark and drawn at real prices.
   Live: the high / low since the snapshot (Hyperliquid 5m candles, then every live tick) marks the levels price has already reached
   as "reached" (faded, likely liquidated or closed), and the map is redrawn as price moves. Coverage = tracked notional / both sides of OI.
   Fallback when the file or the coin is missing: the Smart Money panel ladder (v55). Never added to the Estimated map. */
const HLQ = { d: null, lt: null, at: 0, req: null, ext: {} };
function hlqLoad() {
  if (HLQ.req && Date.now() - HLQ.at < 6e5) return HLQ.req; HLQ.at = Date.now(); const q = '?t=' + Math.floor(Date.now() / 6e5);
  HLQ.ltReq = getJSON('data/ltliq.json' + q).then((d) => (HLQ.lt = d)).catch(() => (HLQ.lt = null)); // v101 Lighter, same shape (scripts/build_lt_liq.py)
  return (HLQ.req = getJSON('data/hlliq.json' + q).then((d) => (HLQ.d = d)).catch(() => (HLQ.d = null)));
}
/* v101: Lighter's real positions added onto the Hyperliquid map. Each Lighter bin moves to the Hyperliquid bin that holds its middle price
   (the two snapshots use their own marks); totals, coverage and account counts become the sum. Only when the Lighter snapshot is under 3 h old. */
const ltCoin = (t) => { const v = extraVenues(t).find((x) => x[0] === 'lighter'); return v ? v[1] : null; };
function hlqMerge(x, d, lx, ld) {
  if (!lx || !ld || ld.step !== d.step || Date.now() - Date.parse(ld.updated) > 3 * 36e5 || !(lx.mark > 0) || Math.abs(lx.mark / x.mark - 1) > 0.15) return x;
  const st = d.step, add = (a, b) => { const m = new Map(a || []); (b || []).forEach(([i, v]) => { const j = Math.floor(Math.round(((lx.mark * (1 + (i + 0.5) * st / 100)) / x.mark - 1) * 100 * 1e9) / 1e9 / st); m.set(j, (m.get(j) || 0) + v); }); return [...m.entries()].sort((p, q) => p[0] - q[0]); };
  const oi = (x.oi || 0) + (lx.oi || 0), tot = x.long + x.short + lx.long + lx.short;
  return { ...x, L: add(x.L, lx.L), S: add(x.S, lx.S), long: x.long + lx.long, short: x.short + lx.short, n: x.n + lx.n, cov: oi > 0 ? Math.min(100, 100 * tot / (2 * oi)) : x.cov,
    noLiq: { n: x.noLiq.n + lx.noLiq.n, long: x.noLiq.long + lx.noLiq.long, short: x.noLiq.short + lx.noLiq.short }, outside: { long: x.outside.long + lx.outside.long, short: x.outside.short + lx.outside.short },
    hl: x, lt: lx, ltAt: ld.updated, ltRead: (ld.accounts || {}).read || 0 };
}
const hlqCoin = (t) => { const v = perpVenues(t).find((x) => x[0] === 'hyperliquid'); return v ? v[1] : null; };
async function hlqExt(coin, d) { // high / low since the snapshot, from Hyperliquid 5m candles; kept per snapshot and widened by live ticks
  const k = coin + '@' + d.updated; if (HLQ.ext[k]) return HLQ.ext[k];
  const t0 = Date.parse(d.updated), e = { lo: Infinity, hi: -Infinity, ok: false, hist: [] }, now = Date.now();
  const cs = (iv, from) => getJSON('https://api.hyperliquid.xyz/info', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'candleSnapshot', req: { coin, interval: iv, startTime: from, endTime: now } }) });
  const [m5, h1] = await Promise.allSettled([cs('5m', t0), cs('1h', now - 72 * 36e5)]); // high / low since the snapshot; the last 72 h of price for the left column
  if (m5.status === 'fulfilled') { (m5.value || []).forEach((x) => { if (+x.t + 3e5 > t0) { e.lo = Math.min(e.lo, +x.l); e.hi = Math.max(e.hi, +x.h); } }); e.ok = true; }
  if (h1.status === 'fulfilled') e.hist = (h1.value || []).map((x) => ({ px: +x.c })).filter((x) => x.px > 0);
  return (HLQ.ext[k] = e);
}
/* v93 live layer: the snapshot's hot accounts (largest per coin) re-read from Hyperliquid every 30 s while the map is open. Their snapshot
   part leaves its bins (the bin the builder put it in), and what they hold now goes in at the snapshot mark's bins. A level an account
   holds right now has not been reached (or it would be gone), so live levels are never faded. Accounts that failed keep their snapshot. */
function hlqLiveBins(x, d, L) {
  const st = d.step, rg = d.range, m = x.mark, rest = [new Map(x.L || []), new Map(x.S || [])], now = [new Map(), new Map()];
  for (const [ai, s, usd, i] of x.hot || []) if (L.acc.has(ai) && i != null) rest[s].set(i, (rest[s].get(i) || 0) - usd);
  L.acc.forEach((ps) => ps.forEach(([s, usd, liq]) => { if (!(liq > 0) || !(usd > 0)) return; const dd = Math.round((liq / m - 1) * 100 * 1e9) / 1e9; if (dd < -rg || dd >= rg) return; const i = Math.floor(dd / st); now[s].set(i, (now[s].get(i) || 0) + usd); }));
  return { rest, now };
}
async function hlqLive() {
  const C = HLQ.cur; if (!C || !C.x.hot || !C.d.addrs || C.lbusy) return; C.lbusy = true;
  const ais = [...new Set(C.x.hot.map((h) => h[0]))], acc = new Map();
  const one = async (ai) => { try { const st = await getJSON('https://api.hyperliquid.xyz/info', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'clearinghouseState', user: C.d.addrs[ai] }) });
    if (!st || !Array.isArray(st.assetPositions)) return; const ps = [];
    st.assetPositions.forEach((a) => { const q = a.position || {}, z = +q.szi; if (q.coin !== C.coin || !z) return; ps.push([z < 0 ? 1 : 0, Math.abs(+q.positionValue) || 0, q.liquidationPx == null ? null : +q.liquidationPx]); });
    acc.set(ai, ps); } catch (e) { /* keeps its snapshot */ } };
  try { for (let i = 0; i < ais.length; i += 5) await Promise.all(ais.slice(i, i + 5).map(one)); } finally { C.lbusy = false; }
  if (HLQ.cur !== C || !acc.size) return;
  C.live = { acc, at: Date.now(), n: ais.length, ok: acc.size }; hlqDraw(C.lastP || C.x.mark);
}
setInterval(() => { const C = HLQ.cur; if (C && !C.lbusy && S.tab === 'lev' && S.sel === C.sym && $('#lvR') && !document.hidden && lvTabSel() === 'real') hlqLive(); }, 30e3);
function hlqModel(x, d, p, ext, L) { // -> bands at real prices, live / reached, plus the totals the panel shows
  const m = x.mark, st = d.step, lo_ = Math.min(p, ext.lo), hi_ = Math.max(p, ext.hi);
  const mk = (i, v, s) => { const lo = m * (1 + i * st / 100), hi = m * (1 + (i + 1) * st / 100), mid = (lo + hi) / 2; return { lo, hi, v, s, hit: s ? hi_ >= mid : lo_ <= mid }; };
  let bands;
  if (!L) bands = [...(x.L || []).map(([i, v]) => mk(i, v, 0)), ...(x.S || []).map(([i, v]) => mk(i, v, 1))];
  else { const B = hlqLiveBins(x, d, L); bands = [];
    [0, 1].forEach((s) => new Set([...B.rest[s].keys(), ...B.now[s].keys()]).forEach((i) => { const r = Math.max(0, B.rest[s].get(i) || 0), n = B.now[s].get(i) || 0, b = mk(i, r, s);
      if (n >= 1) bands.push({ ...b, v: n + (b.hit ? 0 : r), hit: false, fresh: true }); else if (r >= 1) bands.push(b); })); }
  const live = bands.filter((b) => !b.hit);
  const near = (s, r) => live.filter((b) => b.s === s && Math.abs((b.lo + b.hi) / 2 / p - 1) * 100 <= r).reduce((a, b) => a + b.v, 0);
  const top = (s) => live.filter((b) => b.s === s && (s ? b.lo > p : b.hi < p)).sort((a, b) => b.v - a.v)[0] || null;
  return { p, bands, max: Math.max(1, ...live.map((b) => b.v)), hitL: bands.filter((b) => b.hit && !b.s).reduce((a, b) => a + b.v, 0), hitS: bands.filter((b) => b.hit && b.s).reduce((a, b) => a + b.v, 0),
    n5L: near(0, 5), n5S: near(1, 5), n10L: near(0, 10), n10S: near(1, 10), topL: top(0), topS: top(1) };
}
async function levReal(t, M) {
  const el = $('#lvR'); if (!el) return;
  const coin = hlqCoin(t), d = coin ? await hlqLoad() : null, x0 = d && d.coins && d.coins[coin];
  await (HLQ.ltReq || null); const lc = ltCoin(t), x = x0 ? hlqMerge(x0, d, lc && HLQ.lt && HLQ.lt.coins ? HLQ.lt.coins[lc] : null, HLQ.lt) : x0;
  if (!$('#lvR') || S.sel !== t.symbol) return;
  if (!x) return levRealPanel(t);
  const ext = await hlqExt(coin, d); if (!$('#lvR') || S.sel !== t.symbol) return;
  HLQ.cur = { sym: t.symbol, coin, d, x, ext, hist: ext.hist.length > 2 ? ext.hist : M ? M.agg : [], h72: ext.hist.length > 2 };
  hlqDraw(t.price || x.mark); if (lvTabSel() === 'real') hlqLive();
}
function hlqDraw(p) {
  const C = HLQ.cur, el = $('#lvR'); if (!C || !el || S.sel !== C.sym) return;
  const { d, x, ext } = C, H = hlqModel(x, d, p, ext, C.live), mx = H.max, A = d.accounts || {}; C.lastP = p;
  const act = H.bands.filter((b) => !b.hit && b.v > mx * 0.03), ph = (C.hist || []).map((h) => h.px).filter(Boolean);
  const tops = [H.topL, H.topS].filter(Boolean); // v93: each side's largest live cluster always inside the chart
  let lo = Math.min(p * 0.9, ...ph, ...act.map((b) => b.lo), ...tops.map((b) => b.lo)), hi = Math.max(p * 1.1, ...ph, ...act.map((b) => b.hi), ...tops.map((b) => b.hi)); const pad = (hi - lo) * 0.03; lo -= pad; hi += pad;
  const y = (v) => ((hi - v) / (hi - lo) * 100), sd = (b) => (b.s ? X('shorts', 'Short') : X('longs', 'Long'));
  const bands = H.bands.filter((b) => b.hi > lo && b.lo < hi).map((b) => { const r = Math.min(1, b.v / mx), a = b.hit ? 0.16 : Math.max(0.06, Math.pow(r, 0.6));
    return `<i class="${b.s ? 's' : 'l'}${b.hit ? ' x' : ''}" style="top:${y(b.hi).toFixed(2)}%;height:${Math.max(0.35, y(b.lo) - y(b.hi)).toFixed(2)}%;--a:${a.toFixed(3)};--w:${(30 + 70 * r).toFixed(1)}%" title="${px(b.lo)}–${px(b.hi)}: ${big(b.v)} ${sd(b)}${b.hit ? ' · ' + X('price already reached this level', 'ราคาเคยแตะระดับนี้แล้ว') : ''}"></i>`; }).join('');
  const line = ph.length > 2 ? `<svg class="lp" viewBox="0 0 100 100" preserveAspectRatio="none"><polyline vector-effect="non-scaling-stroke" points="${ph.map((v, i) => `${(i / (ph.length - 1) * 100).toFixed(2)},${y(v).toFixed(2)}`).join(' ')}"/></svg>` : '';
  const ticks = Array.from({ length: 5 }, (_, i) => lo + (hi - lo) * (i + 0.5) / 5).map((v) => `<span style="top:${y(v).toFixed(2)}%">${px(v)}</span>`).join('');
  const NB = lvNear(H.bands.filter((b) => !b.hit).map((b) => ({ m: (b.lo + b.hi) / 2, v: b.v, s: b.s })), p, mx);
  const call = lvCallHTML(NB, true).replace('class="lhm-call', 'data-hlqcall class="lhm-call');
  const cov = x.cov, low = cov != null && cov < 25, at = jst(new Date(d.updated)), age = Date.now() - Date.parse(d.updated), old = age > 3 * 36e5;
  const chip = (l, v, c = '') => `<div class="hlq-k ${c}"><span>${esc(l)}</span><b class="num">${v}</b></div>`;
  const row = (l, v, dd, c) => `<div class="${c}"><dt>${esc(l)}</dt><dd><span class="num">${px(v)}</span> <span class="num mut">${pct(dd, 1)}</span></dd></div>`, mid = (b) => (b.lo + b.hi) / 2;
  el.innerHTML = `<div class="hlq-ks" data-hlqks>
      ${chip(X('Accounts read', 'บัญชีที่อ่าน'), `${((A.read || 0) + (x.ltRead || 0)).toLocaleString(loc())}`, '')}
      ${chip(x.lt ? X('OI covered (HL + Lighter)', 'ครอบคลุม OI (HL + Lighter)') : X('Hyperliquid OI covered', 'ครอบคลุม OI ของ Hyperliquid'), cov == null ? '–' : `${cov.toFixed(0)}%`, low ? 'low' : '')}
      ${chip(X('Long liq within 5%', 'Long liq ในระยะ 5%'), big(H.n5L), 'l')}
      ${chip(X('Short liq within 5%', 'Short liq ในระยะ 5%'), big(H.n5S), 's')}
    </div>
    ${C.live ? `<p class="hlq-live" data-hlqlive><i class="dot"></i>${esc(X(`Live: the ${C.live.n} largest accounts on this coin (${x.hotShare}% of the tracked amount) re-read ${lvSec(Date.now() - C.live.at)} ago${C.live.ok < C.live.n ? ` (${C.live.n - C.live.ok} did not answer, kept from the snapshot)` : ''} · the rest from the snapshot`, `สด: บัญชีใหญ่สุด ${C.live.n} บัญชีของเหรียญนี้ (${x.hotShare}% ของยอดที่ติดตาม) อ่านใหม่เมื่อ ${lvSec(Date.now() - C.live.at)}ก่อน${C.live.ok < C.live.n ? ` (${C.live.n - C.live.ok} บัญชีไม่ตอบ ใช้ค่าจากรอบเก็บข้อมูล)` : ''} · ที่เหลือจากรอบเก็บข้อมูล`))}</p>` : ''}${call}<div class="lhm-box hlq-box"><div class="lhm-ax">${ticks}</div><div class="lhm-pc">${line}<div class="lhm-now" style="top:${y(p).toFixed(2)}%"></div></div><div class="lhm-heat">${bands || `<p class="lhm-empty">${esc(X('No real liquidation levels within ±30% right now', 'ตอนนี้ไม่มีจุด liq จริงในช่วง ±30%'))}</p>`}<div class="lhm-now live" data-hlqnow style="top:${y(p).toFixed(2)}%"><span class="num">${px(p)}</span></div></div></div><p class="lvcum" data-lvcum="real"></p>
    <div class="legend"><span><i class="lg-s"></i>${esc(X('Short liquidations above', 'Short โดนล้างด้านบน'))}</span><span><i class="lg-l"></i>${esc(X('Long liquidations below', 'Long โดนล้างด้านล่าง'))}</span><span><i class="lg-x"></i>${esc(X('Faded = price already reached it since the snapshot', 'จาง = ราคาเคยแตะแล้วหลังรอบเก็บข้อมูล'))}</span><span class="${old ? 'warn' : 'mut'}" data-hlqage${old ? ' data-hlqold' : ''}>${esc(X(`Dashed line = live price · snapshot ${lvAgo(age)} ago`, `เส้นประ = ราคาสด · ข้อมูลเมื่อ ${lvAgo(age)}ก่อน`))}${old ? esc(X(' · older than 3 h: clusters may have moved', ' · เก่ากว่า 3 ชม. กองอาจเปลี่ยนไปแล้ว')) : ''}</span></div>
    ${x.lt ? `<p class="sub" data-hlqlt>${esc(X(`Hyperliquid ${big(x.hl.long)} long / ${big(x.hl.short)} short · Lighter ${big(x.lt.long)} long / ${big(x.lt.short)} short (${x.ltRead.toLocaleString('en')} largest accounts seen trading, snapshot ${jst(new Date(x.ltAt))}, ${x.lt.cov != null ? x.lt.cov.toFixed(0) + '% of Lighter OI' : 'coverage unknown'}). The live re-read covers Hyperliquid accounts only.`, `Hyperliquid Long ${big(x.hl.long)} / Short ${big(x.hl.short)} · Lighter Long ${big(x.lt.long)} / Short ${big(x.lt.short)} (${x.ltRead.toLocaleString('en')} บัญชีใหญ่สุดที่เห็นจากการเทรด รอบ ${jst(new Date(x.ltAt))} ${x.lt.cov != null ? 'ครอบคลุม ' + x.lt.cov.toFixed(0) + '% ของ OI บน Lighter' : 'ไม่ทราบความครอบคลุม'}) ส่วนที่อ่านใหม่แบบสดมีเฉพาะบัญชี Hyperliquid`))}</p>` : ''}
    <dl class="lvkeys" data-hlqkeys>${H.topS ? row(X('Largest real short cluster', 'ก้อน Short จริงใหญ่สุด'), mid(H.topS), (mid(H.topS) / p - 1) * 100, 's') : ''}${H.topL ? row(X('Largest real long cluster', 'ก้อน Long จริงใหญ่สุด'), mid(H.topL), (mid(H.topL) / p - 1) * 100, 'l') : ''}</dl>`;
  lvCumWire(el, 'real', { lo, hi, p, cl: H.bands.filter((b) => !b.hit), topS: H.topS, topL: H.topL });
  const src = $('#lvSrcR'); if (src) src.textContent = X(`Hyperliquid: largest ${(A.asked || 0).toLocaleString('en')} accounts, snapshot ${at}${x.lt ? ` · Lighter: ${x.ltRead.toLocaleString('en')} accounts` : ''}`, `Hyperliquid ${(A.asked || 0).toLocaleString('en')} บัญชีใหญ่สุด รอบ ${at}${x.lt ? ` · Lighter ${x.ltRead.toLocaleString('en')} บัญชี` : ''}`);
}
/* v65 live price on both maps: each tick widens the reached range, redraws at most every 2 s, and moves the price line in between */
function lvTick(t, price) {
  if (!(price > 0) || S.tab !== 'lev' || S.sel !== t.symbol) return;
  const C = HLQ.cur; if (C && C.sym === t.symbol) { C.ext.lo = Math.min(C.ext.lo, price); C.ext.hi = Math.max(C.ext.hi, price); }
  const now = Date.now(); if (now - (lvTick.at || 0) < 2000) return; lvTick.at = now;
  const M = S.lvM; if (M && M.reheat && $('#lvH')) { const H = M.reheat(); if (H) { M.heat = H; liqHeat($('#lvH'), H, M.agg); } }
  if (C && C.sym === t.symbol) hlqDraw(price);
  if (typeof lxTick === 'function') lxTick(price); // v96 heatmap: the current hour's candle and the levels it reaches
}
/* v55 fallback: the Smart Money panel ladder (real liquidationPx of the tracked panel) when data/hlliq.json has no row for the coin */
async function levRealPanel(t) {

  const el = $('#lvR'); if (!el || typeof SM === 'undefined' || typeof smLoadSnap !== 'function') return;
  if (!SM.d && !SM.err) await smLoadSnap();
  const r = $('#lvR'); if (!r || S.sel !== t.symbol) return;
  const P = SM.d && SM.d.cohorts && SM.d.cohorts.panel, x = P && P.coins[t.symbol];
  if (!x || !x.liq) { const src = $('#lvSrcR'); if (src) src.textContent = X('unavailable for this token', 'ไม่พร้อมใช้งานสำหรับเหรียญนี้'); r.innerHTML = `<p class="sub">${esc(X('Real layer (Hyperliquid tracked wallets): not available for this token.', 'ข้อมูลจริง (กระเป๋าที่ติดตามบน Hyperliquid): ไม่มีสำหรับเหรียญนี้'))}</p>`; return; }
  const at = jst(new Date(SM.d.snapshotAt || SM.d.updated)), src = $('#lvSrcR'); if (src) src.textContent = X(`Smart Money fixed panel snapshot ${at}`, `ชุดข้อมูล fixed panel ของ Smart Money รอบ ${at}`);
  r.innerHTML = `<div class="chartbar"><span class="smreal" data-lvreal>${esc(smRealLbl(x))}</span></div>${smLadder(x.liq)}
    <p class="sub lvcap">${esc(X(`Every position of the Smart Money fixed panel on Hyperliquid at its real liquidation price, snapshot ${jst(new Date(SM.d.snapshotAt || SM.d.updated))}. A sample of one venue, kept in its own tab and never added to the estimate.`, `ทุกโพซิชันของ fixed panel Smart Money บน Hyperliquid ที่ราคา liq จริง รอบ ${jst(new Date(SM.d.snapshotAt || SM.d.updated))} เป็นตัวอย่างจากกระดานเดียว แยกแท็บจากค่าประมาณ ไม่เอามารวมกัน`))}</p>`;
}
/* v93: the nearest big cluster on each side. cl = [{ m: mid price, v: usd, s: 1 short above / 0 long below }], big = at least 45% of the
   largest. Both sides are named when the far one is no more than 1.5x as far as the near one; ties no longer depend on sort order. */
function lvNear(cl, p, mx) {
  const pick = (s) => cl.filter((c) => c.s === s && (s ? c.m > p : c.m < p) && c.v >= mx * 0.45).sort((a, b) => Math.abs(a.m - p) - Math.abs(b.m - p) || b.v - a.v)[0] || null;
  const up = pick(1), dn = pick(0), du = up ? (up.m / p - 1) * 100 : null, dd = dn ? (dn.m / p - 1) * 100 : null;
  const both = up && dn && Math.max(du, -dd) <= 1.5 * Math.min(du, -dd);
  return { up, dn, du, dd, both, first: both ? null : !dn || (up && du <= -dd) ? 'up' : 'dn' };
}
function lvCallHTML(N, real) {
  const one = (c, d) => `<b class="num">${px(c.m)}</b> <span class="num">${pct(d, 1)}</span> · ${big(c.v)} ${c.s ? 'Short' : 'Long'}`;
  const lbl = real ? X('Nearest big real cluster', 'กลุ่มจริงก้อนใหญ่ที่ใกล้ที่สุด') : X('Nearest big cluster', 'กลุ่มใหญ่ที่ใกล้ที่สุด');
  if (N.both) return `<div class="lhm-call both" data-lvcall="both">${esc(lbl)}: ${one(N.up, N.du)} <span class="mut">·</span> ${one(N.dn, N.dd)}</div>`;
  const c = N.first === 'up' ? N.up : N.dn; if (!c) return '';
  return `<div class="lhm-call ${c.s ? 's' : 'l'}" data-lvcall="${N.first}">${esc(lbl)}: ${one(c, N.first === 'up' ? N.du : N.dd)} ${esc(X('away', 'จากราคาตอนนี้'))}</div>`;
}
function lvReadText(N) {
  const u = N.up && Math.abs(N.du).toFixed(1), d = N.dn && Math.abs(N.dd).toFixed(1);
  if (N.both) return X(`Shorts are stacked about ${u}% above and longs about ${d}% below. Whichever side price reaches first could be forced out and speed the move that way.`, `Short กองอยู่สูงกว่าราคาราว ${u}% และ Long กองอยู่ต่ำกว่าราว ${d}% ราคาวิ่งไปชนฝั่งไหนก่อน ฝั่งนั้นอาจโดนบังคับปิดและเร่งให้ราคาวิ่งไปทางนั้นเร็วขึ้น`);
  if (N.first === 'up') return X(`Shorts are stacked about ${u}% above. A push there could force buybacks and speed the move up.`, `Short กองอยู่สูงกว่าราคาราว ${u}% ถ้าราคาไปถึง อาจบีบให้ Short ซื้อคืนและเร่งให้ราคาวิ่งเร็วขึ้น`);
  if (N.first === 'dn') return X(`Longs are stacked about ${d}% below. A drop there could trigger forced selling and a fast flush.`, `Long กองอยู่ต่ำกว่าราคาราว ${d}% ถ้าราคาหลุดลงไป อาจเกิดแรงขายบังคับและร่วงเร็ว`);
  return '';
}
/* v95 L1: if price reaches q, how much is liquidated on the way. cl = [{ lo, hi, v, s: 1 short / 0 long }] not yet reached; shorts above
   the price and longs below it count, a band crossed in part counts in proportion. */
function lvCumAt(cl, p, q) {
  const a = Math.min(p, q), b = Math.max(p, q), up = q > p;
  return cl.reduce((t, c) => { if (!c.v || (up ? !c.s : c.s)) return t; const o = Math.min(b, c.hi) - Math.max(a, c.lo); return o > 0 ? t + c.v * Math.min(1, o / Math.max(1e-12, c.hi - c.lo)) : t; }, 0);
}
function lvCumLine(cl, p, q) {
  const v = lvCumAt(cl, p, q), d = pct((q / p - 1) * 100, 1);
  return q > p ? X(`Up to ${px(q)} (${d}): shorts liquidated ≈ ${big(v)}`, `ขึ้นถึง ${px(q)} (${d}): Short โดนล้างรวม ≈ ${big(v)}`)
    : X(`Down to ${px(q)} (${d}): longs liquidated ≈ ${big(v)}`, `ลงถึง ${px(q)} (${d}): Long โดนล้างรวม ≈ ${big(v)}`);
}
const LVQ = {}, LVQS = {}; // the price a reader pointed at, per map, kept across the 2 s redraws; LVQS: each map's latest readout
/* a mouse that leaves the map restores the default. Watched on the document, because a redraw replaces the map under a still pointer
   and the new one never gets the pointer's leave event */
document.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse') return; const inMap = e.target && e.target.closest && e.target.closest('.lhm-box');
  Object.keys(LVQ).forEach((k) => { if (LVQ[k].q != null && (!inMap || !inMap.parentElement.querySelector(`[data-lvcum="${k}"]`))) { LVQ[k] = {}; if (LVQS[k]) LVQS[k](null); } }); }, { passive: true });
function lvCumWire(root, key, o) {
  const box = root.querySelector('.lhm-box'), out = root.querySelector('[data-lvcum]'); if (!box || !out) return;
  const mid = (b) => (b.lo + b.hi) / 2, dflt = [o.topS && mid(o.topS) > o.p ? mid(o.topS) : null, o.topL && mid(o.topL) < o.p ? mid(o.topL) : null].filter(Boolean);
  const g = document.createElement('div'); g.className = 'lvcum-g'; g.hidden = true; box.appendChild(g);
  const show = (q) => {
    if (q == null || LVQ[key].sym !== S.sel) { g.hidden = true; out.dataset.lvq = ''; out.textContent = dflt.length ? dflt.map((m) => lvCumLine(o.cl, o.p, m)).join(' · ') + X(' (to the largest cluster; point at the map for any price)', ' (ถึงก้อนใหญ่สุด · แตะหรือชี้บนแผนที่เพื่อดูราคาอื่น)') : ''; return; }
    g.hidden = false; g.style.top = ((o.hi - q) / (o.hi - o.lo) * 100).toFixed(2) + '%'; out.dataset.lvq = q; out.textContent = lvCumLine(o.cl, o.p, q);
  };
  const at = (e) => { const r = box.getBoundingClientRect(), f = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)); LVQ[key] = { q: o.hi - f * (o.hi - o.lo), sym: S.sel }; show(LVQ[key].q); };
  LVQ[key] = LVQ[key] || {};
  box.addEventListener('pointermove', at); box.addEventListener('pointerdown', at);
  LVQS[key] = show; // a tap on a phone keeps its reading
  show(LVQ[key].q);
}
const lvSec = (ms) => { const s = Math.max(0, Math.round(ms / 1e3)); return s < 90 ? X(`${s} s`, `${s} วินาที`) : lvAgo(ms); };
const lvAgo = (ms) => { const m = Math.max(0, Math.round(ms / 6e4)); return m < 90 ? X(`${m} min`, `${m} นาที`) : X(`${(m / 60).toFixed(m < 600 ? 1 : 0)} h`, `${(m / 60).toFixed(m < 600 ? 1 : 0)} ชม.`); };
function liqHeat(el, H, hist) {
  const p = H.p, bins = H.bins, mx = H.max; const act = bins.filter((b) => b.long + b.short > mx * 0.03);
  const ph = (hist || []).map((x) => x.px).filter(Boolean);
  const tops = [H.topL, H.topS].filter(Boolean); // v93: each side's largest cluster always inside the chart
  let lo = Math.min(p * 0.9, ...ph, ...act.map((b) => b.lo), ...tops.map((b) => b.lo)), hi = Math.max(p * 1.1, ...ph, ...act.map((b) => b.hi), ...tops.map((b) => b.hi)); const pad = (hi - lo) * 0.03; lo -= pad; hi += pad;
  const y = (v) => ((hi - v) / (hi - lo) * 100);
  const bands = bins.filter((b) => b.hi > lo && b.lo < hi && b.long + b.short > 0).map((b) => { const isS = b.lo >= p, v = isS ? b.short : b.long, a = Math.pow(v / mx, 0.6);
    return `<i class="${isS ? 's' : 'l'}" style="top:${y(b.hi).toFixed(2)}%;height:${(y(b.lo) - y(b.hi)).toFixed(2)}%;--a:${Math.max(0.05, a).toFixed(3)};--w:${(30 + 70 * v / mx).toFixed(1)}%" title="${px(b.lo)}–${px(b.hi)}: ${big(v)}"></i>`; }).join('');
  let line = '';
  if (ph.length > 2) { const n = ph.length; line = `<svg class="lp" viewBox="0 0 100 100" preserveAspectRatio="none"><polyline vector-effect="non-scaling-stroke" points="${ph.map((v, i) => `${(i / (n - 1) * 100).toFixed(2)},${y(v).toFixed(2)}`).join(' ')}"/></svg>`; }
  const ticks = Array.from({ length: 5 }, (_, i) => lo + (hi - lo) * (i + 0.5) / 5).map((v) => `<span style="top:${y(v).toFixed(2)}%">${px(v)}</span>`).join('');
  const NB = lvNear(bins.flatMap((b) => [{ m: (b.lo + b.hi) / 2, v: b.short, s: 1 }, { m: (b.lo + b.hi) / 2, v: b.long, s: 0 }]), p, mx);
  const call = lvCallHTML(NB, false), read = lvReadText(NB);
  el.innerHTML = `${call}<div class="lhm-box"><div class="lhm-ax">${ticks}</div><div class="lhm-pc">${line}<div class="lhm-now" style="top:${y(p).toFixed(2)}%"></div></div><div class="lhm-heat">${H.empty ? `<p class="lhm-empty" data-lvempty>${esc(X('No estimated liquidation clusters right now', 'ตอนนี้ยังไม่มีกลุ่ม liquidation ที่ประมาณได้'))}</p>` : bands}<div class="lhm-now" style="top:${y(p).toFixed(2)}%"><span class="num">${px(p)}</span></div></div></div><p class="lvcum" data-lvcum="est"></p>
    <div class="legend"><span><i class="lg-s"></i>${esc(X('Short liquidations above (forced buys)', 'Short โดนล้างด้านบน (บังคับซื้อ)'))}</span><span><i class="lg-l"></i>${esc(X('Long liquidations below (forced sells)', 'Long โดนล้างด้านล่าง (บังคับขาย)'))}</span><span class="mut">${esc(X(`Brighter = larger · price over the last ${lvHrs(H.hrs)} on the left`, `สีเข้ม = ก้อนใหญ่ · ซ้ายคือราคา ${lvHrs(H.hrs)} ล่าสุด`))}</span></div>
    ${lvKeyLevels(H)}`;
  lvCumWire(el, 'est', { lo, hi, p, cl: bins.flatMap((b) => [{ lo: b.lo, hi: b.hi, v: b.short, s: 1 }, { lo: b.lo, hi: b.hi, v: b.long, s: 0 }]), topS: H.topS, topL: H.topL });
  const rd = $('#lvHRead'); if (rd) { rd.hidden = !read; rd.querySelector('p').textContent = read; } // market reading sits in the side column (v60)
}
// v60 key levels under the estimated chart: the same largest clusters heatmap() already finds (topL / topS), plus the price used.
function lvKeyLevels(H) {
  const mid = (b) => (b.lo + b.hi) / 2, row = (l, v, d, c = '') => `<div class="${c}"><dt>${esc(l)}</dt><dd><span class="num">${px(v)}</span>${d == null ? '' : ` <span class="num mut">${pct(d, 1)}</span>`}</dd></div>`;
  return `<dl class="lvkeys" data-lvkeys>${H.topS ? row(X('Largest estimated short cluster', 'ก้อน Short ใหญ่สุด (ประมาณ)'), mid(H.topS), (mid(H.topS) / H.p - 1) * 100, 's') : ''}${row(X('Price used', 'ราคาที่ใช้คำนวณ'), H.p, null)}${H.topL ? row(X('Largest estimated long cluster', 'ก้อน Long ใหญ่สุด (ประมาณ)'), mid(H.topL), (mid(H.topL) / H.p - 1) * 100, 'l') : ''}</dl>`;
}
