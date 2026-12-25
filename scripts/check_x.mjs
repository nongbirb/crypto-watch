#!/usr/bin/env node
/* v118: checks x_now.json, the "On X right now" round a Grok agent writes three times a day (docs/grok-x-now.md), before it goes live.
   Run by the agent before it pushes, and by .github/workflows/x-gate.yml before the round is added to data/x-archive.json.

   node scripts/check_x.mjs [file] [--now <ISO>] [--links]
     file     default x_now.json
     --now    pretend it is this time (tests)
     --links  open each "confirmed by news" link: a 404/410 or a dead host fails, 401/403/429/5xx only warn (sites that block bots)

   It checks shape, limits, X post links and wording. It cannot check that a summary matches the posts: that is why every narrative
   links its posts. Errors exit 1; warnings are printed and do not fail. */
import fs from 'node:fs';

const argv = process.argv.slice(2), arg = (n, d) => { const i = argv.indexOf(n); return i < 0 ? d : argv[i + 1]; };
const FILE = argv.find((a, i) => !a.startsWith('--') && argv[i - 1] !== '--now') || 'x_now.json';
const NOW = arg('--now') ? Date.parse(arg('--now')) : Date.now(), LINKS = argv.includes('--links'), H = 36e5;
const ERR = [], WARN = [], err = (m) => ERR.push(m), warn = (m) => WARN.push(m);
const str = (v, max) => typeof v === 'string' && v.trim().length > 0 && (!max || v.length <= max);
const iso = (s) => typeof s === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(s) && Number.isFinite(Date.parse(s));
const SLOTS = [8, 16, 23];
const BANNED = [/\bwill (rise|fall|pump|dump|rally|crash|bounce|break out|moon)\b/i, /\blikely to (rise|fall|bounce|rally|break)/i, /\bgood (entry|buy)\b/i,
  /\bbuy the dip\b/i, /\b(you should|time to) (buy|sell)\b/i, /\bnot financial advice\b/i, /\bguaranteed?\b/i, /\b100x\b/i];
const wording = (s, where) => { for (const r of BANNED) if (r.test(s || '')) err(`${where}: wording not allowed (${r.source.replace(/\\b/g, '')}): "${String(s).slice(0, 80)}"`); };
const thai = (s, where) => { if (!/[\u0E00-\u0E7F]/.test(s || '')) err(`${where}: Thai text has no Thai letters`); else if (/[;—]/.test(s)) warn(`${where}: Thai text has ";" or "—" (docs/thai_style.md)`); };
const enTh = (o, where, max) => {
  if (!o || !str(o.en, max) || !str(o.th, max)) { err(`${where} needs en and th${max ? ` (each up to ${max} characters)` : ''}`); return; }
  wording(o.en, where + '.en'); thai(o.th, where + '.th');
};
const bannedHost = (u) => /^https:\/\/(news\.google\.com|www\.google\.com\/url|t\.co|bit\.ly)\//.test(u || '');
const xHost = (u) => /^https:\/\/(www\.|mobile\.)?(x|twitter)\.com\//.test(u || '');
let BLOCK = new Set();
try { BLOCK = new Set(JSON.parse(fs.readFileSync('sources_tiers.json', 'utf8')).blocklist.map((h) => String(h).replace(/^@/, '').toLowerCase())); } catch (e) { warn('sources_tiers.json not readable: blocklist not checked'); }

let d;
try { d = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) { console.log(`FAIL ${FILE}: ${e.message}`); process.exit(1); }

