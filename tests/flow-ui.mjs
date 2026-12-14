// v94 Order flow tab, in Chromium, with every venue feed faked (WebSocket class replaced, REST routed):
//  - flow.js loads only when the tab opens; each venue subscribes to the right trade feed;
//  - recent trades (REST) and live trades are merged without double counting; buy share per window; large trades;
//  - book pressure: each venue's book by distance from its own mid, OKX contracts x ctVal, a venue whose book fails is named; walls;
//  - leaving the coin closes every feed; phone 390 EN: no sideways scroll.
// Venues are on a 100 mid; bins: Binance bid 0.1 % ($9,990) ask 0.6 % ($30,180), OKX bid 0.2 % ($998) ask 0.2 % ($1,002),
// Hyperliquid bid 0.3 % ($997) ask 0.3 % ($1,003), Bybit book 403. Usage: node tests/flow-ui.mjs [baseUrl]
import assert from 'node:assert/strict';
import { chromium } from '../node_modules/playwright-core/index.mjs';
const B = process.argv[2] || process.env.U || 'http://localhost:8787/';
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok', m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const J = (r, o, status = 200) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(o) });

async function open(w, lang) {
  const c = await b.newContext({ viewport: { width: w, height: 900 }, serviceWorkers: 'block', isMobile: w < 600, hasTouch: w < 600 });
  await c.addInitScript((l) => { localStorage.setItem('cw-lang', l); window.__ws = [];
    class FWS { constructor(url) { this.url = url; this.sent = []; this.readyState = 0; window.__ws.push(this); setTimeout(() => { this.readyState = 1; this.onopen && this.onopen(); }, 50); }
      send(d) { this.sent.push(String(d)); } close() { if (this.closed) return; this.closed = true; this.readyState = 3; this.onclose && this.onclose(); } }
    FWS.OPEN = 1; FWS.CONNECTING = 0; FWS.CLOSED = 3; window.WebSocket = FWS;
    window.__flow = () => window.__ws.filter((s) => !s.closed && (s.url.includes('fstream') || s.url.includes('/v5/public/linear') || s.url.includes('hyperliquid') || s.sent.some((x) => x.includes('"trades"'))));
    window.__push = (part, o) => window.__flow().filter((s) => s.url.includes(part)).forEach((s) => s.onmessage && s.onmessage({ data: JSON.stringify(o) })); }, lang);
  await c.route('https://fapi.binance.com/fapi/v1/depth*', (r) => J(r, { bids: [['99.99', '0.00001'], ['99.9', '100']], asks: [['100.01', '0.00001'], ['100.6', '300']] }));
  await c.route('https://fapi.binance.com/fapi/v1/aggTrades*', (r) => J(r, [{ a: 1, p: '100', q: '1000', m: false, T: Date.now() - 120e3 }]));
  await c.route('https://api.bybit.com/v5/market/orderbook*', (r) => J(r, { retCode: 10001 }, 403));
  await c.route('https://api.bybit.com/v5/market/recent-trade*', (r) => J(r, { result: { list: [{ execId: 'b1', time: String(Date.now() - 90e3), price: '100', size: '500', side: 'Buy' }] } }));
  await c.route('https://www.okx.com/api/v5/public/instruments*', (r) => J(r, { data: [{ ctVal: '0.01', lever: '100' }] }));
  await c.route('https://www.okx.com/api/v5/market/books-full*', (r) => J(r, { data: [{ bids: [['99.8', '1000', '0', '3']], asks: [['100.2', '1000', '0', '2']] }] }));
  await c.route('https://www.okx.com/api/v5/public/liquidation-orders*', (r) => J(r, { data: [{ instId: 'BTC-USDT-SWAP', details: [{ bkPx: '100', sz: '5000', posSide: 'long', side: 'sell', ts: String(Date.now() - 20 * 60e3) }] }] }));
  await c.route('https://www.okx.com/api/v5/market/trades*', (r) => J(r, { data: [{ tradeId: '5', ts: String(Date.now() - 60e3), px: '100', sz: '10000', side: 'sell' }] }));
  // v99: the extra venues, premiums, odds and history are tested in flow-v99-ui.mjs; here they are not listed / not reachable
  for (const u of ['https://api.bitget.com/**', 'https://api.gateio.ws/**', 'https://mainnet.zklighter.elliot.ai/**', 'https://api.exchange.coinbase.com/**', 'https://api.kraken.com/**',
    'https://data-api.binance.vision/**', 'https://api.upbit.com/**', 'https://api.frankfurter.dev/**', 'https://gamma-api.polymarket.com/**', 'https://www.okx.com/api/v5/market/ticker*', '**/data/liqhist/**', '**/data/premium.json*']) await c.route(u, (r) => J(r, {}, 404));
  await c.route('https://api.hyperliquid.xyz/info', (r) => { const q = JSON.parse(r.request().postData() || '{}');
    if (q.type === 'l2Book') return J(r, { coin: q.coin, levels: [[{ px: '99.7', sz: '10', n: 1 }], [{ px: '100.3', sz: '10', n: 1 }]] });
    if (q.type === 'recentTrades') return J(r, []); return r.continue(); });
  const p = await c.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(B + '#/markets'); await p.waitForSelector('[data-sel="BTC"]', { timeout: 60000 });
  await p.click('[data-sel="BTC"]'); await p.waitForSelector('[data-tab="flow"]', { timeout: 60000 });
  return { c, p, errs };
}
const push = (p) => p.evaluate(() => { const now = Date.now();
  window.__push('fstream', { e: 'aggTrade', a: 1, p: '100', q: '1000', m: false, T: now - 120e3 }); // the backfilled trade again: not counted twice
  window.__push('fstream', { stream: 'btcusdt@aggTrade', data: { e: 'aggTrade', a: 2, p: '100', q: '200', m: true, T: now - 1e3 } });  // sell $20,000, combined-stream frame
  window.__push('okx', { arg: { channel: 'trades', instId: 'BTC-USDT-SWAP' }, data: [{ tradeId: '5', ts: String(now - 60e3), px: '100', sz: '10000', side: 'sell' }, { tradeId: '6', ts: String(now - 1e3), px: '100', sz: '3000', side: 'buy' }] }); // buy $3,000
  window.__push('hyperliquid', { channel: 'trades', data: [{ coin: 'BTC', tid: 9, time: now - 1e3, px: '100', sz: '40', side: 'A' }] }); // sell $4,000
  window.__push('/v5/public/linear', { topic: 'publicTrade.BTCUSDT', data: [{ i: 'b2', T: now - 1e3, p: '100', v: '100', S: 'Sell' }] }); // sell $10,000
  // v95 liquidations: Binance long $30,000 (another coin ignored), Bybit short $12,000 (S Sell), OKX one-way buy = short $800 (ETH ignored)
  window.__push('fstream', { stream: '!forceOrder@arr', data: { e: 'forceOrder', o: { s: 'BTCUSDT', S: 'SELL', q: '300', p: '99', ap: '100', z: '300', T: now - 200 } } });
  window.__push('fstream', { stream: '!forceOrder@arr', data: { e: 'forceOrder', o: { s: 'ETHUSDT', S: 'SELL', q: '300', p: '99', ap: '100', z: '300', T: now - 200 } } });
  window.__push('/v5/public/linear', { topic: 'allLiquidation.BTCUSDT', data: [{ T: now - 200, s: 'BTCUSDT', S: 'Sell', v: '120', p: '100' }] });
  window.__push('okx', { arg: { channel: 'liquidation-orders', instType: 'SWAP' }, data: [{ instId: 'ETH-USDT-SWAP', details: [{ bkPx: '100', sz: '9', posSide: 'net', side: 'sell', ts: String(now - 200) }] },
    { instId: 'BTC-USDT-SWAP', details: [{ bkPx: '100', sz: '800', posSide: 'net', side: 'buy', ts: String(now - 200) }] }] }); });

