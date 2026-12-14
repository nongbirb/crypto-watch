// v99 order flow additions, in Chromium, every feed faked (WebSocket class replaced, REST routed). Every venue sits on a 100 mid.
//  - extra venues (Bitget, Gate, Lighter, Coinbase, Kraken): listed per coin, subscribed to the right feed;
//  - Coinbase's wire side is the maker's, flipped; fills of one taker order are added up; a Hyperliquid TWAP slice is labelled;
//  - Lighter: book kept from its socket, liquidations from liquidation_trades;
//  - feed health: Kraken's crossed book and Gate's price 10 % away are left out and named;
//  - premiums (USDT at its own price, Korea vs the official rate and net of USDT); a far stray order is not walked (10 % guard);
//  - hourly history charts; Polymarket odds on the coin and Fed odds on Big Picture; phone: no sideways scroll.
// Usage: node tests/flow-v99-ui.mjs [baseUrl]
import assert from 'node:assert/strict';
import { chromium } from '../node_modules/playwright-core/index.mjs';
const B = process.argv[2] || process.env.U || 'http://localhost:8787/';
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok', m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const J = (r, o, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(o) });
const H0 = Math.floor(Date.now() / 3600e3) * 3600e3; let UP429 = false;

async function open(w, lang) {
  const c = await b.newContext({ viewport: { width: w, height: 900 }, serviceWorkers: 'block', isMobile: w < 600, hasTouch: w < 600 });
  await c.addInitScript((l) => { localStorage.setItem('cw-lang', l); window.__ws = [];
    class FWS { constructor(url) { this.url = url; this.sent = []; this.readyState = 0; window.__ws.push(this); setTimeout(() => { this.readyState = 1; this.onopen && this.onopen(); }, 50); }
      send(d) { this.sent.push(String(d)); } close() { if (this.closed) return; this.closed = true; this.readyState = 3; this.onclose && this.onclose(); } }
    FWS.OPEN = 1; FWS.CONNECTING = 0; FWS.CLOSED = 3; window.WebSocket = FWS;
    window.__push = (part, o) => window.__ws.filter((s) => !s.closed && s.url.includes(part)).forEach((s) => s.onmessage && s.onmessage({ data: JSON.stringify(o) })); }, lang);
  // the four v94 venues, quiet
  await c.route('https://fapi.binance.com/fapi/v1/depth*', (r) => J(r, { bids: [['99.99', '10']], asks: [['100.01', '10']] }));
  await c.route('https://fapi.binance.com/fapi/v1/aggTrades*', (r) => J(r, []));
  await c.route('https://api.bybit.com/v5/market/orderbook*', (r) => J(r, { result: { b: [['99.99', '10']], a: [['100.01', '10']] } }));
  await c.route('https://api.bybit.com/v5/market/recent-trade*', (r) => J(r, { result: { list: [] } }));
  await c.route('https://www.okx.com/api/v5/public/instruments*', (r) => J(r, { data: [{ ctVal: '0.01' }] }));
  await c.route('https://www.okx.com/api/v5/market/books-full*', (r) => J(r, { data: [{ bids: [['99.99', '1000', '0', '1']], asks: [['100.01', '1000', '0', '1']] }] }));
  await c.route('https://www.okx.com/api/v5/public/liquidation-orders*', (r) => J(r, { data: [] }));
  await c.route('https://www.okx.com/api/v5/market/trades*', (r) => J(r, { data: [] }));
  await c.route('https://api.hyperliquid.xyz/info', (r) => { const q = JSON.parse(r.request().postData() || '{}');
    if (q.type === 'l2Book') return J(r, { coin: q.coin, levels: [[{ px: '99.99', sz: '10', n: 1 }], [{ px: '100.01', sz: '10', n: 1 }]] });
    if (q.type === 'recentTrades') return J(r, []); return r.continue(); });
  // v99 venues
  await c.route('https://api.bitget.com/api/v2/mix/market/ticker*', (r) => J(r, { data: [{ symbol: 'BTCUSDT' }] }));
  await c.route('https://api.bitget.com/api/v2/mix/market/merge-depth*', (r) => J(r, { data: { bids: [[99.98, 100]], asks: [[100.02, 100]] } }));
  await c.route('https://api.bitget.com/api/v2/mix/market/fills*', (r) => J(r, { data: [] }));
  await c.route('https://api.gateio.ws/api/v4/futures/usdt/contracts/*', (r) => J(r, { quanto_multiplier: '0.01' }));
  await c.route('https://api.gateio.ws/api/v4/futures/usdt/order_book*', (r) => J(r, { bids: [{ p: '110', s: 1000 }], asks: [{ p: '110.2', s: 1000 }] })); // another market: 10 % away
  await c.route('https://api.gateio.ws/api/v4/futures/usdt/trades*', (r) => J(r, []));
  await c.route('https://mainnet.zklighter.elliot.ai/api/v1/orderBooks', (r) => J(r, { order_books: [{ symbol: 'BTC', market_id: 1, market_type: 'perp', status: 'active' }, { symbol: 'ETH', market_id: 0, market_type: 'perp', status: 'active' }] }));
  await c.route('https://mainnet.zklighter.elliot.ai/api/v1/recentTrades*', (r) => J(r, { trades: [] }));
  await c.route('https://api.exchange.coinbase.com/products/USDT-USD/ticker', (r) => J(r, { bid: '0.999', ask: '0.999' }));
  await c.route('https://api.exchange.coinbase.com/products/BTC-USD/ticker', (r) => J(r, { bid: '100.05', ask: '100.15' }));
  await c.route('https://api.exchange.coinbase.com/products/BTC-USD/book*', (r) => J(r, { bids: [['99.9', '10']], asks: [['100.1', '10'], ['200', '100000']] })); // a stray ask at 200
  await c.route('https://api.exchange.coinbase.com/products/BTC-USD/trades*', (r) => J(r, []));
  await c.route('https://api.exchange.coinbase.com/products/BTC-USD', (r) => J(r, { id: 'BTC-USD', status: 'online', trading_disabled: false }));
  await c.route('https://api.exchange.coinbase.com/products/ETH-USD*', (r) => J(r, {}, 404));
  await c.route('https://api.kraken.com/0/public/AssetPairs*', (r) => J(r, { error: [], result: { XXBTZUSD: { altname: 'XBTUSD', wsname: 'XBT/USD', quote: 'ZUSD' } } }));
  await c.route('https://api.kraken.com/0/public/Depth*', (r) => J(r, { error: [], result: { XXBTZUSD: { bids: [['100.2', '1', 0]], asks: [['100.1', '1', 0]] } } })); // crossed
  await c.route('https://api.kraken.com/0/public/Trades*', (r) => J(r, { error: [], result: { XXBTZUSD: [], last: '0' } }));
  // premiums
  await c.route('https://data-api.binance.vision/**', (r) => J(r, { bidPrice: '99.99', askPrice: '100.01' }));
  await c.route('https://www.okx.com/api/v5/market/ticker*', (r) => J(r, {}, 404));
  // v100: one request for the coin and USDT; a coin Upbit does not list makes the whole request 404; UP429 refuses every request
  await c.route('https://api.upbit.com/v1/ticker*', (r) => { const m = new URL(r.request().url()).searchParams.get('markets').split(','), P = { 'KRW-BTC': 140000, 'KRW-USDT': 1390 };
    if (UP429) return J(r, { name: 'too_many_requests' }, 429); if (m.some((x) => !P[x])) return J(r, { error: { name: 404 } }, 404); return J(r, m.map((x) => ({ market: x, trade_price: P[x] }))); });
  await c.route('https://api.frankfurter.dev/**', (r) => J(r, { date: '2026-12-14', rates: { KRW: 1350 } }));
  // hourly history
  await c.route('**/data/liqhist/BTC.json*', (r) => J(r, { rows: [0, 1, 2].map((i) => ({ t: H0 - (2 - i) * 3600e3, v: { okx: [0.2, 0.1, 1 + i, 5, 1e8, 0], coinbase: [1, 0.5, 4, 9, 5e7, 0] } })), errors: { binance: 'HTTP 451' } }));
  await c.route('**/data/premium.json*', (r) => J(r, { rows: [0, 1, 2].map((i) => ({ t: H0 - (2 - i) * 3600e3, c: { BTC: [0.01 * i, 1.5 + i / 10, 0.1, -0.03] } })) }));
  // Polymarket
  const end = new Date(Date.now() + 864e5).toISOString(), mk = (title, p, extra = {}) => ({ question: title, groupItemTitle: title, outcomePrices: JSON.stringify([String(p), String(1 - p)]), active: true, closed: false, volume24hr: 1234, ...extra });
  await c.route('https://gamma-api.polymarket.com/**', (r) => { const u = r.request().url();
    if (u.includes('tag_slug=bitcoin')) return J(r, [
      { slug: 'btc-above', title: 'Bitcoin above ___ on December 15?', endDate: end, volume24hr: 5000, markets: [mk('90', 0.9), mk('100', 0.6), mk('110', 0.2), mk('120', 0.005), { ...mk('80', 1), closed: true }] },
      { slug: 'btc-hit', title: 'What price will Bitcoin hit in December?', endDate: end, volume24hr: 9000, markets: [mk('↑ 110', 0.3), mk('↑ 150', 0.01), mk('↓ 90', 0.25), mk('↓ 95', 1)] },
      { slug: 'btc-other', title: 'Will Satoshi move any Bitcoin?', endDate: end, markets: [mk('Yes', 0.1)] }]);
    if (u.includes('tag_slug=fed-rates')) return J(r, [{ slug: 'fed-jan', title: 'Fed Decision in January?', endDate: end, volume24hr: 2e6,
      markets: [mk('25 bps decrease', 0.05, { groupItemThreshold: '1' }), mk('No change', 0.2, { groupItemThreshold: '2' }), mk('25 bps increase', 0.75, { groupItemThreshold: '3' })] }]);
    return J(r, []); });
  const p = await c.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(B + '#/markets'); await p.waitForSelector('[data-sel="BTC"]', { timeout: 60000 });
  await p.click('[data-sel="BTC"]'); await p.waitForSelector('[data-tab="flow"]', { timeout: 60000 });
  return { c, p, errs };
}

