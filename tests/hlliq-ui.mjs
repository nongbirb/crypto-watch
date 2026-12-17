// v65 Hyperliquid On-chain liquidation map (data/hlliq.json, largest 5,000 accounts), in Chromium:
//  - bins are drawn at real prices (mark x (1 + i x step %)), longs below / shorts above, coverage and accounts in the chips;
//  - levels the price already reached since the snapshot (Hyperliquid 5m high / low, then live ticks) are faded and left out of the totals;
//  - a live tick moves the price line on both maps and fades the long levels it crossed; the Estimated map is redrawn at the live price;
//  - low coverage (< 25 %) is flagged; a coin missing from the file falls back to the Smart Money panel ladder;
//  - phone 390 TH: chips in two columns, no sideways scroll.
//  - v93: the largest accounts ("hot") are re-read live (clearinghouseState): moved / closed positions replace their snapshot part,
//    a failed read keeps it, a status line says so; a snapshot older than 3 h is flagged in hours; the reading names both sides
//    when they are about as close; each side's largest cluster is inside the chart.
// Venue data is live (the Leverage tab needs the exchanges); the file and the 5m candles are fixtures. Usage: node tests/hlliq-ui.mjs [baseUrl]
import assert from 'node:assert/strict';
import { chromium } from '../node_modules/playwright-core/index.mjs';
const B = process.argv[2] || process.env.U || 'http://localhost:8787/';
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok', m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });

// fixture: bins in % of the snapshot mark (step 0.5): longs at -1, -3, -6, -12 %, shorts at +1, +4, +9 %
const FIX = (mark, cov) => ({ updated: new Date(Date.now() - 20 * 6e4).toISOString().replace(/\.\d+Z$/, 'Z'), source: 'fixture', step: 0.5, range: 30, positions: 1234,
  accounts: { ranked: 48159, read: 4990, asked: 5000, minAv: 388763, avShare: 95.6 },
  coins: { BTC: { mark, oi: 2.5e9, cov, n: 900, long: 9.1e8, short: 4.6e8, L: [[-24, 2e8], [-12, 3e8], [-6, 1.5e8], [-2, 1e8]], S: [[1, 9e7], [7, 1.2e8], [17, 2e8]],
    noLiq: { n: 40, long: 1.5e8, short: 4e7 }, outside: { long: 1e7, short: 1e7 } } } });
async function open(w, lang, cov = 31.4, coins = null, mod = null, chs = null) {
  const c = await b.newContext({ viewport: { width: w, height: 900 }, serviceWorkers: 'block', isMobile: w < 600, hasTouch: w < 600 });
  await c.addInitScript((l) => localStorage.setItem('cw-lang', l), lang);
  const p = await c.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(B + '#/markets'); await p.waitForSelector('[data-sel="BTC"]', { timeout: 60000 });
  await p.waitForFunction(() => tokBySym('BTC') && tokBySym('BTC').price > 0, null, { timeout: 60000 });
  const mark = await p.evaluate(() => tokBySym('BTC').price), fx = FIX(mark, cov); if (coins) fx.coins = coins(fx.coins); if (mod) mod(fx, mark);
  await c.route('**/data/hlliq.json*', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify(fx) }));
  await c.route('**/data/ltliq.json*', (r) => r.fulfill({ status: 404, body: 'nf' })); // v101: Lighter layer covered by tests/lighter-v101.mjs
  await c.route('https://api.hyperliquid.xyz/info', async (r) => { const q = JSON.parse(r.request().postData() || '{}');
    if (q.type === 'clearinghouseState' && chs) { const v = chs(q.user, mark); return v ? r.fulfill({ contentType: 'application/json', body: JSON.stringify(v) }) : r.fulfill({ status: 500, body: 'x' }); }
    if (q.type !== 'candleSnapshot') return r.continue(); // since the snapshot: low -1.6 %, high +0.8 %
    if (q.req.interval === '1h') return r.fulfill({ contentType: 'application/json', body: JSON.stringify(Array.from({ length: 72 }, (_, i) => ({ t: Date.now() - (72 - i) * 36e5, o: mark, h: mark, l: mark, c: mark * (1 + 0.004 * Math.sin(i / 6)) }))) });
    const t0 = Date.parse(fx.updated); r.fulfill({ contentType: 'application/json', body: JSON.stringify([{ t: t0, o: mark, h: mark * 1.008, l: mark * 0.984, c: mark }]) }); });
  await p.click('[data-sel="BTC"]'); await p.waitForTimeout(600); await p.click('[data-tab="lev"]');
  await p.waitForSelector('.lev [data-lev2]', { timeout: 90000 }); await p.click('[data-lvtab="real"]');
  return { c, p, errs, mark, fx };
}
const read = (p) => p.evaluate(() => { const q = (s) => document.querySelector(s), A = (s) => [...document.querySelectorAll(s)];
  const now = q('#lvR [data-hlqnow]');
  return { chips: A('#lvR .hlq-k').map((x) => [x.className.replace('hlq-k', '').trim(), x.querySelector('span').textContent, x.querySelector('b').textContent]),
    bands: A('#lvR .lhm-heat i').map((i) => ({ s: i.classList.contains('s'), x: i.classList.contains('x'), t: i.title })), now: now && now.textContent, nowTop: now && now.style.top,
    estTop: (q('#lvH .lhm-heat .lhm-now') || {}).style?.top, estNum: (q('#lvH .lhm-heat .lhm-now .num') || {}).textContent || '', call: (q('#lvR [data-hlqcall]') || {}).textContent || '', keys: (q('#lvR [data-hlqkeys]') || {}).textContent || '',
    bul: A('#lvR .lvbul li').map((x) => x.textContent), age: (q('#lvR [data-hlqage]') || {}).textContent || '', src: (q('#lvSrcR') || {}).textContent, meth: (q('#lvPan-real .lvmeth') || {}).textContent || '', ow: document.documentElement.scrollWidth - innerWidth,
    cols: getComputedStyle(q('#lvR .hlq-ks')).gridTemplateColumns.split(' ').length }; });

