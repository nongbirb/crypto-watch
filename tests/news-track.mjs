// v92 News: price since the news + stories followed across editions. Usage: node tests/news-track.mjs [baseUrl]
//  - narr-core.js: X post time from its link; the news time of an item; coins from the bot's `syms` or the text (no "JST"/"ETF"/"near");
//    threads by story id / same title / near-identical title, never two different names, never across sections; the archive builder;
//  - data: data/narrative-archive.json holds the editions of narrative.json (the newest may lag a minute) and older ones;
//  - page (Hyperliquid mocked): every coin chip = mark now ÷ open of the candle the news came out in; the thread row counts the editions
//    of its thread (archive included) and its timeline jumps to an edition; open cards stay open when the page re-renders; it works
//    without the archive and without Hyperliquid; phone has no sideways scroll; no page errors.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { chromium } from '../node_modules/playwright-core/index.mjs';
import { build } from '../scripts/build_narr_archive.mjs';
const N = createRequire(import.meta.url)('../narr-core.js');
const B = process.argv[2] || process.env.U || 'http://localhost:8787/';
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok', m); };

// ---- narr-core ----
const sid = (ms) => ((BigInt(ms - 1288834974657) << 22n) | 12345n).toString();
const t0 = Date.parse('2026-12-07T15:00:00Z');
ok(N.snowTime(`https://x.com/coindesk/status/${sid(t0)}`) === t0 && N.snowTime(`https://twitter.com/a/statuses/${sid(t0)}?s=20`) === t0, 'an X post link gives its time');
ok(N.snowTime('https://www.coindesk.com/markets/2026/12/07/x') === null && N.snowTime('https://x.com/search?q=BTC') === null, 'other links give no time');
const ed = { id: 'e1', generated_at: '2026-12-08T08:10:00+09:00', window: { from: '2026-12-07T20:00:00+09:00', to: '2026-12-08T08:00:00+09:00' } };
const x1 = { src: [{ u: `https://x.com/a/status/${sid(t0 + 36e5)}` }, { u: `https://x.com/b/status/${sid(t0)}` }, { u: `https://x.com/old/status/${sid(t0 - 5 * 864e5)}` }, { u: 'https://cnbc.com/x' }] };
ok(N.itemTime(x1, ed).t === t0 && N.itemTime(x1, ed).exact, 'news time = earliest X source in the window (a 5-day-old post is ignored)');
ok(N.itemTime({ src: [{ u: 'https://cnbc.com/x' }] }, ed).t === Date.parse(ed.generated_at) && !N.itemTime({ src: [] }, ed).exact, 'no X source: the edition time, marked not exact');
ok(N.itemTime({ src: [{ u: 'https://t.me/the_block_crypto/1', at: new Date(t0 + 6e5).toISOString() }, { u: 'https://cnbc.com/x', at: new Date(t0).toISOString() }] }, ed).t === t0, 'v114: a source with its own time (Telegram post, article) times the news like an X post');
const U = N.universe(['BTC', 'ETH', 'SOL', 'NEAR', 'HYPE', 'ZK', 'GMT', 'kPEPE', 'STRK', 'ZEC', 'ALGO', 'xyz:TSLA']);
ok(U.coin('PEPE') === 'kPEPE' && U.has('BTC') && !U.has('xyz:TSLA') && !U.has('TSLA'), 'universe: kPEPE is PEPE, builder-deployed markets left out');
const sy = (o) => N.syms(o, U).map((c) => c.sym).join(',');
ok(sy({ title: { en: 'Quantum-ready coins rally' }, body: { en: 'STRK rose 6% and ALGO 5.5% by 04:00 JST. NEAR was the exception. ZEC fell.' } }) === 'STRK,ALGO,NEAR', 'text: tickers in order of mention, JST skipped, top 3');
ok(sy({ title: { en: 'Fed week plus AI stock stress' }, body: { en: 'Prices near the lows; ETF outflows; ZK proof at 08:47 GMT; night trading.' } }) === '', 'no coin from "near", ETF, ZK proof, GMT, "night"');
ok(sy({ title: { en: 'Ethereum exit queue swells' }, body: { en: 'Validators... bitcoin and $SOL and PEPE.' } }) === 'ETH,BTC,SOL', 'names (Ethereum, bitcoin), title first, $SOL');
ok(sy({ title: { en: 'x BTC' }, body: { en: 'BTC' }, syms: ['$hype', 'PEPE', 'NOPE'] }) === 'HYPE,PEPE' && N.syms({ syms: ['HYPE'] }, U)[0].by === 'bot', "the bot's syms win (unknown coins dropped)");
ok(N.similar('Long liquidation flush', 'Long liquidation cascade') >= 0.5 && N.similar('Binance hacker funds still moving', 'Mercado Bitcoin hacker still moving funds') === 0 && N.similar('Quantum security scare', 'Quantum-ready coins rally') === 0, 'near-identical titles match; two different names or one shared word do not');
const mk = (id, h, sec) => ({ id, generated_at: new Date(Date.parse('2026-12-01T00:00:00Z') + h * 12 * 36e5).toISOString(), narratives: [], macro: [], concerns: [], ...sec });
const it = (t, o = {}) => ({ title: { en: t, th: t }, ...o });
const E = [mk('a', 0, { narratives: [it('Long liquidation flush'), it('ETF outflows'), it('Story A', { story: 'wlfi' })], concerns: [it('ETF outflows')] }),
  mk('b', 1, { narratives: [it('Long liquidation cascade'), it('Totally new title', { story: 'wlfi' })] }),
  mk('c', 2, { narratives: [it('Long liquidation cascade')] }),
  mk('d', 9, { narratives: [it('ETF outflows')] }),
  mk('e', 10, { narratives: [it('Long liquidation cascade'), it('ETF outflows')] })].reverse();
