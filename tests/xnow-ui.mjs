// v118: the X card on the News page in every state (fresh + unread, a missed round, older than 12 h with Telegram, no rounds yet),
// English desktop and Thai phone: no page errors, Read more opens, History opens both tabs. Run by .github/workflows/x-gate.yml.
// node tests/xnow-ui.mjs [base url] [archive.json]   (serve the repo first: python3 -m http.server 8787)
// With an archive file it checks that file (the gate's new round); otherwise it uses the sample rounds in tests/lib/xfix.mjs.
// SHOT=/tmp/x saves screenshots.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { round } from './lib/xfix.mjs';

const B = process.argv[2] || process.env.U || 'http://localhost:8787/', REAL = process.argv[3];
const exe = process.env.CHROME || ['/usr/bin/google-chrome', '/opt/pw-browsers/chromium/chrome-linux/chrome', '/opt/pw-browsers/chromium'].find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
const sample = { rounds: [round('2026-12-25', 8, '2026-12-25T08:04:00+09:00', 10, ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j']), round('2026-12-24', 23, '2026-12-24T23:04:00+09:00', 4, ['a', 'x', 'c', 'y']), round('2026-12-24', 16, '2026-12-24T16:04:00+09:00', 3, ['a', 'x', 'z']), round('2026-12-24', 8, '2026-12-24T08:04:00+09:00', 3, ['a', 'q', 'z'])] };
const cases = REAL ? [['real', JSON.parse(fs.readFileSync(REAL, 'utf8')), null, null]] : [
  ['fresh', sample, '2026-12-25T09:40:00+09:00', '2026-12-24T08:04:00+09:00'],
  ['missed', sample, '2026-12-25T17:30:00+09:00', null],
  ['stale', sample, '2026-12-25T21:00:00+09:00', null],
  ['none', { rounds: [] }, '2026-12-25T09:40:00+09:00', null]];
const b = await chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });
let n = 0;
for (const [st, arc, now, seen] of cases) for (const [name, vp, lang] of [['desktop-en', { width: 1280, height: 1000 }, 'en'], ['phone-th', { width: 390, height: 844 }, 'th']]) {
  const c = await b.newContext({ viewport: vp, isMobile: vp.width < 500, hasTouch: vp.width < 500, timezoneId: 'Asia/Tokyo', serviceWorkers: 'block' });
  const p = await c.newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  if (now) await p.clock.setFixedTime(new Date(now));
  await c.route(/data\/x-archive\.json/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(arc) }));
  await p.addInitScript(([l, s]) => { try { localStorage.setItem('cw-lang', l); if (s) localStorage.setItem('cw-xseen', s); else localStorage.removeItem('cw-xseen'); } catch (e) { /* ignore */ } }, [lang, seen]);
  await p.goto(B + '#/narrative');
  await p.waitForSelector('.nhero-sent', { timeout: 60000 });
  const tag = `${st}/${name}`;
  if (st === 'none') { await p.waitForTimeout(2500); assert.equal(await p.$$eval('#nX .xn', (x) => x.length), 0, `${tag}: no card before the first round`); }
  else {
    await p.waitForSelector('#nX .xn', { timeout: 20000 });
    if (st === 'stale') {
      await p.waitForSelector('#nX .xn-tg', { timeout: 20000 });
      assert.ok(await p.$('#nX .xn-pause'), `${tag}: paused label`); assert.equal(await p.$$eval('#nX .xn-it', (x) => x.length), 0, `${tag}: old narratives hidden`);
    } else {
      const items = await p.$$eval('#nX .xn-it', (x) => x.length), total = arc.rounds[0].narratives.length;
      assert.equal(items, Math.min(3, total), `${tag}: 3 shown first`);
      if (st === 'missed') assert.ok(await p.$('#nX .xn-warn'), `${tag}: missed-round notice`);
      if (st === 'fresh') assert.ok(await p.$('#nX .xn-unread'), `${tag}: unread banner`);
      if (total > 3) { await p.click('#nX [data-xall]'); assert.equal(await p.$$eval('#nX .xn-it', (x) => x.length), total, `${tag}: show all`); }
      if (await p.$('#nX [data-xopen]')) { await p.click('#nX [data-xopen]'); await p.waitForSelector('#nX .xn-it.open .xn-x'); }
      if (process.env.SHOT) await (await p.$('#nX .xn')).screenshot({ path: `${process.env.SHOT}-${st}-${name}.png` });
      await p.click('#nX [data-xhist]'); await p.waitForSelector('dialog.xnd[open] .xn-tabs');
      await p.click('dialog.xnd [data-xtab="round"]'); await p.waitForSelector('dialog.xnd .xn-slots');
      const pressed = await p.$$eval('dialog.xnd .xn-slots button[aria-pressed="true"]', (x) => x.length); assert.equal(pressed, 1, `${tag}: latest round selected`);
      await p.click('dialog.xnd [data-xtab="unread"]'); await p.waitForSelector('dialog.xnd .xn-tabs button[aria-pressed="true"][data-xtab="unread"]');
      if (st === 'fresh') { const ids = await p.$$eval('dialog.xnd .xn-it', (x) => x.length); assert.ok(ids >= 10, `${tag}: unread lists each narrative once (${ids})`); await p.click('dialog.xnd [data-xread]'); assert.ok(!(await p.$('#nX .xn-unread')), `${tag}: banner gone after mark as read`); }
    }
    if (process.env.SHOT && st === 'stale') await (await p.$('#nX .xn')).screenshot({ path: `${process.env.SHOT}-${st}-${name}.png` });
  }
  assert.deepEqual(errs, [], `${tag}: page errors`);
  n++; await c.close();
}
await b.close();
console.log(`PASS X card UI (${n} views)`);