if (d.schema !== 1) err('schema must be 1');
if (!SLOTS.includes(d.slot)) err(`slot must be one of ${SLOTS.join(', ')} (the JST hour of the round)`);
if (typeof d.date !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(d.date)) err('date must be YYYY-MM-DD (JST date of the slot)');
const wantId = `${d.date}-${String(d.slot).padStart(2, '0')}`;
if (d.id !== wantId) err(`id must be "${wantId}" (date-slot)`);
const slotAt = Date.parse(`${d.date}T${String(d.slot).padStart(2, '0')}:00:00+09:00`);
if (!iso(d.generated_at)) err('generated_at must be an ISO time with offset, e.g. 2026-12-25T08:05:00+09:00');
else {
  const g = Date.parse(d.generated_at);
  if (Math.abs(NOW - g) > 3 * H) err(`generated_at ${d.generated_at} is not the time of this run (more than 3 h from now)`);
  if (Number.isFinite(slotAt) && (g < slotAt - H || g > slotAt + 6 * H)) err(`generated_at ${d.generated_at} does not belong to the ${wantId} slot (allowed: 1 h before to 6 h after)`);
}
if (!d.window || !iso(d.window.from) || !iso(d.window.to) || Date.parse(d.window.from) >= Date.parse(d.window.to)) err('window needs from < to (ISO times)');
else if (Date.parse(d.window.to) - Date.parse(d.window.from) > 30 * H) err('window is longer than 30 hours');

