// v86 Delta-neutral page in Chromium, desktop + phone, EN + TH. Usage: node tests/delta-ui.mjs [baseUrl]
//  - menu: a DeFi group with Delta-neutral; the table = data/funding.json (30-day, 90-day, losing days), live "now" from Hyperliquid
//    (answered by a fixed mock here so the test can recompute it), 12 rows then "Show all";
//  - the calculator = scripts/funding-lib.mjs for the chosen money / leverage / horizon / fee (spot, short, margin, liquidation price,
//    fees, payback, yield on all the money, likely range); leverage above the coin's maximum is not offered;
//  - the "if you had done it" chart = the library's backtest; tapping a row recalculates for that coin; choices are remembered;
//  - phones: the calculator comes first; no sideways scroll; no page errors.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from '../node_modules/playwright-core/index.mjs';
import { position, rolling, pctl, backtest, DAY } from '../scripts/funding-lib.mjs';
const B = process.argv[2] || process.env.U || 'http://localhost:8787/';
const F = JSON.parse(fs.readFileSync('data/funding.json', 'utf8')), C = F.coins, coins = Object.keys(C);
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok', m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const rateOf = (s) => (s.charCodeAt(0) % 7) * 0.00001 - 0.00002, markOf = (s) => C[s].mark * 1.01; // the mock's live values
const usd = (v, d = 2) => `${v < 0 ? '−' : ''}$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}`;
const p1 = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}%`;
const today = Math.floor(Date.now() / DAY) * DAY;
for (const [vp, nm] of [[{ width: 1280, height: 950 }, 'desktop'], [{ width: 390, height: 844 }, 'phone']]) for (const lang of ['en', 'th']) {
  const tag = `${nm}-${lang}`, ph = nm === 'phone', c = await b.newContext({ viewport: vp, serviceWorkers: 'block', hasTouch: ph });
  await c.route('https://api.hyperliquid.xyz/info', async (r) => { const body = JSON.parse(r.request().postData() || '{}'); if (body.type !== 'metaAndAssetCtxs') return r.continue();
    r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify([{ universe: coins.map((s) => ({ name: s, maxLeverage: C[s].maxLev })) }, coins.map((s) => ({ funding: String(rateOf(s)), markPx: String(markOf(s)), openInterest: String(C[s].oi / markOf(s)) }))]) }); });
  await c.addInitScript((l) => { if (sessionStorage.getItem('i')) return; sessionStorage.setItem('i', 1); localStorage.setItem('cw-lang', l); localStorage.removeItem('cw-delta'); }, lang);
  const p = await c.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(B + 'index.html#/markets'); await p.waitForTimeout(400);
  if (!ph) { const g = await p.evaluate(() => [...document.querySelectorAll('#gearMenu .gm-sep, .nav .gm-sep, .side .nav .grp')].map((x) => x.textContent)); const nav = await p.$$eval('.nav a[href^="#/"]', (a) => a.map((x) => x.getAttribute('href'))); ok(nav.includes('#/delta'), `${tag} menu has Delta-neutral`); }
  else { await p.click('#tabBar .tb-more'); const seps = await p.$$eval('#gearMenu .gm-sep', (e) => e.map((x) => x.textContent)); const after = await p.evaluate(() => { const s = [...document.querySelectorAll('#gearMenu .gm-sep')].find((x) => x.textContent === 'DeFi'), out = []; let e = s && s.nextElementSibling; while (e && !e.classList.contains('gm-sep') && e.tagName === 'A') { out.push(e.getAttribute('href')); e = e.nextElementSibling; } return out; }); ok(seps.includes('DeFi') && after.includes('#/delta'), `${tag} More: a DeFi group with Delta-neutral (${after.join(', ')})`); await p.keyboard.press('Escape'); }
  await p.goto(B + 'index.html#/delta'); await p.waitForSelector('.dn-t tbody tr', { timeout: 30000 }); await p.waitForFunction(() => DN.live, null, { timeout: 15000 }); await p.waitForTimeout(400);
  const T = await p.evaluate(() => [...document.querySelectorAll('.dn-t tbody tr')].map((tr) => ({ s: tr.dataset.dnsel, c: [...tr.children].map((td) => td.innerText.trim()) })));
  const order = coins.slice().sort((a, x) => (C[x].st.a30 ?? -1e9) - (C[a].st.a30 ?? -1e9) || C[x].oi - C[a].oi);
  ok(T.length >= 12 && T.length <= 13 && T.slice(0, 12).every((r, i) => r.s === order[i]), `${tag} 12 rows, sorted by the 30-day rate (${T.slice(0, 3).map((r) => r.s).join(', ')}…)`);
  ok(T.slice(0, 12).every((r) => { const st = C[r.s].st; return r.c[3] === (st.a30 == null ? '–' : p1(st.a30)) && r.c[4] === (st.a90 == null ? '–' : p1(st.a90)) && r.c[6] === (st.neg90 == null ? '–' : st.neg90 + '%'); }), `${tag} 30d / 90d / losing days = the file`);
  ok(T.slice(0, 12).every((r) => r.c[1] === p1(rateOf(r.s) * 24 * 365 * 100)), `${tag} "now" = the live hourly rate x 24 x 365`);
  // the calculator for HYPE (default), 2x, 30 days, taker
  const calc = async () => p.evaluate(() => Object.fromEntries([...document.querySelectorAll('#dnCalc .dn-kv')].map((k) => [k.querySelector('span').textContent, { v: k.querySelector('b').innerText, s: (k.querySelector('small') || {}).innerText || '' }])));
  const check = async (sym, Cap, L, H, fee, label) => { const k = await calc(), cc = C[sym], P = position(Cap, L, cc.maxLev, fee === 'm' ? { spotFee: F.fees.spotMaker, perpFee: F.fees.perpMaker } : {}), v = Object.values(k);
    const a30 = cc.st.a30, win = rolling(cc.d, H, 365, today), rng = [pctl(win, 0.1), pctl(win, 0.9)].map((x) => x * P.N - P.fees), liqPx = markOf(sym) * (1 + P.liq);
    ok(v[0].v === usd(P.S) && v[1].v === usd(P.N) && v[1].s.includes(usd(P.M)), `${tag} ${label}: spot ${v[0].v}, short ${v[1].v}, margin ${usd(P.M)}`);
    ok(v[2].s.includes(`+${(P.liq * 100).toFixed(0)}%`) && Math.abs(parseFloat(v[2].v.replace(/[$,]/g, '')) - liqPx) / liqPx < 0.002, `${tag} ${label}: short liquidated at ${v[2].v} (+${(P.liq * 100).toFixed(0)}%)`);
    ok(v[3].v === usd(P.fees), `${tag} ${label}: fees in + out ${v[3].v}`);
    ok(v[4].v === p1((a30 * P.N) / Cap), `${tag} ${label}: yield on all the money ${v[4].v} = 30-day ${a30}% x ${(P.N / Cap * 100).toFixed(0)}%`);
    if (H < 365 && win.length >= 20) ok(v[5].v === `${usd(rng[0])} … ${usd(rng[1])}`, `${tag} ${label}: likely range ${v[5].v}`); };
  await check('HYPE', 1000, 2, 30, 't', 'HYPE 2x 30d');
  // leverage choices never above the coin's maximum
  const lv = await p.$$eval('[data-dnl]', (e) => e.map((x) => +x.dataset.dnl)); ok(lv.every((x) => x <= C.HYPE.maxLev), `${tag} leverage choices within HYPE's ${C.HYPE.maxLev}x (${lv.join(', ')})`);
  await p.fill('[data-dnc]', '5000'); await p.press('[data-dnc]', 'Tab'); await p.click('[data-dnl="3"]'); await p.click('[data-dnh="90"]'); await p.click('[data-dnf="m"]'); await p.waitForTimeout(200);
  await check('HYPE', 5000, 3, 90, 'm', 'HYPE $5,000 3x 90d maker');
  // the chart text = the library's backtest for 90 days
  const bt = backtest(C.HYPE.d, position(5000, 3, C.HYPE.maxLev, { spotFee: F.fees.spotMaker, perpFee: F.fees.perpMaker }).N, 90, today, position(5000, 3, C.HYPE.maxLev, { spotFee: F.fees.spotMaker, perpFee: F.fees.perpMaker }).fees);
  const bx = await p.$eval('#dnBtTxt', (e) => e.textContent); ok(bx.includes(`${((bt.end / 5000) * 100).toFixed(2)}%`) && bx.includes(String(bt.days)), `${tag} "if you had done it" = the backtest (${((bt.end / 5000) * 100).toFixed(2)}% over ${bt.days} days)`);
  ok(await p.evaluate(() => document.querySelectorAll('#dnChart polyline').length === 2), `${tag} the chart is drawn`);
  // another coin from the table
  const other = order.find((s) => s !== 'HYPE' && C[s].maxLev >= 3) || order[1]; await p.click(`.dn-t tr[data-dnsel="${other}"]`); await p.waitForTimeout(300);
  ok(await p.evaluate((s) => document.querySelector('#dnCalc h2').textContent.startsWith(s) && document.querySelector(`.dn-t tr.sel`).dataset.dnsel === s, other), `${tag} tapping ${other} recalculates for it`);
  await check(other, 5000, Math.min(3, C[other].maxLev) === 3 ? 3 : 2, 90, 'm', `${other} $5,000 90d maker`);
  await p.reload(); await p.waitForSelector('#dnCalc h2'); ok(await p.evaluate((s) => DN.sel === s && DN.C === 5000 && DN.H === 90 && DN.fee === 'm', other), `${tag} choices are remembered`);
  await p.click('[data-dnall]'); await p.waitForTimeout(200); ok((await p.$$eval('.dn-t tbody tr', (e) => e.length)) === coins.length, `${tag} "Show all" lists all ${coins.length} coins`);
  if (ph) ok(await p.evaluate(() => document.querySelector('#dnCalc').getBoundingClientRect().top < document.querySelector('.dn-tbl').getBoundingClientRect().top), `${tag} phones: the calculator comes first`);
  ok((await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 0, `${tag} no sideways scroll`);
  ok(errs.length === 0, `${tag} no page errors ${errs.join(' | ')}`); await c.close();
}
await b.close(); console.log(`PASS delta-ui: ${n} checks`);
