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
fs.writeFileSync(path.join(T, 'smart_money.json'), JSON.stringify({ market: { BTC: { mark: 44800 } } }));
{ // the test adds its own 2026-12-17-pm edition: drop real editions from that time on, so the test does not depend on today's data
  const f = path.join(T, 'narrative.json'), n = JSON.parse(fs.readFileSync(f, 'utf8'));
  n.editions = n.editions.filter((e) => Date.parse(e.generated_at) < Date.parse('2026-12-17T08:00:00+09:00')); fs.writeFileSync(f, JSON.stringify(n)); }
const git = (...a) => execFileSync('git', a, { cwd: T, stdio: 'pipe' });
git('init', '-q'); git('-c', 'user.email=t@t', '-c', 'user.name=t', 'add', '-A'); git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'base');

const N0 = JSON.parse(fs.readFileSync(path.join(T, 'narrative.json'), 'utf8'));
const S = (u, tier = 'T2', n = 'The Block', a) => ({ n, u, tier, ...(a ? { at: a } : {}) });
const tg = S('https://t.me/the_block_crypto/101', 'T2', 'The Block', at(90));
const txt = (en, th) => ({ en, th });
// v117: a good edition has Grok's depth (6 narratives, 2 macro, 5 concerns, 5 catalysts, full bodies, 60+ links, an on-chain story, a computed sentiment)
const long = (en, n) => en.repeat(Math.ceil(n / en.length)).slice(0, n);
const BODY_EN = 'US spot bitcoin ETF outflows were $281.6M on Dec 16, per Farside, the fifth day in a row. ', BODY_TH = 'ETF bitcoin แบบ spot ไหลออก $281.6M วันที่ 16 ธ.ค. ตาม Farside เป็นวันที่ 5 ติดกัน ';
const art = (k) => S(`https://www.theblock.co/news/test-${k}`);
const story = (k, n = 600) => ({ title: txt(`Story ${k}`, `เรื่อง ${k}`), body: txt(long(BODY_EN, n), long(BODY_TH, n * 0.6)), dir: 'fading', momentum: null,
  src: [tg, art(`${k}-a`), art(`${k}-b`), art(`${k}-c`), art(`${k}-d`), art(`${k}-e`)], story: `story-${k}`, syms: ['BTC'] });
const good = () => ({ id: '2026-12-17-pm', date: '2026-12-17', slot: 'pm', label: txt('Asia & Europe day', 'ฉบับค่ำ'), generated_at: '2026-12-17T20:05:00+09:00',
  window: { from: '2026-12-17T08:00:00+09:00', to: '2026-12-17T20:00:00+09:00' },
  top: { en: [long('a ', 300), long('b ', 300), long('c ', 300)], th: ['ก', 'ข', 'ค'], src: [tg, art('top-1'), art('top-2'), art('top-3')] },
  narratives: [1, 2, 3, 4, 5, 6].map((k) => story(k)), macro: [story('m1', 450), story('m2', 450)], concerns: [1, 2, 3, 4, 5].map((k) => ({ ...story(`c${k}`, 450), confirmed: true })),
  catalysts: [1, 2, 3, 4, 5].map((k) => ({ date: '2026-12-2' + k, title: txt(`Event ${k}`, `งาน ${k}`), src: [art(`cat-${k}`)] })),
  sentiment: { score: 16, prev: 14, basis: txt('80% Fear & Greed (10) and 20% funding', 'Fear & Greed 10 กับ funding'), note: txt('Extreme Fear.', 'กลัวสุดขีด') },
  winners: [{ sym: 'LIT', chg: '+7.5% 08:00 → 20:00 JST (Hyperliquid)', why: txt('Listing news', 'ข่าวลิสต์'), src: [tg] }], losers: [] });