{ const { c, p, errs } = await open(1280, 'th');
  await p.evaluate(() => { window.__pre = window.__ws.length; }); await p.click('[data-tab="flow"]'); await p.waitForSelector('#ofBox [data-ofread]', { timeout: 30000 });
  await p.waitForFunction(() => ['bitget', 'gate', 'lighter', 'coinbase', 'kraken'].every((n) => OF.V[n] && OF.V[n].state === 'ok'), null, { timeout: 30000 });
  const sub = await p.evaluate(() => window.__ws.filter((s) => !s.closed).map((s) => [s.url, s.sent.join(' ')]));
  const has = (u, f) => sub.some(([x, s]) => x.includes(u) && f(s));
  ok(has('ws.bitget.com', (s) => s.includes('"channel":"trade"') && s.includes('"instId":"BTCUSDT"')) && has('fx-ws.gateio.ws', (s) => s.includes('"futures.trades"') && s.includes('"BTC_USDT"') && /"time":\d{10}/.test(s))
    && has('zklighter', (s) => s.includes('"order_book/1"') && s.includes('"trade/1"')) && has('ws-feed.exchange.coinbase.com', (s) => s.includes('"matches"') && s.includes('"BTC-USD"'))
    && has('ws.kraken.com/v2', (s) => s.includes('"BTC/USD"')), 'subscriptions: Bitget trade, Gate futures.trades (with time), Lighter book + trades on market 1, Coinbase matches, Kraken v2 BTC/USD (not XBT)');
  await p.evaluate(() => { const now = Date.now();
    window.__push('zklighter', { type: 'subscribed/order_book', channel: 'order_book:1', order_book: { bids: [{ price: '99.95', size: '100' }, { price: '99.5', size: '100' }], asks: [{ price: '100.05', size: '100' }, { price: '100.5', size: '100' }] } });
    window.__push('zklighter', { type: 'update/order_book', channel: 'order_book:1', order_book: { bids: [{ price: '99.5', size: '0.00000' }], asks: [] } }); // removes the 99.5 bid
    window.__push('ws.bitget.com', { action: 'update', arg: { instType: 'USDT-FUTURES', channel: 'trade', instId: 'BTCUSDT' }, data: [1, 2, 3].map((i) => ({ tradeId: 'g' + i, price: '100', size: '50', side: 'buy', ts: String(now - 1000) })) });
    window.__push('api.hyperliquid.xyz', { channel: 'trades', data: [{ coin: 'BTC', tid: 77, time: now - 900, px: '100', sz: '200', side: 'B', hash: '0x' + '0'.repeat(64), users: ['0xa', '0xb'] }] });
    window.__push('ws-feed.exchange.coinbase.com', { type: 'match', product_id: 'BTC-USD', trade_id: 5, side: 'sell', size: '300', price: '100', time: new Date(now - 800).toISOString(), taker_order_id: 't1', maker_order_id: 'm1' });
    window.__push('zklighter', { channel: 'trade:1', type: 'update/trade', trades: [{ trade_id: 41, price: '100', size: '1', usd_amount: '100', is_maker_ask: true, bid_id: 7, ask_id: 8, timestamp: now - 700 }],
      liquidation_trades: [{ trade_id: 999, price: '100', size: '50', usd_amount: '5000', is_maker_ask: false, timestamp: now - 700, taker_position_size_before: '2' }] });
    window.__push('ws.kraken.com', { channel: 'trade', type: 'update', data: [{ symbol: 'BTC/USD', side: 'sell', price: '100', qty: '1', trade_id: 3, timestamp: new Date(now - 600).toISOString() }] });
    window.__push('fx-ws.gateio.ws', { channel: 'futures.trades', event: 'update', result: [{ id: 1, create_time_ms: now - 500, size: -100, price: '110', contract: 'BTC_USDT' }] }); });
  await p.waitForFunction(() => OF.prem && OF.prem.v && OF.prem.v.kimFx != null && ['bitget', 'gate', 'lighter', 'coinbase', 'kraken'].every((n) => OF.V[n].book) && document.querySelector('[data-ofhl="okx"]') && document.querySelector('[data-pmmed]'), null, { timeout: 30000 }); await p.waitForTimeout(1600);
  const r = await p.evaluate(() => { const t = (s) => (document.querySelector(s) || {}).textContent || '';
    return { big: [...document.querySelectorAll('[data-ofbig]')].map((x) => [x.textContent.replace(/\s+/g, ' '), x.dataset.ofn]), group: t('[data-ofgroup]'),
      lq: [...document.querySelectorAll('[data-oflqr]')].map((x) => x.textContent.replace(/\s+/g, ' ')),
      st: Object.fromEntries([...document.querySelectorAll('[data-ofh]')].map((x) => [x.dataset.ofh, [x.dataset.ofst, x.textContent.replace(/\s+/g, ' ')]])),
      cols: [...document.querySelectorAll('.of-cost thead th')].map((x) => x.textContent), cb1m: t('[data-ofcost="1000k-buy"] [data-ofc="coinbase"]'),
      lb: (OF.V.lighter.book || {}).books && OF.V.lighter.book.books[0].bids.length, prem: Object.fromEntries([...document.querySelectorAll('[data-ofprem]')].map((x) => [x.dataset.ofprem, x.querySelector('.v').textContent])),
      kraken: OF.tr.filter((x) => x.v === 'kraken').length, gateTr: OF.tr.filter((x) => x.v === 'gate').length, w15: t('[data-ofwin="900"]'), hist: [...document.querySelectorAll('[data-ofhl]')].map((x) => x.textContent.replace(/\s+/g, ' ')),
      histNote: t('[data-ofhist="cost"] + .of-note'), odds: [t('[data-pmmed]'), document.querySelectorAll('[data-pmabove] [data-pmrow]').length, document.querySelectorAll('[data-pmhit] [data-pmrow]').length, t('[data-pmhit]')] }; });
  const row = (re) => r.big.find(([x]) => re.test(x));
  ok(row(/Bitget.*ซื้อ.*\$15,000/) && row(/Bitget/)[1] === '3' && /3 ไม้ย่อย/.test(row(/Bitget/)[0]), `three $5k Bitget fills in one millisecond, same side: one $15,000 order, "3 ไม้ย่อย" (${JSON.stringify(r.big)})`);
  ok(row(/Hyperliquid.*TWAP.*\$20,000/), 'Hyperliquid fill with a zero hash: a TWAP slice, labelled');
  ok(row(/Coinbase.*ซื้อ.*\$30,000/), 'Coinbase "side":"sell" is the maker\'s side: a taker buy of $30,000');
  ok(r.group.includes('$30,000'), `note names the largest order and the largest single fill (${r.group.slice(0, 120)})`);
  ok(r.lq.length === 1 && /Lighter.*Long โดนล้าง.*\$5,000/.test(r.lq[0]), `Lighter liquidation_trades: the liquidated side was long (${r.lq})`);
  ok(r.lb === 1, `Lighter book from its socket: the snapshot, then the 99.5 bid removed by a size-0 update (${r.lb} bid level)`);
  ok(r.st.kraken[0] === 'idle' && /book ผิดปกติ/.test(r.st.kraken[1]) && !r.cols.includes('Kraken spot'), `Kraken's crossed book: named and left out of the cost table (${r.st.kraken[1]})`);
  ok(r.st.gate[0] === 'bad' && /ห่างจากกระดานอื่นเกิน 3%/.test(r.st.gate[1]) && !r.cols.includes('Gate') && !r.w15.includes('$11,000'), `Gate 10 % away: another market, left out of the totals (${r.st.gate[1]})`);
  ok(r.st.ref && r.st.coinbase[0] === 'ok', 'Binance spot reference row; Coinbase live');
  ok(r.cols.join('|') === 'กดทันที|Binance|Bybit|OKX|Hyperliquid|Bitget|Lighter|Coinbase spot', `cost table: the healthy venues, spot tagged (${r.cols.join('|')})`);
  ok(r.cb1m === 'ไม่พอ', `buy $1M on Coinbase: the stray ask at 200 (100 % away) is not walked: too thin, not a 99 % slip (${r.cb1m})`);
  ok(r.prem.cb === '+0.20%' && r.prem.kim === '+3.60%' && r.prem.kimu === '+0.72%', `premiums: Coinbase 100.1 / (100 × 0.999) +0.20 %, Korea 140,000 / (100.1 × 1,350) +3.60 %, net of USDT 140,000 / (100 × 1,390) +0.72 % (${JSON.stringify(r.prem)})`);
  ok(r.kraken === 1 && r.gateTr === 1, 'Kraken and Gate trades are read (Gate size -100 contracts x 0.01 = a $110 sale)');
  ok(r.hist.some((x) => /OKX 0\.030%/.test(x)) && r.hist.some((x) => /Coinbase/.test(x)) && r.hist.some((x) => /Coinbase premium/.test(x)) && /Binance/.test(r.histNote), `history charts: latest $100k cost per venue, premiums; the venues the US runner cannot read are named (${r.hist.slice(0, 3)})`);
  ok(r.odds[0] === '$102.50' && r.odds[1] === 4 && r.odds[2] === 2 && !r.odds[3].includes('$95'), `Polymarket: 50/50 level between 100 (60 %) and 110 (20 %) = 102.5; above-ladder 90-110 plus 120 (<1 %) as its tail, the settled 80 left out; touch ladder without the <2 % and settled rows (${r.odds.slice(0, 3)})`);
  // v100: Upbit refuses (429): the Korea premium keeps its last good value, and the coin is not marked as unlisted
  UP429 = true; await p.evaluate(() => { OF.premAt = 0; }); await p.waitForTimeout(2500);
  const k = await p.evaluate(() => [document.querySelector('[data-ofprem="kim"] .v').textContent, OFQ.up.BTC, OF.prem.up && OF.prem.at - OF.prem.up.at > 1e3]);
  ok(k[0] === '+3.60%' && k[1] !== false && k[2], `Upbit refused: the last good Korea premium kept, BTC still treated as listed (${k})`);
  UP429 = false;
  // Big Picture: Fed odds
  await p.evaluate(() => { location.hash = '#/bigpicture'; }); await p.waitForSelector('#bp-odds [data-pmrow]', { timeout: 60000 });
  const f = await p.evaluate(() => [...document.querySelectorAll('#bp-odds [data-pmrow]')].map((x) => [x.textContent.replace(/\s+/g, ' ').trim(), x.classList.contains('top')]));
  ok(f.length === 3 && /25 bps increase.*75%/.test(f[2][0]) && f[2][1], `Big Picture: next Fed decision, 3 outcomes, the likeliest highlighted (${JSON.stringify(f)})`);
  await p.waitForTimeout(1500);
  ok(await p.evaluate(() => window.__ws.slice(window.__pre).filter((s) => !s.closed).length === 0 && OF.sym === null), 'left the coin page: every feed the tab opened is closed, the new venues too');
  ok(!errs.length, `no page errors ${errs[0] || ''}`); await c.close(); }