// 1) desktop EN: real prices, reached levels faded, totals without them
{ const { c, p, errs, mark } = await open(1280, 'en'); await p.waitForSelector('#lvR [data-hlqks]', { timeout: 30000 }); const r = await read(p);
  const M = await p.evaluate(() => { const C = HLQ.cur; return hlqModel(C.x, C.d, tokBySym('BTC').price, C.ext); });
  ok(!r.meth && !r.bul.length && r.src == null, 'v68: no method line, notes or source line (clean)');
  ok(r.chips.map((x) => x[2]).join('|').startsWith('4,990|31%|'), `chips: accounts read and OI covered (${r.chips.map((x) => x[1] + ' ' + x[2]).join(' · ')})`);
  ok(r.bands.length === 7 && r.bands.filter((x) => x.s).length === 3, `7 real bands, 3 short (${r.bands.length})`);
  // reached: long -1 % bin (mid -0.75 %) and short +0.5 % bin (mid +0.75 %) sit inside the -1.6 % / +0.8 % range since the snapshot
  const hit = r.bands.filter((x) => x.x); ok(hit.length === 2 && hit.some((x) => x.s) && hit.some((x) => !x.s) && hit.every((x) => /already reached/.test(x.t)), `2 levels already reached are faded (${hit.map((x) => x.t).join(' | ')})`);
  ok(M.hitL === 1e8 && M.hitS === 9e7, `reached totals: long ${M.hitL}, short ${M.hitS}`);
  ok(M.n5L === 1.5e8 && M.n5S === 1.2e8 && M.n10L === 4.5e8, `within 5 %: long ${M.n5L} short ${M.n5S}; within 10 % long ${M.n10L} (reached levels left out)`);
  ok(r.chips[2][2] === '$150.0M' || /150/.test(r.chips[2][2]), `long-within-5% chip ${r.chips[2][2]}`);
  const lvl = (i) => mark * (1 + i * 0.005), tL = r.bands.find((x) => !x.s && /\$/.test(x.t) && x.t.includes('300'));
  ok(tL && tL.t.startsWith(await p.evaluate((v) => px(v), lvl(-12))), `the -6 % bin is drawn at its real price (${tL && tL.t})`);
  ok(/Largest real short cluster/.test(r.keys) && /Largest real long cluster/.test(r.keys), 'key levels: largest live long and short clusters');
  ok(/snapshot 20 min ago/.test(r.age), `snapshot age in the legend: ${r.age}`);
  ok(await p.evaluate(() => document.querySelector('#lvR .lhm-pc polyline').getAttribute('points').split(' ').length) === 72, 'left column: the last 72 hours of Hyperliquid price');
  // v95 L1: the total liquidated if price reaches a level. Same totals as the chips (to -5 % / +5 %); pointing at the map reads any price,
  // keeps it across redraws, and leaving restores the default (to each side's largest cluster)
  const cum = await p.evaluate(() => { const C = HLQ.cur, H = hlqModel(C.x, C.d, C.lastP, C.ext, C.live), cl = H.bands.filter((b) => !b.hit);
    return { d5: lvCumAt(cl, C.lastP, C.lastP * 0.95), u5: lvCumAt(cl, C.lastP, C.lastP * 1.05), n5L: H.n5L, n5S: H.n5S, half: lvCumAt([{ lo: 90, hi: 100, v: 10, s: 0 }], 110, 95), up0: lvCumAt([{ lo: 90, hi: 100, v: 10, s: 0 }], 110, 120) }; });
  ok(Math.abs(cum.d5 - cum.n5L) < 1 && Math.abs(cum.u5 - cum.n5S) < 1, `to -5 % / +5 %: ${cum.d5} / ${cum.u5} = the chips ${cum.n5L} / ${cum.n5S}`);
  ok(cum.half === 5 && cum.up0 === 0, `a band crossed halfway counts half (${cum.half}); longs never count on the way up (${cum.up0})`);
  const lvc = () => p.evaluate(() => { const o = document.querySelector('#lvR [data-lvcum]'); return { t: o.textContent, q: o.dataset.lvq, g: !document.querySelector('#lvR .lvcum-g').hidden }; });
  const c0 = await lvc(); ok(/^Up to .*shorts liquidated ≈ \$.* · Down to .*longs liquidated ≈ \$.*to the largest cluster/.test(c0.t) && !c0.g, `default: to each side's largest cluster (${c0.t})`);
  await p.evaluate(() => document.querySelector('#lvR .lhm-box').scrollIntoView({ block: 'center' })); const bx = await (await p.$('#lvR .lhm-box')).boundingBox(); await p.mouse.move(bx.x + bx.width * 0.7, bx.y + bx.height * 0.85); await p.waitForTimeout(200);
  const c1 = await lvc(); ok(/^Down to .* \(−[\d.]+%\): longs liquidated ≈ \$/.test(c1.t) && c1.g, `pointing low on the map: ${c1.t}`);
  const want = await p.evaluate((q) => { const C = HLQ.cur, H = hlqModel(C.x, C.d, C.lastP, C.ext, C.live); return lvCumLine(H.bands.filter((b) => !b.hit), C.lastP, q); }, +c1.q);
  ok(c1.t === want, 'the line is the total of the live (not reached) long bands down to that price');
  await p.evaluate(() => { lvTick.at = 0; hlqDraw(HLQ.cur.lastP); }); const c2 = await lvc(); ok(c2.q === c1.q && c2.g, 'kept across a redraw');
  await p.mouse.move(5, 5); await p.waitForTimeout(150); const c3 = await lvc(); ok(/to the largest cluster/.test(c3.t) && !c3.q && !c3.g, `leaving the map restores the default (the live price can move it: ${c3.t})`);
  // 2) live tick 3 % lower: the price line moves on both maps, the -2.5 % long bin (mid -2.75 %) is now reached
  const before = { now: r.nowTop, est: r.estTop };
  await p.evaluate((v) => { lvTick.at = 0; tokBySym("BTC").price = v; S.live.onTick(v); }, mark * 0.97); await p.waitForTimeout(300); const r2 = await read(p);
  ok(r2.nowTop !== before.now && r2.now === await p.evaluate((v) => px(v), mark * 0.97), `live tick moves the on-chain price line to ${r2.now}`);
  // the Estimated map is built around the current price, so its price line stays centred; the redraw shows in its price label (v108)
  ok(r2.estTop && r2.estNum === r2.now, `the Estimated map is redrawn at the live price (label ${r2.estNum}, live ${r2.now})`);
  ok(r2.bands.filter((x) => x.x && !x.s).length === 2, 'the long level the live price crossed is now faded too');
  ok(r.ow <= 0 && !errs.length, `no sideways scroll, no page errors ${errs[0] || ''}`); await c.close(); }

