// v82 in Chromium. Usage: node tests/v82-ui.mjs [baseUrl]
//  - Rotation live head: with a fresh data/rotation-live.json built on the same closed bars, each coin's newest point is the live one
//    (logo there, last tail step dashed, "not closed" in the window, lists follow it); the Live pill switches back to the closed file and
//    is remembered; a stale file (over 3 h) or one built on other closed bars is ignored (no pill, closed data only);
//  - language: a globe in the header (phones) and beside the logo (desktop), a menu with native names and the current one checked;
//    picking one switches the page, keeps focus on the globe; keyboard (Enter, arrows, Esc); the gear menu no longer holds it;
//    the device language picks it on a first visit; ?lang= wins; Settings still has it;
//  - Screener: a 30-day volatility column (= data/vol.json), the BTC line, the Squeeze preset (= the coins flagged in the file) with its
//    backtest box (= the file); no sideways scroll; no page errors.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from '../node_modules/playwright-core/index.mjs';
const B = process.argv[2] || process.env.U || 'http://localhost:8787/';
const D = JSON.parse(fs.readFileSync('data/rotation.json', 'utf8')), VOLF = JSON.parse(fs.readFileSync('data/vol.json', 'utf8'));
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok', m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const pct = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}%`;
const quad = (r, m) => (r >= 100 && m >= 100 ? 'L' : r >= 100 ? 'W' : m < 100 ? 'G' : 'I');
// a live file built on the committed closed bars: every coin's newest point moved a little, the first coin moved into Leading
function liveFile({ ageH = 0.2, base = true } = {}) {
  const views = {}; for (const [k, v] of Object.entries(D.views)) { const step = k.endsWith('.d') ? 864e5 : 7 * 864e5, coins = {};
    const tops = v.coins.slice(1).map((c) => { const h = c.tail[c.tail.length - 1]; return [h[0] + 0.15, h[1] - 0.25]; }).sort((a, b) => b[0] + b[1] - a[0] - a[1])[0]; // v85: just past today's top scorer, so it leads and stays inside the chart
    v.coins.forEach((c, i) => { const h = c.tail[c.tail.length - 1]; coins[c.s] = i === 0 ? [+(Math.max(tops[0], 100.2) + 0.3).toFixed(2), +(Math.max(tops[1], 100.2) + 0.3).toFixed(2), c.chg + 2, c.usd + 2, 1] : [+(h[0] + 0.15).toFixed(2), +(h[1] - 0.25).toFixed(2), +(c.chg + 0.5).toFixed(2), +(c.usd + 0.5).toFixed(2), c.up ? 1 : 0]; });
    views[k] = { base: base ? v.asof : v.asof - step, t: v.asof + step, coins }; }
  return { schema: 1, updated: new Date(Date.now() - ageH * 36e5).toISOString(), day: new Date(D.views['BTC.d'].asof + 864e5).toISOString(), views, px: {} };
}
async function ctx(vp, lang, live, extra = {}) {
  const c = await b.newContext({ viewport: vp, serviceWorkers: 'block', hasTouch: vp.width < 600, ...extra });
  if (live) await c.route('**/data/rotation-live.json*', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(live) }));
  if (lang) await c.addInitScript((l) => { if (sessionStorage.getItem('i')) return; sessionStorage.setItem('i', 1); localStorage.setItem('cw-lang', l); localStorage.removeItem('cw-rot'); }, lang);
  const p = await c.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e))); return { c, p, errs };
}
const noSide = (p) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/* ---------- Rotation live head ---------- */
for (const [vp, nm] of [[{ width: 1280, height: 1000 }, 'desktop'], [{ width: 390, height: 844 }, 'phone']]) for (const lang of ['en', 'th']) {
  const tag = `live-${nm}-${lang}`, LV = liveFile(), { c, p, errs } = await ctx(vp, lang, LV);
  await p.goto(B + 'index.html#/rotation'); await p.waitForSelector('.ro-svg', { timeout: 60000 }); await p.waitForTimeout(700);
  const V = D.views['BTC.d'].coins, L = LV.views['BTC.d'].coins, first = V[0].s;
  const s1 = await p.evaluate(() => ({ pill: (document.querySelector('[data-rolv]') || {}).outerHTML || '', asof: document.querySelector('.ro-asof').innerText, view: roView().coins.map((c) => ({ s: c.s, h: c.tail[c.tail.length - 1], q: c.q, lv: c.lv, n: c.tail.length })) }));
  ok(/aria-pressed="true"/.test(s1.pill) && (lang === 'en' ? /\+ today to/.test(s1.asof) : /\+ วันนี้ถึง/.test(s1.asof)), `${tag} Live pill on, the date line says "+ today to …"`);
  ok(s1.view.every((x) => { const l = L[x.s]; return x.lv && x.n === 10 && x.h[0] === l[0] && x.h[1] === l[1] && x.q === quad(l[0], l[1]); }), `${tag} every coin's newest point = the live file, tails still 10 points`);
  ok(s1.view.find((x) => x.s === first).q === 'L', `${tag} quadrants follow the live point (${first} → Leading)`);
  const pos = await p.evaluate((s) => { const e = document.querySelector(`.ro-pt[data-ros="${s}"]`); if (!e) return null; const r = e.querySelector('.ro-ring').getBoundingClientRect(), svg = document.querySelector('.ro-svg'), sr = svg.getBoundingClientRect(), k = sr.width / svg.viewBox.baseVal.width, h = roView().coins.find((c) => c.s === s).tail.slice(-1)[0];
    return Math.hypot(r.x + r.width / 2 - (sr.left + roGeo.X(h[0]) * k), r.y + r.height / 2 - (sr.top + roGeo.Y(h[1]) * k)); }, first);
  ok(pos != null && pos <= 11, `${tag} ${first}'s logo sits on its live point (${pos != null ? pos.toFixed(1) : '–'}px, nudge ≤ 10)`);
  const tl = await p.evaluate(() => [...document.querySelectorAll('.ro-tl.on')].map((g) => { const ls = [...g.querySelectorAll('line.sg')]; return { s: g.dataset.tl, last: ls[ls.length - 1].classList.contains('lv'), other: ls.slice(0, -1).some((l) => l.classList.contains('lv')), dash: getComputedStyle(ls[ls.length - 1]).strokeDasharray }; }));
  ok(tl.length >= 1 && tl.every((x) => x.last && !x.other && x.dash !== 'none'), `${tag} the last tail step (to today) is dashed, the closed steps are not (${tl.map((x) => x.s).join(', ')})`);
  const lg = await p.evaluate(() => (document.querySelector('.ro-leg') || {}).innerText || ''); ok(lang === 'en' ? /today, not closed/.test(lg) : /วันนี้ ยังไม่ปิด/.test(lg), `${tag} the legend explains the dashed step`);
  if (nm === 'desktop') { const el = await p.$(`.ro-pt[data-ros="${first}"]`), bb = await el.boundingBox(); await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
    await p.waitForSelector('#roTip:not([hidden]) [data-rok="lv"]', { timeout: 10000 }); const t = await p.evaluate(() => ({ lv: document.querySelector('#roTip [data-rok="lv"]').innerText, chg: document.querySelector('#roTip [data-rok="chg"] b').textContent }));
    ok((lang === 'en' ? /today, not closed/.test(t.lv) : /วันนี้ ยังไม่ปิด/.test(t.lv)) && t.chg === pct(L[first][2]), `${tag} window: "${t.lv.replace(/\s+/g, ' ')}", change ${t.chg} = the live file`);
    const l0 = await p.$$eval('.ro-list .ro-row', (e) => e.map((x) => x.dataset.ros)); ok(l0[0] === first, `${tag} the list follows the live points (${first} first)`); await p.mouse.move(2, 2); }
  else { await p.tap(`.ro-pt[data-ros="${first}"]`); await p.waitForSelector('#roDock:not([hidden])', { timeout: 10000 }); ok(await p.evaluate((s) => RO.dock === s, first), `${tag} tapping ${first} opens its card`); await p.tap('[data-rodkx]'); }
  await p.click('[data-rolv]'); await p.waitForTimeout(300);
  const s2 = await p.evaluate(() => ({ pill: document.querySelector('[data-rolv]').getAttribute('aria-pressed'), asof: document.querySelector('.ro-asof').innerText, view: roView().coins.map((c) => ({ s: c.s, h: c.tail[c.tail.length - 1], lv: !!c.lv })), dashed: document.querySelectorAll('.ro-tl line.lv').length }));
  ok(s2.pill === 'false' && !/\+ today|\+ วันนี้/.test(s2.asof) && s2.dashed === 0 && s2.view.every((x) => { const f = V.find((q) => q.s === x.s); return !x.lv && x.h[0] === f.tail[9][0] && x.h[1] === f.tail[9][1]; }), `${tag} Live off: the closed file only, no dashed step`);
  await p.reload(); await p.waitForSelector('.ro-svg'); await p.waitForTimeout(500); ok(await p.evaluate(() => document.querySelector('[data-rolv]').getAttribute('aria-pressed') === 'false' && !roView().coins.some((c) => c.lv)), `${tag} the choice is remembered`);
  await p.click('[data-rolv]'); await p.waitForTimeout(200); await p.click('[data-rotf="w"]'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => roView().coins.every((c) => c.lv) && /this week|สัปดาห์นี้/.test(document.querySelector('.ro-asof').innerText)), `${tag} weekly view: this week so far`);
  ok((await noSide(p)) <= 0, `${tag} no sideways scroll`); ok(errs.length === 0, `${tag} no page errors ${errs.join(' | ')}`); await c.close();
}
for (const [what, LV] of [['stale (5 h)', liveFile({ ageH: 5 })], ['built on other closed bars', liveFile({ base: false })]]) {
  const { c, p, errs } = await ctx({ width: 1280, height: 900 }, 'en', LV); await p.goto(B + 'index.html#/rotation'); await p.waitForSelector('.ro-svg', { timeout: 60000 }); await p.waitForTimeout(500);
  ok(await p.evaluate(() => !document.querySelector('[data-rolv]') && !roView().coins.some((c) => c.lv) && !/\+ today/.test(document.querySelector('.ro-asof').innerText)), `live file ${what}: ignored, closed data, no pill`);
  ok(errs.length === 0, `live ${what}: no page errors`); await c.close();
}