const ns = d.narratives;
if (!Array.isArray(ns)) err('narratives must be a list (empty when nothing was big enough)');
else {
  if (ns.length > 10) err(`at most 10 narratives, found ${ns.length}`);
  const ids = new Set(), urls = new Set();
  ns.forEach((n, i) => {
    const w = `narratives[${i}]${n && n.id ? ` (${n.id})` : ''}`;
    if (!n || typeof n !== 'object') { err(`${w} is not an object`); return; }
    if (typeof n.id !== 'string' || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(n.id) || n.id.length > 60) err(`${w}.id must be a short kebab-case slug`);
    else if (ids.has(n.id)) err(`${w}.id is used twice`); else ids.add(n.id);
    enTh(n.title, `${w}.title`, 110);
    enTh(n.summary, `${w}.summary`, 360);
    if (!['new', 'rising', 'steady', 'fading'].includes(n.trend)) err(`${w}.trend must be new|rising|steady|fading`);
    if (!Number.isInteger(n.posts_n) || n.posts_n < 0) err(`${w}.posts_n must be a whole number (approximate posts in the window)`);
    if (n.posts_prev != null && (!Number.isInteger(n.posts_prev) || n.posts_prev < 0)) err(`${w}.posts_prev must be a whole number or null`);
    if (n.trend === 'new' && n.posts_prev != null && n.posts_prev > 0 && n.posts_n < n.posts_prev) warn(`${w}: trend "new" but fewer posts than the previous round`);
    if (n.trend === 'rising' && Number.isInteger(n.posts_prev) && n.posts_n < n.posts_prev) warn(`${w}: trend "rising" but posts_n < posts_prev`);
    if (n.trend === 'fading' && Number.isInteger(n.posts_prev) && n.posts_n > n.posts_prev) warn(`${w}: trend "fading" but posts_n > posts_prev`);
    if (!Array.isArray(n.coins) || n.coins.length > 6 || !n.coins.every((c) => typeof c === 'string' && /^[A-Z0-9]{2,12}$/.test(c))) err(`${w}.coins must be up to 6 tickers in capitals, e.g. ["BTC"] (empty list if none)`);
    if (typeof n.confirmed !== 'boolean') err(`${w}.confirmed must be true or false`);
    if (n.confirmed) {
      const s = n.confirm_src;
      if (!s || !str(s.n, 60) || typeof s.u !== 'string' || !/^https:\/\/[^\s/]+\.[^\s]+$/.test(s.u)) err(`${w}.confirm_src needs {n, u} with an https link to the news page`);
      else if (xHost(s.u)) err(`${w}.confirm_src must be a news page, not an X post`);
      else if (bannedHost(s.u)) err(`${w}.confirm_src is a redirect link; link the publisher's page`);
    } else if (n.confirm_src) warn(`${w}: confirm_src given but confirmed is false`);
    const ps = n.posts;
    if (!Array.isArray(ps) || ps.length < 2 || ps.length > 3) err(`${w}.posts needs 2-3 X posts`);
    else ps.forEach((p, j) => {
      const pw = `${w}.posts[${j}]`;
      if (!p || typeof p.h !== 'string' || !/^[A-Za-z0-9_]{1,15}$/.test(p.h)) { err(`${pw}.h must be the X handle without @`); return; }
      const m = /^https:\/\/(?:www\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/status\/(\d{5,25})$/.exec(p.u || '');
      if (!m) err(`${pw}.u must be https://x.com/<handle>/status/<id>`);
      else {
        if (m[1].toLowerCase() !== p.h.toLowerCase()) err(`${pw}: handle "${p.h}" does not match the link (${m[1]})`);
        if (urls.has(p.u)) err(`${pw}: the same post is used twice in this round`); urls.add(p.u);
      }
      if (BLOCK.has(p.h.toLowerCase())) err(`${pw}: @${p.h} is on the blocklist in sources_tiers.json`);
      if (!iso(p.at)) err(`${pw}.at must be the post time (ISO)`);
      else if (iso(d.generated_at) && (Date.parse(p.at) > Date.parse(d.generated_at) + 10 * 6e4 || Date.parse(p.at) < Date.parse(d.generated_at) - 48 * H)) err(`${pw}.at ${p.at} is not within 48 h before the round`);
      if (p.t != null) { if (typeof p.t === 'string' ? !str(p.t, 280) : !(str(p.t.en, 280) && str(p.t.th, 280))) err(`${pw}.t must be a short paraphrase (string or {en, th}, up to 280 characters)`); else wording(typeof p.t === 'string' ? p.t : p.t.en, `${pw}.t`); }
      if (p.likes != null && (!Number.isInteger(p.likes) || p.likes < 0)) err(`${pw}.likes must be a whole number`);
    });
    if (n.detail != null) {
      if (i >= 5) err(`${w}: only the top 5 narratives get "detail" (ranks 6-10 are the short summary), to save usage`);
      const t = n.detail;
      if (!t.says || !Array.isArray(t.says.en) || !Array.isArray(t.says.th) || t.says.en.length < 2 || t.says.en.length > 4 || t.says.th.length !== t.says.en.length || ![...t.says.en, ...t.says.th].every((x) => str(x, 240))) err(`${w}.detail.says needs 2-4 lines in en and the same number in th`);
      else { t.says.en.forEach((x, k) => wording(x, `${w}.detail.says.en[${k}]`)); t.says.th.forEach((x, k) => thai(x, `${w}.detail.says.th[${k}]`)); }
      if (t.other != null) enTh(t.other, `${w}.detail.other`, 300);
    } else if (i < 5) warn(`${w}: top-5 narrative without "detail" (Read more will not show)`);
  });
}

if (LINKS && Array.isArray(ns)) {
  for (const n of ns) {
    const u = n && n.confirmed && n.confirm_src && n.confirm_src.u; if (!u || xHost(u)) continue;
    try {
      const r = await fetch(u, { redirect: 'follow', signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; crypto-watch link check)' } });
      if (r.status === 404 || r.status === 410) err(`${n.id}: confirm_src is gone (${r.status}) ${u}`);
      else if (!r.ok) warn(`${n.id}: confirm_src answered ${r.status} ${u}`);
    } catch (e) { const c = (e.cause && e.cause.code) || e.name; if (/ENOTFOUND|EAI_AGAIN/.test(c)) err(`${n.id}: confirm_src host does not resolve ${u}`); else warn(`${n.id}: confirm_src not reachable (${c}) ${u}`); }
  }
}

for (const w of WARN) console.log('warn ' + w);
for (const e of ERR) console.log('FAIL ' + e);
if (ERR.length) { console.log(`check_x: ${ERR.length} error(s)`); process.exit(1); }
console.log(`OK check_x (${(ns || []).length} narratives, round ${d.id})`);
