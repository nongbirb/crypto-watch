// v101 more venues, in Chromium (exchange answers are fixtures where numbers are checked):
//  - Gate: contract_stats open interest is halved (it counts both sides), coins x multiplier, account ratio, top traders' size ratio;
//    Bitget: holdingAmount (both sides) x mark / 2, account ratio; Lighter: one-side coins x mark, hourly funding in % with direction;
//  - an extra venue priced > 15 % away from the core venues (same ticker, other token) is left out, not shown as an error;
//  - On-chain map: Lighter's real positions (data/ltliq.json) are added onto the Hyperliquid bins (moved to the bin holding their middle
//    price), accounts and coverage are summed, a line splits the two; a Lighter snapshot older than 3 h is not added;
//  - Positioning: "Real money (Lighter)" and a Lighter row; phone 390: no sideways scroll.
// Usage: node tests/lighter-v101.mjs [baseUrl]
import assert from 'node:assert/strict';
import { chromium } from '../node_modules/playwright-core/index.mjs';
const B = process.argv[2] || process.env.U || 'http://localhost:8787/';
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok', m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const iso = (ms) => new Date(ms).toISOString().replace(/\.\d+Z$/, 'Z');
const HL = (mark) => ({ updated: iso(Date.now() - 20 * 6e4), source: 'fixture', step: 0.5, range: 30, positions: 1234, accounts: { ranked: 48159, read: 4990, asked: 5000, minAv: 388763, avShare: 95.6 },
  coins: { BTC: { mark, oi: 2.5e9, cov: 31.4, n: 900, long: 9.1e8, short: 4.6e8, L: [[-24, 2e8], [-12, 3e8], [-6, 1.5e8], [-2, 1e8]], S: [[1, 9e7], [7, 1.2e8], [17, 2e8]],
    noLiq: { n: 40, long: 1.5e8, short: 4e7 }, outside: { long: 1e7, short: 1e7 } } } });
const LT = (mark, ageMs) => ({ updated: iso(Date.now() - ageMs), source: 'fixture', step: 0.5, range: 30, positions: 300, accounts: { known: 9000, read: 1500, asked: 1500, minKey: 50000, tradesScanned: 40000 },
  coins: { BTC: { mark: mark * 1.002, oi: 1e8, cov: 25, n: 50, long: 2e7, short: 3e7, L: [[-6, 1e7]], S: [[7, 2e7]], noLiq: { n: 5, long: 1e7, short: 0 }, outside: { long: 0, short: 1e7 } } } });

