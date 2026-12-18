#!/usr/bin/env node
/* v114 (v117: depth rules, levels, on-chain, calendar times): checks the files the AI routines write (judgment.json, narrative.json, calendar.json, weekly reports) before they go live.
   Run by the agent before it pushes, and by .github/workflows/ai-gate.yml before it copies the files onto main (docs/antigravity.md).

   node scripts/check_ai.mjs [--base <git ref>] [--links]
     --base   compare with this commit (default HEAD): what is new, and that older editions and locked files did not change
     --now    pretend it is this ISO time (to re-check an old commit)
     --links  open every new link (news, sources, calendar). A 404/410 or a dead host fails; 401/403/429/5xx only warn (many sites block bots).
              It also reads each article's published date: a coin's news older than 7 days fails, older than 72 h warns
     --allow-x  accept new x.com / twitter.com links (only when an X-reading model writes the files again, docs/grok-x-mode.md)
     With --base origin/<branch> (the agent's run) it also checks that origin/<branch> is up to date and that only the routines' files changed.

   Errors exit 1. Warnings are printed and do not fail. The rules mirror NARRATIVE.md and update_judgment.md. */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const arg = (n, d) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; };
const BASE = arg('--base', 'HEAD'), LINKS = process.argv.includes('--links'), ALLOW_X = process.argv.includes('--allow-x');
const ERR = [], WARN = [];
const err = (m) => ERR.push(m), warn = (m) => WARN.push(m);
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const atBase = (f) => { try { return JSON.parse(execFileSync('git', ['show', `${BASE}:${f}`], { encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] })); } catch (e) { return null; } };
const str = (v) => typeof v === 'string' && v.trim().length > 0;
const strs = (v, lo = 1) => Array.isArray(v) && v.length >= lo && v.every(str);
const https = (u) => typeof u === 'string' && /^https:\/\/[^\s/]+\.[^\s]+$/.test(u);
const iso = (s) => typeof s === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(s) && Number.isFinite(Date.parse(s));
const day = (s) => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && Number.isFinite(Date.parse(s + 'T00:00:00Z'));
const enTh = (o) => o && str(o.en) && str(o.th);
const NOW = arg('--now') ? Date.parse(arg('--now')) : Date.now(), H = 36e5; // --now: check an old commit as if it were that time (tests)
const newUrls = new Map(); // url -> where it is used (only links that were not in the base commit)
const NAR_NAMES = new Map(); // narrative source url -> its name (for the prediction-piece check)

/* Telegram posts the routines may cite (data/telegram.json, built every 30 min by telegram.yml) */
const TG = new Map();
try { for (const p of read('data/telegram.json').posts) TG.set(p.u, p); } catch (e) { warn('data/telegram.json not readable: Telegram links cannot be checked'); }
const banned = (u) => /^https:\/\/(news\.google\.com|www\.google\.com\/url|t\.co|bit\.ly)\//.test(u || ''); // cite the publisher's page, not a redirect
const tgLink = (u) => /^https:\/\/t\.me\/[A-Za-z0-9_]+\/\d+$/.test(u || '');
const xLink = (u) => /^https:\/\/(www\.|mobile\.)?(x|twitter)\.com\//.test(u || ''); // the routines cannot open X, so they cannot check what a post says
/* price-prediction and price-forecast pieces are opinions about the future, not news (update_judgment.md "Sources") */
const predictive = (title, u) => /\bprice[\s_-]+(prediction|forecast)s?\b/i.test(title || '') || /price-(prediction|forecast)/i.test(u || '');

/* Wording rules (update_judgment.md "Wording and data rules"): no predictions, advice or pending wording */
const BANNED = [/\bwill (rise|fall|pump|dump|rally|crash|bounce|break out)\b/i, /\blikely to (rise|fall|bounce|rally|break)/i, /\bgood (entry|buy)\b/i, /\bwait for (a|the) (dip|pullback|breakout)\b/i,
  /\bavoid (this|it|the token)\b/i, /\bstay away\b/i, /\bawaiting (a )?(breakout|confirmation)\b/i, /\bwaiting for confirmation\b/i, /\bbuy the dip\b/i];
