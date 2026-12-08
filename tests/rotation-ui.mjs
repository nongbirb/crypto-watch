// v78/v79 Rotation page in Chromium, desktop + phone, EN + TH. Usage: node tests/rotation-ui.mjs [baseUrl]
//  - menu: Rotation in Research, right after Market health;
//  - chart: every coin of the view is a logo (no names on the chart), your coins (MON) always there, no two logos on one spot, ring = USD
//    trend, quadrant names outside the plot, a strip above says what is compared (vs BTC / Alpha);
//  - pointing at a coin (desktop) / tapping it (phone): a window with its numbers = the file and a live price, placed off the logo; its
//    5-day tail gets stronger towards today but never fully opaque, other tails stay faint;
//  - list groups and the detail card = the file; zoom in / reset; daily / weekly; vs BTC / Alpha (beta shown); sectors, "My coins",
//    search; backtest tiles = the file for the lens; no sideways scroll; no page errors.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from '../node_modules/playwright-core/index.mjs';
const B = process.argv[2] || process.env.U || 'http://localhost:8787/';
const D = JSON.parse(fs.readFileSync('data/rotation.json', 'utf8')), mine = JSON.parse(fs.readFileSync('tokens.json', 'utf8')).tokens.map((x) => x.symbol);
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok', m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const pct = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}%`;
// v81: every tail drawn ends at its own coin's logo (never cut at the edge, never ending in the air)
const tailsEnd = (p) => p.evaluate(() => [...document.querySelectorAll('.ro-tl.on')].map((g) => { const ls = [...g.querySelectorAll('line.sg')], last = ls[ls.length - 1], svg = document.querySelector('.ro-svg'), sr = svg.getBoundingClientRect(), k = sr.width / svg.viewBox.baseVal.width;
  const pt = document.querySelector(`.ro-pt[data-ros="${g.dataset.tl}"] .ro-ring`), pb = pt && pt.getBoundingClientRect(); if (!pb) return { s: g.dataset.tl, ok: false, why: 'no logo' };
  const d = Math.hypot(sr.left + +last.getAttribute('x2') * k - (pb.x + pb.width / 2), sr.top + +last.getAttribute('y2') * k - (pb.y + pb.height / 2)); return { s: g.dataset.tl, ok: d <= pb.width / 2, why: Math.round(d) + 'px' }; }));
