// v114: scripts/check_ai.mjs accepts a well-formed new News edition and refuses made-up or broken ones.
// Builds a throwaway git repo with copies of the real files, adds an edition, and runs the checker (no network: no --links).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

const R = process.cwd(), T = fs.mkdtempSync(path.join(os.tmpdir(), 'check-ai-'));
const cp = (f) => { fs.mkdirSync(path.dirname(path.join(T, f)), { recursive: true }); fs.copyFileSync(path.join(R, f), path.join(T, f)); };
['judgment.json', 'narrative.json', 'calendar.json', 'tokens.json', 'scripts/check_ai.mjs'].forEach(cp);
const now = Date.parse('2026-12-17T11:05:00Z'), at = (m) => new Date(now - m * 6e4).toISOString().replace('.000Z', 'Z');
fs.mkdirSync(path.join(T, 'data'), { recursive: true });
const TG = { updated: at(0), channels: [], posts: [
  { ch: 'the_block_crypto', id: 101, u: 'https://t.me/the_block_crypto/101', at: at(90), tier: 'T2', t: 'Spot bitcoin ETFs saw outflows', links: [] },
  { ch: 'WatcherGuru', id: 202, u: 'https://t.me/WatcherGuru/202', at: at(60), tier: 'T3', t: 'JUST IN: ...', links: [] }] };
fs.writeFileSync(path.join(T, 'data/telegram.json'), JSON.stringify(TG));
const git = (...a) => execFileSync('git', a, { cwd: T, stdio: 'pipe' });
git('init', '-q'); git('-c', 'user.email=t@t', '-c', 'user.name=t', 'add', '-A'); git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'base');

const N0 = JSON.parse(fs.readFileSync(path.join(T, 'narrative.json'), 'utf8'));
const S = (u, tier = 'T2', n = 'The Block', a) => ({ n, u, tier, ...(a ? { at: a } : {}) });
const tg = S('https://t.me/the_block_crypto/101', 'T2', 'The Block', at(90));
const txt = (en, th) => ({ en, th });
const story = (k) => ({ title: txt(`Story ${k}`, `เรื่อง ${k}`), body: txt('ETF outflows continued for a third day.', 'ETF ไหลออกต่อเป็นวันที่สาม'), dir: 'fading', momentum: null, src: [tg], story: `story-${k}`, syms: ['BTC'] });
const good = () => ({ id: '2026-12-17-pm', date: '2026-12-17', slot: 'pm', label: txt('Asia & Europe day', 'ฉบับค่ำ'), generated_at: '2026-12-17T20:05:00+09:00',
  window: { from: '2026-12-17T08:00:00+09:00', to: '2026-12-17T20:00:00+09:00' },
  top: { en: ['a', 'b', 'c'], th: ['ก', 'ข', 'ค'], src: [tg] }, narratives: [story(1), story(2)], macro: [], concerns: [], catalysts: [],
  winners: [{ sym: 'LIT', chg: '+7.5% 08:00 → 20:00 JST (Hyperliquid)', why: txt('Listing news', 'ข่าวลิสต์'), src: [tg] }], losers: [] });
const run = (ed, tweak) => {
  const n = structuredClone(N0); n.editions = [ed, ...n.editions].slice(0, 14); n.updated = ed.generated_at; if (tweak) tweak(n);
  fs.writeFileSync(path.join(T, 'narrative.json'), JSON.stringify(n));
  const r = spawnSync('node', ['scripts/check_ai.mjs', '--now', new Date(now).toISOString()], { cwd: T, encoding: 'utf8' });
  return { ok: r.status === 0, out: r.stdout + r.stderr };
};
const pass = (name, ed, tweak) => { const r = run(ed, tweak); assert.ok(r.ok, name + '\n' + r.out); console.log('ok  ', name); };
const fail = (name, ed, re, tweak) => { const r = run(ed, tweak); assert.ok(!r.ok && re.test(r.out), name + ' should fail with ' + re + '\n' + r.out); console.log('ok  ', name); };

pass('a well-formed edition (Telegram source with its time, no X fields)', good());
pass('optional Telegram posts', { ...good(), posts: [{ h: 'the_block_crypto', n: 'The Block', tier: 'T2', u: tg.u, at: at(90), views: 10, t: 'quote' }] });
fail('a made-up Telegram post', (() => { const e = good(); e.narratives[0].src = [S('https://t.me/the_block_crypto/999', 'T2', 'The Block', at(30))]; return e; })(), /not in data\/telegram\.json/);
fail('a Telegram post time that does not match', (() => { const e = good(); e.narratives[0].src = [{ ...tg, at: at(10) }]; return e; })(), /is not the post time/);
fail('a T3 source alone', (() => { const e = good(); e.narratives[0].src = [S('https://t.me/WatcherGuru/202', 'T3', 'Watcher Guru', at(60))]; return e; })(), /T3 source needs a T1 or T2/);
pass('a T3 source next to a T2 source', (() => { const e = good(); e.narratives[0].src = [tg, S('https://t.me/WatcherGuru/202', 'T3', 'Watcher Guru', at(60))]; return e; })());
fail('a Google News redirect link', (() => { const e = good(); e.macro = [{ ...story(3), src: [S('https://news.google.com/rss/articles/abc')] }]; return e; })(), /redirect/);
fail('prediction wording', (() => { const e = good(); e.narratives[0].body.en = 'BTC will rise after the outflows end.'; return e; })(), /wording not allowed/);
fail('only one narrative', { ...good(), narratives: [story(1)] }, /at least 2 stories/);
fail('a stale generated_at', { ...good(), generated_at: '2026-12-16T20:05:00+09:00' }, /not the time of this run/);
fail('Thai top lines missing', (() => { const e = good(); e.top.th = ['ก']; return e; })(), /top needs 3 lines/);
fail('a published edition changed', good(), /was changed after it was published/, (n) => { n.editions[1].top.en[0] += ' (edited)'; });
fail('three new editions at once', good(), /new editions at once/, (n) => { n.editions.splice(1, 0, { ...good(), id: '2026-12-17-special' }, { ...good(), id: '2026-12-17-special-2' }); n.editions = n.editions.slice(0, 14); });
console.log('PASS check-ai');
fs.rmSync(T, { recursive: true, force: true });
