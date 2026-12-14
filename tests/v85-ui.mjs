// v85 in Chromium. Usage: node tests/v85-ui.mjs [baseUrl]
//  - chart: pointing shows the cursor's own price in a tag beside the pointer (= the price scale at that height), while the magnet keeps
//    the candle's price on the right axis; in the RSI pane the tag reads the RSI scale; on a phone drag the tag sits above the finger;
//  - Rotation weekly: a week with under 3 days so far is not drawn as a live point (a note says so); from day 3 it is;
//  - Big Picture: the ✓ / ⚠ line under each light = the file's split-half check; a light kept from the last run says so; each section
//    shows its data date, amber when old;
//  - Screener / coin chips: a coin under a year old is ranked against all coins (rvx);
//  - no page errors.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium, devices } from '../node_modules/playwright-core/index.mjs';
const B = process.argv[2] || process.env.U || 'http://localhost:8787/';
const ROT = JSON.parse(fs.readFileSync('data/rotation.json', 'utf8')), BP = JSON.parse(fs.readFileSync('data/bigpicture.json', 'utf8')), VOL = JSON.parse(fs.readFileSync('data/vol.json', 'utf8'));
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok', m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const num = (s) => parseFloat(String(s).replace(/[^0-9.\-−]/g, '').replace('−', '-'));
/* ---------- chart cursor tag ---------- */
{ const c = await b.newContext({ viewport: { width: 1280, height: 1000 }, serviceWorkers: 'block' }); await c.addInitScript(() => { localStorage.setItem('cw-lang', 'en'); localStorage.setItem('cw-sel', 'HYPE'); localStorage.setItem('cw-ind', JSON.stringify({ ma: true, vol: true, rsi: true })); });
  const p = await c.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(B + 'index.html#/markets'); await p.waitForSelector('#tabBody canvas', { timeout: 60000 }); await p.waitForTimeout(2000);
  const el = await p.$('#tabBody'); await el.scrollIntoViewIfNeeded(); await p.waitForTimeout(300);
  const pane = async (i) => p.evaluate((ix) => { const ps = [...document.querySelectorAll('#tabBody table tr td:nth-child(2) canvas')].map((cv) => cv.getBoundingClientRect()).filter((r) => r.height > 30); const r = ps[ix]; return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : null; }, i);
  const P0 = await pane(0); ok(P0 && P0.h > 100, 'price pane found');
  for (const fy of [0.25, 0.6]) { const X = P0.x + P0.w * 0.55, Y = P0.y + P0.h * fy; await p.mouse.move(X, Y); await p.waitForTimeout(250);
    const r = await p.evaluate(() => { const t = document.querySelector('.pc-ctag'), h = document.querySelector('.pc-hl:not([hidden]) span'); if (!t || t.hidden) return null; const b2 = t.getBoundingClientRect(); return { tag: t.textContent, hl: h && h.textContent, x: b2.x, y: b2.y, w: b2.width, h: b2.height }; });
    ok(r && Number.isFinite(num(r.tag)) && r.hl && Number.isFinite(num(r.hl)), `pointing at ${Math.round(fy * 100)}% of the price pane: cursor tag ${r && r.tag}, candle tag on the axis ${r && r.hl}`);
    ok(Math.hypot(r.x + r.w / 2 - X, r.y + r.h / 2 - Y) < 70, `the cursor tag sits beside the pointer (${Math.round(Math.hypot(r.x + r.w / 2 - X, r.y + r.h / 2 - Y))}px)`); }
  // higher on the pane = a higher cursor price; the tag follows the scale, not the candle
  await p.mouse.move(P0.x + P0.w * 0.5, P0.y + P0.h * 0.2); await p.waitForTimeout(200); const hi = num(await p.$eval('.pc-ctag', (e) => e.textContent));
  await p.mouse.move(P0.x + P0.w * 0.5, P0.y + P0.h * 0.8); await p.waitForTimeout(200); const lo = num(await p.$eval('.pc-ctag', (e) => e.textContent)); ok(hi > lo, `higher on the chart reads a higher price (${hi} > ${lo})`);
  const P2 = await pane(2) || await pane(1); if (P2) { await p.mouse.move(P2.x + P2.w * 0.5, P2.y + P2.h * 0.5); await p.waitForTimeout(250); const v = num(await p.$eval('.pc-ctag', (e) => e.textContent)); ok(v >= -5 && v <= 105, `in the RSI pane the tag reads the RSI scale (${v})`); }
  await p.mouse.move(5, 5); await p.waitForTimeout(200); ok(await p.evaluate(() => document.querySelector('.pc-ctag').hidden), 'leaving the chart hides the tag');
  ok(errs.length === 0, `chart: no page errors ${errs.join(' | ')}`); await c.close(); }
{ const c = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' }); await c.addInitScript(() => { localStorage.setItem('cw-lang', 'th'); localStorage.setItem('cw-sel', 'HYPE'); });
  const p = await c.newPage(); await p.goto(B + 'index.html#/markets'); await p.waitForSelector('#tabBody canvas', { timeout: 60000 }); await p.waitForTimeout(2000);
  await p.evaluate(() => { const r = document.querySelector('#tabBody').getBoundingClientRect(); scrollTo(0, scrollY + r.top - 120); }); await p.waitForTimeout(300);
  const r0 = await p.evaluate(() => { const cv = [...document.querySelectorAll('#tabBody table tr td:nth-child(2) canvas')].map((x) => x.getBoundingClientRect()).filter((r) => r.height > 100)[0]; return { x: cv.x, y: cv.y, w: cv.width, h: cv.height }; });
  const cdp = await c.newCDPSession(p), X = r0.x + r0.w * 0.5, Y = r0.y + r0.h * 0.6;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: X, y: Y }] }); await p.waitForTimeout(700); await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: X + 8, y: Y + 3 }] }); await p.waitForTimeout(300);
  const t = await p.evaluate(() => { const e = document.querySelector('.pc-ctag'); if (!e || e.hidden) return null; const r = e.getBoundingClientRect(); return { b: r.bottom, cls: e.className, txt: e.textContent }; });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  ok(t && /touch/.test(t.cls) && t.b <= Y - 30, `phone drag: the cursor tag (${t && t.txt}) sits above the finger (bottom ${t && Math.round(t.b)} vs finger ${Math.round(Y)})`); await c.close(); }
