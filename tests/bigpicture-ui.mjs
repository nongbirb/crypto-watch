// v83 Big Picture page in Chromium, desktop + phone, EN + TH. Usage: node tests/bigpicture-ui.mjs [baseUrl]
//  - menu: first in Research (sidebar on desktop, More on phones);
//  - five lights = the file (colour, today's value, the 90-day averages per colour), a count line, each opens its section;
//  - sections: liquidity, dollar & real rates, stablecoins, BTC valuation, institutions (CME + companies), seasonality, each with a source
//    link and drawn charts; numbers = the file; pointing at a chart shows the date and values; BTC / ETH switches;
//  - phones: lights in one column, the company list fits, the current month in view in the seasonality table; no sideways scroll; no errors.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from '../node_modules/playwright-core/index.mjs';
const B = process.argv[2] || process.env.U || 'http://localhost:8787/';
const D = JSON.parse(fs.readFileSync('data/bigpicture.json', 'utf8'));
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok', m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const p1 = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}%`, num = (v) => (+v).toLocaleString('en-US', { maximumFractionDigits: 0 });
for (const [vp, nm] of [[{ width: 1280, height: 900 }, 'desktop'], [{ width: 390, height: 844 }, 'phone']]) for (const lang of ['en', 'th']) {
  const tag = `${nm}-${lang}`, ph = nm === 'phone', c = await b.newContext({ viewport: vp, serviceWorkers: 'block', hasTouch: ph });
  await c.addInitScript((l) => { localStorage.setItem('cw-lang', l); }, lang);
  const p = await c.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(B + 'index.html#/markets'); await p.waitForTimeout(500);
  if (!ph) { const nav = await p.$$eval('.nav a[href^="#/"]', (a) => a.map((x) => x.getAttribute('href'))); ok(nav.indexOf('#/bigpicture') >= 0 && nav.indexOf('#/bigpicture') + 1 === nav.indexOf('#/screener'), `${tag} menu: Big Picture first in Research`); }
  else { await p.click('#tabBar .tb-more'); const a = await p.$$eval('#gearMenu a', (x) => x.map((e) => e.getAttribute('href'))); ok(a[0] === '#/bigpicture', `${tag} More: Big Picture first`); await p.click('#gearMenu a[href="#/bigpicture"]'); }
  if (!ph) await p.goto(B + 'index.html#/bigpicture'); await p.waitForSelector('.bp-lights', { timeout: 30000 }); await p.waitForTimeout(600);
  const L = await p.evaluate(() => ({ cards: [...document.querySelectorAll('.bp-light')].map((e) => ({ c: e.className.replace('bp-light', '').trim(), now: e.querySelector('.bp-now').innerText, bt: [...e.querySelectorAll('.bp-btc:not(.all)')].map((x) => x.firstChild.nextSibling ? x.childNodes[1].textContent.trim() : ''), all: (e.querySelector('.bp-btc.all') || {}).innerText || '', go: e.dataset.bpgo, top: e.getBoundingClientRect().top, left: e.getBoundingClientRect().left })), sum: document.querySelector('.bp-sum').innerText }));
  ok(L.cards.length === 5 && L.cards.every((x, i) => x.c === (D.lights[i].c || 'na')), `${tag} five lights, colours = the file (${L.cards.map((x) => x.c).join(' ')})`);
  ok(L.cards.every((x, i) => { const l = D.lights[i], m = l.bt && l.bt.h >= 365 ? 'med' : 'avg'; return !l.bt || ['g', 'y', 'r'].filter((k) => l.bt[k]).map((k) => p1(l.bt[k][m])).join('|') === x.bt.join('|') && x.all.includes(p1(l.bt.all[m])); }), `${tag} per-colour results = the file (average over 90 days, median over a year)`);
  const cyc = D.lights.find((l) => l.k === 'cycle'), liq = D.lights.find((l) => l.k === 'liq');
  ok(L.cards[3].now.includes(cyc.v.toFixed(2)) && L.cards[3].now.includes(`${Math.round(cyc.v2)}/100`) && L.cards[0].now.includes(p1(liq.v * 100)), `${tag} today's values = the file (${L.cards[3].now})`);
  const cnt = { g: 0, y: 0, r: 0 }; D.lights.forEach((l) => { if (l.c) cnt[l.c]++; }); ok(['g', 'y', 'r'].every((k) => L.sum.includes(String(cnt[k]))), `${tag} count line: ${L.sum.replace(/\s+/g, ' ')}`);
  if (ph) ok(L.cards.every((x) => Math.abs(x.left - L.cards[0].left) < 2), `${tag} lights in one column`); else ok(L.cards.every((x) => Math.abs(x.top - L.cards[0].top) < 2), `${tag} lights in one row`);
  const secs = await p.evaluate(() => [...document.querySelectorAll('.bp-sec')].map((s) => ({ id: s.id, src: [...s.querySelectorAll('.bp-src a')].map((a) => a.href), lines: s.querySelectorAll('.bp-ch svg polyline').length })));
  ok(JSON.stringify(secs.map((s) => s.id)) === JSON.stringify(['bp-liq', 'bp-macro', 'bp-odds', 'bp-stable', 'bp-cycle', 'bp-inst', 'bp-season']), `${tag} seven sections in order (v99: Fed odds after the dollar)`);
  ok(secs.every((s) => s.src.length && s.src.every((u) => /^https:\/\//.test(u))) && secs.filter((s) => s.id !== 'bp-season' && s.id !== 'bp-odds').every((s) => s.lines > 0), `${tag} each section names its source; charts drawn`);
  await p.click(`.bp-light[data-bpgo="bp-cycle"] .bp-q`); await p.waitForFunction(() => Math.abs(document.getElementById('bp-cycle').getBoundingClientRect().top) < 120, null, { timeout: 5000 }).catch(() => {}); await p.waitForTimeout(1000);
  const ctop = await p.evaluate(() => { const r = document.getElementById('bp-cycle').getBoundingClientRect().top, h = document.querySelector('.top'), hb = h && getComputedStyle(h).display !== 'none' ? h.getBoundingClientRect().bottom : 0; return [Math.round(r), Math.round(hb)]; });
  ok(ctop[0] >= ctop[1] && ctop[0] - ctop[1] < 40, `${tag} a light opens its section, its title just under the header (${ctop[0]}px, header ends ${ctop[1]}px)`);
  const cy = D.cycle.d.at(-1), kv = await p.$$eval('#bp-cycle .bp-kv b', (e) => e.map((x) => x.textContent));
  ok(kv[0] === cy[1].toFixed(2) && kv[1] === '$' + num(cy[3]), `${tag} MVRV ${kv[0]} and realized price ${kv[1]} = the file`);
  await p.waitForTimeout(800); const ch = await p.$('#bp-cycle .bp-ch'), bb = await ch.boundingBox(); if (ph) await p.touchscreen.tap(bb.x + bb.width * 0.6, bb.y + bb.height / 2); else await p.mouse.move(bb.x + bb.width * 0.6, bb.y + bb.height / 2); await p.waitForTimeout(200);
  const tip = await p.$eval('#bp-cycle .bp-ch .bp-tip', (e) => ({ h: e.hidden, t: e.innerText })); ok(!tip.h && /\d{4}/.test(tip.t) && /\$/.test(tip.t), `${tag} pointing at a chart shows the date and values (${tip.t.split('\n')[0]})`);
  const cot = D.cot.btc.w.at(-1), ik = await p.$$eval('#bp-inst .bp-kv b', (e) => e.map((x) => x.textContent)); ok(ik[0] === `${num(cot[2] * 5)} BTC` && ik[2] === `${num(cot[1] * 5)} BTC`, `${tag} CME asset managers ${ik[0]}, open interest ${ik[2]} = the file (×5 BTC)`);
  const t1 = await p.$$eval('#bp-inst .bp-tl li', (e) => e.length); await p.click('[data-bptre="eth"]'); await p.waitForTimeout(300);
  const te = await p.evaluate(() => ({ kv: [...document.querySelectorAll('#bp-inst .bp-kv b')].map((x) => x.textContent), first: (document.querySelector('#bp-inst .bp-tl li .nm b') || {}).textContent }));
  ok(t1 === 10 && te.kv.some((x) => x === `${num(D.treas.eth.total)} ETH`) && te.first === D.treas.eth.top[0].n, `${tag} companies: 10 listed, ETH switch = the file (${te.first})`);
  const lw = await p.evaluate(() => Math.max(...[...document.querySelectorAll('#bp-inst .bp-tl li')].map((e) => e.scrollWidth - e.clientWidth))); ok(lw <= 1, `${tag} company rows fit`);
  const S = D.season.btc, cur = S.cur; const se = await p.evaluate(() => { const w = document.querySelector('.bp-sw'), c = document.querySelector('.bp-sea thead th.cm'), r = w.getBoundingClientRect(), q = c.getBoundingClientRect(); return { rows: document.querySelectorAll('.bp-sea tbody tr').length, cur: (document.querySelector('.bp-sea td.cur') || {}).textContent, inView: q.left >= r.left - 1 && q.right <= r.right + 1, head: document.querySelector('.bp-seac').innerText }; });
  ok(se.rows === 3 + Object.keys(S.years).length && (!cur || se.cur === (Math.round(cur.mtd) > 0 ? '+' : Math.round(cur.mtd) < 0 ? '−' : '') + Math.abs(Math.round(cur.mtd))), `${tag} seasonality: ${Object.keys(S.years).length} years + 3 summary rows, this month = the file`);
  ok(se.inView, `${tag} the current month's column is in view`);
  const m0 = S.st[cur ? cur.m : new Date().getUTCMonth()]; ok(se.head.includes(`${m0.up}%`) && se.head.includes(String(m0.n)), `${tag} month line: ${se.head}`);
  await p.click('[data-bpsea="eth"]'); await p.waitForTimeout(300); ok(await p.evaluate((k) => document.querySelectorAll('.bp-sea tbody tr').length === 3 + k, Object.keys(D.season.eth.years).length), `${tag} ETH seasonality`);
  ok((await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 0, `${tag} no sideways scroll`);
  ok(errs.length === 0, `${tag} no page errors ${errs.join(' | ')}`); await c.close();
}
await b.close(); console.log(`PASS bigpicture-ui: ${n} checks`);