const T = N.threads(E), at = (id, k, i) => T.of(E.findIndex((e) => e.id === id), k, i);
ok(at('b', 'n', 0) === at('a', 'n', 0) && at('c', 'n', 0) === at('a', 'n', 0) && at('a', 'n', 0).hits.length === 3, 'renamed story (flush → cascade) is one thread');
ok(at('b', 'n', 1) === at('a', 'n', 2), 'same story id joins whatever the title');
ok(at('a', 'c', 0) !== at('a', 'n', 1), 'sections never join');
ok(at('d', 'n', 0) !== at('a', 'n', 1) && at('e', 'n', 1) === at('d', 'n', 0), 'same title after a gap over 3 days starts a new thread; within it, joins');
ok(at('e', 'n', 0) !== at('c', 'n', 0), 'a gap of 8 editions starts a new thread');
const A = build({ editions: [N.compact(mk('old', -400, { narratives: [it('x')] })), N.compact(mk('a', 0, { narratives: [it('stale')] }))] }, [{ editions: E }]);
ok(A[0].id === 'e' && A.find((e) => e.id === 'a').narratives[0].title.en === 'Long liquidation flush' && !A.some((e) => e.id === 'old') && A.length === 5, 'archive: newest first, the current file wins, over 180 days dropped');

// ---- data ----
const NJ = JSON.parse(fs.readFileSync('narrative.json', 'utf8')), AJ = JSON.parse(fs.readFileSync('data/narrative-archive.json', 'utf8'));
const aid = new Set(AJ.editions.map((e) => e.id));
ok(AJ.schema === 1 && NJ.editions.slice(1).every((e) => aid.has(e.id)) && AJ.editions.length >= NJ.editions.length, `archive holds narrative.json's editions and older (${AJ.editions.length})`);
const merged = N.merge(NJ.editions, AJ.editions), MT = N.threads(merged);

