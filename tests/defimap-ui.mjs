// v87 DeFi map page in Chromium, desktop + phone, EN + TH. Usage: node tests/defimap-ui.mjs [baseUrl]
//  - menu: DeFi map first in the DeFi group; families (MON / dollars / ETH / BTC) with their path counts = the file;
//  - the map: desktop columns (you hold -> step 1 -> you get -> step 2) with curves; phones the same top to bottom; tapping an app or a
//    token keeps only the paths through it, tapping again shows all;
//  - path cards = the file (rate, base vs incentives, risk, steps, reasons), sorted by rate or by risk, risk filter, 8 then "Show all";
//  - simulate = the library's simulator on the file's history (30 / 90 / 180 days); compare up to 3 paths side by side, remembered;
//  - no sideways scroll; no page errors.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from '../node_modules/playwright-core/index.mjs';
import { simulate } from '../scripts/defimap-lib.mjs';
const B = process.argv[2] || process.env.U || 'http://localhost:8787/';
const D = JSON.parse(fs.readFileSync('data/defimap.json', 'utf8'));
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok', m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const pct = (v) => `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}%`, of = (f) => D.paths.filter((p) => p.fam === f), rk = { low: 0, mid: 1, high: 2 };
for (const [vp, nm] of [[{ width: 1280, height: 950 }, 'desktop'], [{ width: 390, height: 844 }, 'phone']]) for (const lang of ['en', 'th']) {
  const tag = `${nm}-${lang}`, ph = nm === 'phone', c = await b.newContext({ viewport: vp, serviceWorkers: 'block', hasTouch: ph });
  await c.addInitScript((l) => { if (sessionStorage.getItem('i')) return; sessionStorage.setItem('i', 1); localStorage.setItem('cw-lang', l); localStorage.removeItem('cw-defimap'); }, lang);
  const p = await c.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(B + 'index.html#/markets'); await p.waitForTimeout(300);
  if (ph) { await p.click('#tabBar .tb-more'); const after = await p.evaluate(() => { const s = [...document.querySelectorAll('#gearMenu .gm-sep')].find((x) => x.textContent === 'DeFi'); const a = s && s.nextElementSibling; return a && [a.getAttribute('href'), a.nextElementSibling && a.nextElementSibling.getAttribute('href')]; }); ok(after && after[0] === '#/defimap' && after[1] === '#/delta', `${tag} DeFi group: DeFi map, then Delta-neutral`); await p.keyboard.press('Escape'); }
  else { const nav = await p.$$eval('.nav a[href^="#/"]', (a) => a.map((x) => x.getAttribute('href'))); ok(nav.indexOf('#/defimap') >= 0 && nav.indexOf('#/defimap') + 1 === nav.indexOf('#/delta'), `${tag} sidebar: DeFi map, then Delta-neutral`); }
  await p.goto(B + 'index.html#/defimap'); await p.waitForSelector('.dm-card', { timeout: 30000 }); await p.waitForTimeout(400);
  const fams = await p.$$eval('[data-dmfam]', (e) => e.map((x) => [x.dataset.dmfam, x.querySelector('.mut').textContent])); ok(JSON.stringify(fams) === JSON.stringify(['MON', 'USD', 'ETH', 'BTC'].map((f) => [f, String(of(f).length)])), `${tag} families with their path counts (${fams.map((x) => x.join(' ')).join(', ')})`);
  // map
  if (ph) ok(await p.evaluate(() => !!document.querySelector('.dm-vmap') && !document.querySelector('.dm-map')), `${tag} phones: the map runs top to bottom`);
  else { await p.waitForFunction(() => document.querySelectorAll('.dm-edges path').length > 0); const m = await p.evaluate(() => ({ cols: document.querySelectorAll('.dm-map .dm-col').length, paths: document.querySelectorAll('.dm-edges path').length })); ok(m.cols === 4 && m.paths >= 3, `${tag} map: 4 columns, ${m.paths} curves`); }
  const cards = async () => p.$$eval('.dm-card', (e) => e.map((x) => ({ id: x.dataset.dmp, rate: x.querySelector('.dm-rate b').textContent, risk: x.querySelector('.dm-risk').className.match(/r-(\w+)/)[1], steps: x.querySelectorAll('.dm-s:not(.swap)').length, why: x.querySelectorAll('.dm-why li').length })));
  let C = await cards(), M = of('MON').slice().sort((a, x) => x.apy - a.apy); ok(C.length === M.length && C.every((x, i) => x.id === M[i].id && x.rate === pct(M[i].apy) && x.risk === M[i].risk && x.steps === M[i].steps.filter((s) => s.id).length && x.why === M[i].why.filter((w) => w !== 'liq' || M[i].loop).length), `${tag} MON cards = the file (${C.map((x) => x.rate).join(' ')})`);
  // tap a node
  const tok = of('MON').find((x) => x.steps.some((s) => s.out && x.steps.filter((y) => y.id).length > 1)); if (tok) { const t0 = tok.steps.find((s) => s.out).out; await p.click(`[data-dmnode="tok:${t0}"]`); await p.waitForTimeout(250); C = await cards(); const want = of('MON').filter((x) => x.steps.some((s) => s.out === t0)); ok(C.length === want.length && C.every((x) => want.some((w) => w.id === x.id)), `${tag} tapping ${t0} keeps the ${want.length} paths through it`); await p.click(`[data-dmnode="tok:${t0}"]`); await p.waitForTimeout(200); ok((await cards()).length === of('MON').length, `${tag} tapping again shows all`); }
  // dollars: 8 then all, risk filter, risk sort
  await p.click('[data-dmfam="USD"]'); await p.waitForTimeout(300); C = await cards(); const U = of('USD').slice().sort((a, x) => x.apy - a.apy);
  ok(C.length === 8 && C.every((x, i) => x.id === U[i].id), `${tag} dollars: the 8 best rates first`); await p.click('[data-dmmore]'); await p.waitForTimeout(250); ok((await cards()).length === U.length, `${tag} "Show all" lists ${U.length}`);
  await p.click('[data-dmrisk="low"]'); await p.waitForTimeout(200); C = await cards(); ok(C.length && C.every((x) => x.risk === 'low') && C.length === Math.min(8, U.filter((x) => x.risk === 'low').length), `${tag} lower-risk filter: ${C.length} paths`); await p.click('[data-dmrisk="all"]');
  await p.click('[data-dmsort="risk"]'); await p.waitForTimeout(200); C = await cards(); ok(C.every((x, i) => i === 0 || rk[C[i - 1].risk] <= rk[x.risk]), `${tag} sorted by least risk`); await p.click('[data-dmsort="apy"]'); await p.waitForTimeout(200);
  // simulate the first card
  C = await cards(); const P0 = D.paths.find((x) => x.id === C[0].id); await p.click(`[data-dmsim="${P0.id}"]`); await p.waitForSelector('#dmSim .dm-simr');
  for (const days of [90, 30]) { if (days !== 90) { await p.click(`[data-dmsimd="${days}"]`); await p.waitForTimeout(200); } const got = await p.$eval('#dmSim .dm-simr', (e) => e.innerText), R = simulate(P0, D.hist, days, 1000, Date.now()); ok(got.includes(`(${R.pct.toFixed(2)}%)`), `${tag} simulate ${days} days = the library (${R.pct.toFixed(2)}%)`); }
  ok(await p.evaluate(() => document.querySelectorAll('#dmSim svg polyline').length === 2), `${tag} simulate draws its line`);
  // compare 2, remembered
  await p.click(`[data-dmcmp="${C[0].id}"]`); await p.waitForTimeout(150); await p.click(`[data-dmcmp="${C[1].id}"]`); await p.waitForTimeout(250);
  const cm = await p.evaluate(() => ({ cols: document.querySelectorAll('#dmCmp thead th').length - 1, rate: [...document.querySelectorAll('#dmCmp tbody tr:nth-child(2) td')].map((x) => x.textContent) }));
  ok(cm.cols === 2 && cm.rate.join() === [C[0].rate, C[1].rate].join(), `${tag} comparing 2 paths side by side (${cm.rate.join(' vs ')})`);
  await p.reload(); await p.waitForSelector('.dm-card'); ok(await p.evaluate(() => document.querySelectorAll('#dmCmp thead th').length === 3), `${tag} the comparison is remembered`); await p.click('[data-dmcmpclear]'); await p.waitForTimeout(150);
  ok((await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 0, `${tag} no sideways scroll`);
  ok(errs.length === 0, `${tag} no page errors ${errs.join(' | ')}`); await c.close();
}
await b.close(); console.log(`PASS defimap-ui: ${n} checks`);