// 1) desktop TH: lazy load, subscriptions, merged trades, windows, book pressure, walls, venues, teardown
{ const { c, p, errs } = await open(1280, 'th');
  ok(await p.evaluate(() => typeof OFC === 'undefined') && (await p.textContent('[data-tab="flow"]')).trim() === 'แรงซื้อขาย', 'tab "แรงซื้อขาย"; flow.js not loaded before it opens');
  await p.click('[data-tab="flow"]'); await p.waitForSelector('#ofBox [data-ofread]', { timeout: 30000 });
  await p.waitForFunction(() => OF.tr.length >= 3 && Object.values(OF.V).every((v) => v.state === 'ok'), null, { timeout: 30000 });
  const sub = await p.evaluate(() => window.__flow().map((s) => [s.url, s.sent[0] || '']));
  ok(sub.some(([u]) => u === 'wss://fstream.binance.com/market/stream?streams=btcusdt@aggTrade/!forceOrder@arr'), 'Binance: USDⓈ-M aggTrade and liquidations on the /market endpoint');
  ok(sub.some(([u, s]) => u.includes('/v5/public/linear') && s === '{"op":"subscribe","args":["publicTrade.BTCUSDT","allLiquidation.BTCUSDT"]}'), 'Bybit: linear publicTrade and allLiquidation');
  ok(sub.some(([u, s]) => u.includes('okx') && JSON.parse(s).args[0].channel === 'trades' && JSON.parse(s).args[0].instId === 'BTC-USDT-SWAP' && JSON.parse(s).args[1].channel === 'liquidation-orders'), 'OKX: swap trades and liquidation orders');
  ok(sub.some(([u, s]) => u.includes('hyperliquid') && JSON.parse(s).subscription.type === 'trades' && JSON.parse(s).subscription.coin === 'BTC'), 'Hyperliquid: trades');
  await push(p); await p.waitForTimeout(1500);
  const r = await p.evaluate(() => { const q = (s) => document.querySelector(s), t = (s) => (q(s) || {}).textContent || '';
    return { n: OF.tr.length, w15: t('[data-ofwin="900"]'), d05: t('[data-ofdep="0.5"]'), d1: t('[data-ofdep="1"]'), read: t('[data-ofread]'), big: document.querySelectorAll('[data-ofbig]').length,
      wallA: q('[data-oflad="ask2"]').classList.contains('wall'), wallB: q('[data-oflad="bid0"]').classList.contains('wall'), okx: t('[data-ofvr="okx"]'), bybit: t('[data-ofvr="bybit"]'),
      chip: Object.fromEntries([...document.querySelectorAll('[data-ofv]')].map((x) => [x.dataset.ofv, x.dataset.ofst])), f: (v) => big(v) }; });
  ok(r.n === 7, `7 trades: 3 read back + 4 live, the 2 repeats dropped (${r.n})`);
  ok(/ซื้อ 78%/.test(r.w15) && r.w15.includes('$153') && r.w15.includes('$44'), `15 min: buys $153K of $197K = 78% (${r.w15.replace(/\s+/g, ' ')})`);
  ok(/ฝั่งซื้อ 86%/.test(r.d05), `±0.5 %: bids $11,985 vs asks $2,005 = 86% (OKX contracts x 0.01) (${r.d05.replace(/\s+/g, ' ')})`);
  ok(/ฝั่งซื้อ 27%/.test(r.d1), `±1 %: the Binance ask at +0.6 % joins -> 27% (${r.d1.replace(/\s+/g, ' ')})`);
  ok(r.wallA && r.wallB && /กำแพงใกล้สุด: คำสั่งซื้อ/.test(r.read), `walls: Binance bids at 0-0.25 % and its asks at +0.5-0.75 %; the reading names the nearest (${r.read})`);
  ok(r.big === 5, `large trades: $10k floor with few trades -> 5 rows (${r.big})`);
  ok(/ดึงไม่ได้/.test(r.bybit) && r.okx.includes('$998'), `venues: Bybit book failed is named; OKX bids ±1% $998 (${r.okx.replace(/\s+/g, ' ')})`);
  ok(Object.values(r.chip).every((s) => s === 'ok'), `every feed has sent trades (${JSON.stringify(r.chip)})`);
  // v95 liquidations and cost to trade
  const l = await p.evaluate(() => { const t = (s) => (document.querySelector(s) || {}).textContent || '', c = (k, v) => document.querySelector(`[data-ofcost="${k}"] [data-ofc="${v}"]`);
    return { w1: t('[data-oflq="60"]'), rows: [...document.querySelectorAll('[data-oflqr]')].map((x) => x.textContent.replace(/\s+/g, ' ')), read: t('[data-ofread]'),
      cols: [...document.querySelectorAll('.of-cost thead th')].map((x) => x.textContent), b10: [c('10k-buy', 'binance').textContent, c('10k-buy', 'binance').classList.contains('best')], s10: c('10k-sell', 'binance').textContent, o10: c('10k-buy', 'okx').textContent }; });
  ok(l.w1.includes('$42,800') && l.w1.includes('Long $30,000') && l.w1.includes('Short $12,800'), `1 min: Binance long $30,000 + Bybit short $12,000 + OKX short $800; other coins ignored (${l.w1.replace(/\s+/g, ' ')})`);
  ok(l.rows.length === 4 && /Long โดนล้าง/.test(l.rows[3]) && l.rows[3].includes('$5,000'), `list: 3 live + OKX's read-back one 20 min ago, not in the windows (${l.rows.length})`);
  ok(/โดนล้าง 15 นาทีล่าสุด เก็บได้ \d+ วินาที: ฝั่ง Long มากกว่า \(\$30,000 เทียบ Short \$12,800\)/.test(l.read), `reading: ${l.read}`);
  ok(l.cols.join('|') === 'กดทันที|Binance|OKX|Hyperliquid', `cost table: venues with a book (Bybit's failed) ${l.cols.join('|')}`);
  ok(l.b10[0] === '0.600%' && l.b10[1], `buy $10k on Binance: the $30k ask at 100.6 -> 0.600 %, cheapest (${l.b10})`);
  ok(l.s10 === 'ไม่พอ' && l.o10 === 'ไม่พอ', `sell $10k on Binance ($9,990 of bids) and buy on OKX ($1,002): too thin (${l.s10}, ${l.o10})`);
  // another coin: its feeds replace BTC's; leaving the coin page stops every feed
  await p.click('.chips [data-sel="ETH"]'); await p.waitForTimeout(1600);
  const z = await p.evaluate(() => { const f = window.__flow(), btc = (s) => /btc/i.test(s.url + s.sent.join(' ')); return { btc: f.filter(btc).length, eth: f.filter((s) => !btc(s)).length, sym: OF.sym }; });
  ok(z.btc === 0 && z.eth === 4 && z.sym === 'ETH', `another coin on the same tab: BTC feeds closed, 4 ETH feeds open (${JSON.stringify(z)})`);
  await p.evaluate(() => { location.hash = '#/learn'; }); await p.waitForTimeout(1600);
  const z2 = await p.evaluate(() => ({ open: window.__flow().length, sym: OF.sym }));
  ok(z2.open === 0 && z2.sym === null, `left the coin page: every feed closed (${z2.open} open)`);
  ok(!errs.length, `no page errors ${errs[0] || ''}`); await c.close(); }

