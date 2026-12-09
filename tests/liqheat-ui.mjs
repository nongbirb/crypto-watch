// v96 Liquidation heatmap over time, in Chromium with live venue data (the Leverage tab needs the exchanges):
//  - the Heatmap map is the first, selected tab; it draws hourly candles from one of the coin's venues over the OI window;
//  - 1D / 3D / 7D change the hours drawn; the contrast slider changes the scale; pointing at a cell shows its hour, price and USD;
//  - a live tick moves the current candle and closes the levels it reaches; the Estimated map gets the same hourly highs and lows;
//  - phone 390 TH: 340px tall, no sideways scroll. Usage: node tests/liqheat-ui.mjs [baseUrl]
import assert from 'node:assert/strict';
import { chromium } from '../node_modules/playwright-core/index.mjs';
const B = process.argv[2] || 'http://localhost:8787/';
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok', m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
async function open(w, lang) {
  const c = await b.newContext({ viewport: { width: w, height: 900 }, serviceWorkers: 'block', isMobile: w < 600, hasTouch: w < 600 });
  await c.addInitScript((l) => localStorage.setItem('cw-lang', l), lang);
  const p = await c.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(B + 'index.html#/markets/BTC'); await p.waitForSelector('[data-tab="lev"]', { timeout: 90000 }); await p.click('[data-tab="lev"]');
  await p.waitForFunction(() => typeof LX !== 'undefined' && LX.G && LX.K && LX.K.length > 24, null, { timeout: 90000 });
  return { c, p, errs };
}
// 1) desktop EN
{ const { c, p, errs } = await open(1280, 'en');
  const a = await p.evaluate(() => ({ tab: document.querySelector('[data-lvtab="heat"]').getAttribute('aria-selected'), first: document.querySelector('.lvtabs [role=tab]').dataset.lvtab, src: LX.src, K: LX.K.length, lv: LX.L.lv.length, W: LX.G.W,
    hourly: LX.K.every((k, i) => !i || k.t - LX.K[i - 1].t === 36e5), legend: document.querySelector('[data-lxsrc]').textContent, max: document.querySelector('[data-lxmax]').textContent,
    rows: S.lvM.agg.length, wicks: S.lvM.agg.filter((x) => x.lo != null).length }));
  ok(a.first === 'heat' && a.tab === 'true', 'Heatmap is the first tab and is selected');
  ok(a.K > 48 && a.hourly && a.lv > 0, `${a.K} hourly candles, ${a.lv} levels (${a.legend})`);
  ok(a.W === Math.min(72, a.K), `3D by default: ${a.W} hours drawn`);
  ok(/More \(\$[\d.,]+[KMB]?\+ in a cell\)/.test(a.max), `legend scale: ${a.max}`);
  ok(!a.src || a.wicks > a.rows * 0.8, `the Estimated map gets the same hourly highs / lows (${a.wicks} of ${a.rows} rows)`);
  await p.click('[data-lxspan="24"]'); const w1 = await p.evaluate(() => LX.G.W); await p.click('[data-lxspan="168"]'); const w7 = await p.evaluate(() => [LX.G.W, LX.K.length]);
  ok(w1 === 24 && w7[0] === Math.min(168, w7[1]) && await p.evaluate(() => document.querySelector('[data-lxspan="168"]').getAttribute('aria-pressed')) === 'true', `1D -> ${w1} hours, 7D -> ${w7[0]} hours`);
  const s0 = await p.evaluate(() => document.querySelector('[data-lxmax]').textContent); await p.fill('[data-lxctr]', '2.5'); await p.dispatchEvent('[data-lxctr]', 'input');
  ok(await p.evaluate(() => document.querySelector('[data-lxmax]').textContent) !== s0, 'contrast slider changes the scale');
  // a cell with a level: find one and point at it
  const tgt = await p.evaluate(() => { const G = LX.G; for (let c = G.W - 1; c >= 0; c--) for (let r = 0; r < G.R; r++) if (G.gL[c * G.R + r] + G.gS[c * G.R + r] > 0) { const cv = document.querySelector('[data-lxcv]'); cv.scrollIntoView({ block: 'center' }); const R = cv.getBoundingClientRect(); return { x: R.left + (c + 0.5) * G.pw / G.W, y: R.top + G.top + (r + 0.5) * G.ph / G.R, c, r }; } return null; });
  ok(tgt, 'the grid has cells with levels');
  await p.mouse.move(tgt.x, tgt.y); await p.waitForTimeout(150);
  const tip = await p.evaluate(() => { const t = document.querySelector('[data-lxtip]'); return { h: t.hidden, txt: t.innerText, c: +t.dataset.lxc, r: +t.dataset.lxr, c0: LX.G.c0 }; });
  ok(!tip.h && /Price \$/.test(tip.txt) && /(Longs|Shorts) liquidated here ≈ \$/.test(tip.txt) && /O \$.* H \$.* L \$.* C \$/.test(tip.txt) && tip.c - tip.c0 === tgt.c && tip.r === tgt.r, `tooltip: ${tip.txt.replace(/\n/g, ' · ')}`);
  await p.mouse.move(2, 2); ok(await p.evaluate(() => document.querySelector('[data-lxtip]').hidden), 'leaving hides the tooltip');
  // live tick 2 % under the current low: the current candle reaches it and every long level above it closes
  const lt = await p.evaluate(() => { const K = LX.K, last = K[K.length - 1], v = Math.min(...K.slice(-2).map((k) => k.l)) * 0.98; lvTick.at = 0; tokBySym('BTC').price = v; S.live.onTick(v);
    const L = LX.L.lv.filter((l) => !l.s && l.e === Infinity), n2 = LX.K.length; return { v, low: LX.K[n2 - 1].l, c: LX.K[n2 - 1].c, aliveAbove: L.filter((l) => l.px >= v).length, closedNow: LX.L.lv.filter((l) => !l.s && l.e === n2 - 1).length }; });
  ok(lt.low === lt.v && lt.c === lt.v && lt.aliveAbove === 0, `live tick: the current candle low is the live price; no long level above it stays open (${lt.closedNow} closed this hour)`);
  // v97 real positions (data/hlh): the source toggle, filled hours, the snapshot in the tooltip, kept for the next coin
  await p.click('[data-lxspan="72"]'); await p.click('[data-lxmode="real"]'); await p.waitForFunction(() => LX.mode === 'real' && LX.G && LX.G.src, null, { timeout: 30000 });
  const rm = await p.evaluate(() => ({ n: LX.R.snaps.length, filled: LX.G.src.filter(Boolean).length, W: LX.G.W, txt: document.querySelector('[data-lxsrc]').textContent, pressed: document.querySelector('[data-lxmode="real"]').getAttribute('aria-pressed'),
    cells: (() => { let k = 0; for (let i = 0; i < LX.G.gL.length; i++) if (LX.G.gL[i] + LX.G.gS[i] > 0) k++; return k; })() }));
  ok(rm.n > 0 && rm.filled > 0 && rm.cells > 0 && rm.pressed === 'true' && /real positions of the largest 5,000 Hyperliquid accounts, \d+ hourly snapshots/.test(rm.txt), `real mode: ${rm.n} snapshots, ${rm.filled} of ${rm.W} hours filled, ${rm.cells} cells (${rm.txt})`);
  const tg2 = await p.evaluate(() => { const G = LX.G; for (let c = G.W - 2; c >= 0; c--) for (let r = 0; r < G.R; r++) if (G.gL[c * G.R + r] + G.gS[c * G.R + r] > 0) { const cv = document.querySelector('[data-lxcv]'); cv.scrollIntoView({ block: 'center' }); const R = cv.getBoundingClientRect(); return { x: R.left + (c + 0.5) * G.pw / G.W, y: R.top + G.top + (r + 0.5) * G.ph / G.R }; } return null; });
  await p.mouse.move(tg2.x, tg2.y); await p.waitForTimeout(150); const t2 = await p.evaluate(() => document.querySelector('[data-lxtip]').innerText);
  ok(/Snapshot [A-Z][a-z]{2} \d+/.test(t2) && /liquidated here ≈ \$/.test(t2), `real tooltip names its snapshot: ${t2.replace(/\n/g, ' · ')}`);
  await p.click('.chips [data-sel="ETH"]').catch(() => p.evaluate(() => { location.hash = '#/markets/ETH'; })); await p.waitForFunction(() => LX.sym === 'ETH' && LX.G && document.querySelector('[data-lxmode="real"]'), null, { timeout: 90000 });
  ok(await p.evaluate(() => LX.mode === 'real' && LX.R.sym === 'ETH' && document.querySelector('[data-lxmode="real"]').getAttribute('aria-pressed') === 'true'), 'the source choice is kept for the next coin');
  ok(!errs.length, `no page errors ${errs[0] || ''}`); await c.close(); }