// 3) phone TH, low coverage: flagged, two chip columns, no sideways scroll
{ const { c, p, errs } = await open(390, 'th', 12); await p.waitForSelector('#lvR [data-hlqks]', { timeout: 30000 }); const r = await read(p);
  ok(r.chips[1][0] === 'low', `low coverage flagged (${r.chips[1][2]})`);
  ok(r.cols === 2 && r.ow <= 0, `phone: 2 chip columns, no sideways scroll (${r.ow})`);
  ok(/Long liq/.test(r.chips[2][1]) && /ข้อมูลเมื่อ \d+ นาทีก่อน/.test(r.age), 'Thai labels and snapshot age');
  ok(!errs.length, `no page errors ${errs[0] || ''}`); await c.close(); }

// 4) coin missing from the file: the Smart Money panel ladder (or its "not available" note), never an empty map
{ const { c, p, errs } = await open(1280, 'en', 31, () => ({ ETH: FIX(3000, 20).coins.BTC })); await p.waitForTimeout(2500); const t = await p.evaluate(() => document.querySelector('#lvR').innerText);
  ok(!(await p.$('#lvR [data-hlqks]')) && (/Real · Hyperliquid tracked wallets|not available for this token/.test(t)), `missing coin -> panel fallback (${t.slice(0, 70)})`);
  ok(!errs.length, `no page errors ${errs[0] || ''}`); await c.close(); }