/* ---------- language switch ---------- */
{ const { c, p, errs } = await ctx({ width: 1280, height: 900 }, null, null, { locale: 'en-US' }); await p.goto(B + 'index.html#/markets'); await p.waitForSelector('.side .lang-btn');
  const g = await p.evaluate(() => { const bt = document.querySelector('.side .lang-btn'), r = bt.getBoundingClientRect(), br = document.querySelector('.brand').getBoundingClientRect(); return { txt: bt.innerText.trim(), vis: r.width > 0 && r.top >= br.top - 1 && r.bottom <= br.bottom + 1, lang: document.documentElement.lang, gear: document.querySelectorAll('#gearMenu [data-lang]').length, theme: document.querySelectorAll('#gearMenu [data-theme]').length }; });
  ok(g.txt === 'EN' && g.vis && g.lang === 'en', `desktop: globe "EN" beside the logo, English on an en-US device`);
  ok(g.gear === 0 && g.theme === 3, `desktop: the gear menu keeps the theme, no language row`);
  await p.click('.side .lang-btn'); await p.waitForSelector('#langMenu:not([hidden])');
  const m = await p.evaluate(() => { const m = document.querySelector('#langMenu'), r = m.getBoundingClientRect(), b = document.querySelector('.side .lang-btn').getBoundingClientRect(); return { items: [...m.querySelectorAll('[data-lang]')].map((x) => [x.dataset.lang, x.querySelector('.lm-n').textContent, x.getAttribute('aria-checked'), x.getAttribute('role')]), below: r.top >= b.bottom, inside: r.left >= 0 && r.right <= innerWidth, exp: document.querySelector('.side .lang-btn').getAttribute('aria-expanded'), focus: document.activeElement.dataset.lang }; });
  ok(JSON.stringify(m.items) === JSON.stringify([['en', 'English', 'true', 'menuitemradio'], ['th', 'ไทย', 'false', 'menuitemradio']]) && m.below && m.inside && m.exp === 'true' && m.focus === 'en', `desktop: menu under the globe, native names, English checked and focused`);
  await p.keyboard.press('ArrowDown'); ok(await p.evaluate(() => document.activeElement.dataset.lang === 'th'), `desktop: arrow keys move in the menu`);
  await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  const t = await p.evaluate(() => ({ lang: document.documentElement.lang, txt: document.querySelector('.side .lang-btn').innerText.trim(), menu: document.querySelector('#langMenu').hidden, saved: localStorage.getItem('cw-lang'), focus: document.activeElement.classList.contains('lang-btn'), nav: document.querySelector('#sideNav').innerText }));
  ok(t.lang === 'th' && t.txt === 'TH' && t.menu && t.saved === 'th' && t.focus && /[฀-๿]/.test(t.nav), `desktop: picking ไทย switches the page, saves it, closes the menu, focus back on the globe`);
  await p.keyboard.press('Enter'); await p.waitForSelector('#langMenu:not([hidden])'); await p.keyboard.press('Escape'); await p.waitForTimeout(100);
  ok(await p.evaluate(() => document.querySelector('#langMenu').hidden && document.activeElement.classList.contains('lang-btn')), `desktop: Esc closes the menu and returns focus`);
  await p.click('.side .lang-btn'); await p.mouse.click(700, 500); await p.waitForTimeout(100); ok(await p.evaluate(() => document.querySelector('#langMenu').hidden), `desktop: a click elsewhere closes the menu`);
  await p.goto(B + 'index.html#/settings'); await p.waitForTimeout(500); ok(await p.evaluate(() => document.querySelectorAll('#main [data-lang]').length === 2), `Settings still has the language choice`);
  ok(errs.length === 0, `desktop language: no page errors ${errs.join(' | ')}`); await c.close(); }
