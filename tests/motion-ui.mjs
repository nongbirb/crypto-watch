// v105 motion engine: with motion forced on, every page settles fully visible, the menu pills sit on the active item,
// scroll-reveal never leaves on-screen content hidden, no page errors; reduced motion and automated browsers keep it off.
import { chromium, devices } from '../node_modules/playwright-core/index.mjs';
import assert from 'node:assert/strict';
const B = process.argv[2] || process.env.U || 'http://localhost:8787/';
const ok = (c, m) => { assert.ok(c, m); console.log('ok  ', m); };
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const visibleStuck = (p) => p.evaluate(() => [...document.querySelectorAll('#main .card,#main .sec,#main section,#main tbody tr,#main .page-h')].filter((e) => { const r = e.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0 && r.width > 0 && parseFloat(getComputedStyle(e).opacity) < 0.99; }).length);
for (const [nm, o] of [['desk', { viewport: { width: 1280, height: 820 } }], ['phone', { ...devices['iPhone 13'], deviceScaleFactor: 1 }]]) {
  const c = await b.newContext({ ...o, serviceWorkers: 'block' }); await c.addInitScript(() => localStorage.setItem('cw-motion', '1'));
  const p = await c.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(B + '#/markets'); await p.waitForTimeout(4000);
  ok(await p.evaluate(() => document.documentElement.classList.contains('mo-on')), `${nm}: motion on when forced`);
  for (const r of ['smart', 'onchain/bridges', 'record', 'breadth', 'watchlist', 'markets/BTC']) {
    await p.evaluate((h) => { location.hash = '#/' + h; }, r); await p.waitForTimeout(3500);
    ok((await visibleStuck(p)) === 0, `${nm} ${r}: everything on screen is fully visible after the entrance`);
    const pill = await p.evaluate((ph) => { const pl = document.querySelector(ph ? '.mo-tpill' : '.mo-spill'), a = ph ? document.querySelector('#tabBar a[aria-current=page] svg, #tabBar .tb-more.on svg') : [...document.querySelectorAll('#sideNav a[aria-current=page]')].pop(); if (!pl || !a) return null; const r1 = pl.getBoundingClientRect(), r2 = a.getBoundingClientRect(); return Math.abs((r1.left + r1.width / 2) - (r2.left + r2.width / 2)) + Math.abs((r1.top + r1.height / 2) - (r2.top + r2.height / 2)); }, nm === 'phone');
    ok(pill != null && pill < 4, `${nm} ${r}: menu pill centred on the active item (off by ${pill})`);
  }
  // v107: changing the chart timeframe crossfades from the old chart to the new one
  await p.waitForSelector('#pcw[data-pc-bars]', { timeout: 30000 });
  const tf = await p.evaluate(() => { const w = document.querySelector('#pcw'); w.scrollIntoView({ block: 'center' }); return w.dataset.pcTf === '4H' ? '1d' : '4h'; });
  await p.waitForTimeout(400); await p.click(`[data-ptf="${tf}"]`);
  await p.waitForTimeout(150); ok(await p.evaluate(() => document.querySelectorAll('.mo-snap').length === 1), `${nm}: timeframe change holds the old chart while the new one loads`);
  await p.waitForTimeout(3000);
  ok(await p.evaluate(() => !document.querySelector('.mo-snap') && !MO.fade), `${nm}: the old chart has faded away`);
  // v116: only the changed digits move (slide + fade, direction follows the change) and the text stays readable
  const od = await p.evaluate(() => { const el = document.querySelector('.dh [data-px]'); moNum(el, '$12,345.0'); moNum(el, '$12,349.6'); const up = [el.textContent, el.querySelectorAll('.od-d').length, !!el.querySelector('.od-dn')];
    moNum(el, '$12,301.6'); return [...up, el.querySelectorAll('.od-d').length, !!el.querySelector('.od-dn')]; });
  ok(od[0] === '$12,345.0$12,349.6'.slice(9) && od[1] === 2 && !od[2] && od[3] === 2 && od[4], `${nm}: live number changes (${od})`);
  await p.evaluate(() => { location.hash = '#/smart'; }); await p.waitForTimeout(3500);
  for (let i = 0; i < 14; i++) { await p.mouse.wheel(0, 600); await p.waitForTimeout(200); } await p.waitForTimeout(1800);
  ok(await p.evaluate(() => [...document.querySelectorAll('.mo-hid')].filter((e) => { const r = e.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0; }).length) === 0, `${nm}: scroll reveal leaves nothing hidden on screen`);
  ok(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, `${nm}: no sideways scroll`);
  ok(errs.length === 0, `${nm}: no page errors ${errs.join(' | ')}`);
  await c.close();
}
for (const [nm, init, cs] of [['reduced motion', () => localStorage.setItem('cw-motion', ''), 'reduce'], ['automated browser default', () => {}, 'no-preference']]) {
  const c = await b.newContext({ viewport: { width: 1280, height: 820 }, reducedMotion: cs, serviceWorkers: 'block' }); await c.addInitScript(init);
  const p = await c.newPage(); await p.goto(B + '#/markets'); await p.waitForTimeout(2500);
  ok(!(await p.evaluate(() => document.documentElement.classList.contains('mo-on'))) && (await p.evaluate(() => !document.getElementById('moBar'))), `${nm}: motion stays off`);
  await c.close();
}
await b.close(); console.log('motion-ui passed');