// 5) v93 live layer: three hot accounts. 0xa (long $100M in the -1 % bin) moved its liquidation to -1.5 % and grew to $120M; 0xb (short
//    $200M in the +8.5 % bin) closed; 0xc (short $90M) fails to answer and keeps its snapshot. Shorts sit 2.75 % above (S bin 5).
{ const HOT = (fx) => { fx.addrs = ['0xa', '0xb', '0xc']; const x = fx.coins.BTC; x.S = [[1, 9e7], [5, 2e8], [7, 1.2e8], [17, 2e8]]; x.short = 6.6e8;
    x.hot = [[0, 0, 1e8, -2], [1, 1, 2e8, 17], [2, 1, 9e7, 1]]; x.hotN = 3; x.hotShare = 25.5; };
  const pos = (coin, szi, v, liq) => ({ position: { coin, szi: String(szi), positionValue: String(v), liquidationPx: liq == null ? null : String(liq) } });
  const chs = (u, mark) => u === '0xa' ? { assetPositions: [pos('BTC', 1, 1.2e8, mark * 0.985), pos('ETH', -5, 5e7, 4000)] } : u === '0xb' ? { assetPositions: [pos('ETH', 2, 1e6, 100)] } : null;
  const { c, p, errs, mark } = await open(1280, 'en', 31.4, null, HOT, chs); await p.waitForSelector('#lvR [data-hlqlive]', { timeout: 30000 });
  const L = await p.evaluate(() => { const C = HLQ.cur, H = hlqModel(C.x, C.d, C.lastP, C.ext, C.live), f = (s, i) => H.bands.find((b) => b.s === s && Math.abs(b.lo / C.x.mark - 1 - i * 0.005) < 1e-9);
    return { ok: C.live.ok, n: C.live.n, l3: f(0, -3), l2: f(0, -2), s17: f(1, 17), s1: f(1, 1), s5: f(1, 5), line: document.querySelector('#lvR [data-hlqlive]').textContent, call: document.querySelector('#lvR [data-hlqcall]').dataset.lvcall }; });
  ok(L.ok === 2 && L.n === 3, `live: 2 of 3 hot accounts answered (${L.ok}/${L.n})`);
  ok(L.l3 && L.l3.v === 1.2e8 && !L.l3.hit && L.l3.fresh && !L.l2, `the moved long is at its new level, live and not faded; its old bin is gone (${L.l3 && L.l3.v})`);
  ok(!L.s17, 'the closed short left the +8.5 % bin');
  ok(L.s1 && L.s1.v === 9e7 && L.s1.hit, 'the account that failed keeps its snapshot part (still faded as reached)');
  ok(/Live: the 3 largest accounts on this coin \(25\.5% of the tracked amount\) re-read \d+ s ago \(1 did not answer, kept from the snapshot\)/.test(L.line), `status line: ${L.line}`);
  ok(L.call === 'both', `shorts +2.75 % and longs -2.75 % -> the reading names both sides (${L.call})`);
  const read2 = await p.evaluate(async () => { HLQ.cur.live.at = 0; await hlqLive(); return { at: Date.now() - HLQ.cur.live.at < 5e3 }; });
  ok(read2.at, 're-read refreshes the live time');
  ok(!errs.length, `no page errors ${errs[0] || ''}`); await c.close(); }

// 6) v93 snapshot 4 h old: age in hours with a warning; the largest short cluster at +20 % is inside the chart
{ const { c, p, errs, mark } = await open(1280, 'en', 31.4, null, (fx) => { fx.updated = new Date(Date.now() - 4 * 36e5).toISOString(); fx.coins.BTC.S = [[1, 2e7], [40, 9e8]]; fx.coins.BTC.short = 9.2e8 + 4e7 - 4e7; });
  await p.waitForSelector('#lvR [data-hlqks]', { timeout: 30000 }); const r = await read(p);
  ok(/snapshot 4\.0 h ago · older than 3 h/.test(r.age) && await p.$('#lvR [data-hlqold]'), `old snapshot flagged in hours: ${r.age}`);
  ok(r.bands.some((x) => x.s && x.t.includes('900')), 'the +20 % short cluster is drawn (inside the chart range)');
  ok(!(await p.$('#lvR [data-hlqlive]')), 'no hot list in the file -> no live line');
  ok(!errs.length, `no page errors ${errs[0] || ''}`); await c.close(); }
await b.close();
console.log(`PASS hlliq-ui: ${n} checks (real prices, reached levels faded, live price on both maps, coverage, fallback, phone TH, live hot accounts, old snapshot)`);
