// v88 DeFi map "Yours" and "Build your own" in Chromium, desktop + phone, EN + TH. Usage: node tests/defimap-me-ui.mjs [baseUrl]
//  - one 0x address is read on Monad, Ethereum and HyperEVM, a Solana address on Solana (each chain's public RPC, answered by fixed
//    mocks here) and priced by DefiLlama (mock): holdings = the mocks, by chain, largest first; EVM batches of at most 10 calls; Solana
//    read as its associated token accounts (the USDC one at its known address) in one call;
//  - idle holdings get up to 3 paths that fit the answers, from any chain, ranked after the cost of moving from where they are
//    (scripts/defimap-lib.mjs cost); tokens already earning say so; bad addresses are refused; the addresses are remembered and
//    "Forget" clears them; a chain that does not answer is named and the others still show;
//  - a suggestion opens its card in the list (with that holding's chain as where the coins are);
//  - build your own: only real combinations are offered; the result = that path in the file; saving keeps it on this device;
//  - no sideways scroll, no page errors.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from '../node_modules/playwright-core/index.mjs';
import { cost, level } from '../scripts/defimap-lib.mjs';
const B = process.argv[2] || process.env.U || 'http://localhost:8787/';
const D = JSON.parse(fs.readFileSync('data/defimap.json', 'utf8')), T = D.tokens;
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok', m); };
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ADDR = '0x1111111111111111111111111111111111111111', SOLW = '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM', SOL_USDC_ATA = 'FGETo8T8wMcN2wCjav8VK6eh3dLk63evNDPxzLSJra8B'; // checked against Solana mainnet
const HOLD = { Monad: { MON: 500, USDC: 400, SHMON: 25 }, Ethereum: { USDC: 1200 }, Hyperliquid: {} }, PX = { MON: 2, USDC: 1, SHMON: 2.2, SOL: 57 }, SOLH = { SOL: 3, USDC: 50 };
const RPC = { 'https://rpc3.monad.xyz/': 'Monad', 'https://ethereum-rpc.publicnode.com/': 'Ethereum', 'https://rpc.hyperliquid.xyz/evm': 'Hyperliquid' }, LL = { monad: 'Monad', ethereum: 'Ethereum', hyperliquid: 'Hyperliquid', solana: 'Solana' };
const hex = (v, dec) => '0x' + (BigInt(Math.round(v * 1e6)) * 10n ** BigInt(dec - 6)).toString(16), decOf = (s) => (s === 'USDC' ? 6 : 18);
const pct = (v) => `${v > 0 ? '' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}%`, order = { low: 0, mid: 1, high: 2 };
const symAt = (ch, addr) => Object.keys(T[ch]).find((k) => T[ch][k].addr === addr);
for (const [vp, nm] of [[{ width: 1280, height: 950 }, 'desktop'], [{ width: 390, height: 844 }, 'phone']]) for (const lang of ['en', 'th']) {
  const tag = `${nm}-${lang}`, ph = nm === 'phone', c = await b.newContext({ viewport: vp, serviceWorkers: 'block', hasTouch: ph }); let maxBatch = 0, solKeys = null, down = null;
  for (const [u, ch] of Object.entries(RPC)) await c.route(u, async (r) => { if (down === ch) return r.fulfill({ status: 503, body: 'down', headers: { 'access-control-allow-origin': '*' } }); const q = JSON.parse(r.request().postData()); maxBatch = Math.max(maxBatch, q.length);
    const out = q.map((x) => { if (x.method === 'eth_getBalance') { const v = HOLD[ch][{ Monad: 'MON', Ethereum: 'ETH', Hyperliquid: 'HYPE' }[ch]]; return { jsonrpc: '2.0', id: x.id, result: v ? hex(v, 18) : '0x0' }; }
      const to = x.params[0].to.toLowerCase(), s = symAt(ch, to); if (x.params[0].data === '0x313ce567') return { jsonrpc: '2.0', id: x.id, result: '0x' + decOf(s).toString(16).padStart(64, '0') }; const v = HOLD[ch][s]; return { jsonrpc: '2.0', id: x.id, result: v ? hex(v, decOf(s)) : '0x0' }; });
    r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(out) }); });
  await c.route('https://solana-rpc.publicnode.com/', async (r) => { const q = JSON.parse(r.request().postData()); let res;
    if (q.method === 'getBalance') res = { context: { slot: 1 }, value: SOLH.SOL * 1e9 };
    else { solKeys = q.params[0]; const list = Object.entries(T.Solana).filter(([, t]) => t.addr && !t.native); res = { context: { slot: 1 }, value: solKeys.map((k, j) => { const [s, t] = list[Math.floor(j / 2)], v = j % 2 === 0 ? SOLH[s] : 0; return v ? { data: { parsed: { info: { mint: t.addr, owner: SOLW, tokenAmount: { amount: String(v * 1e6), decimals: 6, uiAmount: v, uiAmountString: String(v) } }, type: 'account' }, program: 'spl-token' } } : null; }) }; }
    r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ jsonrpc: '2.0', id: q.id, result: res }) }); });
  await c.route(/^https:\/\/coins\.llama\.fi\/prices\/current\//, (r) => { const ids = decodeURIComponent(r.request().url().split('/current/')[1]).split(','), coins = {};
    for (const id of ids) { const [k, a] = id.split(/:(.*)/), s = k === 'coingecko' ? { monad: 'MON', ethereum: 'ETH', hyperliquid: 'HYPE', solana: 'SOL' }[a] : symAt(LL[k], a); if (s && PX[s] != null) coins[id] = { price: PX[s], decimals: decOf(s), symbol: s }; }
    r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ coins }) }); });
  await c.addInitScript((l) => { if (sessionStorage.getItem('i')) return; sessionStorage.setItem('i', 1); localStorage.setItem('cw-lang', l); localStorage.removeItem('cw-defimap'); localStorage.removeItem('cw-defimap-me'); }, lang);
  const p = await c.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(B + 'index.html#/defimap'); await p.waitForSelector('#dmMe', { timeout: 30000 });
  await p.fill('[data-dmaddr] input[name=a]', '0x123'); await p.click('[data-dmaddr] button[type=submit]'); await p.waitForTimeout(150); ok(await p.evaluate(() => !!document.querySelector('#dmMe .err')), `${tag} a bad 0x address is refused`);
  await p.fill('[data-dmaddr] input[name=a]', ''); await p.fill('[data-dmaddr] input[name=s]', 'not-a-solana-address!'); await p.click('[data-dmaddr] button[type=submit]'); await p.waitForTimeout(150); ok(await p.evaluate(() => !!document.querySelector('#dmMe .err')), `${tag} a bad Solana address is refused`);
  await p.fill('[data-dmaddr] input[name=a]', ADDR); await p.fill('[data-dmaddr] input[name=s]', SOLW); await p.click('[data-dmaddr] button[type=submit]'); await p.waitForSelector('#dmMe .dm-h', { timeout: 20000 });
  const read = () => p.$$eval('#dmMe .dm-h', (e) => e.map((x) => ({ head: x.querySelector('.dm-hh b').textContent, ch: x.querySelector('.dm-hh .dm-tag').textContent, st: x.querySelector('.dm-st2').className.includes('idle') ? 'idle' : 'busy', sug: [...x.querySelectorAll('.dm-sg')].map((s) => ({ id: s.dataset.dmfocus, rate: s.querySelector('.dm-sgr').textContent, yr: s.querySelector('.dm-sgy').textContent })) })));
  let H = await read(); const want = [['1,200 USDC', 'Ethereum'], ['500 MON', 'Monad'], ['400 USDC', 'Monad'], ['3 SOL', 'Solana'], ...(T.Monad.SHMON && T.Monad.SHMON.addr ? [['25 SHMON', 'Monad']] : []), ['50 USDC', 'Solana']];
  ok(JSON.stringify(H.map((h) => [h.head, h.ch])) === JSON.stringify(want) && maxBatch <= 10, `${tag} holdings on 3 chains, largest first (${H.map((h) => h.head + ' ' + h.ch).join(', ')}), RPC batches of ${maxBatch}`);
  ok(solKeys && solKeys.length <= 100 && solKeys.includes(SOL_USDC_ATA), `${tag} Solana: ${solKeys && solKeys.length} associated token accounts in one call, USDC's at its known address`);
  ok(H.filter((h) => h.head !== '25 SHMON').every((h) => h.st === 'idle') && H.filter((h) => h.head === '25 SHMON').every((h) => h.st === 'busy'), `${tag} coins and dollars idle, shMON already earning`);
  // suggestions = the paths that fit (medium risk, within a month), from any chain, after the cost of moving from the holding's chain
  const fits = (fam, home, amt) => { const ev = (x) => { const k = cost(x, home, amt, 90, D.costs); return { ...k, risk: k.away ? level(x.score + 0.5) : x.risk }; };
    return D.paths.filter((x) => x.fam === fam && order[ev(x).risk] <= order.mid && !x.steps.some((s) => { const a = D.actions.find((y) => y.id === s.id); return a && a.mat && a.mat - Date.now() > 31 * 864e5; })).sort((a, x) => ev(x).net - ev(a).net).slice(0, 3).map((x) => ({ x, e: ev(x) })); };
  for (const [i, fam, home, amt, usd, unit] of [[0, 'USD', 'Ethereum', 1200, 1200, 'USDC'], [1, 'MON', 'Monad', 500, 1000, 'MON'], [2, 'USD', 'Monad', 400, 400, 'USDC'], [3, 'SOL', 'Solana', 3, 171, 'SOL']]) { const w = fits(fam, home, usd);
    ok(JSON.stringify(H[i].sug.map((x) => x.id)) === JSON.stringify(w.map((x) => x.x.id)) && H[i].sug.every((x, k) => x.rate === pct(w[k].e.net) && x.yr.includes(unit)), `${tag} ${amt} ${unit} on ${home}: the paths that fit, after costs (${H[i].sug.map((x) => x.rate).join(', ') || 'none'})`);
    if (w[0]) { const yr = (amt * w[0].e.net) / 100; ok(H[i].sug[0].yr.includes(yr.toLocaleString('en-US', { maximumFractionDigits: Math.abs(yr) >= 10 ? 0 : 3 })), `${tag} ${unit} on ${home}: a year after costs ≈ ${yr.toFixed(2)}`); } }
  // "any time": no staking, PT, credit or loop; MON earning in dollars: dollar paths
  await p.click('[data-dmq="when:now"]'); await p.waitForTimeout(200); H = await read(); ok(H[1].sug.every((x) => !D.paths.find((y) => y.id === x.id).steps.some((s) => ['stake', 'fixed', 'credit', 'loop'].includes(s.act))), `${tag} "any time" leaves out staking, PTs, credit and loops`);
  await p.click('[data-dmq="keep:usd"]'); await p.waitForTimeout(200); H = await read(); ok(H[1].sug.length && H[1].sug.every((x) => D.paths.find((y) => y.id === x.id).fam === 'USD'), `${tag} MON earning in dollars: dollar paths`);
  await p.click('[data-dmq="keep:coin"]'); await p.click('[data-dmq="when:month"]'); await p.waitForTimeout(200);
  // a suggestion opens its card, with the holding's chain as where the dollars are
  H = await read(); const first = H[0].sug[0].id; await p.click(`#dmMe .dm-h:nth-child(1) [data-dmfocus="${first}"]`);
  ok(await p.waitForFunction((id) => { const cd = document.querySelector(`.dm-card[data-dmp="${id}"]`), h = document.querySelector('[data-dmhome][aria-pressed="true"]'); return !!cd && h && h.dataset.dmhome === 'Ethereum' && document.querySelector('[data-dmfam][aria-pressed="true"]').dataset.dmfam === 'USD' && Math.abs(cd.getBoundingClientRect().top + cd.getBoundingClientRect().height / 2 - innerHeight / 2) < innerHeight / 2; }, first, { timeout: 6000 }).then(() => true, () => false), `${tag} a suggestion opens its card, dollars on Ethereum`);
  // remembered; one chain down; forget
  down = 'Ethereum'; await p.reload(); await p.waitForSelector('#dmMe .dm-h', { timeout: 20000 }); H = await read();
  ok(await p.evaluate(([a, s]) => document.querySelector('[data-dmaddr] input[name=a]').value === a && document.querySelector('[data-dmaddr] input[name=s]').value === s, [ADDR, SOLW]) && !H.some((h) => h.ch === 'Ethereum') && H.some((h) => h.ch === 'Solana') && await p.evaluate(() => /Ethereum/.test(document.querySelector('#dmMe').textContent)), `${tag} remembered and read again; Ethereum not answering is named, the rest still show`);
  down = null; await p.click('[data-dmforget]'); await p.waitForTimeout(150); ok(await p.evaluate(() => { const o = JSON.parse(localStorage.getItem('cw-defimap-me')); return !document.querySelector('#dmMe .dm-h') && !o.addr && !o.sol; }), `${tag} "Forget" clears both`);
  // build your own (MON)
  await p.click('[data-dmfam="MON"]'); await p.waitForTimeout(200); const s1 = await p.$$eval('[data-dmb^="s1:"]', (e) => e.map((x) => x.dataset.dmb.slice(3)));
  const firsts = [...new Set(D.paths.filter((x) => x.fam === 'MON').map((x) => x.steps.find((s) => s.id).id))]; ok(s1.length === Math.min(14, firsts.length) && s1.every((id) => firsts.includes(id)), `${tag} build: the ${s1.length} real first steps for MON`);
  const two = D.paths.find((x) => x.fam === 'MON' && x.steps.filter((s) => s.id).length === 2 && s1.includes(x.steps.find((s) => s.id).id)); if (two) { const [a1, a2] = two.steps.filter((s) => s.id).map((s) => s.id); await p.click(`[data-dmb="s1:${a1}"]`); await p.waitForTimeout(150); await p.click(`[data-dmb="s2:${a2}"]`); await p.waitForTimeout(200);
    ok(await p.evaluate((id) => !!document.querySelector(`#dmBld .dm-card[data-dmp="${id}"]`), two.id), `${tag} build: the result is that path (${pct(two.apy)} before costs)`);
    await p.click(`[data-dmsave="${two.id}"]`); await p.waitForTimeout(150); await p.reload(); await p.waitForSelector('#dmBld');
    ok(await p.evaluate((r) => [...document.querySelectorAll('.dm-sv .num')].some((x) => x.textContent === r), pct(cost(two, 'Monad', 1000, 90, D.costs).net)), `${tag} build: saved on this device`); await p.click('[data-dmunsave]'); }
  ok((await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 0, `${tag} no sideways scroll`);
  ok(errs.length === 0, `${tag} no page errors ${errs.join(' | ')}`); await c.close();
}
await b.close(); console.log(`PASS defimap-me-ui: ${n} checks`);
