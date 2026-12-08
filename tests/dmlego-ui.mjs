// v90 DeFi map "Build your own" (Lego blocks) in Chromium, desktop + phone, EN + TH. Usage: node tests/dmlego-ui.mjs [baseUrl]
//  - the start list: well-known assets only, each on a chain where it exists and something takes it (most apps first);
//  - a block's choices: exactly the apps on that chain that take the coin flowing in (count = the file), the best one (highest rate
//    below higher risk) starred, a bridge only for USDC (greyed for others, with why), apps elsewhere / not taking it greyed;
//  - the numbers: a deposit earns its rate on its amount; a swap gives amount x (1 - fee) at DefiLlama prices; a part of a block's
//    amount leaves the rest where it is; the plan's net = rate - (gas, swap fees, bridge gas, in and out) over the days held;
//  - a suggested path opened as blocks earns the path's rate and costs what the library's cost says (scripts/defimap-lib.mjs), for a
//    plain path, one from another chain (Circle's bridge), a loop and a pair pool; "can go on" adds that app after it;
//  - removing a block removes what follows it; undo; a shared link and a saved plan bring the same plan back; it is kept on reload;
//  - computer: a canvas (drag a block, zoom, join two flows of the same coin by dragging a dot; a different coin is refused);
//    phone: blocks stacked, a second branch says which block it follows; no sideways scroll; no page errors.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from '../node_modules/playwright-core/index.mjs';
import { cost, level } from '../scripts/defimap-lib.mjs';
const B = process.argv[2] || process.env.U || 'http://localhost:8787/';
const D = JSON.parse(fs.readFileSync('data/defimap.json', 'utf8'));
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok', m); };
const near = (a, b, e = 0.02) => Math.abs(a - b) <= e;
const W = { ETH: 'WETH', WETH: 'ETH', SOL: 'WSOL', WSOL: 'SOL', MON: 'WMON', WMON: 'MON', HYPE: 'WHYPE', WHYPE: 'HYPE' }, same = (a, b) => a === b || W[a] === b;
const takes = (tok, ch) => D.actions.filter((a) => a.chain === ch && a.act !== 'collateral' && a.ins.some((s) => same(s, tok)));
const tx = (c) => D.costs.tx[c] || 0, px = (s, c) => (D.tokens[c][s] || {}).px;
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
for (const [vp, nm] of [[{ width: 1440, height: 950 }, 'desktop'], [{ width: 390, height: 844 }, 'phone']]) for (const lang of ['en', 'th']) {
  const tag = `${nm}-${lang}`, ph = nm === 'phone', c = await b.newContext({ viewport: vp, serviceWorkers: 'block', hasTouch: ph });
  await c.route(/binance|bybit|okx|coinbase|kraken|hyperliquid\.xyz\/info/, (r) => r.abort());
  await c.addInitScript((l) => { if (sessionStorage.getItem('i')) return; sessionStorage.setItem('i', 1); localStorage.setItem('cw-lang', l); localStorage.removeItem('cw-defimap'); localStorage.removeItem('cw-dmlego'); localStorage.removeItem('cw-defimap-me'); }, lang);
  const p = await c.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(B + 'index.html#/defimap'); await p.waitForSelector('.dm-card', { timeout: 30000 });
  const calc = () => p.evaluate(() => { const C = lgCalc(); return { v0: C.v0, yr: C.yr, cost: C.cost, gross: C.gross, off: C.off, net: C.net, bad: C.bad, R: [...C.R.values()].map((r) => ({ id: r.n.id, k: r.n.k, usd: r.usd, yr: r.yr, cost: r.cost, idle: r.idle, out: r.out, err: r.err, aid: r.n.aid })) }; });
  const ids = () => p.evaluate(() => LG.nodes.map((x) => x.id));
  // the start list
  await p.click('[data-dmtab="lego"]'); await p.waitForSelector('.lgo-empty');
  const starts = await p.$$eval('[data-lgstart]', (e) => e.map((x) => x.dataset.lgstart.split('|')));
  ok(starts.length >= 12 && starts.every(([s, ch]) => takes(s, ch).length || D.actions.some((a) => a.chain === ch && a.coll && same(a.coll.tok, s)) || px(s, ch)), `${tag} start list: ${starts.length} well-known assets, each where something takes it`);
  const usdcCh = starts.find(([s]) => s === 'USDC')[1], most = [...D.chains].sort((x, y) => takes('USDC', y).length - takes('USDC', x).length)[0];
  ok(usdcCh === most, `${tag} USDC starts on the chain with the most apps for it (${usdcCh})`);
  ok(['USDC', 'ETH', 'SOL'].every((s) => starts.some(([x]) => x === s)) && starts.some(([s]) => ['XAUT', 'PAXG', 'XAUT0'].includes(s)), `${tag} dollars, coins and gold are there`);
  // a block's choices
  await p.click(`[data-lgstart="USDC|${usdcCh}"]`); await p.waitForSelector('.lgo-pk');
  const pk = await p.evaluate(() => ({ acts: [...document.querySelectorAll('.lgo-pk [data-lgopt^="act|"]')].map((x) => x.dataset.lgopt.slice(4)), best: (document.querySelector('.lgo-pk .lgo-o.best') || { dataset: {} }).dataset.lgopt, head: document.querySelector('.lgo-pk .lgo-pg').textContent, bridge: !!document.querySelector('[data-lgopt="bridge|"]'), off: document.querySelectorAll('.lgo-pk .lgo-o.off').length }));
  const want = takes('USDC', usdcCh).sort((x, y) => y.apy - x.apy), pool = want.filter((a) => level(a.rk[0]) !== 'high'), best = pool[0] || want[0];
  ok(pk.acts.length === Math.min(40, want.length) && pk.acts.every((id) => want.some((a) => a.id === id)) && pk.head.includes(`(${want.length})`), `${tag} USDC on ${usdcCh}: the ${want.length} apps that take it, nothing else`);
  ok(pk.best === 'act|' + best.id, `${tag} starred: ${best.app} ${best.apy}% (best below higher risk)`);
  ok(pk.bridge && pk.off > 0, `${tag} USDC can move chain (CCTP); apps that do not take it are greyed`);
  await p.click('.lgo-pk .lgo-o.best'); await p.waitForTimeout(250);
  let C = await calc(); const v0 = C.v0, r2 = C.R[1];
  ok(near(v0, 1000 * px('USDC', usdcCh) / px('USDC', usdcCh) * px('USDC', usdcCh), 0.5) && r2.aid === best.id && near(r2.yr, r2.usd * best.apy / 100, 0.01), `${tag} the deposit earns ${best.apy}% on ${r2.usd.toFixed(2)}`);
  const offW = (2 * tx(usdcCh) / v0) * (365 / 90) * 100; ok(near(C.cost, 2 * tx(usdcCh), 1e-6) && near(C.net, best.apy * r2.usd / v0 - offW, 1e-6), `${tag} net ${C.net.toFixed(2)}% = rate - gas in and out over 90 days`);
  const shown = await p.textContent('.lgo-sum .lgo-net b'); ok(shown.replace('−', '-') === `${C.net > 0 ? '+' : C.net < 0 ? '-' : ''}${Math.abs(C.net).toFixed(2)}%`, `${tag} summary shows ${shown}`);
  // swap, part of the amount
  const [s0] = await ids(); await p.click(`.lgo-n[data-lgn="${s0}"] [data-lgadd]`); await p.click('[data-lgopt="swap|"]'); await p.waitForTimeout(200);
  const sw = (await ids())[2], toks = await p.$$eval(`.lgo-n[data-lgn="${sw}"] select[data-lgf="to"] option`, (o) => o.map((x) => x.value)), tgt = toks.includes('USDT') ? 'USDT' : toks.find((x) => x !== 'USDC');
  await p.selectOption(`.lgo-n[data-lgn="${sw}"] select[data-lgf="to"]`, tgt); await p.waitForTimeout(200);
  C = await calc(); const rs = C.R.find((r) => r.id === sw), fee = ['USDT', 'USDS', 'USDE'].includes(tgt) || D.usd.includes(tgt) ? 1e-4 : 5e-4;
  ok(rs.usd === 0 && rs.out.usd === 0, `${tag} a second block from the start gets what is left (nothing: the first took all)`);
  await p.click(`.lgo-n[data-lgn="${r2.id}"] [data-lgpct="50"]`); await p.waitForTimeout(200); C = await calc();
  const a2 = C.R.find((r) => r.id === r2.id), b2 = C.R.find((r) => r.id === sw);
  ok(near(a2.usd, v0 / 2, 0.01) && near(b2.usd, v0 / 2, 0.01) && near(b2.out.usd, b2.usd * (1 - fee), 1e-6), `${tag} 50% to the app, the rest swapped to ${tgt} at ${(fee * 100).toFixed(2)}% fee`);
  const est = await p.textContent(`.lgo-n[data-lgn="${sw}"] .lgo-est b`); ok(Math.abs(parseFloat(est.replace(/,/g, '')) - b2.out.usd / px(tgt, usdcCh)) < 0.01 * Math.max(1, b2.out.usd / px(tgt, usdcCh)), `${tag} swap estimate ${est} at DefiLlama prices`);
  // remove and undo
  await p.click(`.lgo-n[data-lgn="${s0}"] [data-lgdel]`); await p.waitForTimeout(200); ok((await ids()).length === 0 && await p.$('.lgo-empty'), `${tag} removing the start removes what follows`);
  await p.click('[data-lgundo]'); await p.waitForTimeout(200); ok((await ids()).length === 3, `${tag} undo brings the 3 blocks back`);
  // ETH: the bridge is greyed with why
  await p.click('[data-lgclear]'); await p.waitForTimeout(150); const ethCh = (await p.getAttribute('[data-lgstart^="ETH|"]', 'data-lgstart')).split('|')[1]; await p.click('[data-lgstart^="ETH|"]'); await p.waitForSelector('.lgo-pk');
  ok(await p.evaluate(() => !document.querySelector('[data-lgopt="bridge|"]') && [...document.querySelectorAll('.lgo-pk .lgo-o.off')].some((x) => /USDC/.test(x.textContent))), `${tag} ETH: moving chain greyed (only USDC moves on Circle's bridge)`);
  ok(await p.evaluate(() => [...document.querySelectorAll('.lgo-pk [data-lgopt^="act|"]')].length > 0), `${tag} ETH on ${ethCh}: apps that take it are offered`);
  await p.keyboard.press('Escape');
  // v91: liquidation lines (borrow at half the max LTV: 50% away; a loop: one coin against the other), a big swap warned, app names in full
  { const usdF = (sym) => D.usd.includes(sym), fam = (c, sym) => (D.tokens[c][sym] || {}).fam, pxOf = (c, sym) => (D.tokens[c][sym] || {}).px;
    const mk = D.actions.find((a) => a.coll && a.coll.ltv > 0 && pxOf(a.chain, a.coll.tok) && !usdF(a.coll.tok) && fam(a.chain, a.coll.tok) && fam(a.chain, a.coll.tok) !== 'USD' && usdF(a.coll.debt));
    if (mk) { const L = await p.evaluate((m) => { const a = DM.d.actions.find((x) => x.id === m); LG.nodes = [{ id: 'v91s', k: 'start', sym: a.coll.tok, ch: a.chain, amt: 1, from: [], x: 0, y: 0 }]; const id = lgAdd('v91s', 'borrow', a.id).id; lgDraw();
        const r = lgCalc().R.get(id); return { liq: r.liq, lt: r.lt, max: r.max, txt: document.querySelector(`.lgo-n[data-lgn="${id}"] .lgo-liq`).textContent }; }, mk.id);
      const px = pxOf(mk.chain, mk.coll.tok), at = px * 0.5;
      ok(L.liq && L.liq.mode === 'drop' && near(L.liq.drop, 1 - L.lt / L.max, 1e-9) && near(L.liq.drop, 0.5, 1e-9) && near(L.liq.at, at, 1e-6 * at) && L.txt.includes('50%'), `${tag} borrow ${mk.coll.debt} against ${mk.coll.tok}: liquidated if it falls 50% (to about $${at.toFixed(2)}): "${L.txt.slice(0, 90)}"`); }
    const lp = D.paths.find((x) => x.loop); if (lp) { const ls = lp.steps.find((x) => x.act === 'loop'), L = await p.evaluate((id) => { lgFromPath(DM.d.paths.find((q) => q.id === id)); lgDraw(); const r = [...lgCalc().R.values()].find((q) => q.n.k === 'loop'); return { liq: r.liq, txt: (document.querySelector(`.lgo-n[data-lgn="${r.n.id}"] .lgo-liq`) || {}).textContent || '' }; }, lp.id);
      ok(L.liq && L.liq.mode === 'rel' && near(L.liq.drop, 1 - lp.loop.ltv / lp.loop.maxLtv, 0.01) && L.txt.length > 10, `${tag} a loop: liquidated if ${ls.in[0]} falls ${(L.liq.drop * 100).toFixed(0)}% against ${ls.debt}`); }
    const W = await p.evaluate(() => { LG.nodes = [{ id: 'v91w', k: 'start', sym: 'USDC', ch: 'Ethereum', amt: 5e7, from: [], x: 0, y: 0 }]; const id = lgAdd('v91w', 'swap', 'USDT').id; lgDraw(); const r = lgCalc().R.get(id), big = { impact: r.impact, depth: r.depth, usd: r.usd, warn: !!document.querySelector(`.lgo-n[data-lgn="${id}"] .lgo-liq`) };
      LG.nodes[0].amt = 1000; lgDraw(); const r2 = lgCalc().R.get(id); return { big, small: { impact: r2.impact, warn: !!document.querySelector(`.lgo-n[data-lgn="${id}"] .lgo-liq`) } }; });
    const lps = D.actions.filter((a) => a.chain === 'Ethereum' && a.act === 'lp' && a.ins.includes('USDT')), pair = lps.filter((a) => a.ins.includes('USDC')), dep = Math.max(0, ...(pair.length ? pair : lps).map((a) => a.tvl));
    ok(W.big.depth === dep && near(W.big.impact, (2 * W.big.usd) / dep, 1e-9) && W.big.warn && !W.small.warn, `${tag} swapping $50M USDC to USDT warns (biggest pool $${(dep / 1e6).toFixed(0)}M, up to ~${(W.big.impact * 100).toFixed(1)}%); $1,000 does not`);
    const cut = await p.evaluate(() => { const a = DM.d.actions.filter((x) => x.ins.includes('USDC') && x.chain === 'Ethereum').sort((x, y) => dmApp(y.app).length - dmApp(x.app).length)[0]; LG.nodes = [{ id: 'v91c', k: 'start', sym: 'USDC', ch: 'Ethereum', amt: 1000, from: [], x: 0, y: 0 }]; const id = lgAdd('v91c', 'act', a.id).id; lgDraw();
      const b = document.querySelector(`.lgo-n[data-lgn="${id}"] .lgo-h b`); return { name: dmApp(a.app), full: b.scrollWidth <= b.clientWidth + 1 && b.textContent === dmApp(a.app) }; });
    ok(cut.full, `${tag} the longest app name shows in full in its block ("${cut.name}")`);
    await p.click('[data-lgclear]'); await p.waitForTimeout(150); }
  // suggested paths as blocks = the path's rate and the library's cost
  const home = { USD: 'Monad', MON: 'Monad', ETH: 'Ethereum', BTC: 'Ethereum', HYPE: 'Hyperliquid', SOL: 'Solana' };
  /* paths where each app takes the coin in hand (some dollar paths go from USDC straight into a pool of other dollar coins: the
     builder puts the swap in front, so it costs a little more than the library counts; checked separately below) */
  const direct = (x) => { let cur = D.start[x.chain].USD && x.fam === 'USD' ? 'USDC' : D.start[x.chain][x.fam]; for (const s of x.steps) { if (s.act === 'swap') { if (!s.half) cur = s.to; continue; } if (!s.id || s.act === 'loop') continue; const a = D.actions.find((q) => q.id === s.id); if (!a.ins.some((t) => same(t, cur) || (s.in || []).includes(cur))) return false; if (a.out) cur = a.out; } return true; };
  const pick = [D.paths.find((x) => x.fam === 'USD' && x.chain === 'Monad' && !x.loop && !x.mix && direct(x)), D.paths.find((x) => x.fam === 'USD' && x.chain !== 'Monad' && !x.loop && !x.mix && direct(x)), D.paths.find((x) => x.loop && x.fam === 'USD' && direct(x)), D.paths.find((x) => x.mix && direct(x))].filter(Boolean);
  const indirect = D.paths.find((x) => x.fam === 'USD' && !x.loop && !x.mix && !direct(x));
  if (indirect) { await p.evaluate((id) => { lgFromPath(DM.d.paths.find((q) => q.id === id)); lgDraw(); }, indirect.id); await p.waitForTimeout(150); C = await calc(); const lib = cost(indirect, home[indirect.fam], C.v0, 90, D.costs);
    ok(C.bad === 0 && C.R.some((r) => r.k === 'swap') && near(C.gross, indirect.apy, 0.03) && C.cost >= lib.usd - 1e-9, `${tag} ${indirect.id}: a pool of other dollar coins gets its swap in front (rate ${C.gross.toFixed(2)}%, costs $${C.cost.toFixed(3)} >= $${lib.usd.toFixed(3)})`); }
  for (const x of pick) { await p.evaluate((id) => { lgFromPath(DM.d.paths.find((q) => q.id === id)); lgDraw(); }, x.id); await p.waitForTimeout(150); C = await calc();
    const lib = cost(x, home[x.fam], C.v0, 90, D.costs), kinds = C.R.map((r) => r.k).join('>');
    ok(C.bad === 0 && near(C.gross, x.apy, 0.03) && near(C.cost, lib.usd, 0.01) && near(C.net, x.apy - lib.off, 0.04), `${tag} ${x.id} (${kinds}) as blocks: ${C.gross.toFixed(2)}% = path ${x.apy}%, costs $${C.cost.toFixed(3)} = library $${lib.usd.toFixed(3)}`); }
  // "Open as blocks" and "can go on" from the Suggested tab
  await p.click('[data-dmtab="pick"]'); await p.waitForSelector('.dm-card'); const card = await p.$('.dm-card [data-lgpath]'), pid = await card.getAttribute('data-lgpath'); await card.click(); await p.waitForSelector('#lg .lgo-n');
  ok(await p.evaluate((id) => DM.tab === 'lego' && LG.nodes.filter((q) => q.aid).map((q) => q.aid).join() === DM.d.paths.find((q) => q.id === id).steps.filter((s) => s.id).map((s) => s.id).join(), pid), `${tag} "Open as blocks": the path's apps in order`);
  await p.click('[data-dmtab="pick"]'); await p.waitForSelector('.dm-card'); await p.click('[data-dmfam="USD"]'); await p.waitForTimeout(150); if (await p.$('[data-dmmore]')) { await p.click('[data-dmmore]'); await p.waitForTimeout(200); }
  const nx = await p.$('.dm-next [data-lgpath]'); ok(nx, `${tag} some dollar paths can go on`); if (nx) { const [, extra] = (await nx.getAttribute('data-lgpath')).split('|'); await nx.click(); await p.waitForSelector('#lg .lgo-n'); ok(await p.evaluate((e) => LG.nodes[LG.nodes.length - 1].aid === e && lgCalc().bad === 0, extra), `${tag} "can go on" adds that app after the path`); }
  // link, save, reload
  C = await calc(); const link = await p.evaluate(() => location.href.split('#')[0] + '#/defimap?lego=' + lgPack()), cnt = (await ids()).length;
  await p.click('[data-lgsave]'); await p.waitForTimeout(150); ok(await p.$('.lgo-sv'), `${tag} saved on this device`);
  await p.click('[data-lgclear]'); await p.goto(link); await p.waitForSelector('#lg .lgo-n'); await p.waitForTimeout(200); const C2 = await calc();
  ok((await ids()).length === cnt && near(C2.net, C.net, 1e-9) && (await p.evaluate(() => location.hash)) === '#/defimap', `${tag} a shared link opens the same plan (${cnt} blocks, ${C2.net.toFixed(2)}%)`);
  await p.click('[data-lgclear]'); await p.click('[data-lgload="0"]'); await p.waitForTimeout(200); ok((await ids()).length === cnt, `${tag} a saved plan loads back`);
  await p.reload(); await p.waitForSelector('#lg .lgo-n'); ok((await ids()).length === cnt && await p.evaluate(() => DM.tab === 'lego'), `${tag} the plan and the tab are kept on reload`);
  if (!ph) {
    ok(await p.$('#lgCv') && !(await p.$('.lgo-st')), `${tag} computer: a canvas`);
    const [f0] = await ids(), h = await (await p.$(`.lgo-n[data-lgn="${f0}"] .lgo-h b`)).boundingBox(), x0 = await p.evaluate((i) => lgNode(i).x, f0), k0 = await p.evaluate(() => LG.view.k);
    await p.mouse.move(h.x + 10, h.y + 5); await p.mouse.down(); await p.mouse.move(h.x + 130, h.y + 45, { steps: 6 }); await p.mouse.up(); await p.waitForTimeout(100);
    ok(near(await p.evaluate((i) => lgNode(i).x, f0), x0 + 120 / k0, 2), `${tag} drag a block by its top`);
    await p.click('[data-lgzoom="in"]'); ok(near(await p.evaluate(() => LG.view.k), Math.min(1.6, k0 * 1.2), 0.01), `${tag} zoom in`);
    // join: USDC and USDT (Ethereum) each to USDS, the second into the first's Sky mint; a different coin is refused
    const mint = D.actions.find((a) => a.chain === 'Ethereum' && a.app === 'sky-lending' && a.ins.includes('USDS') && a.out === 'SUSDS');
    if (mint && px('USDS', 'Ethereum')) { await p.evaluate((m) => { LG.nodes = [{ id: 'n1', k: 'start', sym: 'USDC', ch: 'Ethereum', amt: 1000, from: [], x: 0, y: 0 }, { id: 'n2', k: 'swap', to: 'USDS', from: ['n1'], amt: null, x: 360, y: 0 }, { id: 'n3', k: 'act', aid: m, from: ['n2'], amt: null, x: 720, y: 0 },
      { id: 'n4', k: 'start', sym: 'USDT', ch: 'Ethereum', amt: 500, from: [], x: 0, y: 520 }, { id: 'n5', k: 'swap', to: 'USDS', from: ['n4'], amt: null, x: 360, y: 520 }]; LG.seq = 6; LG.view = { x: 10, y: 10, k: 0.6 }; lgDraw(); }, mint.id); await p.waitForTimeout(200);
      const drag = async (from, to) => { const a = await (await p.$(`.lgo-n[data-lgn="${from}"] [data-lgport]`)).boundingBox(), t = await (await p.$(`.lgo-n[data-lgn="${to}"] .lgo-b`)).boundingBox(); await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await p.mouse.down(); await p.mouse.move(t.x + 30, t.y + 20, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(200); };
      await drag('n4', 'n3'); ok(await p.evaluate(() => lgNode('n3').from.join() === 'n2' && /USDT/.test(LG.msg)), `${tag} joining USDT into a USDS block is refused`);
      await drag('n5', 'n3'); C = await calc(); const m3 = C.R.find((r) => r.id === 'n3');
      ok(await p.evaluate(() => lgNode('n3').from.join() === 'n2,n5') && near(m3.usd, C.R.find((r) => r.id === 'n2').out.usd + C.R.find((r) => r.id === 'n5').out.usd, 0.01), `${tag} two USDS flows join into the Sky mint ($${m3.usd.toFixed(2)})`);
      ok(await p.evaluate(() => document.querySelectorAll('#lgE .lgo-ed').length === 4), `${tag} 4 joins drawn`); }
  } else {
    ok(!(await p.$('#lgCv')) && await p.$('.lgo-st'), `${tag} phone: blocks stacked`);
    const [f0] = await ids(); await p.click(`.lgo-n[data-lgn="${f0}"] [data-lgadd]`); await p.waitForSelector('.lgo-pk'); ok(await p.evaluate(() => getComputedStyle(document.querySelector('.lgo-pk')).position !== 'absolute'), `${tag} the choices open inside the page`);
    await p.click('[data-lgopt="swap|"]'); await p.waitForTimeout(200); ok(await p.evaluate(() => [...document.querySelectorAll('.lgo-arr.far')].length >= 1), `${tag} a second branch says which block it follows`);
  }
  ok((await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)) <= 0, `${tag} no sideways scroll`);
  ok(errs.length === 0, `${tag} no page errors ${errs.join(' | ')}`); await c.close();
}
await b.close(); console.log(`PASS dmlego-ui: ${n} checks`);