// ---- page, Hyperliquid mocked ----
const NAMES = ['BTC', 'ETH', 'SOL', 'HYPE', 'ZEC', 'STRK', 'ALGO', 'NEAR', 'XRP', 'LINK', 'AAVE', 'UNI', 'MON', 'WLFI', 'APE', 'ACE', 'kPEPE', 'BNB', 'XMR', 'LTC', 'DOGE', 'ADA', 'XLM', 'ENA', 'ONDO', 'PENDLE', 'LIT', 'APT', 'INJ', 'ZK', 'GMT', 'OP', 'TRX', 'PUMP', 'RUNE', 'SKY', 'PURR', 'GRAM'];
const base = (c) => 10 + NAMES.indexOf(c) * 7, mark = (c) => base(c) * 1.1;
const open = (c, t) => base(c) * (1 + (Math.floor(t / 36e5) % 9) / 100); // depends on the hour: a chip that used the wrong candle shows another %
const pct = (v) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(Math.abs(v) < 10 ? 1 : 0) + '%';
const hl = (fail) => async (r) => {
  if (fail) return r.abort();
  const q = JSON.parse(r.request().postData() || '{}');
  if (q.type === 'metaAndAssetCtxs') return r.fulfill({ json: [{ universe: NAMES.map((name) => ({ name, szDecimals: 2 })) }, NAMES.map((c) => ({ markPx: String(mark(c)) }))] });
  if (q.type === 'candleSnapshot') { const ms = q.req.interval === '1h' ? 36e5 : 4 * 36e5, rows = []; for (let t = Math.floor(q.req.startTime / ms) * ms; t <= q.req.endTime; t += ms) rows.push({ t, T: t + ms - 1, s: q.req.coin, i: q.req.interval, o: String(open(q.req.coin, t)), c: '1', h: '1', l: '1', v: '1', n: 1 }); return r.fulfill({ json: rows }); }
  return r.fulfill({ json: [] });
};
const b = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
for (const [nm, vp, lang] of [['desktop', { width: 1280, height: 950 }, 'en'], ['phone', { width: 390, height: 844 }, 'th']]) {
  const tag = `${nm}-${lang}`, c = await b.newContext({ viewport: vp, serviceWorkers: 'block', hasTouch: nm === 'phone', isMobile: nm === 'phone' });
  await c.route('https://api.hyperliquid.xyz/**', hl(false));
  await c.addInitScript((l) => { if (sessionStorage.getItem('i')) return; sessionStorage.setItem('i', 1); localStorage.setItem('cw-lang', l); }, lang);
  const p = await c.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(B + 'index.html#/narrative'); await p.waitForSelector('[data-nstory] .npx', { timeout: 60000 });
  await p.waitForFunction(() => !document.querySelector('.npx.wait') && NXP.arc, null, { timeout: 30000 });
  // every chip of the latest edition
  const chips = await p.evaluate(() => [...document.querySelectorAll('.nmain [data-npx]')].map((el) => ({ coin: el.dataset.npx, t: +el.dataset.t, txt: el.querySelector('i').textContent, since: el.dataset.since || '', key: el.closest('[data-nkey]').dataset.nkey })));
  const cand = (t) => { const ms = Date.now() - t > 10 * 864e5 ? 4 * 36e5 : 36e5; return Math.floor(t / ms) * ms; }; // hourly in the last 10 days, 4-hourly before
  const bad = chips.filter((x) => x.txt !== pct((mark(x.coin) / open(x.coin, cand(x.t)) - 1) * 100));
  ok(chips.length >= 5 && !bad.length && chips.some((x) => x.since), `${tag} ${chips.length} chips (with since-the-story-began ones) = mark now ÷ open of the candle the news came out in ${bad.length ? JSON.stringify(bad[0]) : ''}`);
  const e0 = NJ.editions[0], want = []; for (const sec of ['narratives', 'macro', 'concerns']) e0[sec].forEach((x, i) => { const cs = N.syms(x, N.universe(NAMES)); const tm = N.itemTime(x, e0); (cs.length ? cs : sec === 'macro' ? [{ sym: 'BTC' }] : []).forEach((s) => want.push(`${sec}:${i}|${N.universe(NAMES).coin(s.sym)}|${tm.t}`)); });
  const got = chips.filter((x) => !x.since).map((x) => `${x.key}|${x.coin}|${x.t}`);
  ok(want.length === got.length && want.every((w) => got.includes(w)), `${tag} chips are the coins and news times narr-core gives (${want.length})`);
  ok(await p.$eval('.npx-legend', (e) => e.textContent.length > 20), `${tag} one line says what the % means`);
  // threads
  const ei = merged.findIndex((e) => e.id === e0.id), exp = e0.narratives.map((x, i) => (MT.of(ei, 'n', i) || { hits: [] }).hits.length);
  const rows = await p.evaluate(() => NX.d.editions[0].narratives.map((x, i) => { const el = document.querySelector(`[data-nkey="narratives:${i}"] [data-nthr]`); return el ? el.textContent : ''; }));
  ok(exp.some((k) => k > 14) && rows.every((r, i) => (exp[i] < 2 ? r === '' : r.includes(String(exp[i])))), `${tag} thread rows count editions with the archive (${exp.join(',')})`);
  const lg = exp.indexOf(Math.max(...exp)), card = `[data-nkey="narratives:${lg}"]`;
  await p.evaluate((s) => { const r = document.querySelector(s).closest('.nrest'); if (r) r.hidden = false; }, card);
  await p.click(`${card} [data-nthr]`);
  const L = await p.evaluate((s) => { const l = document.querySelector(`${s} .nthr-list`); return { vis: !l.hidden, shown: [...l.querySelectorAll('li:not(.more)')].filter((x) => getComputedStyle(x).display !== 'none').length, all: l.querySelectorAll('li:not(.more)').length, more: !!l.querySelector('[data-nthrall]'), pa: [...l.querySelectorAll('[data-npa]')].filter((x) => x.textContent).length, cur: l.querySelector('li.cur') === l.querySelector('li') }; }, card);
  ok(L.vis && L.shown === 6 && L.all === exp[lg] && L.more && L.pa >= 6 && L.cur, `${tag} the timeline shows the latest 6 of ${L.all} (this edition first, a price at each), "show all" for the rest`);
  // keep state through a re-render
  await p.click(`${card} [data-nexp]`); await p.evaluate(() => pNarrative(true));
  ok(await p.evaluate((s) => document.querySelector(s).classList.contains('open') && !document.querySelector(`${s} .nthr-list`).hidden, card), `${tag} an open card and its timeline stay open when the page re-renders`);
  const jump = await p.$(`${card} .nthr-list button.d`);
  if (jump) { const id = await jump.getAttribute('data-nted'); await p.evaluate((s) => document.querySelector(`${s} .nthr-list`).classList.add('all'), card); await p.waitForTimeout(500); await p.locator(`${card} .nthr-list button.d[data-nted="${id}"]`).click(); await p.waitForTimeout(200); ok(await p.evaluate((i) => NX.d.editions[NX.sel].id === i && document.querySelector('#nEd').value === String(NX.sel), id), `${tag} a date in the timeline opens that edition (${id})`); }
  // a past edition: its chips still measure from its own news time
  const old = await p.evaluate(() => ({ ts: [...document.querySelectorAll('.nmain [data-npx]')].filter((x) => !x.dataset.since).map((x) => +x.dataset.t), gen: Date.parse(NX.d.editions[NX.sel].generated_at), sel: NX.sel }));
  ok(old.sel > 0 && old.ts.length && old.ts.every((t) => t <= old.gen + 36e5 && t >= old.gen - 2 * 864e5), `${tag} a past edition's chips start at its own news`);
  if (nm === 'phone') ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${tag} no sideways scroll`);
  ok(!errs.length, `${tag} no page errors ${errs.join(' | ')}`);
  await c.close();
}
// without the archive and without Hyperliquid
for (const [what, arc, hlf] of [['no archive', true, false], ['no Hyperliquid', false, true]]) {
  const c = await b.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  await c.route('https://api.hyperliquid.xyz/**', hl(hlf)); if (arc) await c.route('**/data/narrative-archive.json*', (r) => r.abort());
  const p = await c.newPage(), errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.goto(B + 'index.html#/narrative'); await p.waitForSelector('[data-nstory]', { timeout: 60000 }); await p.waitForTimeout(2500);
  const r = await p.evaluate(() => ({ chips: document.querySelectorAll('[data-npx]').length, wait: document.querySelectorAll('.npx.wait').length, thr: [...document.querySelectorAll('[data-nthr]')].map((x) => +(x.textContent.match(/\d+/) || [0])[0]), cards: document.querySelectorAll('[data-nstory]').length }));
  ok(r.cards > 5 && (arc ? r.thr.every((k) => k <= 14) && r.chips > 0 && !r.wait : r.chips === 0), `${what}: the page works (${arc ? 'threads within the 14 editions, max ' + Math.max(...r.thr) : 'no chips'}), no errors`);
  ok(!errs.length, `${what}: no page errors ${errs.join(' | ')}`);
  await c.close();
}
await b.close();
console.log(`PASS news-track: ${n} checks`);