// 2) phone TH
{ const { c, p, errs } = await open(390, 'th');
  const r = await p.evaluate(() => ({ h: document.querySelector('[data-lxcv]').getBoundingClientRect().height, ow: document.documentElement.scrollWidth - document.documentElement.clientWidth, leg: document.querySelector('[data-lxmax]').textContent, tab: document.querySelector('[data-lvtab="heat"]').textContent }));
  ok(r.h === 340 && r.ow <= 0, `phone: 340px tall, no sideways scroll (${r.ow})`);
  ok(/มาก \(ช่องละ \$/.test(r.leg) && r.tab === 'Heatmap', `Thai legend: ${r.leg}`);
  await p.evaluate(() => document.querySelector('[data-lxcv]').scrollIntoView({ block: 'center' })); const cv = await (await p.$('[data-lxcv]')).boundingBox(); await p.touchscreen.tap(cv.x + cv.width * 0.5, cv.y + cv.height * 0.5); await p.waitForTimeout(150);
  ok(await p.evaluate(() => !document.querySelector('[data-lxtip]').hidden && /ราคา \$/.test(document.querySelector('[data-lxtip]').innerText)), 'tap shows the tooltip in Thai');
  ok(!errs.length, `no page errors ${errs[0] || ''}`); await c.close(); }
await b.close();
console.log(`PASS liqheat-ui: ${n} checks (first tab, candles, spans, contrast, tooltip, live tick, Estimated wicks, real positions, phone TH)`);