const wording = (s, where) => { for (const r of BANNED) if (r.test(s)) err(`${where}: wording not allowed (${r.source.replace(/\\b/g, '')}): "${s.slice(0, 90)}"`); };
/* cause and effect: "news X drove the bounce" is a guess unless the cited article says so. Coin pages state facts side by side instead */
const CAUSAL = /\b(drove|drives|driving|boosted|boosting|fuel(l)?ed|fuel(l)?ing|sparked|triggered|powered|propelled)\b[^.;]{0,60}?(\b(bounce|rally|rebound|surge|jump|gain|rise|sell-?off|slide|drop|decline|move)s?\b|[+−-]\d+(\.\d+)?%)/i;
const OLD_TEXT = new Set(); // judgment lines already published: only new text is held to the newer rules
const causal = (s, where) => { if (OLD_TEXT.has(s) || /\b(per|according to) ([A-Z]|[a-z0-9-]+\.[a-z]{2,})/.test(s || '')) return; const m = CAUSAL.exec(s || ''); if (m) err(`${where}: says what caused a price move ("${m[0].slice(0, 70)}"). State the news and the move as separate facts, unless the cited article makes that link (then say so: "per crypto.news")`); };
/* v117 quality floor (Grok's depth without X): measured on Grok's editions of 2026-12-12..16 and the first Google runs */
const ONCHAIN = /\b(top[- ]?(500|300)?[- ]?(\w+ )?traders?|profitable (\w+ )?traders|smart money|liquidat\w*|whales?|exchange (net )?(in|out)?flows?|net ?flows?|on-?chain|staking (queue|exit|entry)|staked|holders?|ETF (net )?(in|out)?flows?)\b/i;
const PRICE = /(?:~|≈)?\$\s?(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(?![\d.,]*\d)\s?([KkMmBb]\b|million|billion|bn|mn)?/g;
const prices = (s) => [...String(s || '').matchAll(PRICE)].filter((m) => !m[3] || /^k$/i.test(m[3])).map((m) => +(m[1].replace(/,/g, '') + (m[2] || '')) * (m[3] ? 1000 : 1)); // "$43.7K" is a price, "$14.3M" an amount
const MARK = {}; // current mark per coin, to tell support (below) from resistance (above)
for (const [f, k] of [['smart_money.json', 'market'], ['data/hlliq.json', 'coins']]) { try { for (const [c, v] of Object.entries(read(f)[k] || {})) if (+v.mark > 0 && !MARK[c]) MARK[c] = +v.mark; } catch (e) { /* optional */ } }
const thaiPunct = (s, where) => { if (/[;—]/.test(s)) warn(`${where}: Thai text has ";" or "—" (docs/thai_style.md)`); };

/* ---------- judgment.json ---------- */
function checkJudgment() {
  const j = read('judgment.json'), b = atBase('judgment.json');
  const syms = read('tokens.json').tokens.map((t) => t.symbol);
  if (!iso(j.updated)) err('judgment.updated must be an ISO time with offset');
  else if (b && b.updated !== j.updated && Math.abs(NOW - Date.parse(j.updated)) > 6 * H) err(`judgment.updated ${j.updated} is not the time of this run`);
  if (!str(j.updated_label)) err('judgment.updated_label missing');
  if (!str(j.market_note) || !j.th || !str(j.th.market_note)) err('judgment market_note and th.market_note are required');
  else { j.market_note.split('\n').forEach((l, i) => wording(l, `market_note line ${i + 1}`)); thaiPunct(j.th.market_note, 'th.market_note'); }
  const oldUrls = new Set(b ? Object.values(b.tokens || {}).flatMap((t) => (t.news || []).map((n) => n.url)) : []);
  if (b) for (const t of Object.values(b.tokens || {})) for (const k of ['sentiment_note', 'take', 'verdict_note', 'bull', 'bear', 'watch']) [].concat(t[k] || []).forEach((x) => OLD_TEXT.add(x));
  if (b && j.market_note !== b.market_note && str(j.market_note)) { // v117: five topic lines, like Grok's notes
    const en = j.market_note.split('\n').filter((l) => l.trim()), th = String((j.th || {}).market_note || '').split('\n').filter((l) => l.trim());
    if (en.length !== 5 || th.length !== 5) err(`market_note needs exactly 5 lines in English and Thai (market, top news, standout coins, setups, what to watch); has ${en.length} / ${th.length}`);
    en.forEach((l, i) => { if (l.length < 50) err(`market_note line ${i + 1} is too thin (${l.length} chars, at least 50): "${l.slice(0, 60)}"`); });
  }
  for (const s of syms) {
    const t = (j.tokens || {})[s], w = `judgment.tokens.${s}`;
    if (!t) { err(`${w} missing (every coin in tokens.json needs an entry)`); continue; }
    for (const k of ['what', 'sentiment_note', 'take', 'verdict_note']) if (!str(t[k])) err(`${w}.${k} missing`);
    if (!['Uptrend', 'Downtrend', 'Sideways', 'Up', 'Down', 'Range', 'Mixed'].includes(t.trend) && !str(t.trend)) err(`${w}.trend missing`);
    if (!['Bullish', 'Neutral', 'Bearish', 'Mixed'].includes(t.sentiment)) err(`${w}.sentiment must be Bullish|Neutral|Bearish|Mixed`);
    if (!['Medium', 'High', 'Very high'].includes(t.risk)) err(`${w}.risk must be Medium|High|Very high`);
    for (const k of ['bull', 'bear', 'watch']) if (!strs(t[k])) err(`${w}.${k} must be a non-empty list`);
    const th = t.th || {};
    for (const k of ['what', 'sentiment_note', 'take', 'verdict_note']) if (!str(th[k])) err(`${w}.th.${k} missing`); else thaiPunct(th[k], `${w}.th.${k}`);
    for (const k of ['bull', 'bear', 'watch']) if (!strs(th[k])) err(`${w}.th.${k} missing`); else if (th[k].length !== t[k].length) warn(`${w}.th.${k} has ${th[k].length} lines, English has ${t[k].length}`);
    for (const k of ['sentiment_note', 'take', 'verdict_note']) if (str(t[k])) { wording(t[k], `${w}.${k}`); causal(t[k], `${w}.${k}`); }
    [...(t.bull || []), ...(t.bear || []), ...(t.watch || [])].forEach((l) => { if (str(l)) { wording(l, `${w} bull/bear/watch`); causal(l, `${w} bull/bear/watch`); } });
    const news = t.news || [];
    if (news.length < 3 || news.length > 5) err(`${w}.news needs 3-5 items, has ${news.length}`);
    const seen = new Set();
    news.forEach((n, i) => {
      const nw = `${w}.news[${i}]`;
      if (!str(n.title) || !str(n.source) || !https(n.url)) err(`${nw} needs title, source and an https url`);
      if (!n.th || !str(n.th.title)) err(`${nw}.th.title missing`);
      if (seen.has(n.url)) err(`${nw} repeats a link`); seen.add(n.url);
      if (banned(n.url)) err(`${nw} links a redirect (${n.url.slice(0, 40)}…): open it and cite the publisher's page`);
      if (tgLink(n.url) && !oldUrls.has(n.url) && !TG.has(n.url)) err(`${nw} cites ${n.url}, which is not in data/telegram.json (made-up or older than 48 h)`);
      if (https(n.url) && !oldUrls.has(n.url)) {
        newUrls.set(n.url, nw);
        if (predictive(n.title, n.url)) err(`${nw} is a price-prediction/forecast piece ("${String(n.title).slice(0, 60)}"): cite news or a primary source instead`);
      }
    });
    if (t.x != null && typeof t.x !== 'object') err(`${w}.x must be an object or absent`);
    depth(t, (b && b.tokens || {})[s], s, w);
  }
  for (const s of Object.keys(j.tokens || {})) if (!syms.includes(s)) warn(`judgment.tokens.${s} is not in tokens.json`);
  (j.glossary || []).forEach((g, i) => { if (!str(g.term) || !str(g.def) || !g.th || !str(g.th.term) || !str(g.th.def)) err(`judgment.glossary[${i}] needs term, def and th`); });
}

/* v117: a coin refreshed in this run (take or verdict_note changed) must reach Grok's depth: price levels, on-chain facts, full notes.
   "what" is background about the coin and never carries today's prices. */
function depth(t, o, s, w) {
  const th = t.th || {}, ot = (o && o.th) || {};
  const STATS = /\$\s?\d|\d(\.\d+)?\s?%|\b(24 ?h|7 ?d|RSI\d*|MA ?50|MA ?200|open interest|OI|funding|perp volume)\b/i;
  if (!o || t.what !== o.what) if (STATS.test(t.what || '')) err(`${w}.what holds market numbers ("${String(t.what).slice(0, 70)}"). "what" says what the coin is and does; keep the previous text (prices go in sentiment_note, take and verdict_note)`);
  if (!o || th.what !== ot.what) if (/\$\s?\d|\d\s?%|RSI|MA ?50/.test(th.what || '')) err(`${w}.th.what holds market numbers: keep the previous Thai "what"`);
  if (o && t.take === o.take && t.verdict_note === o.verdict_note) return; // not refreshed in this run
  for (const k of ['bull', 'bear', 'watch']) {
    if ((t[k] || []).length < 3) err(`${w}.${k} needs at least 3 lines, has ${(t[k] || []).length}`);
    if (Array.isArray(th[k]) && Array.isArray(t[k]) && th[k].length !== t[k].length) err(`${w}.th.${k} has ${th[k].length} lines, English has ${t[k].length}`);
  }
  const wl = (t.watch || []).filter((l) => prices(l).length);
  if (wl.length < 2) err(`${w}.watch needs at least 2 lines with price levels (support and resistance from ai_context levels, e.g. "~$1,351 (Dec 17 low), then ~$1,304 and ~$1,243"); has ${wl.length}`);
  const m = MARK[s], px = (t.watch || []).flatMap(prices);
  if (m && wl.length) {
    if (!px.some((p) => p < m) || !px.some((p) => p > m)) err(`${w}.watch needs a support level below and a resistance level above the price (~$${m}); found ${px.join(', ')}`);
    const odd = px.filter((p) => p < m * 0.4 || p > m * 2.5); if (odd.length) err(`${w}.watch has levels far from the price ~$${m}: ${odd.join(', ')}. Copy levels from ai_context.tokens.${s}.levels`);
  }
  if (!prices(t.verdict_note).length) err(`${w}.verdict_note needs the nearest support and resistance prices, as Grok wrote them ("~$1,351 below, ~$1,423 overhead")`);
  if (String(t.sentiment_note || '').length < 220) err(`${w}.sentiment_note is ${String(t.sentiment_note || '').length} chars (at least 220): name the news tone, the 24 h funding, open interest, Fear & Greed and a top-trader or flow fact`);
  else if (!/funding/i.test(t.sentiment_note)) err(`${w}.sentiment_note must quote the 24 h average funding from ai_context`);
  if (String(t.take || '').length < 300) err(`${w}.take is ${String(t.take || '').length} chars (at least 300): setup state, the move, the averages and RSI, the main news, the levels in focus`);
  if (![t.sentiment_note, t.take, ...(t.bull || []), ...(t.bear || [])].some((x) => ONCHAIN.test(x || ''))) err(`${w}: no on-chain or positioning fact. Add one from ai_context.tokens.${s}.onchain (top traders, their 24 h flow, liquidation clusters, exchange flows, staking or ETF flows) to sentiment_note, bull or bear`);
}

/* ---------- narrative.json ---------- */
function srcList(a, where, { need = 1 } = {}) {
  if (!Array.isArray(a) || a.length < need) { err(`${where}.src needs at least ${need} source`); return; }
  a.forEach((s, i) => {
    const w = `${where}.src[${i}]`;
    if (!s || !str(s.n) || !https(s.u) || !['T1', 'T2', 'T3'].includes(s.tier)) { err(`${w} needs n, an https u and tier T1|T2|T3`); return; }
    if (banned(s.u)) err(`${w} links a redirect (${s.u.slice(0, 40)}…): open it and cite the publisher's page`);
    if (tgLink(s.u)) {
      const p = TG.get(s.u);
      if (!p) err(`${w} cites ${s.u}, which is not in data/telegram.json (made-up or older than 48 h)`);
      else {
        if (p.tier !== s.tier) err(`${w} gives ${s.u} tier ${s.tier}, the channel is ${p.tier}`);
        if (s.at && Math.abs(Date.parse(s.at) - Date.parse(p.at)) > 120e3) err(`${w}.at ${s.at} is not the post time ${p.at}`);
      }
    } else if (s.at != null && !iso(s.at)) err(`${w}.at must be an ISO time`);
    newUrls.set(s.u, newUrls.get(s.u) || w); NAR_NAMES.set(s.u, s.n);
  });
  if (a.some((s) => s && s.tier === 'T3') && !a.some((s) => s && (s.tier === 'T1' || s.tier === 'T2'))) err(`${where}: a T3 source needs a T1 or T2 source for the same claim`);
}
function story(x, w, { dir = false, conf = false } = {}) {
  if (!x || !enTh(x.title) || !enTh(x.body)) { err(`${w} needs title and body in en and th`); return; }
  if (dir) {
    if (!['rising', 'fading'].includes(x.dir)) err(`${w}.dir must be rising|fading`);
    if (!(x.momentum === null || (Number.isFinite(x.momentum) && x.momentum >= -100 && x.momentum <= 100))) err(`${w}.momentum must be -100..100 or null`);
  }
  if (conf && typeof x.confirmed !== 'boolean') err(`${w}.confirmed must be true or false`);
  if (x.story != null && !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(x.story)) err(`${w}.story must be kebab-case`);
  if (x.syms != null && !(Array.isArray(x.syms) && x.syms.length <= 3 && x.syms.every((s) => /^[A-Z0-9]{2,12}$/.test(s)))) err(`${w}.syms must be up to 3 tickers`);
  wording(x.title.en, `${w}.title`); wording(x.body.en, `${w}.body`); thaiPunct(x.body.th, `${w}.body.th`);
  srcList(x.src, w);
}
function checkEdition(e, w) {
  if (!/^\d{4}-\d\d-\d\d-(am|pm|special(-\d+)?)$/.test(e.id || '')) err(`${w}.id must look like 2026-12-17-am`);
  if (!day(e.date) || !['am', 'pm', 'special'].includes(e.slot)) err(`${w} needs date and slot am|pm|special`);
  if (!enTh(e.label)) err(`${w}.label needs en and th`);
  if (!iso(e.generated_at) || !e.window || !iso(e.window.from) || !iso(e.window.to)) err(`${w} needs generated_at and window.from/to as ISO times`);
  else {
    if (Math.abs(NOW - Date.parse(e.generated_at)) > 6 * H) err(`${w}.generated_at ${e.generated_at} is not the time of this run`);
    if (Date.parse(e.window.from) >= Date.parse(e.window.to)) err(`${w}.window.from must be before window.to`);
  }
  const top = e.top || {};
  if (!strs(top.en, 3) || !strs(top.th, 3) || top.en.length !== top.th.length) err(`${w}.top needs 3 lines in en and th`);
  else top.en.forEach((l, i) => wording(l, `${w}.top.en[${i}]`));
  srcList(top.src, `${w}.top`);
  if (!Array.isArray(e.narratives) || e.narratives.length < 2) err(`${w}.narratives needs at least 2 stories`);
  (e.narratives || []).forEach((x, i) => story(x, `${w}.narratives[${i}]`, { dir: true }));
  (e.macro || []).forEach((x, i) => story(x, `${w}.macro[${i}]`));
  (e.concerns || []).forEach((x, i) => story(x, `${w}.concerns[${i}]`, { conf: true }));
  for (const k of ['macro', 'concerns', 'catalysts', 'winners', 'losers']) if (!Array.isArray(e[k])) err(`${w}.${k} must be a list (it may be empty)`);
  (e.catalysts || []).forEach((c, i) => { if (!day(c.date) || !enTh(c.title)) err(`${w}.catalysts[${i}] needs date and title en/th`); if (c.at != null && !iso(c.at)) err(`${w}.catalysts[${i}].at must be ISO`); srcList(c.src, `${w}.catalysts[${i}]`); });
  for (const k of ['winners', 'losers']) (e[k] || []).forEach((x, i) => {
    if (!/^[A-Z0-9]{2,12}$/.test(x.sym || '') || !str(x.chg) || !enTh(x.why)) err(`${w}.${k}[${i}] needs sym, chg and why en/th`);
    else if (!/^[+−-]\d+(\.\d+)?% \S/.test(x.chg)) warn(`${w}.${k}[${i}].chg "${x.chg}" should start with a signed % and its window, like "+16% 7d"`);
    srcList(x.src, `${w}.${k}[${i}]`);
  });
  if (e.sentiment != null) {
    const s = e.sentiment;
    if (s.prev != null && !(Number.isFinite(s.prev) && s.prev >= 0 && s.prev <= 100)) err(`${w}.sentiment.prev must be 0-100`);
    if (s.score != null && !(Number.isFinite(s.score) && s.score >= 0 && s.score <= 100)) err(`${w}.sentiment.score must be 0-100`);
    if (s.note != null && !enTh(s.note)) err(`${w}.sentiment.note needs en and th`);
  }
  if (e.mentions != null && !(Array.isArray(e.mentions.items) && e.mentions.items.every((i) => str(i.sym) && Number.isFinite(i.n)))) err(`${w}.mentions.items must be [{sym, n}] (or leave mentions out)`);
  (e.posts || []).forEach((p, i) => {
    const pw = `${w}.posts[${i}]`;
    if (!str(p.h) || !https(p.u) || !iso(p.at) || !str(p.t) || !['T1', 'T2'].includes(p.tier)) { err(`${pw} needs h, an https u, at, t and tier T1|T2`); return; }
    if (tgLink(p.u)) { const q = TG.get(p.u); if (!q) err(`${pw} ${p.u} is not in data/telegram.json`); else if (Math.abs(Date.parse(q.at) - Date.parse(p.at)) > 120e3) err(`${pw}.at is not the post time ${q.at}`); }
  });
  (e.highlights || []).forEach((h, i) => { if (!str(h.en) || !str(h.th)) err(`${w}.highlights[${i}] needs en and th`); });
  editionDepth(e, w);
}
/* v117: Grok's editions had 6-7 narratives, 5-9 concerns, ~650-character stories and 80-95 links. A new edition must come close. */
function editionDepth(e, w) {
  const need = (k, n) => { const a = e[k] || []; if (a.length < n) err(`${w}.${k} has ${a.length}, needs at least ${n} (NARRATIVE.md "Depth")`); };
  need('narratives', 5); need('macro', 2); need('concerns', 5); need('catalysts', 5);
  const len = (k, min, avg) => { const L = (e[k] || []).map((x) => String((x.body || {}).en || '').length);
    L.forEach((n, i) => { if (n < min) err(`${w}.${k}[${i}] body is ${n} chars, needs at least ${min}: give the figures, who said it and why it matters`); });
    const a = L.length ? Math.round(L.reduce((p, q) => p + q, 0) / L.length) : 0; if (L.length && a < avg) err(`${w}.${k} bodies average ${a} chars, need ${avg} or more (Grok's averaged ${avg + 80}+)`); };
  len('narratives', 300, 550); len('macro', 250, 420); len('concerns', 200, 420);
  ['narratives', 'macro', 'concerns'].forEach((k) => (e[k] || []).forEach((x, i) => { const en = String((x.body || {}).en || '').length, th = String((x.body || {}).th || '').length; if (en && th < en * 0.4) err(`${w}.${k}[${i}].body.th is much shorter than the English (${th} vs ${en}): write the same facts in Thai`); }));
  ((e.top || {}).en || []).forEach((l, i) => { if (String(l).length < 200) err(`${w}.top.en[${i}] is ${String(l).length} chars, needs at least 200`); });
  const links = new Set(JSON.stringify(e).match(/https:\/\/[^"\s]+/g) || []);
  if (links.size < 60) err(`${w} cites ${links.size} different links, needs at least 60 (Grok's editions had 80-95)`);
  const flowText = [...(e.narratives || []), ...(e.concerns || []), ...(e.macro || [])].some((x) => ONCHAIN.test(`${(x.title || {}).en} ${(x.body || {}).en}`));
  if (!flowText) err(`${w}: no on-chain or positioning story. Add the "On-chain & positioning" narrative from ai_context.onchain (top traders, liquidation clusters, exchange and ETF flows)`);
  const s = e.sentiment;
  if (!s || !Number.isFinite(s.score) || !enTh(s.note) || !enTh(s.basis)) err(`${w}.sentiment needs score, prev, basis and note (en/th): copy score/prev/basis from ai_context.sentiment`);
  if ((e.posts || []).length < 3) warn(`${w}.posts has ${(e.posts || []).length}: add 3-10 notable T1/T2 Telegram posts from the window when there are any`);
}
function checkNarrative() {
  const d = read('narrative.json'), b = atBase('narrative.json');
  if (d.schema !== 1 || !Array.isArray(d.editions) || !d.editions.length) { err('narrative.json needs schema 1 and editions'); return; }
  if (d.editions.length > 14) err(`narrative.json keeps 14 editions, has ${d.editions.length}`);
  const ids = d.editions.map((e) => e.id);
  if (new Set(ids).size !== ids.length) err('narrative edition ids repeat');
  const t = d.editions.map((e) => Date.parse(e.generated_at));
  if (t.some((x, i) => i && x > t[i - 1])) err('narrative editions must be newest first');
  const old = new Map((b ? b.editions : []).map((e) => [e.id, JSON.stringify(e)]));
  const fresh = d.editions.filter((e) => !old.has(e.id));
  d.editions.forEach((e) => { if (old.has(e.id) && old.get(e.id) !== JSON.stringify(e)) err(`narrative edition ${e.id} was changed after it was published (publish a new edition instead)`); });
  if (fresh.length > 2) err(`${fresh.length} new editions at once (at most 2)`);
  if (fresh.length && d.editions[0].id !== fresh[0].id) err('a new edition must be first');
  if (fresh.length && !iso(d.updated)) err('narrative.updated must be ISO');
  const known = new Set((b ? b.editions : []).flatMap((e) => JSON.stringify(e).match(/https:\/\/[^"]+/g) || []));
  const before = newUrls.size;
  fresh.forEach((e) => checkEdition(e, `narrative[${e.id}]`));
  for (const [u, w] of [...newUrls].slice(before)) if (known.has(u)) newUrls.delete(u);
  // story ids: a continuing story keeps its id (NARRATIVE.md "Tracking")
  if (fresh.length && b && b.editions[0]) {
    const prevIds = new Map(), cur = fresh[0];
    for (const sec of ['narratives', 'macro', 'concerns']) for (const x of b.editions[0][sec] || []) if (x.story) prevIds.set(x.title.en, x.story);
    for (const sec of ['narratives', 'macro', 'concerns']) for (const x of cur[sec] || []) if (x.title && prevIds.has(x.title.en) && x.story && x.story !== prevIds.get(x.title.en)) warn(`"${x.title.en}" kept its title but changed story id ${prevIds.get(x.title.en)} -> ${x.story}`);
  }
}

/* ---------- calendar.json ---------- */
function checkCalendar() {
  const c = read('calendar.json'), b = atBase('calendar.json');
  const old = new Set(b ? b.events.map((e) => e.url) : []), oldEv = new Set(b ? b.events.map((e) => JSON.stringify(e)) : []);
  const TYPES = ['unlock', 'macro', 'listing', 'upgrade', 'exchange', 'airdrop', 'other'];
  if (!Array.isArray(c.events)) { err('calendar.events must be a list'); return; }
  c.events.forEach((e, i) => {
    const w = `calendar.events[${i}] ${e.title || ''}`.trim();
    if (!day(e.date) || !TYPES.includes(e.type) || !['high', 'medium', 'low'].includes(e.impact)) err(`${w}: needs date YYYY-MM-DD, type ${TYPES.join('|')}, impact high|medium|low`);
    if (e.time != null && !/^\d\d:\d\d$/.test(e.time)) err(`${w}: time must be HH:MM JST`);
    if (!str(e.title) || !str(e.th_title)) err(`${w}: title and th_title are required`);
    if (!Array.isArray(e.tokens)) err(`${w}: tokens must be a list ([] for macro)`);
    if (!https(e.url)) err(`${w}: needs an https url to the primary source`);
    else if (!old.has(e.url)) newUrls.set(e.url, w);
    if (day(e.date) && Date.parse(e.date) < NOW - 31 * 24 * H) warn(`${w}: older than 30 days, drop it`);
    if (!oldEv.has(JSON.stringify(e))) calEvent(e, w); // v117: new or edited events only
  });
}

/* v117: unlock times in JST with the UTC source time beside them, a link to the token's own page, size vs volume, impact by one rule */
const GENERIC = /^https:\/\/(www\.)?(defillama\.com\/(unlocks|calendar|unlocks\/calendar)|tokenomist\.ai|cryptorank\.io\/token-unlock|token\.unlocks\.app)\/?([?#].*)?$/;
const impactOf = (e) => { const v = +e.value_usd || 0, p = +e.supply_pct || 0, x = +e.vs_vol || 0;
  return v >= 40e6 || (p >= 5 && v >= 10e6) ? 'high' : v >= 5e6 || (p >= 2 && v >= 1e6) || x >= 1 ? 'medium' : 'low'; };
function calEvent(e, w) {
  if (https(e.url) && GENERIC.test(e.url)) err(`${w}: ${e.url} is a general calendar page. Link the token's own page (e.g. https://defillama.com/unlocks/<token>) or the project's announcement`);
  const hm = (t) => new Date(t).toISOString().slice(11, 16);
  if (e.utc != null) {
    if (!iso(e.utc) || !/Z$/.test(e.utc)) err(`${w}: utc must be an ISO time in UTC like 2026-12-20T02:31Z`);
    else { const j = new Date(Date.parse(e.utc) + 9 * H).toISOString(); if (e.date !== j.slice(0, 10) || (e.time != null && e.time !== j.slice(11, 16))) err(`${w}: date/time ${e.date} ${e.time || ''} JST does not match utc ${e.utc} (JST = UTC+9: ${j.slice(0, 10)} ${j.slice(11, 16)})`); }
  }
  for (const [k, txt] of [['note', e.note], ['th_note', e.th_note]]) for (const m of String(txt || '').matchAll(/(\d\d):(\d\d)\s?(UTC|JST)/g)) {
    const t = `${m[1]}:${m[2]}`;
    if (m[3] === 'JST' && e.time != null && t !== e.time) err(`${w}: ${k} says ${t} JST but time is ${e.time}`);
    if (m[3] === 'UTC' && e.utc && t !== hm(e.utc)) err(`${w}: ${k} says ${t} UTC but utc is ${e.utc}`);
    if (m[3] === 'UTC' && !e.utc && e.time === t) err(`${w}: ${k} gives ${t} UTC and time is also ${t}: time is JST (UTC+9). Add utc and convert`);
  }
  if (e.type !== 'unlock') return;
  for (const k of ['value_usd', 'supply_pct', 'vs_vol']) if (!Number.isFinite(e[k])) err(`${w}: unlock needs ${k} (vs_vol = value ÷ 24 h volume)`);
  if (e.time != null && e.utc == null) err(`${w}: an unlock with a time needs utc (the source's UTC time) so the JST time can be checked`);
  if (Number.isFinite(e.value_usd) && Number.isFinite(e.supply_pct) && e.impact !== impactOf(e)) err(`${w}: impact should be ${impactOf(e)}, not ${e.impact} (high: ≥$40M, or ≥5% of float and ≥$10M; medium: ≥$5M, or ≥2% and ≥$1M, or ≥1x daily volume; else low)`);
}

/* ---------- weekly reports: existing files never change ---------- */
function checkReports() {
  let files = [];
  try { files = execFileSync('git', ['diff', '--name-only', BASE, '--', 'reports/'], { encoding: 'utf8' }).split('\n').filter(Boolean); } catch (e) { return; }
  for (const f of files) {
    if (f === 'reports/index.json') continue;
    if (atBase(f) !== null) err(`${f} already existed: weekly reports are never rewritten`);
    else if (!/^reports\/weekly-v1-\d{4}-\d\d-\d\d\.json$/.test(f)) err(`${f}: new reports must be named weekly-v1-YYYY-MM-DD.json`);
  }
}

/* ---------- new links: no X posts (the routines cannot open X) and no price-prediction pieces ---------- */
function checkNewLinks(fromNarrative) {
  for (const [u, w] of newUrls) {
    if (!ALLOW_X && xLink(u)) err(`${w}: ${u} is an X post, which the routines cannot open. Cite the same news from the project's site, a T1/T2 Telegram post or an article`);
    if (fromNarrative.has(u) && predictive(fromNarrative.get(u), u)) err(`${w} is a price-prediction/forecast piece (${u.slice(0, 70)}): cite news or a primary source instead`);
  }
}

/* ---------- the agent's own run: fresh base and only the routines' files ---------- */
const MAY_CHANGE = /^(judgment\.json|narrative\.json|calendar\.json|sources_tiers\.json|reports\/index\.json|reports\/weekly-v1-\d{4}-\d\d-\d\d\.json)$/;
function checkRun() {
  const m = /^origin\/(.+)$/.exec(BASE); if (!m) return; // the gate passes --base HEAD after copying only these files
  try {
    const here = execFileSync('git', ['rev-parse', BASE], { encoding: 'utf8' }).trim();
    const there = (execFileSync('git', ['ls-remote', 'origin', `refs/heads/${m[1]}`], { encoding: 'utf8', timeout: 30000 }).split(/\s/)[0] || '').trim();
    if (there && there !== here) err(`${BASE} is out of date (${here.slice(0, 8)}, GitHub has ${there.slice(0, 8)}): run git fetch origin ${m[1]} && git checkout -B ai/update ${BASE}, then redo the update on the fresh files`);
  } catch (e) { warn(`could not compare ${BASE} with GitHub (${String(e.message).slice(0, 60)}): run git fetch origin ${m[1]} first`); }
  try {
    const files = [...execFileSync('git', ['diff', '--name-only', BASE], { encoding: 'utf8' }).split('\n'),
      ...execFileSync('git', ['ls-files', '--others', '--exclude-standard'], { encoding: 'utf8' }).split('\n')].filter(Boolean); // committed, edited and new files
    const other = files.filter((f) => !MAY_CHANGE.test(f));
    if (other.length) err(`files outside the routines' list changed: ${other.slice(0, 6).join(', ')}${other.length > 6 ? ' …' : ''}. Restore them with git checkout ${BASE} -- <file>`);
  } catch (e) { warn('could not list changed files: ' + String(e.message).slice(0, 60)); }
}

/* published time of an article page: meta tags, then JSON-LD */
function publishedAt(html) {
  const pats = [/<meta[^>]+(?:property|name|itemprop)=["'](?:article:published_time|og:article:published_time|datePublished|parsely-pub-date|pubdate|publish-date)["'][^>]*content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name|itemprop)=["'](?:article:published_time|datePublished|parsely-pub-date)["']/i,
    /"datePublished"\s*:\s*"([^"]+)"/i];
  for (const p of pats) { const m = p.exec(html); if (m && Number.isFinite(Date.parse(m[1]))) return Date.parse(m[1]); }
  return null;
}

/* ---------- links ---------- */
async function checkLinks() {
  const list = [...newUrls].filter(([u]) => !tgLink(u)); // Telegram links were checked against data/telegram.json
  let i = 0;
  const one = async ([u, w]) => {
    const ac = new AbortController(), to = setTimeout(() => ac.abort(), 20000);
    try {
      let r = await fetch(u, { method: 'GET', redirect: 'follow', signal: ac.signal, headers: { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', accept: 'text/html,*/*' } });
      if (r.status === 404 || r.status === 410) err(`${w}: link is dead (${r.status}) ${u}`);
      else if (r.status >= 400) warn(`${w}: link answered ${r.status} (site may block bots: the claim it backs needs a second source that opens) ${u}`);
      else if (/^judgment\.tokens\./.test(w) && /html/i.test(r.headers.get('content-type') || '')) {
        const t = publishedAt((await r.text()).slice(0, 600000));
        if (t) {
          const age = (NOW - t) / H, d = new Date(t).toISOString().slice(0, 10);
          if (age > 7 * 24) err(`${w}: article is from ${d} (${Math.round(age / 24)} days old). A coin's news covers the last 24-48 h; older background belongs in "what" or bull/bear, not in news ${u}`);
          else if (age > 72) warn(`${w}: article is from ${d} (${Math.round(age)} h old); the news list covers the last 24-48 h ${u}`);
        }
      }
      try { await r.body?.cancel(); } catch (e) { /* ignore */ }
    } catch (e) {
      const c = e.cause && (e.cause.code || e.cause.message);
      if (/ENOTFOUND|EAI_AGAIN|ERR_INVALID_URL|CERT/.test(String(c))) err(`${w}: link host does not resolve or has a bad certificate (${c}) ${u}`);
      else warn(`${w}: link did not answer (${c || e.name}) ${u}`);
    } finally { clearTimeout(to); }
  };
  await Promise.all(Array.from({ length: 8 }, async () => { while (i < list.length) await one(list[i++]); }));
  return list.length;
}

checkJudgment(); checkNarrative(); checkCalendar(); checkReports(); checkNewLinks(NAR_NAMES); checkRun();
const n = LINKS ? await checkLinks() : 0;
for (const m of WARN) console.log('WARN', m);
for (const m of ERR) console.log('FAIL', m);
console.log(`${ERR.length ? 'FAIL' : 'OK'} check_ai: ${ERR.length} error(s), ${WARN.length} warning(s)${LINKS ? `, ${n} new link(s) opened` : `, ${newUrls.size} new link(s) not opened (use --links)`}`);
process.exit(ERR.length ? 1 : 0);
