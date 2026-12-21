// v114: the pages that show what the AI routines write (coin pages: Daily research, Sentiment, News; the News page) render
// without errors in English and Thai, on desktop and phone, with or without the X fields. Run by .github/workflows/ai-gate.yml.
// node tests/ai-pages-ui.mjs [base url]   (serve the repo first: python3 -m http.server 8787)
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const B = process.argv[2] || process.env.U || 'http://localhost:8787/';
const exe = process.env.CHROME || ['/usr/bin/google-chrome', '/opt/pw-browsers/chromium/chrome-linux/chrome'].find((p) => fs.existsSync(p));
const J = JSON.parse(fs.readFileSync('judgment.json', 'utf8')), syms = JSON.parse(fs.readFileSync('tokens.json', 'utf8')).tokens.map((t) => t.symbol);
const b = await chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });
let n = 0;
for (const [name, vp, lang] of [['desktop-en', { width: 1280, height: 900 }, 'en'], ['phone-th', { width: 390, height: 844 }, 'th']]) {
  const c = await b.newContext({ viewport: vp, isMobile: vp.width < 500 }); const p = await c.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.addInitScript((l) => { try { localStorage.setItem('cw-lang', l); } catch (e) { /* ignore */ } }, lang);
  await p.goto(B + '#/markets'); await p.waitForFunction(() => typeof S !== 'undefined' && S.judg && S.cfg && S.cfg.length, null, { timeout: 60000 });
  for (const s of syms) {
    await p.evaluate((x) => { location.hash = '#/markets/' + x; }, s);
    await p.waitForFunction((x) => document.querySelector('.dh') && document.body.innerText.includes(x) && [...document.querySelectorAll('.sec-h h2')].length > 2, s, { timeout: 30000 });
    const r = await p.evaluate(() => ({ h2: [...document.querySelectorAll('.sec-h h2')].map((h) => h.textContent), xMood: !!document.querySelector('.xsec'), wide: document.documentElement.scrollWidth > innerWidth + 1 }));
    const j = J.tokens[s];
    assert.equal(r.xMood, !!j.x, `${name} ${s}: the X layout shows only when tokens.${s}.x exists`);
    if (!j.x) assert.ok(!r.h2.some((h) => /\bX\b/.test(h)), `${name} ${s}: no X heading without X data (${r.h2.join(' | ')})`);
    assert.ok(!r.wide, `${name} ${s}: page wider than the screen`);
    n++;
  }
  await p.evaluate(() => { location.hash = '#/narrative'; });
  await p.waitForSelector('.ncard', { timeout: 30000 }); await p.waitForTimeout(1500);
  const nr = await p.evaluate(() => { const e = NX.d.editions[0]; return { posts: (e.posts || []).length, postCards: document.querySelectorAll('.npost').length, ment: document.querySelectorAll('.nment').length, mItems: ((e.mentions || {}).items || []).length, jumpPosts: !!document.querySelector('[data-njump="posts"]') }; });
  assert.equal(nr.postCards, nr.posts, `${name} News: one card per post`);
  assert.equal(nr.jumpPosts, nr.posts > 0, `${name} News: the Posts filter shows only when there are posts`);
  assert.equal(nr.ment, nr.mItems, `${name} News: mentions card only with mentions`);
  // the same page with the X fields removed from the newest edition (what the routines write now) must still render
  await p.evaluate(() => { const e = NX.d.editions[0]; delete e.mentions; delete e.posts; delete e.sentiment; NX.sel = 1; pNarrative(true); NX.sel = 0; pNarrative(true); });
  await p.waitForTimeout(500);
  const nx = await p.evaluate(() => ({ cards: document.querySelectorAll('.nmain [data-nsec]').length, hacks: !!document.querySelector('.nmain [data-nsec="hacks"]'), gauge: document.querySelectorAll('.ngauge').length }));
  assert.equal(nx.cards, 5 + (nx.hacks ? 1 : 0), `${name} News without X fields: 5 sections (+ hacks since v117)`);
  assert.ok(nx.hacks, `${name} News: the hacks section shows (data/hacks.json)`);
  assert.deepEqual(errs, [], `${name}: page errors`);
  console.log('ok', name, syms.length, 'coin pages + News', JSON.stringify(nr));
  await c.close();
}
await b.close();
console.log(`PASS ai-pages-ui: ${n} coin pages and the News page, EN desktop and TH phone`);