// 2) phone EN: labels, a silent feed does not shorten the windows, no sideways scroll
{ const { c, p, errs } = await open(390, 'en'); await p.click('[data-tab="flow"]'); await p.waitForSelector('#ofBox [data-ofread]', { timeout: 30000 });
  await p.waitForFunction(() => OF.tr.length >= 3, null, { timeout: 30000 }); await p.waitForTimeout(1300);
  const r = await p.evaluate(() => ({ hl: document.querySelector('[data-ofv="hyperliquid"]').dataset.ofst, since: ofSince(), now: Date.now(), ow: document.documentElement.scrollWidth - innerWidth,
    tab: document.querySelector('[data-tab="flow"]').textContent.trim(), h: [...document.querySelectorAll('.of-h')].map((x) => x.textContent) }));
  ok(r.tab === 'Order flow' && /Taker flow/.test(r.h[0]) && /Liquidations/.test(r.h[1]) && /Order book pressure/.test(r.h[2]) && /Prices across venues/.test(r.h[3]) && /Cost to trade now/.test(r.h[4]), `EN labels (${r.h.map((x) => x.split(' ')[0]).join(', ')})`);
  ok(r.hl === 'idle' && r.now - r.since >= 50e3, `Hyperliquid connected but silent: shown idle, windows start from the others' read-back trades (${Math.round((r.now - r.since) / 1e3)} s seen)`);
  ok(r.ow <= 0, `phone: no sideways scroll (${r.ow})`);
  ok(!errs.length, `no page errors ${errs[0] || ''}`); await c.close(); }
await b.close();
console.log(`PASS flow-ui: ${n} checks (lazy load, feeds, merged trades, windows, book pressure, walls, venues, teardown, phone)`);