/* ---------- Rotation weekly live: from day 3 ---------- */
for (const [days, drawn] of [[2, false], [4, true]]) { const V = ROT.views['BTC.w'], c = await b.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  const L = { schema: 1, updated: new Date(Date.now() - 6e5).toISOString(), views: { 'BTC.w': { base: V.asof, t: V.asof + 7 * D0(), n: days, coins: Object.fromEntries(V.coins.map((x) => [x.s, [100.5, 100.5, 1, 1, 1]])) } }, px: {} };
  await c.route('**/data/rotation-live.json*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(L) }));
  await c.addInitScript(() => { localStorage.setItem('cw-lang', 'en'); localStorage.setItem('cw-rot', JSON.stringify({ tf: 'w', lens: 'BTC', cat: 'all', lv: true })); });
  const p = await c.newPage(); await p.goto(B + 'index.html#/rotation'); await p.waitForSelector('.ro-svg', { timeout: 60000 }); await p.waitForTimeout(500);
  const r = await p.evaluate(() => ({ lv: roView().coins.some((x) => x.lv), note: (document.querySelector('.ro-early') || {}).textContent || '', pill: !!document.querySelector('[data-rolv]') }));
  ok(drawn ? r.lv && !r.note && r.pill : !r.lv && /2 days so far/.test(r.note) && !r.pill, `weekly, ${days} days into the week: ${drawn ? 'live point drawn' : 'no live point, a note says why'}`); await c.close(); }
function D0() { return 864e5; }
/* ---------- Big Picture: stability, carried, dates ---------- */
for (const carried of [false, true]) { const d = JSON.parse(JSON.stringify(BP)); d.lights.forEach((l) => { delete l.carried; }); if (carried) { d.lights[0].carried = true; d.liq.w = d.liq.w.map(([t, v]) => [t - 40 * 864e5, v]); }
  const c = await b.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' }); await c.route('**/data/bigpicture.json*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(d) }));
  await c.addInitScript(() => localStorage.setItem('cw-lang', 'th')); const p = await c.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(B + 'index.html#/bigpicture'); await p.waitForSelector('.bp-lights', { timeout: 30000 }); await p.waitForTimeout(400);
  const r = await p.evaluate(() => ({ stab: [...document.querySelectorAll('.bp-light')].map((e) => { const s = e.querySelector('.bp-stab'); return s ? (s.classList.contains('ok') ? 'ok' : 'no') : null; }), old: [...document.querySelectorAll('.bp-light')].map((e) => !!e.querySelector('.bp-old')), dates: [...document.querySelectorAll('.bp-sec')].map((s) => { const a = s.querySelector('.bp-asofs'); return a ? (a.classList.contains('old') ? 'old' : 'ok') : null; }), yr: document.querySelector('.bp-light[data-bpgo="bp-cycle"] .bp-btl').textContent }));
  const want = d.lights.map((l) => (l.bt && l.bt.halves && l.bt.halves.stable != null ? (l.bt.halves.stable ? 'ok' : 'no') : null));
  if (!carried) { ok(JSON.stringify(r.stab) === JSON.stringify(want), `Big Picture: ✓/⚠ lines = the file (${r.stab.join(' ')})`); ok(/1 ปี/.test(r.yr), `BTC valuation judged over a year: "${r.yr}"`); ok(r.dates.slice(0, 5).every((x) => x === 'ok'), `each section shows its data date (${r.dates.join(' ')})`); ok(r.old.every((x) => !x), 'no light marked as last run\'s'); }
  else { ok(r.old[0] && r.old.slice(1).every((x) => !x), 'a light kept from the last run says so'); ok(r.dates[0] === 'old', 'an old liquidity section turns amber'); }
  ok(errs.length === 0, `Big Picture${carried ? ' (carried)' : ''}: no page errors ${errs.join(' | ')}`); await c.close(); }
