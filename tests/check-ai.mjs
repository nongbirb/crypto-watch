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
fs.writeFileSync(path.join(T, 'data/hacks.json'), JSON.stringify({ incidents: [{ date: '2026-12-17', name: 'EVAA Protocol', usd: 1171793, chains: ['TON'] }] }));
{ // the test adds its own 2026-12-17-pm edition: drop real editions from that time on, so the test does not depend on today's data
  const f = path.join(T, 'narrative.json'), n = JSON.parse(fs.readFileSync(f, 'utf8'));
  const before = (e) => Date.parse(e.generated_at) < Date.parse('2026-12-17T08:00:00+09:00');
  n.editions = n.editions.filter(before);
  // narrative.json keeps 14 editions, so once those are all newer than Dec 17 the older ones come from the archive
  const arc = JSON.parse(fs.readFileSync(path.join(R, 'data/narrative-archive.json'), 'utf8')).editions.filter((e) => before(e) && !n.editions.some((x) => x.id === e.id))
    .map((e) => ({ macro: [], concerns: [], catalysts: [], winners: [], losers: [], ...e, top: { en: ['a', 'b', 'c'], th: ['ก', 'ข', 'ค'], src: [] } })); // the archive is compact: give each the fields an edition has
  n.editions = [...n.editions, ...arc].sort((a, b) => Date.parse(b.generated_at) - Date.parse(a.generated_at)).slice(0, 13); fs.writeFileSync(f, JSON.stringify(n)); }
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
const J0 = fs.readFileSync(path.join(T, 'judgment.json'), 'utf8');
const run = (ed, tweak, { args = [], judg } = {}) => {
  const n = structuredClone(N0); n.editions = [ed, ...n.editions].slice(0, 14); n.updated = ed.generated_at; if (tweak) tweak(n);
  fs.writeFileSync(path.join(T, 'narrative.json'), JSON.stringify(n));
  const j = JSON.parse(J0); if (judg) judg(j); fs.writeFileSync(path.join(T, 'judgment.json'), JSON.stringify(j));
  const r = spawnSync('node', ['scripts/check_ai.mjs', '--now', new Date(now).toISOString(), ...args], { cwd: T, encoding: 'utf8' });
  return { ok: r.status === 0, out: r.stdout + r.stderr };
};
const pass = (name, ed, tweak, o) => { const r = run(ed, tweak, o); assert.ok(r.ok, name + '\n' + r.out); console.log('ok  ', name); };
const fail = (name, ed, re, tweak, o) => { const r = run(ed, tweak, o); assert.ok(!r.ok && re.test(r.out), name + ' should fail with ' + re + '\n' + r.out); console.log('ok  ', name); };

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
// v117: five top lines, and the hacks section
pass('five top lines', (() => { const e = good(); e.top = { en: ['a', 'b', 'c', 'd', 'e'], th: ['ก', 'ข', 'ค', 'ง', 'จ'], src: [tg] }; return e; })());
const hack = (o) => ({ ...story(9), dir: undefined, momentum: undefined, project: 'EVAA', chain: 'TON', date: '2026-12-17', usd: 1171793, llama: 'EVAA Protocol', ...o });
pass('a hack that matches DefiLlama', { ...good(), hacks: [hack()] });
fail('a hack amount that is not DefiLlama\'s', { ...good(), hacks: [hack({ usd: 2500000 })] }, /is not DefiLlama's 1171793/);
fail('a made-up DefiLlama name', { ...good(), hacks: [hack({ llama: 'EVAA Finance' })] }, /is not in data\/hacks\.json/);
pass('a hack not on DefiLlama yet, with a T2 source', { ...good(), hacks: [hack({ llama: undefined, usd: 4970000 })] });
fail('a hack not on DefiLlama, with only a T3 source', { ...good(), hacks: [hack({ llama: undefined, src: [S('https://example.com/a', 'T3', 'Blog')] })] }, /T3 source needs a T1 or T2|needs a T1 or T2 source for the amount/);
fail('a hack with no date', { ...good(), hacks: [hack({ date: 'yesterday' })] }, /needs project and date/);
fail('a published edition changed', good(), /was changed after it was published/, (n) => { n.editions[1].top.en[0] += ' (edited)'; });
fail('three new editions at once', good(), /new editions at once/, (n) => { n.editions.splice(1, 0, { ...good(), id: '2026-12-17-special' }, { ...good(), id: '2026-12-17-special-2' }); n.editions = n.editions.slice(0, 14); });
// v115: sources the routines cannot check, prediction pieces, and cause-and-effect guesses
const xs = S('https://x.com/HyperliquidX/status/1234567890', 'T1', 'Hyperliquid');
fail('a new X post as a source', (() => { const e = good(); e.narratives[0].src = [tg, xs]; return e; })(), /X post, which the routines cannot open/);
pass('a new X post with --allow-x (Grok mode)', (() => { const e = good(); e.narratives[0].src = [tg, xs]; return e; })(), null, { args: ['--allow-x'] });
const known = N0.editions.flatMap((e) => JSON.stringify(e).match(/https:\/\/x\.com\/[^"]+/g) || [])[0];
if (known) pass('an X link carried over from an older edition', (() => { const e = good(); e.catalysts = [{ date: '2026-12-20', title: txt('Upgrade', 'อัปเกรด'), src: [tg, S(known, 'T1', 'Project')] }]; return e; })());
fail('a price-prediction article as a source', (() => { const e = good(); e.narratives[0].src = [tg, S('https://coinedition.com/lighter-price-prediction-bullish-momentum/', 'T2', 'Coin Edition')]; return e; })(), /price-prediction\/forecast/);
const sym0 = Object.keys(JSON.parse(J0).tokens)[0];
fail('a coin news item that is a price forecast', good(), /price-prediction\/forecast/, null, { judg: (j) => { j.tokens[sym0].news[0] = { ...j.tokens[sym0].news[0], title: 'BTC Price Forecast: bulls eye $50K', url: 'https://www.fxstreet.com/cryptocurrencies/news/btc-price-forecast-1' }; } });
fail('a guessed cause for a price move', good(), /says what caused a price move/, null, { judg: (j) => { j.tokens[sym0].take = 'The SEC statement drove the bounce to $92.'; } });
pass('a cause the cited article states (per ...)', good(), null, { judg: (j) => { j.tokens[sym0].take = 'Whale buying drove the +5% move, per crypto.news.'; } });
pass('published text is not re-judged by newer rules', good(), null, { judg: () => {} });

// the agent's run (--base origin/main): GitHub must not be ahead, and only the routines' files may change
const O = fs.mkdtempSync(path.join(os.tmpdir(), 'check-ai-origin-'));
fs.writeFileSync(path.join(T, 'narrative.json'), JSON.stringify(N0)); fs.writeFileSync(path.join(T, 'judgment.json'), J0);
git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qam', 'reset', '--allow-empty');
execFileSync('git', ['init', '-q', '--bare', O]); git('remote', 'add', 'origin', O); git('push', '-q', 'origin', 'HEAD:refs/heads/main'); git('fetch', '-q', 'origin');
const agent = () => { const r = spawnSync('node', ['scripts/check_ai.mjs', '--base', 'origin/main', '--now', new Date(now).toISOString()], { cwd: T, encoding: 'utf8' }); return { ok: r.status === 0, out: r.stdout + r.stderr }; };
let r = agent(); assert.ok(r.ok, 'fresh base, nothing changed\n' + r.out); console.log('ok   agent run on a fresh base');
fs.writeFileSync(path.join(T, 'scripts/extra.js'), '// not the routines\' file\n');
r = agent(); assert.ok(!r.ok && /files outside the routines' list changed: scripts\/extra\.js/.test(r.out), r.out); console.log('ok   agent run that touched a code file');
fs.rmSync(path.join(T, 'scripts/extra.js'));
// GitHub moves on (another run published) while this checkout still has the old origin/main
const old = git('rev-parse', 'HEAD').toString().trim();
git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'ahead', '--allow-empty'); git('push', '-q', 'origin', 'HEAD:main');
git('reset', '-q', '--hard', old); git('update-ref', 'refs/remotes/origin/main', old);
r = agent(); assert.ok(!r.ok && /origin\/main is out of date/.test(r.out), r.out); console.log('ok   agent run on a stale origin/main');
fs.rmSync(O, { recursive: true, force: true });
console.log('PASS check-ai');
fs.rmSync(T, { recursive: true, force: true });