async function open(w, ltAge, extra) {
  const c = await b.newContext({ viewport: { width: w, height: 900 }, serviceWorkers: 'block', isMobile: w < 600, hasTouch: w < 600 });
  await c.addInitScript(() => localStorage.setItem('cw-lang', 'en'));
  const p = await c.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(B + '#/markets'); await p.waitForSelector('[data-sel="BTC"]', { timeout: 60000 });
  await p.waitForFunction(() => tokBySym('BTC') && tokBySym('BTC').price > 0, null, { timeout: 60000 });
  const mark = await p.evaluate(() => tokBySym('BTC').price);
  await c.route('**/data/hlliq.json*', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(HL(mark)) }));
  await c.route('**/data/ltliq.json*', (r) => (ltAge == null ? r.fulfill({ status: 404, body: 'nf' }) : r.fulfill({ contentType: 'application/json', body: JSON.stringify(LT(mark, ltAge)) })));
  await c.route('https://api.hyperliquid.xyz/info', async (r) => { const q = JSON.parse(r.request().postData() || '{}');
    if (q.type === 'clearinghouseState') return r.fulfill({ status: 500, body: 'x' });
    if (q.type !== 'candleSnapshot') return r.continue();
    if (q.req.interval === '1h') return r.fulfill({ contentType: 'application/json', body: JSON.stringify(Array.from({ length: 72 }, (_, i) => ({ t: Date.now() - (72 - i) * 36e5, o: mark, h: mark, l: mark, c: mark }))) });
    r.fulfill({ contentType: 'application/json', body: JSON.stringify([{ t: Date.now() - 20 * 6e4, o: mark, h: mark * 1.001, l: mark * 0.999, c: mark }]) }); });
  if (extra) await extra(c, mark);
  return { c, p, errs, mark };
}
const J = (r, o) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(o) });
// venue fixtures: Gate at `gm` x the live price, Bitget and Lighter at the live price
const venues = (gm) => async (c, mark) => {
  const now = Math.floor(Date.now() / 36e5) * 3600;
  await c.route('https://api.gateio.ws/api/v4/futures/usdt/**', (r) => { const u = r.request().url();
    if (u.includes('/contracts/BTC_USDT')) return J(r, { name: 'BTC_USDT', status: 'trading', in_delisting: false, quanto_multiplier: '0.0001', mark_price: String(mark * gm), index_price: String(mark * gm), funding_interval: 28800, funding_rate: '0.00008', position_size: 300000000, leverage_max: '200', maintenance_rate: '0.003' });
    if (u.includes('/contract_stats')) return J(r, Array.from({ length: 170 }, (_, i) => ({ time: now - (169 - i) * 3600, open_interest: 600000000 + i * 1000, open_interest_usd: 0, mark_price: mark * gm, lsr_account: 1.5, top_lsr_size: 0.8 })));
    if (u.includes('/candlesticks')) return J(r, []);
    if (u.includes('/funding_rate')) return J(r, [{ t: now - 8 * 3600, r: '0.0001' }, { t: now - 16 * 3600, r: '0.00005' }]);
    if (u.includes('/tickers')) return J(r, [{ volume_24h_quote: '123000000' }]);
    return r.fulfill({ status: 404, body: 'nf' }); });
  await c.route('https://api.bitget.com/api/v2/mix/market/**', (r) => { const u = r.request().url();
    if (u.includes('/ticker')) return J(r, { code: '00000', data: [{ markPrice: String(mark), indexPrice: String(mark), fundingRate: '0.00004', holdingAmount: '20000', usdtVolume: '900000000' }] });
    if (u.includes('/account-long-short')) return J(r, { code: '00000', data: Array.from({ length: 30 }, (_, i) => ({ ts: String((now - (29 - i) * 3600) * 1e3), longShortAccountRatio: i === 29 ? '3' : '2' })) });
    if (u.includes('/history-fund-rate')) return J(r, { code: '00000', data: [{ fundingTime: String(now * 1e3), fundingRate: '0.00004' }] });
    if (u.includes('/contracts')) return J(r, { code: '00000', data: [{ fundInterval: '8', maxLever: '125' }] });
    return r.fulfill({ status: 404, body: 'nf' }); });
  await c.route('https://mainnet.zklighter.elliot.ai/api/v1/**', (r) => { const u = r.request().url();
    if (u.includes('/orderBooks')) return J(r, { order_books: [{ symbol: 'BTC', market_id: 1, status: 'active', market_type: 'perp' }] });
    if (u.includes('/orderBookDetails')) return J(r, { order_book_details: [{ symbol: 'BTC', market_id: 1, mark_price: String(mark), index_price: String(mark), open_interest: 2000, open_interest_usd: String(4000 * mark), daily_quote_token_volume: 5e8, min_initial_margin_fraction: 200, maintenance_margin_fraction: 120 }] });
    if (u.includes('/fundings')) return J(r, { fundings: [{ timestamp: now - 3600, rate: '0.0012', direction: 'long' }, { timestamp: now, rate: '0.0010', direction: 'short' }] });
    return r.fulfill({ status: 404, body: 'nf' }); });
};