for (const w of [390, 360]) { const { c, p, errs } = await ctx({ width: w, height: 800 }, null, null, { locale: 'th-TH' }); await p.goto(B + 'index.html#/markets'); await p.waitForSelector('.top .lang-btn');
  const g = await p.evaluate(() => { const bt = document.querySelector('.top .lang-btn'), r = bt.getBoundingClientRect(), all = [...document.querySelectorAll('.top-in > *')].map((e) => e.getBoundingClientRect()); return { txt: bt.innerText.trim(), h: r.height, w: r.width, right: Math.max(...all.map((x) => x.right)), lang: document.documentElement.lang, title: document.querySelector('#pageTitle').textContent }; });
  ok(g.txt === 'TH' && g.lang === 'th' && /[฀-๿]/.test(g.title), `phone${w}: a Thai device opens in Thai on the first visit, globe shows TH`);
  ok(g.h >= 44 && g.w >= 44 && g.right <= w, `phone${w}: globe in the header, ${Math.round(g.w)}×${Math.round(g.h)} tap target, header fits (${Math.round(g.right)} ≤ ${w})`);
  await p.tap('.top .lang-btn'); await p.waitForSelector('#langMenu:not([hidden])');
  const m = await p.evaluate(() => { const r = document.querySelector('#langMenu').getBoundingClientRect(); return { l: r.left, r: r.right, h: Math.min(...[...document.querySelectorAll('#langMenu [data-lang]')].map((x) => x.getBoundingClientRect().height)) }; });
  ok(m.l >= 8 && m.r <= w - 8 && m.h >= 44, `phone${w}: menu inside the screen, 44px rows`);
  await p.tap('#langMenu [data-lang="en"]'); await p.waitForTimeout(300); ok(await p.evaluate(() => document.documentElement.lang === 'en' && document.querySelector('.top .lang-btn').innerText.trim() === 'EN'), `phone${w}: tap English switches`);
  ok((await noSide(p)) <= 0 && errs.length === 0, `phone${w}: no sideways scroll, no page errors ${errs.join(' | ')}`); await c.close(); }
{ const { c, p } = await ctx({ width: 1280, height: 900 }, 'en', null, { locale: 'en-US' }); await p.goto(B + 'index.html?lang=th#/markets'); await p.waitForSelector('.side .lang-btn'); await p.waitForTimeout(300);
  ok(await p.evaluate(() => document.documentElement.lang === 'th' && localStorage.getItem('cw-lang') === 'th'), `?lang=th wins over a saved English and is remembered`); await c.close(); }