const J0 = fs.readFileSync(path.join(T, 'judgment.json'), 'utf8');
const C0 = fs.readFileSync(path.join(T, 'calendar.json'), 'utf8');
const run = (ed, tweak, { args = [], judg, cal } = {}) => {
  const n = structuredClone(N0); n.editions = [ed, ...n.editions].slice(0, 14); n.updated = ed.generated_at; if (tweak) tweak(n);
  fs.writeFileSync(path.join(T, 'narrative.json'), JSON.stringify(n));
  const j = JSON.parse(J0); if (judg) judg(j); fs.writeFileSync(path.join(T, 'judgment.json'), JSON.stringify(j));
  const c = JSON.parse(C0); if (cal) cal(c); fs.writeFileSync(path.join(T, 'calendar.json'), JSON.stringify(c));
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
// v117: depth
fail('four narratives (Google 12-18 had 4, Grok 6-7)', (() => { const e = good(); e.narratives = e.narratives.slice(0, 4); return e; })(), /narratives has 4, needs at least 5/);
fail('three concerns', (() => { const e = good(); e.concerns = e.concerns.slice(0, 3); return e; })(), /concerns has 3, needs at least 5/);
fail('thin narrative bodies', (() => { const e = good(); e.narratives.forEach((x) => { x.body.en = long(BODY_EN, 320); }); return e; })(), /narratives bodies average 320 chars/);
fail('a Thai body much shorter than the English', (() => { const e = good(); e.narratives[0].body.th = 'สั้น'; return e; })(), /body\.th is much shorter/);
fail('too few links', (() => { const e = good(); [...e.narratives, ...e.macro, ...e.concerns].forEach((x) => { x.src = [tg]; }); return e; })(), /different links, needs at least 60/);
fail('no on-chain or positioning story', (() => { const e = good(); [...e.narratives, ...e.macro, ...e.concerns].forEach((x) => { x.body.en = long('The SEC published a statement on tokenized stocks. ', 600); }); return e; })(), /no on-chain or positioning story/);
fail('no computed sentiment', (() => { const e = good(); delete e.sentiment; return e; })(), /sentiment needs score, prev, basis and note/);
fail('a stale generated_at', { ...good(), generated_at: '2026-12-16T20:05:00+09:00' }, /not the time of this run/);
fail('Thai top lines missing', (() => { const e = good(); e.top.th = ['ก']; return e; })(), /top needs 3 lines/);
fail('a published edition changed', good(), /was changed after it was published/, (n) => { n.editions[1].top.en[0] += ' (edited)'; });
fail('three new editions at once', good(), /new editions at once/, (n) => { n.editions.splice(1, 0, { ...good(), id: '2026-12-17-special' }, { ...good(), id: '2026-12-17-special-2' }); n.editions = n.editions.slice(0, 14); });
// v115: sources the routines cannot check, prediction pieces, and cause-and-effect guesses
const xs = S('https://x.com/HyperliquidX/status/1234567890', 'T1', 'Hyperliquid');
fail('a new X post as a source', (() => { const e = good(); e.narratives[0].src = [tg, xs]; return e; })(), /X post, which the routines cannot open/);
pass('a new X post with --allow-x (Grok mode)', (() => { const e = good(); e.narratives[0].src = [tg, xs]; return e; })(), null, { args: ['--allow-x'] });
const known = N0.editions.flatMap((e) => JSON.stringify(e).match(/https:\/\/x\.com\/[^"]+/g) || [])[0];
if (known) pass('an X link carried over from an older edition', (() => { const e = good(); e.catalysts.push({ date: '2026-12-20', title: txt('Upgrade', 'อัปเกรด'), src: [tg, S(known, 'T1', 'Project')] }); return e; })());
fail('a price-prediction article as a source', (() => { const e = good(); e.narratives[0].src = [tg, S('https://coinedition.com/lighter-price-prediction-bullish-momentum/', 'T2', 'Coin Edition')]; return e; })(), /price-prediction\/forecast/);
const sym0 = Object.keys(JSON.parse(J0).tokens)[0];
fail('a coin news item that is a price forecast', good(), /price-prediction\/forecast/, null, { judg: (j) => { j.tokens[sym0].news[0] = { ...j.tokens[sym0].news[0], title: 'BTC Price Forecast: bulls eye $50K', url: 'https://www.fxstreet.com/cryptocurrencies/news/btc-price-forecast-1' }; } });
fail('a guessed cause for a price move', good(), /says what caused a price move/, null, { judg: (j) => { j.tokens[sym0].take = 'The SEC statement drove the bounce to $92.'; } });
pass('published text is not re-judged by newer rules', good(), null, { judg: () => {} });
// v117: a coin refreshed in this run needs levels, full notes and an on-chain fact; "what" never carries prices
const rich = (t) => Object.assign(t, {
  watch: ['~$43,675 (Dec 17 low), then ~$42,100 (Dec 5 low)', '~$46,185 (Dec 17 high), then ~$47,900', 'FOMC minutes on Jan 6'],
  verdict_note: 'Downtrend: closed ~$44,306, far below the 50-day and 200-day averages. ~$43,675 below, ~$46,185 overhead.',
  take: long('In a Downtrend on the technical setup. BTC closed −3.1% at ~$44,306, below the 50-day and 200-day averages, RSI ~30. ', 320),
  sentiment_note: long('Funding averaged +0.0011%/hr over 24 h (neutral), Fear & Greed is 10, and 161 of 203 top-500 Hyperliquid traders holding BTC are short. ', 240),
  bull: ['a', 'b', 'c'], bear: ['a', 'b', 'c'], th: { ...t.th, watch: ['ก', 'ข', 'ค'], bull: ['ก', 'ข', 'ค'], bear: ['ก', 'ข', 'ค'] } });
pass('a cause the cited article states (per ...)', good(), null, { judg: (j) => { rich(j.tokens[sym0]).take = long('Whale buying drove the +5% move, per crypto.news. ', 320); } });
pass('a refreshed coin at Grok depth', good(), null, { judg: (j) => rich(j.tokens[sym0]) });
fail('a refreshed coin without price levels in watch', good(), /watch needs at least 2 lines with price levels/, null, { judg: (j) => { rich(j.tokens[sym0]).watch = ['ETF flows', 'FOMC minutes', 'quantum headlines']; } });
fail('levels only on one side of the price', good(), /support level below and a resistance level above/, null, { judg: (j) => { rich(j.tokens[sym0]).watch = ['~$43,675 then ~$42,100', '~$41,000', 'FOMC']; } });
fail('a short take', good(), /take is \d+ chars/, null, { judg: (j) => { rich(j.tokens[sym0]).take = 'Downtrend. Not financial advice.'; } });
fail('a sentiment_note without funding', good(), /must quote the 24 h average funding/, null, { judg: (j) => { rich(j.tokens[sym0]).sentiment_note = long('News flow is mixed and 161 of 203 top-500 Hyperliquid traders holding BTC are short. ', 240); } });
fail('no on-chain fact', good(), /no on-chain or positioning fact/, null, { judg: (j) => { rich(j.tokens[sym0]).sentiment_note = long('Funding averaged +0.0011%/hr over 24 h and Fear & Greed is 10. ', 240); } });
fail('prices written into "what"', good(), /what holds market numbers/, null, { judg: (j) => { j.tokens[sym0].what = 'Bitcoin (BTC) trades at $44,845.7 (+1.86% 24h) with $2.13B OI.'; } });
fail('a market_note that is not 5 lines', good(), /market_note needs exactly 5 lines/, null, { judg: (j) => { j.market_note = long('BTC fell 3% and Fear & Greed is 10. ', 120) + '\n' + long('ETF outflows continued. ', 120); } });
// v117: unlock times, links and impact
const unlock = (o = {}) => ({ date: '2026-12-20', time: '11:31', utc: '2026-12-20T02:31Z', type: 'unlock', tokens: [], impact: 'low', value_usd: 288000, supply_pct: 0.73, vs_vol: 0.09,
  title: 'TEST unlock', th_title: 'ปลดล็อก TEST', note: 'Cliff at 02:31 UTC (11:31 JST).', th_note: 'เวลา 02:31 UTC (11:31 JST)', url: 'https://defillama.com/unlocks/test-token', ...o });
pass('a correct unlock (UTC and JST, token page, impact by the rule)', good(), null, { cal: (c) => c.events.push(unlock()) });
fail('a UTC time written as JST', good(), /time is JST \(UTC\+9\)|does not match utc/, null, { cal: (c) => c.events.push(unlock({ time: '02:31' })) });
fail('a note that calls the JST time UTC', good(), /time is JST \(UTC\+9\)/, null, { cal: (c) => c.events.push(unlock({ utc: undefined, time: '13:10', note: 'at 13:10 UTC.' })) });
fail('a general calendar link', good(), /general calendar page/, null, { cal: (c) => c.events.push(unlock({ url: 'https://defillama.com/unlocks' })) });
fail('"high" impact on a $1.8M unlock', good(), /impact should be/, null, { cal: (c) => c.events.push(unlock({ impact: 'high', value_usd: 1840000, supply_pct: 5.03 })) });
fail('an unlock without vs_vol', good(), /unlock needs vs_vol/, null, { cal: (c) => c.events.push(unlock({ vs_vol: undefined })) });

// the agent's run (--base origin/main): GitHub must not be ahead, and only the routines' files may change
const O = fs.mkdtempSync(path.join(os.tmpdir(), 'check-ai-origin-'));
fs.writeFileSync(path.join(T, 'narrative.json'), JSON.stringify(N0)); fs.writeFileSync(path.join(T, 'judgment.json'), J0); fs.writeFileSync(path.join(T, 'calendar.json'), C0);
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
