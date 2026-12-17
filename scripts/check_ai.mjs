#!/usr/bin/env node
/* v114: checks the files the AI routines write (judgment.json, narrative.json, calendar.json, weekly reports) before they go live.
   Run by the agent before it pushes, and by .github/workflows/ai-gate.yml before it copies the files onto main (docs/antigravity.md).

   node scripts/check_ai.mjs [--base <git ref>] [--links]
     --base   compare with this commit (default HEAD): what is new, and that older editions and locked files did not change
     --now    pretend it is this ISO time (to re-check an old commit)
     --links  open every new link (news, sources, calendar). A 404/410 or a dead host fails; 401/403/429/5xx only warn (many sites block bots)

   Errors exit 1. Warnings are printed and do not fail. The rules mirror NARRATIVE.md and update_judgment.md. */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';

const arg = (n, d) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; };
const BASE = arg('--base', 'HEAD'), LINKS = process.argv.includes('--links');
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

/* Telegram posts the routines may cite (data/telegram.json, built every 30 min by telegram.yml) */
const TG = new Map();
try { for (const p of read('data/telegram.json').posts) TG.set(p.u, p); } catch (e) { warn('data/telegram.json not readable: Telegram links cannot be checked'); }
const banned = (u) => /^https:\/\/(news\.google\.com|www\.google\.com\/url|t\.co|bit\.ly)\//.test(u || ''); // cite the publisher's page, not a redirect
const tgLink = (u) => /^https:\/\/t\.me\/[A-Za-z0-9_]+\/\d+$/.test(u || '');

/* Wording rules (update_judgment.md "Wording and data rules"): no predictions, advice or pending wording */
const BANNED = [/\bwill (rise|fall|pump|dump|rally|crash|bounce|break out)\b/i, /\blikely to (rise|fall|bounce|rally|break)/i, /\bgood (entry|buy)\b/i, /\bwait for (a|the) (dip|pullback|breakout)\b/i,
  /\bavoid (this|it|the token)\b/i, /\bstay away\b/i, /\bawaiting (a )?(breakout|confirmation)\b/i, /\bwaiting for confirmation\b/i, /\bbuy the dip\b/i];
const wording = (s, where) => { for (const r of BANNED) if (r.test(s)) err(`${where}: wording not allowed (${r.source.replace(/\\b/g, '')}): "${s.slice(0, 90)}"`); };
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
    for (const k of ['sentiment_note', 'take', 'verdict_note']) if (str(t[k])) wording(t[k], `${w}.${k}`);
    [...(t.bull || []), ...(t.bear || []), ...(t.watch || [])].forEach((l) => str(l) && wording(l, `${w} bull/bear/watch`));
    const news = t.news || [];
    if (news.length < 3 || news.length > 5) err(`${w}.news needs 3-5 items, has ${news.length}`);
    const seen = new Set();
    news.forEach((n, i) => {
      const nw = `${w}.news[${i}]`;
      if (!str(n.title) || !str(n.source) || !https(n.url)) err(`${nw} needs title, source and an https url`);
      if (!n.th || !str(n.th.title)) err(`${nw}.th.title missing`);
      if (seen.has(n.url)) err(`${nw} repeats a link`); seen.add(n.url);
      if (banned(n.url)) err(`${nw} links a redirect (${n.url.slice(0, 40)}…): open it and cite the publisher's page`);
      if (tgLink(n.url) && !TG.has(n.url)) err(`${nw} cites ${n.url}, which is not in data/telegram.json (made-up or older than 48 h)`);
      if (https(n.url) && !oldUrls.has(n.url)) newUrls.set(n.url, nw);
    });
    if (t.x != null && typeof t.x !== 'object') err(`${w}.x must be an object or absent`);
  }
  for (const s of Object.keys(j.tokens || {})) if (!syms.includes(s)) warn(`judgment.tokens.${s} is not in tokens.json`);
  (j.glossary || []).forEach((g, i) => { if (!str(g.term) || !str(g.def) || !g.th || !str(g.th.term) || !str(g.th.def)) err(`judgment.glossary[${i}] needs term, def and th`); });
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
    newUrls.set(s.u, newUrls.get(s.u) || w);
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
  const old = new Set(b ? b.events.map((e) => e.url) : []);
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
  });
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

/* ---------- links ---------- */
async function checkLinks() {
  const list = [...newUrls].filter(([u]) => !tgLink(u)); // Telegram links were checked against data/telegram.json
  let i = 0;
  const one = async ([u, w]) => {
    const ac = new AbortController(), to = setTimeout(() => ac.abort(), 20000);
    try {
      let r = await fetch(u, { method: 'GET', redirect: 'follow', signal: ac.signal, headers: { 'user-agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36', accept: 'text/html,*/*' } });
      if (r.status === 404 || r.status === 410) err(`${w}: link is dead (${r.status}) ${u}`);
      else if (r.status >= 400) warn(`${w}: link answered ${r.status} (site may block bots) ${u}`);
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

checkJudgment(); checkNarrative(); checkCalendar(); checkReports();
const n = LINKS ? await checkLinks() : 0;
for (const m of WARN) console.log('WARN', m);
for (const m of ERR) console.log('FAIL', m);
console.log(`${ERR.length ? 'FAIL' : 'OK'} check_ai: ${ERR.length} error(s), ${WARN.length} warning(s)${LINKS ? `, ${n} new link(s) opened` : `, ${newUrls.size} new link(s) not opened (use --links)`}`);
process.exit(ERR.length ? 1 : 0);