/* ---------- young coins ranked against all coins ---------- */
{ const young = Object.entries(VOL.coins).find(([s, x]) => x.rvp == null && x.rvx != null && s === 'MON') || Object.entries(VOL.coins).find(([, x]) => x.rvp == null && x.rvx != null);
  if (young) { const c = await b.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' }); await c.route('https://api.coingecko.com/**', (r) => r.abort()); await c.addInitScript((s) => { localStorage.setItem('cw-lang', 'en'); localStorage.setItem('cw-sel', s); localStorage.removeItem('kms-screener'); }, young[0]);
    const p = await c.newPage(); await p.goto(B + 'index.html#/markets'); await p.waitForSelector('#dLinks .dl', { timeout: 30000 }).catch(() => {});
    const chip = await p.evaluate(() => (document.querySelector('#dLinks [data-volto]') || {}).textContent || '');
    if (JSON.parse(fs.readFileSync('tokens.json', 'utf8')).tokens.some((x) => x.symbol === young[0])) ok(chip.includes(`${young[1].rvx}/100 among all coins`), `${young[0]} (under a year): chip ranks it against all coins (${chip.replace(/\s+/g, ' ')})`);
    await p.goto(B + 'index.html#/screener'); await p.waitForSelector('#scp table', { timeout: 30000 }); await p.waitForTimeout(300);
    const bar = await p.evaluate((s) => { const tr = [...document.querySelectorAll('#scp tbody tr')].find((x) => x.querySelector('.tok b').textContent === s); const v = tr && tr.querySelector('.sc-vb'); return v ? { x: v.classList.contains('x'), t: v.title } : null; }, young[0]);
    ok(bar && bar.x && /every coin/.test(bar.t), `${young[0]}: the Screener bar is the cross-coin rank, marked as such`); await c.close(); } }
await b.close(); console.log(`PASS v85-ui: ${n} checks`);
