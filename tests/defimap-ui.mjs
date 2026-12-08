// v87 / v88 DeFi map page in Chromium, desktop + phone, EN + TH. Usage: node tests/defimap-ui.mjs [baseUrl]
//  - menu: DeFi map first in the DeFi group; families (dollars / MON / ETH / BTC / HYPE / SOL) with their path counts = the file;
//  - every chain ranked together after the cost of moving in and out (scripts/defimap-lib.mjs cost) for the amount, days and the chain
//    your coins are on: card rates, order, risk and the "move with Circle's bridge" step = the library; changing where your dollars are,
//    the amount or the days re-ranks the same way;
//  - filters: one chain; treasuries & RWA; stocks & gold; hide verified-investor only (KYC);
//  - v90: two tabs (Suggested, Build your own); no big map; each card can be opened as blocks; a path whose last coin can go on
//    shows up to 3 apps that take it (same chain, by rate);
//  - 8 cards then "Show all", risk filter, risk sort; simulate = the library's simulator on the file's history; compare 2, remembered;
//  - no sideways scroll; no page errors.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from '../node_modules/playwright-core/index.mjs';
import { simulate, cost, level, unpackHist } from '../scripts/defimap-lib.mjs';
const B = process.argv[2] || process.env.U || 'http://localhost:8787/';
const D = JSON.parse(fs.readFileSync('data/defimap.json', 'utf8')), HF = JSON.parse(fs.readFileSync('data/defimap-hist.json', 'utf8')); D.hist = {}; for (const k of Object.keys(HF.hist)) D.hist[k] = unpackHist(HF.hist[k]);
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok', m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const pct = (v) => `${v > 0 ? '' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}%`, rk = { low: 0, mid: 1, high: 2 }, FAMS = ['USD', 'MON', 'ETH', 'BTC', 'HYPE', 'SOL'];
const eff = (p, home, amt = 1000, days = 90) => { const c = cost(p, home, amt, days, D.costs); return { ...c, risk: c.away ? level(p.score + 0.5) : p.risk }; };
const ranked = (P, home, amt, days) => P.slice().sort((a, x) => eff(x, home, amt, days).net - eff(a, home, amt, days).net);
for (const [vp, nm] of [[{ width: 1280, height: 950 }, 'desktop'], [{ width: 390, height: 844 }, 'phone']]) for (const lang of ['en', 'th']) {
  const tag = `${nm}-${lang}`, ph = nm === 'phone', c = await b.newContext({ viewport: vp, serviceWorkers: 'block', hasTouch: ph });
  await c.addInitScript((l) => { if (sessionStorage.getItem('i')) return; sessionStorage.setItem('i', 1); localStorage.setItem('cw-lang', l); localStorage.removeItem('cw-defimap'); localStorage.removeItem('cw-defimap-me'); }, lang);
  const p = await c.newPage(), errs = [], hreq = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('request', (r) => { if (/defimap-hist\.json/.test(r.url())) hreq.push(r.url()); });
  await p.goto(B + 'index.html#/markets'); await p.waitForTimeout(300);
  if (ph) { await p.click('#tabBar .tb-more'); const after = await p.evaluate(() => { const s = [...document.querySelectorAll('#gearMenu .gm-sep')].find((x) => x.textContent === 'DeFi'); const a = s && s.nextElementSibling; return a && [a.getAttribute('href'), a.nextElementSibling && a.nextElementSibling.getAttribute('href')]; }); ok(after && after[0] === '#/defimap' && after[1] === '#/delta', `${tag} DeFi group: DeFi map, then Delta-neutral`); await p.keyboard.press('Escape'); }
  else { const nav = await p.$$eval('.nav a[href^="#/"]', (a) => a.map((x) => x.getAttribute('href'))); ok(nav.indexOf('#/defimap') >= 0 && nav.indexOf('#/defimap') + 1 === nav.indexOf('#/delta'), `${tag} sidebar: DeFi map, then Delta-neutral`); }
  await p.goto(B + 'index.html#/defimap'); await p.waitForSelector('.dm-card', { timeout: 30000 }); await p.waitForTimeout(400);
  const fams = await p.$$eval('[data-dmfam]', (e) => e.map((x) => [x.dataset.dmfam, x.querySelector('.mut').textContent])); ok(JSON.stringify(fams) === JSON.stringify(FAMS.map((f) => [f, String(D.paths.filter((x) => x.fam === f).length)])), `${tag} families with their path counts (${fams.map((x) => x.join(' ')).join(', ')})`);
  const cards = async () => p.$$eval('.dm-card', (e) => e.map((x) => ({ id: x.dataset.dmp, rate: x.querySelector('.dm-rate b').textContent, risk: x.querySelector('.dm-risk').className.match(/r-(\w+)/)[1], chain: x.querySelector('.dm-tag.ch').textContent, move: !!x.querySelector('.dm-s.move'), steps: x.querySelectorAll('.dm-s:not(.swap):not(.move)').length, via: (x.querySelector('.dm-tag[class*="v-"]') || {}).className || '', kyc: !!x.querySelector('.dm-tag.kyc') })));
  const same = (C, want, home, amt = 1000, days = 90) => C.every((x, i) => { const w = want[i], e = eff(w, home, amt, days); return x.id === w.id && x.rate === pct(e.net) && x.risk === e.risk && x.chain === w.chain && x.move === e.away && x.steps === w.steps.filter((s) => s.id).length; });
  // dollars on Monad (the default), every chain together after costs
  const U = D.paths.filter((x) => x.fam === 'USD'); let C = await cards(), W = ranked(U, 'Monad', 1000, 90);
  ok(hreq.length === 0, `${tag} v91: the list opens without the rate histories (a file of their own)`);
  ok(C.length === 8 && same(C, W, 'Monad'), `${tag} dollars on Monad: the 8 best after costs across chains (${C.map((x) => `${x.rate} ${x.chain.slice(0, 3)}`).join(' ')})`);
  ok(C.some((x) => x.chain !== 'Monad') ? C.filter((x) => x.chain !== 'Monad').every((x) => x.move) : true, `${tag} a path on another chain starts with the move through Circle's bridge`);
  // your dollars are on Ethereum; $200 for 30 days
  await p.click('[data-dmhome="Ethereum"]'); await p.waitForTimeout(250); C = await cards(); W = ranked(U, 'Ethereum', 1000, 90); ok(same(C, W, 'Ethereum'), `${tag} dollars on Ethereum: re-ranked (${C.slice(0, 3).map((x) => x.rate).join(' ')})`);
  await p.fill('[data-dmamt]', '200'); await p.press('[data-dmamt]', 'Enter'); await p.waitForTimeout(250); await p.fill('[data-dmdays]', '30'); await p.press('[data-dmdays]', 'Enter'); await p.waitForTimeout(300);
  C = await cards(); W = ranked(U, 'Ethereum', 200, 30); ok(same(C, W, 'Ethereum', 200, 30), `${tag} $200 for 30 days: costs weigh more (${C.slice(0, 3).map((x) => x.rate).join(' ')})`);
  await p.fill('[data-dmamt]', '1000'); await p.press('[data-dmamt]', 'Enter'); await p.waitForTimeout(200); await p.fill('[data-dmdays]', '90'); await p.press('[data-dmdays]', 'Enter'); await p.waitForTimeout(200); await p.click('[data-dmhome="Monad"]'); await p.waitForTimeout(200);
  // filters
  await p.click('[data-dmch="Solana"]'); await p.waitForTimeout(250); C = await cards(); ok(C.length && C.every((x) => x.chain === 'Solana' && x.move), `${tag} only Solana: ${C.length} cards, each moved there`);
  await p.click('[data-dmch="all"]'); await p.click('[data-dmvia="rwa"]'); await p.waitForTimeout(250); C = await cards(); ok(C.length && C.every((x) => /v-rwa/.test(x.via)) && same(C, ranked(U.filter((x) => x.via === 'rwa'), 'Monad'), 'Monad'), `${tag} treasuries & RWA: ${C.length} cards`);
  ok(C.some((x) => x.kyc), `${tag} RWA cards carry the KYC tag where the issuer requires it`); await p.click('[data-dmnokyc]'); await p.waitForTimeout(250); C = await cards(); ok(C.length && C.every((x) => !U.find((u) => u.id === x.id).kyc || U.find((u) => u.id === x.id).kyc === 'dex'), `${tag} hide verified-investor only: none left`); await p.click('[data-dmnokyc]');
  await p.click('[data-dmvia="stock"]'); await p.waitForTimeout(250); C = await cards(); ok(C.length && C.every((x) => /v-(stock|gold)/.test(x.via)), `${tag} stocks & gold: ${C.length} cards`);
  ok(await p.evaluate(() => [...document.querySelectorAll('.dm-card')].some((x) => /half/i.test(x.textContent) || /ครึ่ง/.test(x.textContent))), `${tag} a stock half shows its half swap`); await p.click('[data-dmvia="all"]'); await p.waitForTimeout(200);
  // v90: tabs, no map, "Open as blocks" and where the last coin can go next
  ok(await p.evaluate(() => document.querySelectorAll('[data-dmtab]').length === 2 && document.querySelector('[data-dmtab="pick"]').getAttribute('aria-pressed') === 'true' && !document.querySelector('.dm-map,.dm-vmap,#dmBld')), `${tag} Suggested | Build your own tabs, no big map`);
  ok(await p.evaluate(() => [...document.querySelectorAll('.dm-card')].every((c) => c.querySelector(`[data-lgpath="${c.dataset.dmp}"]`))), `${tag} every card opens as blocks`);
  { const nx = await p.evaluate(() => [...document.querySelectorAll('.dm-card')].map((c) => ({ id: c.dataset.dmp, next: [...c.querySelectorAll('.dm-next [data-lgpath]')].map((b) => b.dataset.lgpath.split('|')[1]) })));
    const want = (id) => { const x = D.paths.find((q) => q.id === id), last = [...x.steps].reverse().find((s) => s.id), a = last && D.actions.find((q) => q.id === last.id); if (!a || !a.out || last.act === 'loop') return []; const used = new Set(x.steps.map((s) => s.id)), W = { ETH: 'WETH', WETH: 'ETH', SOL: 'WSOL', WSOL: 'SOL', MON: 'WMON', WMON: 'MON', HYPE: 'WHYPE', WHYPE: 'HYPE' }, same = (u, v) => u === v || W[u] === v;
      return D.actions.filter((q) => q.chain === x.chain && q.act !== 'collateral' && !used.has(q.id) && q.ins.some((t) => same(t, a.out)) && !q.ins.some((t) => t !== a.out && !same(t, a.out))).sort((u, v) => v.apy - u.apy).slice(0, 3).map((q) => q.apy); };
    ok(nx.every((c) => { const w = want(c.id); return c.next.length === w.length && c.next.every((id, i) => D.actions.find((q) => q.id === id).apy === w[i]); }), `${tag} "can go on": the apps on that chain that take the last coin, best first (${nx.filter((c) => c.next.length).length} cards)`); }
  // MON: one chain, nothing to move
  await p.click('[data-dmfam="MON"]'); await p.waitForTimeout(300); C = await cards(); const M = ranked(D.paths.filter((x) => x.fam === 'MON'), 'Monad'); ok(C.length === Math.min(8, M.length) && same(C, M, 'Monad') && C.every((x) => !x.move), `${tag} MON cards = the file after costs (${C.map((x) => x.rate).join(' ')})`);
  // ETH: on Ethereum by default; show all; risk filter and sort
  await p.click('[data-dmfam="ETH"]'); await p.waitForTimeout(300); const E = ranked(D.paths.filter((x) => x.fam === 'ETH'), 'Ethereum'); C = await cards(); ok(same(C, E, 'Ethereum'), `${tag} ETH on Ethereum: ranked with Monad and Hyperliquid after the swap-bridge-swap cost`);
  await p.click('[data-dmmore]'); await p.waitForTimeout(250); ok((await cards()).length === E.length, `${tag} "Show all" lists ${E.length}`);
  await p.click('[data-dmrisk="low"]'); await p.waitForTimeout(200); C = await cards(); ok(C.every((x) => x.risk === 'low') && C.length === Math.min(8, E.filter((x) => eff(x, 'Ethereum').risk === 'low').length), `${tag} lower-risk filter: ${C.length} paths`); await p.click('[data-dmrisk="all"]');
  await p.click('[data-dmsort="risk"]'); await p.waitForTimeout(200); C = await cards(); ok(C.every((x, i) => i === 0 || rk[C[i - 1].risk] <= rk[x.risk]), `${tag} sorted by least risk`); await p.click('[data-dmsort="apy"]'); await p.waitForTimeout(200);
  // simulate the first dollar card
  await p.click('[data-dmfam="USD"]'); await p.waitForTimeout(300); C = await cards(); const P0 = D.paths.find((x) => x.id === C[0].id); await p.click(`[data-dmsim="${P0.id}"]`); await p.waitForSelector('#dmSim .dm-simr');
  for (const days of [90, 30]) { if (days !== 90) { await p.click(`[data-dmsimd="${days}"]`); await p.waitForTimeout(200); } const got = await p.$eval('#dmSim .dm-simr', (e) => e.innerText), R = simulate(P0, D.hist, days, 1000, Date.now()); ok(got.includes(`(${R.pct.toFixed(2)}%)`), `${tag} simulate ${days} days = the library (${R.pct.toFixed(2)}%)`); }
  ok(await p.evaluate(() => document.querySelectorAll('#dmSim svg polyline').length === 2), `${tag} simulate draws its line`);
  ok(hreq.length === 1, `${tag} v91: Simulate loads the rate histories once (${hreq.length})`);
  // compare 2, remembered
  await p.click(`[data-dmcmp="${C[0].id}"]`); await p.waitForTimeout(150); await p.click(`[data-dmcmp="${C[1].id}"]`); await p.waitForTimeout(250);
  const cm = await p.evaluate(() => ({ cols: document.querySelectorAll('#dmCmp thead th').length - 1, rate: [...document.querySelectorAll('#dmCmp tbody tr:nth-child(2) td')].map((x) => x.textContent) }));
  ok(cm.cols === 2 && cm.rate.join() === [C[0].rate, C[1].rate].join(), `${tag} comparing 2 paths side by side after costs (${cm.rate.join(' vs ')})`);
  await p.reload(); await p.waitForSelector('.dm-card'); ok(await p.evaluate(() => document.querySelectorAll('#dmCmp thead th').length === 3), `${tag} the comparison is remembered`); await p.click('[data-dmcmpclear]'); await p.waitForTimeout(150);
  ok((await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 0, `${tag} no sideways scroll`);
  ok(errs.length === 0, `${tag} no page errors ${errs.join(' | ')}`); await c.close();
}
await b.close(); console.log(`PASS defimap-ui: ${n} checks`);
