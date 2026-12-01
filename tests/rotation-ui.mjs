// v78 Rotation page in Chromium, desktop + phone, EN + TH. Usage: node tests/rotation-ui.mjs [baseUrl]
//  - menu: Rotation in Research, right after Market health;
//  - chart: one mark per coin of the view, logos for the leaders + your coins (MON) + the selected one, logos never on top of each other,
//    rings say the USD trend, quadrant names outside the plot;
//  - list: "stronger and rising" / "stronger but still falling" = the file's groups in score order; turning up / weakest tabs;
//  - a coin: its numbers = the file (side card on desktop, sheet on a phone), "open chart" only for your coins;
//  - daily / weekly, BTC / ETH, sector chips, "My coins", search; backtest tiles = the file; no sideways scroll, no page errors.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from '../node_modules/playwright-core/index.mjs';
const B = process.argv[2] || process.env.U || 'http://localhost:8787/';
const D = JSON.parse(fs.readFileSync('data/rotation.json', 'utf8')), mine = JSON.parse(fs.readFileSync('tokens.json', 'utf8')).tokens.map((x) => x.symbol);
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok', m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const pct = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}%`;
for (const [vp, nm] of [[{ width: 1280, height: 1000 }, 'desktop'], [{ width: 390, height: 844 }, 'phone']]) for (const lang of ['en', 'th']) {
  const tag = `${nm}-${lang}`, c = await b.newContext({ viewport: vp, serviceWorkers: 'block' });
  await c.addInitScript((l) => { if (sessionStorage.getItem('i')) return; sessionStorage.setItem('i', 1); localStorage.setItem('cw-lang', l); localStorage.removeItem('cw-rot'); }, lang);
  const p = await c.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(B + 'index.html#/rotation'); await p.waitForSelector('.ro-svg', { timeout: 60000 }); await p.waitForTimeout(800);
  if (nm === 'desktop') { const nav = await p.$$eval('.nav a[href^="#/"]', (a) => a.map((x) => x.getAttribute('href'))); ok(nav.indexOf('#/rotation') === nav.indexOf('#/breadth') + 1, `${tag} menu: Rotation right after Market health`); }
  const V = D.views['BTC.d'].coins;
  const g = await p.evaluate(() => { const svg = document.querySelector('.ro-svg'), sr = svg.getBoundingClientRect(), pts = [...document.querySelectorAll('.ro-pt')].map((e) => { const r = e.querySelector('.ro-ring').getBoundingClientRect(); return { s: e.dataset.ros, x: r.x + r.width / 2, y: r.y + r.height / 2, up: e.querySelector('.ro-ring').classList.contains('up') }; });
    const ql = [...document.querySelectorAll('.ro-ql')].map((e) => e.getBoundingClientRect()), plot = [...document.querySelectorAll('.ro-ax')].map((e) => e.getBoundingClientRect());
    return { pts, dots: [...document.querySelectorAll('.ro-dot')].map((e) => e.dataset.ros), qlIn: ql.filter((q) => q.top > Math.min(...plot.map((x) => x.top)) + 2 && q.bottom < Math.max(...plot.map((x) => x.bottom)) - 2).length, ov: document.documentElement.scrollWidth - document.documentElement.clientWidth }; });
  const drawn = [...g.pts.map((x) => x.s), ...g.dots];
  ok(drawn.length === V.length && new Set(drawn).size === V.length && V.every((x) => drawn.includes(x.s)), `${tag} one mark per coin (${g.pts.length} logos + ${g.dots.length} dots = ${V.length})`);
  ok(mine.filter((s) => s !== 'BTC').every((s) => g.pts.some((x) => x.s === s)) && g.pts.some((x) => x.s === 'MON'), `${tag} your coins (MON included) always shown with their logo`);
  let close = 0; for (let i = 0; i < g.pts.length; i++) for (let j = i + 1; j < g.pts.length; j++) if (Math.hypot(g.pts[i].x - g.pts[j].x, g.pts[i].y - g.pts[j].y) < 24) close++;
  ok(close === 0, `${tag} no logo on top of another (${close} pairs closer than a logo)`);
  ok(g.pts.every((x) => x.up === V.find((c) => c.s === x.s).up), `${tag} ring = the USD trend of each coin`);
  ok(g.qlIn === 0, `${tag} quadrant names outside the plot`);
  // list groups = the file
  const L = await p.evaluate(() => [...document.querySelectorAll('.ro-list .ro-sec')].map((s) => { const out = []; let e = s.nextElementSibling; while (e && !e.classList.contains('ro-sec')) { if (e.dataset.ros) out.push(e.dataset.ros); e = e.nextElementSibling; } return out; }));
  const real = V.filter((x) => x.q === 'L' && x.up).map((x) => x.s), less = V.filter((x) => x.q === 'L' && !x.up).map((x) => x.s);
  ok(JSON.stringify(L[0]) === JSON.stringify(real.slice(0, 6)) && JSON.stringify(L[1]) === JSON.stringify(less.slice(0, 6)), `${tag} list: stronger and rising (${real.length}) / stronger but falling (${less.length}), in score order`);
  // a coin
  const pick = real[0] || V[0].s; await p.click(`.ro-list [data-ros="${pick}"]`); await p.waitForTimeout(400);
  const det = await p.evaluate((ph) => { const d = document.querySelector(ph ? '#roSheet:not([hidden]) .ro-det' : '.ro-dcard .ro-det'); return d && { s: d.dataset.rodet, nums: [...d.querySelectorAll('.ro-kv b.num')].map((x) => x.textContent), go: !!d.querySelector('[data-rogo]') }; }, nm === 'phone');
  const cv = V.find((x) => x.s === pick);
  ok(det && det.s === pick && det.nums[0] === pct(cv.chg) && det.nums[1] === pct(cv.usd) && det.go === mine.includes(pick), `${tag} ${pick}: ${nm === 'phone' ? 'sheet' : 'side card'} shows ${det && det.nums.slice(0, 2).join(' / ')} = the file; chart link only for your coins`);
  ok(await p.evaluate((s) => !!document.querySelector(`.ro-pt.sel[data-ros="${s}"]`) && !!document.querySelector('.ro-tail'), pick), `${tag} the selected coin is highlighted with its tail`);
  if (nm === 'phone') { await p.click('#roSheet [data-rox]'); await p.waitForTimeout(300); ok(await p.evaluate(() => document.querySelector('#roSheet').hidden), `${tag} the sheet closes`); }
  // weekly, ETH, chips, my coins, search
  await p.click('[data-rotf="w"]'); await p.waitForTimeout(400); ok((await p.$$eval('.ro-pt, .ro-dot', (e) => e.length)) === D.views['BTC.w'].coins.length, `${tag} weekly view: ${D.views['BTC.w'].coins.length} coins`);
  await p.click('[data-rotf="d"]'); await p.click('[data-robench="ETH"]'); await p.waitForTimeout(400);
  const eth = await p.$$eval('.ro-pt, .ro-dot', (e) => e.map((x) => x.dataset.ros)); ok(eth.length === D.views['ETH.d'].coins.length && eth.includes('BTC') && !eth.includes('ETH'), `${tag} vs ETH: BTC drawn, ETH not (${eth.length} coins)`);
  await p.click('[data-robench="BTC"]'); await p.click('[data-rocat="mine"]'); await p.waitForTimeout(400);
  const my = await p.$$eval('.ro-pt, .ro-dot', (e) => e.map((x) => x.dataset.ros)); ok(my.length && my.every((s) => mine.includes(s)), `${tag} "My coins": ${my.join(', ')}`);
  const cat = await p.$eval('[data-rocat]:nth-child(3)', (e) => e.dataset.rocat); await p.click(`[data-rocat="${cat}"]`); await p.waitForTimeout(400);
  const cs = await p.$$eval('.ro-pt, .ro-dot', (e) => e.map((x) => x.dataset.ros)); ok(cs.length && cs.every((s) => D.coins[s].cat === cat), `${tag} sector ${cat}: ${cs.length} coins, all ${cat}`);
  await p.click('[data-rocat="all"]'); await p.fill('[data-roq]', 'mon'); await p.waitForTimeout(300);
  const q = await p.$$eval('.ro-pt, .ro-dot', (e) => e.map((x) => x.dataset.ros)); ok(q.includes('MON') && q.length < 6, `${tag} search "mon": ${q.join(', ')}`); await p.fill('[data-roq]', '');
  // backtest tiles
  const bt = await p.$$eval('[data-robt] .ro-st b', (e) => e.map((x) => x.textContent)), want = ['lead_up', 'lead_down', 'top20', 'bot20'].map((k) => { const v = D.bt.d[k].ex; return `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(2)}%`; });
  ok(JSON.stringify(bt) === JSON.stringify(want), `${tag} backtest tiles = the file (${bt.join(' ')})`);
  ok(g.ov <= 0 && (await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 0, `${tag} no sideways scroll`);
  ok(errs.length === 0, `${tag} no page errors ${errs.join(' | ')}`); await c.close(); }
await b.close(); console.log(`PASS rotation-ui: ${n} checks`);
