// v84 in Chromium, desktop + phone, EN + TH. Usage: node tests/v84-ui.mjs [baseUrl]
//  - Markets "Today at a glance": right under the three market numbers (above the brief), in the first screen on phones; Big Picture
//    lights = data/bigpicture.json, BTC volatility = data/vol.json, Rotation leaders = data/rotation.json (closed bars when the live
//    file is missing; the live head when a fresh one sits on the same closed bars); each part opens its page;
//  - coin detail: a Rotation chip (quadrant vs BTC, 7-day change) and a volatility chip (= the files); Rotation opens with the coin picked
//    (detail card on desktop, docked card on phones); a squeezed coin's volatility chip opens the Screener on the Squeeze preset;
//  - no sideways scroll, no page errors.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from '../node_modules/playwright-core/index.mjs';
const B = process.argv[2] || process.env.U || 'http://localhost:8787/';
const BP = JSON.parse(fs.readFileSync('data/bigpicture.json', 'utf8')), VOL = JSON.parse(fs.readFileSync('data/vol.json', 'utf8')), ROT = JSON.parse(fs.readFileSync('data/rotation.json', 'utf8'));
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok', m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p1 = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}%`, V = ROT.views['BTC.d'].coins, quad = (r, m) => (r >= 100 && m >= 100 ? 'L' : r >= 100 ? 'W' : m < 100 ? 'G' : 'I');
const leaders = (coins) => coins.filter((c) => c.q === 'L' && c.up).sort((a, x) => x.sc - a.sc).slice(0, 3).map((c) => c.s);
// a fresh live file on the committed closed bars that makes the 3 weakest coins leaders in a USD uptrend
const weak = [...V].sort((a, x) => a.sc - x.sc).slice(0, 3).map((c) => c.s);
const LIVE = { schema: 1, updated: new Date(Date.now() - 6e5).toISOString(), views: { 'BTC.d': { base: ROT.views['BTC.d'].asof, t: ROT.views['BTC.d'].asof + 864e5, coins: Object.fromEntries(V.map((c) => { const h = c.tail[c.tail.length - 1], i = weak.indexOf(c.s); return [c.s, i >= 0 ? [104 - i * 0.3, 104 - i * 0.3, 12 - i, 9, 1] : [h[0] - 0.5, h[1] - 0.5, c.chg, c.usd, c.up ? 1 : 0]]; })) } }, px: {} };
const sym = V.find((c) => c.s === 'HYPE') ? 'HYPE' : V[0].s, sq = Object.entries(VOL.coins).find(([s, x]) => x.sqz), mine = JSON.parse(fs.readFileSync('tokens.json', 'utf8')).tokens.map((x) => x.symbol);
for (const [vp, nm] of [[{ width: 1280, height: 900 }, 'desktop'], [{ width: 390, height: 844 }, 'phone']]) for (const lang of ['en', 'th']) for (const live of [false, true]) {
  const tag = `${nm}-${lang}${live ? '-live' : ''}`, ph = nm === 'phone', c = await b.newContext({ viewport: vp, serviceWorkers: 'block', hasTouch: ph });
  await c.route('**/data/rotation-live.json*', (r) => (live ? r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(LIVE) }) : r.abort()));
  await c.addInitScript(([l, s]) => { if (sessionStorage.getItem('i')) return; sessionStorage.setItem('i', 1); localStorage.setItem('cw-lang', l); localStorage.setItem('cw-sel', s); localStorage.removeItem('kms-screener'); localStorage.removeItem('cw-rot'); }, [lang, sym]);
  const p = await c.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(B + 'index.html#/markets'); await p.waitForSelector('.td .td-i', { timeout: 30000 }); await p.waitForTimeout(500);
  const T = await p.evaluate(() => { const td = document.querySelector('.td'), st = document.querySelector('.mstats'), br = document.querySelector('.brief');
    return { afterStats: !!(st && st.nextElementSibling && st.nextElementSibling.contains(td)), beforeBrief: !br || !!(td.compareDocumentPosition(br) & 4), top: Math.round(td.getBoundingClientRect().top + scrollY), bottom: Math.round(td.getBoundingClientRect().bottom + scrollY),
      items: [...document.querySelectorAll('.td-i')].map((e) => ({ go: e.dataset.tdgo, href: e.getAttribute('href'), txt: e.innerText })), dots: [...document.querySelectorAll('.td-d')].map((e) => e.className.replace('td-d', '').trim()), coins: [...document.querySelectorAll('.td-coin b')].map((e) => e.textContent) }; });
  ok(T.afterStats && T.beforeBrief, `${tag} strip right under the three market numbers, above the brief`);
  if (ph) ok(T.bottom < 844 + 140, `${tag} strip in (or just past) the first screen (${T.top}–${T.bottom}px)`);
  ok(JSON.stringify(T.items.map((x) => x.go)) === '["bp","vol","rot"]' && T.items.map((x) => x.href).join() === '#/bigpicture,#/screener,#/rotation', `${tag} three parts, each a link to its page`);
  ok(JSON.stringify(T.dots) === JSON.stringify(BP.lights.map((l) => l.c || 'na')), `${tag} Big Picture lights = the file (${T.dots.join(' ')})`);
  const vb = VOL.coins.BTC; ok(T.items[1].txt.includes(`${vb.rv30.toFixed(0)}%`) && T.items[1].txt.includes(`${vb.rvp}/100`), `${tag} BTC volatility = the file (${vb.rv30.toFixed(0)}%, ${vb.rvp}/100)`);
  const want = live ? weak : leaders(V); ok(JSON.stringify(T.coins) === JSON.stringify(want.length ? want : T.coins), `${tag} Rotation leaders = ${live ? 'the live head' : 'the closed file'} (${T.coins.join(', ') || 'none'})`);
  ok(live ? /incl\. today|รวมวันนี้/.test(T.items[2].txt) : /closed bars|แท่งที่ปิดแล้ว/.test(T.items[2].txt), `${tag} says ${live ? 'it includes today' : 'closed bars'}`);
  // coin detail chips
  await p.waitForSelector('#dLinks .dl', { timeout: 20000 }); await p.evaluate(() => document.querySelector('#dLinks').scrollIntoView({ block: 'center' })); await p.waitForTimeout(200);
  const D = await p.evaluate(() => ({ chips: [...document.querySelectorAll('#dLinks .dl')].map((e) => ({ t: e.innerText.replace(/\s+/g, ' '), h: Math.round(e.getBoundingClientRect().height) })) }));
  const rc = V.find((x) => x.s === sym), lv = live && LIVE.views['BTC.d'].coins[sym], q = lv ? quad(lv[0], lv[1]) : rc.q, upv = lv ? !!lv[4] : rc.up, chg = lv ? lv[2] : rc.chg;
  const qName = q === 'L' && !upv ? (lang === 'en' ? 'Leading, falling less' : 'นำ (ลงน้อยกว่า)') : { L: ['Leading', 'นำ'], W: ['Weakening', 'แผ่ว'], G: ['Lagging', 'ตาม'], I: ['Improving', 'ฟื้น'] }[q][lang === 'en' ? 0 : 1];
  ok(D.chips[0].t.includes(qName) && D.chips[0].t.includes(p1(chg)) && (live ? /live|สด/.test(D.chips[0].t) : true), `${tag} ${sym} Rotation chip: "${D.chips[0].t}"`);
  const vv = VOL.coins[sym]; ok(!vv || D.chips[1].t.includes(`${vv.rv30.toFixed(0)}%`), `${tag} ${sym} volatility chip = the file (${D.chips[1] ? D.chips[1].t : '–'})`);
  if (ph) ok(D.chips.every((x) => x.h >= 44), `${tag} chips are 44px tap targets`);
  await p.click('#dLinks [data-roto]'); await p.waitForSelector('.ro-svg', { timeout: 30000 }); await p.waitForTimeout(600);
  const R = await p.evaluate(() => ({ sel: RO.sel, dock: RO.dock, card: (document.querySelector(innerWidth <= 560 ? '#roDock [data-rodk]' : '.ro-dcard [data-rodet]') || {}).dataset }));
  ok(ph ? R.dock === sym && R.card && R.card.rodk === sym : R.sel === sym && R.card && R.card.rodet === sym, `${tag} Rotation opens with ${sym} picked (${ph ? 'docked card' : 'detail card'})`);
  if (!live && lang === 'en') { // the strip's links: Big Picture, the Screener's Squeeze preset when a coin is in a squeeze
    await p.goto(B + 'index.html#/markets'); await p.waitForSelector('.td .td-i'); await p.click('.td-i[data-tdgo="bp"]'); await p.waitForSelector('.bp-lights', { timeout: 30000 }); ok(true, `${tag} the Big Picture part opens Big Picture`);
    await p.goto(B + 'index.html#/markets'); await p.waitForSelector('.td .td-i'); await p.click('.td-i[data-tdgo="vol"]'); await p.waitForSelector('#scp table, #scp .empty', { timeout: 30000 }); await p.waitForTimeout(300);
    const pr = await p.evaluate(() => (document.querySelector('[data-scp][aria-pressed="true"]') || {}).dataset); ok(pr && pr.scp === (sq ? 'sqz' : 'all'), `${tag} the volatility part opens the Screener${sq ? ' on Squeeze' : ''}`);
    if (sq && mine.includes(sq[0])) { await p.evaluate((s) => { localStorage.setItem('cw-sel', s); }, sq[0]); await p.goto(B + 'index.html#/markets'); await p.reload(); await p.waitForSelector('#dLinks [data-volto]', { timeout: 20000 }); await p.click('#dLinks [data-volto]'); await p.waitForTimeout(400); ok(await p.evaluate(() => S.sc.preset === 'sqz'), `${tag} a squeezed coin's chip opens Squeeze`); }
  }
  ok((await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 0, `${tag} no sideways scroll`);
  ok(errs.length === 0, `${tag} no page errors ${errs.join(' | ')}`); await c.close();
}
await b.close(); console.log(`PASS v84-ui: ${n} checks`);