// 1) venue maths (fixtures), and a Gate "BTC" priced 2x is left out of the totals
{ const { c, p, errs, mark } = await open(1280, null, venues(1));
  await p.evaluate(() => { try { localStorage.removeItem('cw-lst-ltPerp'); } catch (e) {} });
  const R = await p.evaluate(async () => { const g = await vGate('BTC_USDT'), bg = await vBitget('BTCUSDT'), lt = await vLighter('BTC');
    return { g: { oi: g.oiUsd, c0: g.oiHist[0].c, u0: g.oiHist[0].usd, n: g.oiHist.length, ls: g.ls[g.ls.length - 1].r, top: g.topLs, f8: g.f8, fh: g.fh.map((x) => x.r), ml: g.maxLev, mm: g.mm },
      bg: { oi: bg.oiUsd, ls: bg.ls.length, last: bg.ls[bg.ls.length - 1].r, f8: bg.f8, ml: bg.maxLev }, lt: { oi: lt.oiUsd, f8: lt.f8, fh: lt.fh.map((x) => x.r), ml: lt.maxLev, mm: lt.mm } }; });
  const near = (a, x) => Math.abs(a - x) <= 1e-9 * Math.max(1, Math.abs(x));
  ok(near(R.g.oi, 300000000 * 0.0001 * mark), `Gate open interest = position_size x multiplier x mark (${R.g.oi.toFixed(0)})`);
  ok(near(R.g.c0, 600000000 * 0.0001 / 2) && R.g.n === 170, `Gate history halved: contract_stats counts both sides (${R.g.c0} coins, ${R.g.n} hours)`);
  ok(R.g.ls === 1.5 && R.g.top === 0.8 && near(R.g.f8, 0.00008) && near(R.g.fh[0], 0.00005) && R.g.ml === 200 && R.g.mm === 0.003, 'Gate account ratio, top traders, 8h funding, max leverage, MM');
  ok(near(R.bg.oi, 20000 * mark / 2) && R.bg.ls === 30 && R.bg.last === 3 && near(R.bg.f8, 0.00004) && R.bg.ml === 125, `Bitget OI = holdingAmount x mark / 2 (it counts both sides), account ratio (${R.bg.oi.toFixed(0)})`);
  ok(near(R.lt.oi, 2000 * mark), `Lighter OI = one-side coins x mark, not its two-sided USD figure (${R.lt.oi.toFixed(0)})`);
  ok(near(R.lt.fh[0], 0.0012 / 100 * 8) && near(R.lt.fh[1], -0.0010 / 100 * 8) && near(R.lt.f8, -0.00008) && R.lt.ml === 50 && near(R.lt.mm, 0.012), `Lighter hourly funding in %, "short" = negative (${R.lt.fh.join(', ')})`);
  ok(!errs.length, 'no page errors (venue maths): ' + errs.join(' | '));
  await c.close(); }
{ const { c, p, errs } = await open(1280, null, venues(2));
  const V = await p.evaluate(async () => { const d = await loadLev(tokBySym('BTC'), true); return { v: d.venues.map((x) => x.venue), e: d.errs.join('|') }; });
  ok(!V.v.includes('gate') && V.v.includes('bitget') && V.v.includes('lighter') && !/gate|bitget|lighter/i.test(V.e), `extra venue priced 2x left out silently (${V.v.join(', ')})`);
  ok(!errs.length, 'no page errors (price guard): ' + errs.join(' | '));
  await c.close(); }

