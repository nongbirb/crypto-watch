// v88 DeFi map "Yours" and "Build your own" in Chromium, desktop + phone, EN + TH. Usage: node tests/defimap-me-ui.mjs [baseUrl]
//  - a pasted address is read from Monad's RPC (answered by a fixed mock here) and priced by DefiLlama (mock): holdings = the mock,
//    in batches of at most 10 calls; idle tokens get up to 3 paths that fit the answers (risk, when you need it back, coin or dollars),
//    with a year's earnings at today's rate; tokens already earning say so; a bad address is refused; the address is remembered and
//    "Forget" clears it;
//  - a suggestion opens its card in the list;
//  - build your own: only real combinations are offered; the result = that path in the file; saving keeps it on this device;
//  - no sideways scroll, no page errors.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from '../node_modules/playwright-core/index.mjs';
const B = process.argv[2] || process.env.U || 'http://localhost:8787/';
const D = JSON.parse(fs.readFileSync('data/defimap.json', 'utf8')), T = D.tokens;
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok', m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ADDR = '0x1111111111111111111111111111111111111111', HOLD = { MON: 500, USDC: 400, SHMON: 25 }, PX = { MON: 2, USDC: 1, SHMON: 2.2 } /* MON $1,000 > USDC $400 > shMON $55 */;
const hex = (v, dec) => '0x' + (BigInt(Math.round(v * 1e6)) * 10n ** BigInt(dec - 6)).toString(16);
const pct = (v) => `${v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}%`, order = { low: 0, mid: 1, high: 2 };
for (const [vp, nm] of [[{ width: 1280, height: 950 }, 'desktop'], [{ width: 390, height: 844 }, 'phone']]) for (const lang of ['en', 'th']) {
  const tag = `${nm}-${lang}`, ph = nm === 'phone', c = await b.newContext({ viewport: vp, serviceWorkers: 'block', hasTouch: ph }); let maxBatch = 0;
  await c.route('https://rpc3.monad.xyz/', async (r) => { const q = JSON.parse(r.request().postData()); maxBatch = Math.max(maxBatch, q.length);
    const out = q.map((x) => { let s = null; if (x.method === 'eth_getBalance') s = 'MON'; else { const to = x.params[0].to.toLowerCase(); s = Object.keys(T).find((k) => T[k].addr === to); } const v = HOLD[s]; return { jsonrpc: '2.0', id: x.id, result: v ? hex(v, s === 'USDC' ? 6 : 18) : '0x0' }; });
    r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(out) }); });
  await c.route(/^https:\/\/coins\.llama\.fi\/prices\/current\//, (r) => { const ids = decodeURIComponent(r.request().url().split('/current/')[1]).split(','), coins = {};
    for (const id of ids) { const s = id === 'coingecko:monad' ? 'MON' : Object.keys(T).find((k) => 'monad:' + T[k].addr === id); if (s) coins[id] = { price: PX[s], decimals: s === 'USDC' ? 6 : 18, symbol: s }; }
    r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ coins }) }); });
  await c.addInitScript((l) => { if (sessionStorage.getItem('i')) return; sessionStorage.setItem('i', 1); localStorage.setItem('cw-lang', l); localStorage.removeItem('cw-defimap'); localStorage.removeItem('cw-defimap-me'); }, lang);
  const p = await c.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(B + 'index.html#/defimap'); await p.waitForSelector('#dmMe', { timeout: 30000 });
  await p.fill('[data-dmaddr] input', '0x123'); await p.click('[data-dmaddr] button[type=submit]'); await p.waitForTimeout(150); ok(await p.evaluate(() => !!document.querySelector('#dmMe .err')), `${tag} a bad address is refused`);
  await p.fill('[data-dmaddr] input', ADDR); await p.click('[data-dmaddr] button[type=submit]'); await p.waitForSelector('#dmMe .dm-h', { timeout: 15000 });
  const H = await p.$$eval('#dmMe .dm-h', (e) => e.map((x) => ({ head: x.querySelector('.dm-hh b').textContent, st: x.querySelector('.dm-st2').className.includes('idle') ? 'idle' : 'busy', sug: [...x.querySelectorAll('.dm-sg')].map((s) => ({ id: s.dataset.dmfocus, rate: s.querySelector('.dm-sgr').textContent, yr: s.querySelector('.dm-sgy').textContent })) })));
  ok(H.length === 3 && H.map((h) => h.head).join('|') === '500 MON|400 USDC|25 SHMON' && maxBatch <= 10, `${tag} holdings = the wallet, largest first (${H.map((h) => h.head).join(', ')}), RPC batches of ${maxBatch}`);
  ok(H[0].st === 'idle' && H[1].st === 'idle' && H[2].st === 'busy', `${tag} MON and USDC idle, shMON already earning`);
  const fits = (fam) => D.paths.filter((x) => x.fam === fam && order[x.risk] <= order.mid && !x.steps.some((s) => { const a = D.actions.find((y) => y.id === s.id); return a && a.mat && a.mat - Date.now() > 31 * 864e5; })).slice(0, 3);
  for (const [i, fam, amt, unit] of [[0, 'MON', 500, 'MON'], [1, 'USD', 400, 'USDC']]) { const want = fits(fam); ok(JSON.stringify(H[i].sug.map((x) => x.id)) === JSON.stringify(want.map((x) => x.id)) && H[i].sug.every((x, k) => x.rate === pct(want[k].apy) && x.yr.includes(unit)), `${tag} ${unit}: the paths that fit medium risk / within a month (${H[i].sug.map((x) => x.rate).join(', ') || 'none'})`);
    if (want[0]) { const yr = (amt * want[0].apy) / 100; ok(H[i].sug[0].yr.includes(yr.toLocaleString('en-US', { maximumFractionDigits: yr >= 10 ? 0 : 3 })), `${tag} ${unit}: a year at today's rate ≈ ${yr.toFixed(1)}`); } }
  // "any time": no staking, PT, credit or loop
  await p.click('[data-dmq="when:now"]'); await p.waitForTimeout(200); const anyT = await p.$$eval('#dmMe .dm-h:first-child .dm-sg', (e) => e.map((x) => x.dataset.dmfocus));
  ok(anyT.every((id) => !D.paths.find((x) => x.id === id).steps.some((s) => ['stake', 'fixed', 'credit', 'loop'].includes(s.act))), `${tag} "any time" leaves out staking, PTs, credit and loops`);
  await p.click('[data-dmq="keep:usd"]'); await p.waitForTimeout(200); const usd = await p.$$eval('#dmMe .dm-h:first-child .dm-sg', (e) => e.map((x) => x.dataset.dmfocus)); ok(usd.length && usd.every((id) => D.paths.find((x) => x.id === id).fam === 'USD'), `${tag} MON earning in dollars: dollar paths`);
  await p.click('[data-dmq="keep:coin"]'); await p.click('[data-dmq="when:month"]'); await p.waitForTimeout(200);
  // a suggestion opens its card
  const first = await p.$eval('#dmMe .dm-h:nth-child(2) .dm-sg', (e) => e.dataset.dmfocus); await p.click(`#dmMe .dm-h:nth-child(2) [data-dmfocus="${first}"]`);
  ok(await p.waitForFunction((id) => { const cd = document.querySelector(`.dm-card[data-dmp="${id}"]`); return !!cd && document.querySelector('[data-dmfam][aria-pressed="true"]').dataset.dmfam === 'USD' && Math.abs(cd.getBoundingClientRect().top + cd.getBoundingClientRect().height / 2 - innerHeight / 2) < innerHeight / 2; }, first, { timeout: 6000 }).then(() => true, () => false), `${tag} a suggestion opens its card in the list (after its smooth scroll)`);
  await p.reload(); await p.waitForSelector('#dmMe .dm-h', { timeout: 15000 }); ok(await p.evaluate((a) => document.querySelector('[data-dmaddr] input').value === a, ADDR), `${tag} the address is remembered and read again`);
  await p.click('[data-dmforget]'); await p.waitForTimeout(150); ok(await p.evaluate(() => !document.querySelector('#dmMe .dm-h') && !JSON.parse(localStorage.getItem('cw-defimap-me')).addr), `${tag} "Forget" clears it`);
  // build your own (MON)
  await p.click('[data-dmfam="MON"]'); await p.waitForTimeout(200); const s1 = await p.$$eval('[data-dmb^="s1:"]', (e) => e.map((x) => x.dataset.dmb.slice(3)));
  const firsts = [...new Set(D.paths.filter((x) => x.fam === 'MON').map((x) => x.steps.find((s) => s.id).id))]; ok(s1.length === firsts.length && s1.every((id) => firsts.includes(id)), `${tag} build: the ${s1.length} real first steps for MON`);
  const two = D.paths.find((x) => x.fam === 'MON' && x.steps.filter((s) => s.id).length === 2); if (two) { const [a1, a2] = two.steps.filter((s) => s.id).map((s) => s.id); await p.click(`[data-dmb="s1:${a1}"]`); await p.waitForTimeout(150); await p.click(`[data-dmb="s2:${a2}"]`); await p.waitForTimeout(200);
    ok(await p.evaluate((id) => !!document.querySelector(`#dmBld .dm-card[data-dmp="${id}"]`), two.id), `${tag} build: the result is that path (${pct(two.apy)})`);
    await p.click(`[data-dmsave="${two.id}"]`); await p.waitForTimeout(150); await p.reload(); await p.waitForSelector('#dmBld');
    ok(await p.evaluate((r) => [...document.querySelectorAll('.dm-sv .num')].some((x) => x.textContent === r), pct(two.apy)), `${tag} build: saved on this device`); await p.click('[data-dmunsave]'); }
  ok((await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 0, `${tag} no sideways scroll`);
  ok(errs.length === 0, `${tag} no page errors ${errs.join(' | ')}`); await c.close();
}
await b.close(); console.log(`PASS defimap-me-ui: ${n} checks`);