// phone EN: the new sections fit; another coin lists only the venues that have it
{ const { c, p, errs } = await open(390, 'en'); await p.click('[data-tab="flow"]'); await p.waitForSelector('#ofBox [data-ofpremsec]', { timeout: 30000 });
  await p.waitForFunction(() => OF.V.coinbase && OF.V.lighter, null, { timeout: 30000 }); await p.waitForTimeout(1500);
  const r = await p.evaluate(() => ({ ow: document.documentElement.scrollWidth - innerWidth, h: [...document.querySelectorAll('.of-h')].map((x) => x.textContent.split('  ')[0].trim()) }));
  ok(r.ow <= 0, `phone: no sideways scroll (${r.ow})`);
  ok(r.h.some((x) => /^Prices across venues/.test(x)) && r.h.some((x) => /^Prediction market odds/.test(x)), `EN headings (${r.h.join(' | ')})`);
  await p.click('.chips [data-sel="ETH"]'); await p.waitForTimeout(2500);
  const e = await p.evaluate(() => Object.keys(OF.V).sort().join(','));
  ok(e === 'binance,bitget,bybit,gate,hyperliquid,kraken,lighter,okx', `ETH: Coinbase does not list it (404) so it is left out (${e})`);
  ok(!errs.length, `no page errors ${errs[0] || ''}`); await c.close(); }
await b.close(); console.log(`PASS flow-v99-ui: ${n} checks`);