/* ---------- Screener volatility ---------- */
for (const [vp, nm] of [[{ width: 1280, height: 1000 }, 'desktop'], [{ width: 390, height: 844 }, 'phone']]) for (const lang of ['en', 'th']) {
  const tag = `vol-${nm}-${lang}`, { c, p, errs } = await ctx(vp, lang, null); await c.route('https://api.coingecko.com/**', (r) => r.abort());
  await c.addInitScript(() => { localStorage.removeItem('kms-screener'); });
  await p.goto(B + 'index.html#/screener'); await p.waitForSelector('#scp table', { timeout: 60000 }); await p.waitForTimeout(400);
  const r = await p.evaluate(() => { const hs = [...document.querySelectorAll('#scp thead th')].map((x) => x.textContent.trim()), ix = hs.findIndex((h) => /Volatility 30d|ผันผวน 30 วัน/.test(h)), rows = [...document.querySelectorAll('#scp tbody tr')].map((tr) => ({ s: tr.querySelector('.tok b').textContent, v: tr.children[ix] && tr.children[ix].innerText.trim() }));
    return { ix, rows, line: (document.querySelector('.sc-vm') || {}).innerText || '' }; });
  ok(r.ix > 0, `${tag} a 30-day volatility column`);
  const BTCv = VOLF.coins.BTC, chk = r.rows.filter((x) => VOLF.coins[x.s] && x.v !== '–').slice(0, 30);
  ok(chk.length >= 20 && chk.every((x) => x.v === `${VOLF.coins[x.s].rv30.toFixed(0)}%`), `${tag} values = data/vol.json (${chk.slice(0, 4).map((x) => x.s + ' ' + x.v).join(', ')})`);
  ok(r.line.includes(`${BTCv.rv30.toFixed(0)}%`) && r.line.includes(`${BTCv.rvp}/100`), `${tag} BTC line: ${r.line}`);
  await p.click('[data-scp="sqz"]'); await p.waitForTimeout(300);
  const q = await p.evaluate(() => ({ rows: [...document.querySelectorAll('#scp tbody tr .tok b')].map((x) => x.textContent), box: (document.querySelector('.sc-bt') || {}).innerText || '', none: !!document.querySelector('#scp .empty, #scp .sc-none') || /No coins|ไม่มีเหรียญ/.test(document.querySelector('#scp').innerText) }));
  const want = Object.entries(VOLF.coins).filter(([, x]) => x.sqz).map(([s]) => s);
  ok(q.rows.every((s) => want.includes(s)) && (q.rows.length > 0 || q.none), `${tag} Squeeze preset: only the coins flagged in the file (${q.rows.join(', ') || 'none today'})`);
  ok(q.box.includes(VOLF.bt.sq.mv.toFixed(1) + '%') && q.box.includes(VOLF.bt.all.mv.toFixed(1) + '%') && q.box.includes((VOLF.bt.sq.nz / VOLF.bt.all.nz).toFixed(2)) && q.box.includes(`${VOLF.bt.sq.up}%`), `${tag} backtest box = the file`);
  await p.click('[data-scp="all"]'); await p.waitForTimeout(200); await p.click('[data-scsort="rv30"]'); await p.waitForTimeout(300);
  const so = await p.evaluate(() => { const hs = [...document.querySelectorAll('#scp thead th')].map((x) => x.textContent.trim()), ix = hs.findIndex((h) => /Volatility 30d|ผันผวน 30 วัน/.test(h)); return [...document.querySelectorAll('#scp tbody tr')].map((tr) => parseFloat(tr.children[ix].innerText)).filter(Number.isFinite); });
  ok(so.length > 20 && so.every((v, i) => i === 0 || so[i - 1] >= v), `${tag} sorting by volatility: highest first (${so.slice(0, 3).join(', ')})`);
  ok(errs.length === 0, `${tag} no page errors ${errs.join(' | ')}`); await c.close();
}
await b.close(); console.log(`PASS v82-ui: ${n} checks`);