// 2) On-chain map: Lighter added onto the Hyperliquid bins
async function real(p) { await p.click('[data-sel="BTC"]'); await p.waitForTimeout(600); await p.click('[data-tab="lev"]');
  await p.waitForSelector('.lev [data-lev2]', { timeout: 90000 }); await p.click('[data-lvtab="real"]'); await p.waitForSelector('#lvR [data-hlqks]', { timeout: 30000 });
  return p.evaluate(() => { const C = HLQ.cur, A = (s) => [...document.querySelectorAll(s)];
    return { tab: document.querySelector('[data-lvtab="real"]').textContent.trim(), chips: A('#lvR .hlq-k').map((x) => [x.querySelector('span').textContent, x.querySelector('b').textContent]), lt: (document.querySelector('#lvR [data-hlqlt]') || {}).textContent || '',
      L: C.x.L, S: C.x.S, long: C.x.long, short: C.x.short, cov: C.x.cov, ow: document.documentElement.scrollWidth - innerWidth }; }); }
{ const { c, p, errs } = await open(1280, 30 * 6e4); const r = await real(p);
  ok(r.tab === 'On-chain', `tab is "On-chain" (${r.tab})`);
  ok(r.chips[0][1] === '6,490' && r.chips[1][0] === 'OI covered (HL + Lighter)', `chips: accounts summed, coverage of both (${r.chips.map((x) => x.join(' ')).join(' · ')})`);
  const cov = 100 * (9.1e8 + 4.6e8 + 5e7) / (2 * 2.6e9); ok(Math.abs(r.cov - cov) < 1e-9 && r.chips[1][1] === `${cov.toFixed(0)}%`, `coverage = all tracked / 2 x (HL + Lighter OI) = ${cov.toFixed(1)}%`);
  const g = (a, i) => (a.find((x) => x[0] === i) || [])[1];
  ok(g(r.L, -6) === 1.5e8 + 1e7 && g(r.S, 7) === 1.2e8 + 2e7 && r.L.length === 4 && r.S.length === 3, `Lighter bins moved onto the Hyperliquid grid (-6: ${g(r.L, -6)}, +7: ${g(r.S, 7)})`);
  ok(r.long === 9.1e8 + 2e7 && r.short === 4.6e8 + 3e7, 'totals summed');
  ok(/Hyperliquid \$910\.0M long \/ \$460\.0M short · Lighter \$20\.0M long \/ \$30\.0M short \(1,500 largest accounts/.test(r.lt) && /Hyperliquid accounts only/.test(r.lt), `split line: ${r.lt.slice(0, 160)}`);
  // Positioning
  await p.click('[data-tab="pos"]'); await p.waitForFunction(() => /Real money \(Lighter\)/.test(document.querySelector('#tabBody').textContent), null, { timeout: 60000 });
  const t = (await p.textContent('#tabBody')).replace(/\s+/g, ' ');
  ok(/Real money \(Lighter\)Long 40\.0% · Short 60\.0% \$20\.0M \/ \$30\.0M/.test(t), 'Positioning: Real money (Lighter) 40 / 60');
  ok(/Lighter40\.0% long · 60\.0% short real money\$20\.0M long \/ \$30\.0M short · 1,500 largest accounts seen trading/.test(t), 'Positioning: Lighter row under By exchange');
  ok(!errs.length, 'no page errors (merged map): ' + errs.join(' | '));
  await c.close(); }
{ const { c, p, errs } = await open(1280, 4 * 36e5); const r = await real(p);
  ok(r.chips[0][1] === '4,990' && r.chips[1][0] === 'Hyperliquid OI covered' && !r.lt && r.long === 9.1e8, 'Lighter snapshot older than 3 h: not added');
  await p.click('[data-tab="pos"]'); await p.waitForTimeout(6000); ok(!/Real money \(Lighter\)/.test(await p.textContent('#tabBody')), 'Positioning: stale Lighter left out');
  ok(!errs.length, 'no page errors (stale): ' + errs.join(' | '));
  await c.close(); }
{ const { c, p, errs } = await open(390, 30 * 6e4); const r = await real(p);
  ok(r.ow <= 0 && /Lighter/.test(r.lt), `phone 390: no sideways scroll (${r.ow})`);
  ok(!errs.length, 'no page errors (phone): ' + errs.join(' | '));
  await c.close(); }
await b.close();
console.log(`PASS lighter-v101: ${n} checks (Gate/Bitget/Lighter maths, price guard, On-chain merge + stale, Positioning, phone)`);