const marks = (p) => p.$$eval('.ro-pt', (e) => e.map((x) => x.dataset.ros));
for (const [vp, nm] of [[{ width: 1280, height: 1000 }, 'desktop'], [{ width: 768, height: 1000 }, 'tablet']]) for (const lang of ['en', 'th']) { // v80: phones have their own block below
  const tag = `${nm}-${lang}`, ph = nm !== 'desktop', c = await b.newContext({ viewport: vp, serviceWorkers: 'block', hasTouch: ph });
  await c.route('**/data/rotation-live.json*', (r) => r.abort()); // closed bars only here; the live head has its own block below
  await c.addInitScript((l) => { if (sessionStorage.getItem('i')) return; sessionStorage.setItem('i', 1); localStorage.setItem('cw-lang', l); localStorage.removeItem('cw-rot'); }, lang);
  const p = await c.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(B + 'index.html#/rotation'); await p.waitForSelector('.ro-svg', { timeout: 60000 }); await p.waitForTimeout(800);
  if (!ph) { const nav = await p.$$eval('.nav a[href^="#/"]', (a) => a.map((x) => x.getAttribute('href'))); ok(nav.indexOf('#/rotation') === nav.indexOf('#/breadth') + 1, `${tag} menu: Rotation right after Market health`); }
  const V = D.views['BTC.d'].coins;
  const g = await p.evaluate(() => { const pts = [...document.querySelectorAll('.ro-pt')].map((e) => { const r = e.querySelector('.ro-ring').getBoundingClientRect(); return { s: e.dataset.ros, x: r.x + r.width / 2, y: r.y + r.height / 2, up: e.querySelector('.ro-ring').classList.contains('up'), img: !!e.querySelector('image') }; });
    const ql = [...document.querySelectorAll('.ro-ql')].map((e) => e.getBoundingClientRect()), plot = [...document.querySelectorAll('.ro-ax')].map((e) => e.getBoundingClientRect());
    return { pts, dots: document.querySelectorAll('.ro-dot').length, names: document.querySelectorAll('.ro-svg .ro-lb').length, exp: document.querySelector('.ro-exp').innerText, qlIn: ql.filter((q) => q.top > Math.min(...plot.map((x) => x.top)) + 2 && q.bottom < Math.max(...plot.map((x) => x.bottom)) - 2).length,
      tails: [...document.querySelectorAll('.ro-tl.on:not(.hov) line.sg')].map((e) => +getComputedStyle(e).opacity) }; });
  ok(g.pts.length === V.length && g.dots === 0 && g.names === 0 && V.every((x) => g.pts.some((q) => q.s === x.s)) && g.pts.filter((q) => q.img).length >= V.length - 3, `${tag} every coin is a logo (${g.pts.length}), no plain dots, no names on the chart`);
  ok(mine.filter((s) => s !== 'BTC').every((s) => g.pts.some((x) => x.s === s)) && g.pts.some((x) => x.s === 'MON'), `${tag} your coins (MON included) are on the chart`);
  let same = 0; for (let i = 0; i < g.pts.length; i++) for (let j = i + 1; j < g.pts.length; j++) if (Math.hypot(g.pts[i].x - g.pts[j].x, g.pts[i].y - g.pts[j].y) < 4) same++;
  ok(same === 0, `${tag} no two logos on the same spot (${same})`);
  ok(g.pts.every((x) => x.up === V.find((q) => q.s === x.s).up), `${tag} ring = the USD trend of each coin`);
  ok(g.qlIn === 0, `${tag} quadrant names outside the plot`);
  { const T = await tailsEnd(p); ok(T.length >= 3 && T.every((x) => x.ok), `${tag} vs BTC: every tail ends at its logo (${T.map((x) => x.s + ' ' + x.why).join(', ')})`); }
  ok(/BTC/.test(g.exp) && (lang === 'en' ? /Compared/.test(g.exp) : /เทียบอะไร/.test(g.exp)), `${tag} strip above the chart says what is compared`);
  ok(g.tails.length > 0 && Math.max(...g.tails) <= 0.36, `${tag} leaders' tails stay faint (max opacity ${Math.max(...g.tails).toFixed(2)})`);
  // point at / tap a coin
  const who = V.find((x) => x.q === 'L') || V[0], el = await p.$(`.ro-pt[data-ros="${who.s}"]`), bb = await el.boundingBox();
  if (ph) await p.tap(`.ro-pt[data-ros="${who.s}"]`); else await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
  await p.waitForFunction(() => { const t = document.querySelector('#roTip'); return t && !t.hidden && /\$/.test((t.querySelector('[data-ropx]') || {}).textContent || ''); }, null, { timeout: 20000 });
  const tip = await p.evaluate((s) => { const t = document.querySelector('#roTip'), r = t.getBoundingClientRect(), l = document.querySelector(`.ro-pt[data-ros="${s}"] .ro-ring`).getBoundingClientRect();
    const op = [...document.querySelectorAll(`.ro-tl[data-tl="${s}"] line.sg`)].map((e) => +getComputedStyle(e).opacity);
    return { txt: t.innerText, chg: (t.querySelector('[data-rok="chg"] b') || {}).textContent, usd: (t.querySelector('[data-rok="usd"] b') || {}).textContent, px: t.querySelector('[data-ropx]').textContent, cover: !(r.right < l.left || r.left > l.right || r.bottom < l.top || r.top > l.bottom), op, more: !!t.querySelector('[data-romore]') }; }, who.s);
  ok(tip.txt.includes(who.s) && tip.chg === pct(who.chg) && tip.usd === pct(who.usd) && /\$[\d,.]+/.test(tip.px), `${tag} ${who.s} window: ${tip.chg} / ${tip.usd} = the file, price ${tip.px.replace(/\s+/g, ' ')}`);
  ok(!tip.cover, `${tag} the window does not cover the logo`);
  ok(tip.op.length >= 3 && tip.op.every((v, i) => i === 0 || v > tip.op[i - 1]) && Math.max(...tip.op) < 0.9 && Math.max(...tip.op) >= 0.6, `${tag} its tail: stronger towards today, never full (${tip.op.map((v) => v.toFixed(2)).join(' → ')})`);
  await p.evaluate(() => render(true)); await p.waitForTimeout(200); ok(await p.evaluate((x) => !document.querySelector('#roTip').hidden && document.querySelector('#roTip').textContent.includes(x), who.s), `${tag} v91: the app's price refresh keeps the window open`);
  if (ph) { ok(tip.more, `${tag} the window has "More"`); await p.click('#roTip [data-romore]'); await p.waitForSelector('#roSheet:not([hidden]) .ro-det', { timeout: 5000 });
    const det = await p.$eval('#roSheet .ro-det', (d) => [...d.querySelectorAll('.ro-kv b.num')].map((x) => x.textContent)); ok(det.includes(pct(who.chg)), `${tag} "More" opens the sheet with the same numbers`); await p.click('#roSheet [data-rox]'); await p.waitForTimeout(300); }
  else { await p.mouse.move(2, 2); await p.waitForTimeout(200); ok(await p.evaluate(() => document.querySelector('#roTip').hidden), `${tag} the window goes away when the pointer leaves`);
    await p.click(`.ro-list [data-ros="${who.s}"]`); await p.waitForTimeout(400); const det = await p.$$eval('.ro-dcard .ro-kv b.num', (e) => e.map((x) => x.textContent)); ok(det.includes(pct(who.chg)) && det.includes(pct(who.usd)), `${tag} clicking it in the list pins the side card`); await p.click('.ro-dcard [data-rox]'); }
  // list = the file
  const L = await p.evaluate(() => [...document.querySelectorAll('.ro-list .ro-sec')].map((s) => { const out = []; let e = s.nextElementSibling; while (e && !e.classList.contains('ro-sec')) { if (e.dataset.ros) out.push(e.dataset.ros); e = e.nextElementSibling; } return out; }));
  ok(JSON.stringify(L[0]) === JSON.stringify(V.filter((x) => x.q === 'L' && x.up).map((x) => x.s).slice(0, 6)) && JSON.stringify(L[1]) === JSON.stringify(V.filter((x) => x.q === 'L' && !x.up).map((x) => x.s).slice(0, 6)), `${tag} list groups = the file`);
  // zoom
  await p.click('[data-rozoom="in"]'); await p.click('[data-rozoom="in"]'); await p.waitForTimeout(300);
  const zm = await p.evaluate(() => { const svg = document.querySelector('.ro-svg'), s = svg.getBoundingClientRect(), [l, tp, rr, bt] = svg.dataset.plot.split(',').map(Number), k = s.width / svg.viewBox.baseVal.width, r = { left: s.left + l * k, top: s.top + tp * k, right: s.left + rr * k, bottom: s.top + bt * k }; return { n: document.querySelectorAll('.ro-pt').length, inside: [...document.querySelectorAll('.ro-pt')].every((e) => { const q = e.querySelector('.ro-ring').getBoundingClientRect(), x = q.x + q.width / 2, y = q.y + q.height / 2; return x >= r.left - 1 && x <= r.right + 1 && y >= r.top - 1 && y <= r.bottom + 1; }) }; });
  ok(zm.n < V.length && zm.n > 0 && zm.inside, `${tag} zoomed in: ${zm.n} of ${V.length} coins in view, none pinned to the edge`);
  await p.click('[data-rozoom="reset"]'); await p.waitForTimeout(200); ok((await marks(p)).length === V.length, `${tag} reset shows every coin again`);
  // weekly, Alpha, chips, my coins, search, backtest
  await p.click('[data-rotf="w"]'); await p.waitForTimeout(300); ok((await marks(p)).length === D.views['BTC.w'].coins.length, `${tag} weekly view: ${D.views['BTC.w'].coins.length} coins`); await p.click('[data-rotf="d"]');
  await p.click('[data-rolens="ALPHA"]'); await p.waitForTimeout(400); const AV = D.views['ALPHA.d'].coins, am = await marks(p);
  { const T = await tailsEnd(p); ok(T.length >= 3 && T.every((x) => x.ok), `${tag} Alpha: every tail ends at its logo (${T.map((x) => x.s + ' ' + x.why).join(', ')})`); }
  const ar = await p.evaluate(() => ({ exp: document.querySelector('.ro-exp').innerText, first: (document.querySelector('.ro-list .ro-row') || {}).dataset, v: (document.querySelector('.ro-list .ro-row .v b') || {}).textContent }));
  const a0 = AV.find((x) => ar.first && x.s === ar.first.ros);
  ok(am.length === AV.length && !am.includes('BTC') && /Alpha/.test(ar.exp) && a0 && ar.v === pct(a0.chg), `${tag} Alpha: ${am.length} coins, strip explains alpha, list values = the file (${ar.first && ar.first.ros} ${ar.v})`);
  const bt = await p.$$eval('[data-robt] .ro-st b', (e) => e.map((x) => x.textContent)), want = ['lead_up', 'lead_down', 'top20', 'bot20'].map((k) => { const v = D.bt['ALPHA.d'][k].ex; return `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(2)}%`; });
  ok(JSON.stringify(bt) === JSON.stringify(want), `${tag} Alpha backtest tiles = the file (${bt.join(' ')})`);
  await p.click('[data-rolens="BTC"]'); await p.click('[data-rocat="mine"]'); await p.waitForTimeout(300);
  const my = await marks(p); ok(my.length && my.every((s) => mine.includes(s)), `${tag} "My coins": ${my.join(', ')}`);
  const cat = await p.$eval('[data-rocat]:nth-child(3)', (e) => e.dataset.rocat); await p.click(`[data-rocat="${cat}"]`); await p.waitForTimeout(300);
  const cs = await marks(p); ok(cs.length && cs.every((s) => D.coins[s].cat === cat), `${tag} sector ${cat}: ${cs.length} coins, all ${cat}`);
  await p.click('[data-rocat="all"]'); await p.fill('[data-roq]', 'mon'); await p.waitForTimeout(300); const q = await marks(p); ok(q.includes('MON') && q.length < 6, `${tag} search "mon": ${q.join(', ')}`); await p.fill('[data-roq]', '');
  ok((await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 0, `${tag} no sideways scroll`);
  ok(errs.length === 0, `${tag} no page errors ${errs.join(' | ')}`); await c.close(); }
// v80 phones (<= 560 px): one control row + filter sheet, one-line explanation, chart in the first screen, focus mode, tap a crowded spot to
// zoom, docked card with next / previous, full screen, five rows per list group, folded backtest
for (const [w, h] of [[390, 844], [360, 780]]) for (const lang of ['en', 'th']) {
  const tag = `phone${w}-${lang}`, c = await b.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block', hasTouch: true });
  await c.route('**/data/rotation-live.json*', (r) => r.abort()); // closed bars only here; the live head has its own block below
  await c.addInitScript((l) => { if (sessionStorage.getItem('i')) return; sessionStorage.setItem('i', 1); localStorage.setItem('cw-lang', l); localStorage.removeItem('cw-rot'); }, lang);
  const p = await c.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(B + 'index.html#/rotation'); await p.waitForSelector('.ro-svg', { timeout: 60000 }); await p.waitForTimeout(800);
  const V = D.views['BTC.d'].coins, far = [...V].sort((a, x) => Math.hypot(x.tail[9][0] - 100, x.tail[9][1] - 100) - Math.hypot(a.tail[9][0] - 100, a.tail[9][1] - 100)).slice(0, 20).map((x) => x.s), G = { real: V.filter((x) => x.q === 'L' && x.up).sort((a, x) => x.sc - a.sc), less: V.filter((x) => x.q === 'L' && !x.up).sort((a, x) => x.sc - a.sc) }, focus = new Set([...far, ...mine.filter((s) => V.some((x) => x.s === s)), ...G.real.slice(0, 3).map((x) => x.s), ...G.less.slice(0, 2).map((x) => x.s)]);
  const L = await p.evaluate(() => { const y = (s) => { const e = document.querySelector(s); return e ? Math.round(e.getBoundingClientRect().top + scrollY) : null; }; return { chart: y('#roCh'), bar: !!document.querySelector('.ro-bar'), chips: !!document.querySelector('.ro-ph > .ro-chips'), filtHidden: document.querySelector('#roFilt').hidden, exp: document.querySelector('.ro-exp1').getBoundingClientRect().height, full: !!document.querySelector('.ro-ph .ro-exp'), pts: [...document.querySelectorAll('.ro-pt')].map((e) => e.dataset.ros), dots: [...document.querySelectorAll('.ro-dot')].map((e) => e.dataset.ros), bt: document.querySelector('details[data-robt]'), rows: [...document.querySelectorAll('.ro-list .ro-sec')].map((s) => { let k = 0, e = s.nextElementSibling; while (e && !e.classList.contains('ro-sec')) { if (e.dataset.ros) k++; e = e.nextElementSibling; } return k; }) }; });
  ok(L.chart < 240 && !L.bar && !L.chips && L.filtHidden, `${tag} one control row, filters in a sheet: the chart starts at ${L.chart}px`);
  ok(L.exp < 40 && !L.full, `${tag} one-line explanation (${Math.round(L.exp)}px), the full one behind i`);
  ok(L.pts.length === focus.size && L.pts.every((s) => focus.has(s)) && L.dots.length === V.length - focus.size && mine.filter((s) => s !== 'BTC').every((s) => L.pts.includes(s)), `${tag} focus mode: ${L.pts.length} logos (20 farthest + yours), ${L.dots.length} dots`);
  { const T = await tailsEnd(p); ok(T.length >= 3 && T.every((x) => x.ok), `${tag} every tail ends at its logo (${T.map((x) => x.s + ' ' + x.why).join(', ')})`); }
  ok(L.bt && !L.bt.open && L.rows.every((k) => k <= 5), `${tag} backtest folded, list groups of at most 5 rows (${L.rows.join(', ')})`);
  await p.click('[data-roexp]'); await p.waitForTimeout(200); ok(await p.evaluate(() => !!document.querySelector('.ro-ph .ro-exp') && !document.querySelector('.ro-ph .ro-exp [data-rozoom]')), `${tag} i opens the full explanation`); await p.click('[data-roexp]');
  // a logo: docked card under the chart, next / previous
  const who = L.pts.find((s) => s !== 'BTC'), cv = V.find((x) => x.s === who); await p.tap(`.ro-pt[data-ros="${who}"]`);
  await p.waitForFunction(() => /\$/.test((document.querySelector('#roDock [data-ropx]') || {}).textContent || ''), null, { timeout: 20000 });
  const dk = await p.evaluate(() => { const d = document.querySelector('#roDock'), s = document.querySelector('.ro-svg').getBoundingClientRect(), r = d.getBoundingClientRect(); return { s: d.querySelector('[data-rodk]').dataset.rodk, nums: [...d.querySelectorAll('.ro-dkv b.num')].map((x) => x.textContent), below: r.top >= s.bottom - 1 }; });
  ok(dk.s === who && dk.nums.includes(pct(cv.chg)) && dk.nums.includes(pct(cv.usd)) && dk.below, `${tag} ${who}: card under the chart (not over it) with ${dk.nums.slice(1).join(' / ')} = the file and a live price`);
  const order = [...V].sort((a, x) => x.sc - a.sc).map((x) => x.s), i0 = order.indexOf(who);
  await p.tap('[data-rodkn="1"]'); await p.waitForTimeout(300); ok((await p.evaluate(() => RO.dock)) === order[(i0 + 1) % order.length], `${tag} › moves to the next coin by score`);
  await p.tap('[data-rodkx]'); await p.waitForTimeout(200);
  // a crowded spot: zoom there, every logo in view
  await p.evaluate(() => document.querySelector('.ro-svg').scrollIntoView({ block: 'center' })); await p.waitForTimeout(200);
  const at = await p.evaluate(() => { const ds = [...document.querySelectorAll('.ro-dot')].map((e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }); let best = null, bn = 0; for (const [x, y] of ds) { const u = document.elementFromPoint(x, y); if (u && u.closest('.ro-pt')) continue; /* not under a logo: a logo opens its card */ const k = ds.filter(([a, q]) => Math.hypot(a - x, q - y) < 20).length; if (k > bn) { bn = k; best = [x, y]; } } return best; });
  await p.touchscreen.tap(at[0], at[1]); await p.waitForTimeout(500);
  const zm = await p.evaluate(() => ({ k: RO.z.k, dots: document.querySelectorAll('.ro-dot').length, pts: document.querySelectorAll('.ro-pt').length }));
  ok(zm.k > 2 && zm.dots === 0 && zm.pts > 0, `${tag} tapping a crowded spot zooms there (×${zm.k}) and shows every logo in view (${zm.pts})`);
  // v89: right beside a logo in a crowded spot the phone moves the tap onto that logo; the chart still zooms (a logo under the finger opens its card)
  await p.tap('[data-rozoom="reset"]'); await p.waitForTimeout(300); await p.evaluate(() => document.querySelector('.ro-svg').scrollIntoView({ block: 'center' })); await p.waitForTimeout(200);
  const nx = await p.evaluate(() => { const c = (e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2, r.width / 2]; }, rings = [...document.querySelectorAll('.ro-pt .ro-ring')].map(c), marks = [...rings, ...[...document.querySelectorAll('.ro-dot')].map(c)];
    for (const [x, y, rr] of rings) for (let a = 0; a < 16; a++) { const px = x + Math.cos(a * Math.PI / 8) * (rr + 4), py = y + Math.sin(a * Math.PI / 8) * (rr + 4), top = document.elementFromPoint(px, py);
      if (top && top.closest('.ro-svg') && !top.closest('.ro-pt') && marks.filter(([u, v]) => Math.hypot(u - px, v - py) < 26).length >= 4) return [px, py]; } return null; });
  if (nx) { await p.touchscreen.tap(nx[0], nx[1]); await p.waitForTimeout(500); const z2 = await p.evaluate(() => ({ k: RO.z.k, dock: RO.dock })); ok(z2.k > 2 && !z2.dock, `${tag} a tap beside a logo in a crowded spot zooms (×${z2.k}), no card`); }
  else ok(true, `${tag} (no logo in a crowded spot today)`);
  await p.tap('[data-rozoom="reset"]'); await p.tap('[data-roall="1"]'); await p.waitForTimeout(300); ok((await p.$$eval('.ro-pt', (e) => e.length)) === V.length, `${tag} "All" shows every logo`); await p.tap('[data-roall="0"]');
  await p.tap('[data-rofs]'); await p.waitForTimeout(300); const fs = await p.evaluate(() => { const r = document.querySelector('.ro-ch').getBoundingClientRect(); return { pos: getComputedStyle(document.querySelector('.ro-ch')).position, h: document.querySelector('.ro-svg').getBoundingClientRect().height, w: r.width }; });
  ok(fs.pos === 'fixed' && fs.w >= w - 1 && fs.h > h * 0.6, `${tag} full screen: chart ${Math.round(fs.h)}px tall`); await p.tap('[data-rofs]');
  // filter sheet
  await p.tap('[data-rofilt]'); await p.waitForTimeout(200); ok(await p.evaluate(() => !document.querySelector('#roFilt').hidden), `${tag} Filter opens the sheet`);
  await p.tap('#roFilt [data-rocat="mine"]'); await p.waitForTimeout(300); const my = await marks(p); ok(my.length && my.every((s) => mine.includes(s)) && /Mine|ของฉัน/.test(await p.$eval('[data-rofilt]', (e) => e.textContent)) && await p.evaluate(() => document.querySelector('#roFilt').hidden), `${tag} "My coins" from the sheet: ${my.join(', ')}; the sheet closes, the button says so`);
  await p.tap('[data-rofilt]'); await p.tap('#roFilt [data-rocat="all"]'); await p.waitForTimeout(200);
  await p.tap('.ro-list [data-rolmore]').catch(() => {}); await p.waitForTimeout(200);
  ok((await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 0, `${tag} no sideways scroll`);
  ok(errs.length === 0, `${tag} no page errors ${errs.join(' | ')}`); await c.close(); }
await b.close(); console.log(`PASS rotation-ui: ${n} checks`);
