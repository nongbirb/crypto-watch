/* News (formerly X Narrative): twice-daily market narrative editions from narrative.json (see NARRATIVE.md).
   v44 layout: hero + main/rail on desktop; collapsed story cards; sticky edition+jump on mobile. */
Object.assign(I18N.en, {
  narrative: 'News', nTop: 'What matters today', nRising: 'Rising', nFading: 'Fading', nNarr: 'Narratives',
  nMacro: 'US & macro', nMent: 'Most mentioned', nSent: 'Sentiment', nCat: 'Upcoming', nWin: 'Winners', nLose: 'Losers',
  nConc: 'Concerns', nPosts: 'Notable posts', nEd: 'Edition', nDiff: 'Changed since last edition', nNew: 'New', nGone: 'Dropped',
  nFirst: 'First edition, so there is nothing to compare yet.', nSame: 'No narrative changes.',
  nTiers: 'T1 official · T2 research / data · T3 community (only when corroborated)', nUnconf: 'unconfirmed', nPrev: 'prev',
  nWindow: 'Window', nLoadErr: 'Could not load narrative.json', nRead: 'Read more', nHide: 'Show less',
  nShowAll: 'Show all', nShowLess: 'Show less',
  nJumpAll: 'All', nJumpRising: 'Rising', nJumpFading: 'Fading', nJumpMacro: 'Macro', nJumpConc: 'Concerns', nJumpCat: 'Upcoming', nJumpPosts: 'Posts',
  nHacks: 'Hacks & security', nJumpHacks: 'Hacks', nHk30: 'Last 30 days', nHkN: 'incidents', nHkLost: 'lost', nHkBack: 'returned',
  nHkNone: 'No hack in this edition. Latest on DefiLlama:', nHkOurs: 'touches a coin you follow', nHkSrc: 'Source: DefiLlama hack list'
});
Object.assign(I18N.th, {
  narrative: 'ข่าว', nTop: 'เรื่องเด่นวันนี้', nRising: 'กำลังมา', nFading: 'กำลังซา', nNarr: 'กระแสตลาด',
  nMacro: 'สหรัฐฯ & มหภาค', nMent: 'ถูกพูดถึงมากสุด', nSent: 'อารมณ์ตลาด', nCat: 'ปฏิทิน', nWin: 'ผู้ชนะ', nLose: 'ผู้แพ้',
  nConc: 'ข้อกังวล', nPosts: 'โพสต์น่าสนใจ', nEd: 'ฉบับ', nDiff: 'เปลี่ยนจากฉบับก่อน', nNew: 'ใหม่', nGone: 'หายไป',
  nFirst: 'นี่คือฉบับแรก ยังไม่มีฉบับก่อนให้เทียบ', nSame: 'กระแสไม่เปลี่ยน',
  nTiers: 'T1 ทางการ · T2 นักวิจัย/ข้อมูล · T3 ชุมชน (แสดงเมื่อมีแหล่งยืนยัน)', nUnconf: 'ยังไม่ยืนยัน', nPrev: 'ก่อน',
  nWindow: 'ช่วงเวลา', nLoadErr: 'โหลด narrative.json ไม่สำเร็จ', nRead: 'อ่านต่อ', nHide: 'ย่อ',
  nShowAll: 'แสดงทั้งหมด', nShowLess: 'ย่อ',
  nJumpAll: 'ทั้งหมด', nJumpRising: 'กำลังมา', nJumpFading: 'กำลังซา', nJumpMacro: 'มหภาค', nJumpConc: 'ข้อกังวล', nJumpCat: 'ปฏิทิน', nJumpPosts: 'โพสต์',
  nHacks: 'แฮ็กและความปลอดภัย', nJumpHacks: 'แฮ็ก', nHk30: '30 วันล่าสุด', nHkN: 'ครั้ง', nHkLost: 'เสียหาย', nHkBack: 'ได้คืน',
  nHkNone: 'ฉบับนี้ไม่มีข่าวแฮ็ก รายการล่าสุดจาก DefiLlama:', nHkOurs: 'เกี่ยวกับเหรียญที่ติดตาม', nHkSrc: 'ที่มา: รายการแฮ็กของ DefiLlama'
});
ICONS.narrative = '<path d="M4 5h16v11H9l-5 4V5z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M8 9h8M8 12.5h5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>';
// v59: X Narrative is a main tab in place of Screener; Screener moves to the top of More (#/screener keeps working, it stays in ROUTES).
// Done here, so if this file fails to load the menus keep Screener and never show a dead Narrative tab.
if (!ROUTES.includes('narrative')) ROUTES.splice(2, 0, 'narrative');
if (!NAV.includes('narrative')) { const i = NAV.indexOf('screener'); if (i >= 0) NAV.splice(i, 1, 'narrative'); else NAV.push('narrative'); }
if (!MORE.includes('screener') && !NAV.includes('screener')) MORE.unshift('screener');

const NX = { d: null, sel: 0, err: false, filter: 'all', loaded: 0, loading: false };
/* v117: hacks. data/hacks.json (scripts/build_hacks.py, DefiLlama, every 3 h) gives the 30-day line and, when an edition has no hack
   story, the latest incidents. Hack stories themselves are written by the news routine (NARRATIVE.md "hacks"). */
const NXH = { d: null, at: 0, busy: false };
async function nHacksLoad() {
  if (NXH.busy || (NXH.at && Date.now() - NXH.at < 10 * 6e4)) return; NXH.busy = true;
  try { const d = await getJSON('data/hacks.json?t=' + Math.floor(Date.now() / 6e5)); if (d && d.summary && Array.isArray(d.incidents)) { NXH.d = d; if (S.route === 'narrative') pNarrative(true); } }
  catch (e) { /* the section still shows the edition's own hack stories */ }
  finally { NXH.at = Date.now(); NXH.busy = false; }
}
const nHkUsd = (v) => !Number.isFinite(v) ? '–' : v >= 1e9 ? '$' + (v / 1e9).toFixed(2) + 'B' : v >= 1e6 ? '$' + (v / 1e6).toFixed(v >= 1e8 ? 0 : v >= 1e7 ? 1 : 2) + 'M' : v >= 1e3 ? '$' + Math.round(v / 1e3) + 'K' : '$' + Math.round(v);
const nDay = (d) => { const t = Date.parse(d + 'T00:00:00Z'); return Number.isFinite(t) ? new Date(t).toLocaleDateString(LANG === 'th' ? 'th-TH' : 'en-US', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : d; };
function nHackStat() {
  const s = NXH.d && NXH.d.summary; if (!s) return '';
  const wk = Array.isArray(s.weeks) ? s.weeks : [], mx = Math.max(1, ...wk.map((w) => w.usd || 0));
  const bars = wk.length ? `<small class="nhk-wk">${esc(XL('weekly', 'รายสัปดาห์'))}</small><span class="nhk-bars" aria-hidden="true">${wk.map((w) => `<i style="height:${Math.max(8, Math.round((w.usd || 0) / mx * 100))}%" title="${esc(nDay(w.to))}: ${esc(nHkUsd(w.usd))}"></i>`).join('')}</span>` : '';
  return `<div class="nhk-stat"><span class="mut">${esc(T('nHk30'))}</span><b class="num">${s.n}</b><span>${esc(T('nHkN'))}</span><span class="nhk-dot">·</span><span>${esc(T('nHkLost'))}</span><b class="num dn">${esc(nHkUsd(s.usd))}</b>${s.returned_usd > 0 ? `<span class="nhk-dot">·</span><span>${esc(T('nHkBack'))}</span><b class="num up">${esc(nHkUsd(s.returned_usd))}</b>` : ''}${bars}</div>`;
}
function nHackRows(n) {
  const a = (NXH.d && NXH.d.incidents) || [];
  return a.slice(0, n).map((i) => { const ours = i.ours || [];
    return `<a class="nhk-row" href="${esc((NXH.d.source && NXH.d.source.u) || 'https://defillama.com/hacks')}" target="_blank" rel="noopener">
      <span class="nhk-n"><b>${esc(i.name)}</b><small class="mut">${esc([(i.chains || []).slice(0, 2).join(', '), LANG === 'th' ? i.how_th : i.technique].filter(Boolean).join(' · '))}</small>${ours.length ? `<small class="nhk-ours">⚠ ${esc(ours.join(', '))} · ${esc(T('nHkOurs'))}</small>` : ''}</span>
      <span class="nhk-r">${Number.isFinite(i.usd) ? `<b class="num dn">${esc(nHkUsd(i.usd))}</b>` : `<b class="mut">${esc(XL('amount n/a', 'ไม่ระบุยอด'))}</b>`}<small class="mut">${esc(nDay(i.date))}</small></span></a>`; }).join('');
}
function nHackBlock(e) {
  const hs = Array.isArray(e.hacks) ? e.hacks : [];
  const items = hs.map((x, i) => nStory(x, 'item', e, 'hacks', i)).join('');
  const rows = !hs.length && NXH.d ? `<p class="mut sm nhk-none">${esc(T('nHkNone'))}</p>${nHackRows(3)}` : '';
  return nHackStat() + items + rows + (NXH.d ? `<p class="mut nhk-src">${esc(T('nHkSrc'))}</p>` : '');
}
// Expected 08:00/20:00 JST editions; allow 45 minutes to publish, including the flexible start.
function nDue(now = Date.now()) {
  const wall = new Date(now + 9 * 36e5 - 45 * 6e4);
  const h = wall.getUTCHours();
  if (h < 8) { wall.setUTCDate(wall.getUTCDate() - 1); wall.setUTCHours(20, 0, 0, 0); }
  else wall.setUTCHours(h < 20 ? 8 : 20, 0, 0, 0);
  return wall.getTime() - 9 * 36e5;
}
function nIsOverdue(generated, now = Date.now()) { const t = Date.parse(generated); return !Number.isFinite(t) || t < nDue(now) - 15 * 6e4; }
function nFreshness(e) { return nIsOverdue(e.generated_at) ? `<div class="n-overdue" role="status">${esc(XL('Narrative update overdue. Expected edition: ', 'ฉบับใหม่ยังไม่มา รอบที่ควรอัปเดต: ') + jstFull(nDue()))}. ${esc(XL('Showing the last published edition, not current reporting.', 'กำลังแสดงฉบับล่าสุดที่เผยแพร่ ไม่ใช่ข่าวอัปเดต ณ ตอนนี้'))}</div>` : ''; }
const nL = (o) => (o && typeof o === 'object' ? (o[LANG] ?? o.en ?? '') : (o ?? ''));
const nCatDay = (c) => { if (c && c.at) { const d = new Date(c.at); if (Number.isFinite(d.getTime())) return String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); } return ((c && c.date) || '').slice(5); };
const nHasT1 = (a) => (a || []).some((s) => s.tier === 'T1');
const nTier = (t) => `<span class="tier ${esc(t)}" title="${esc(T('nTiers'))}">${esc(t)}</span>`;

function nSrc(a) {
  if (!a || !a.length) return '';
  const show = a.slice(0, 2), rest = a.slice(2);
  const chip = (s) => `<a href="${esc(s.u)}" target="_blank" rel="noopener">${nTier(s.tier)}${esc(s.n)}</a>`;
  let h = show.map(chip).join('');
  if (rest.length) {
    h += `<button type="button" class="nsrc-more" data-nsrc>+${rest.length}</button>`;
    h += rest.map((s) => `<a class="nsrc-x" href="${esc(s.u)}" target="_blank" rel="noopener">${nTier(s.tier)}${esc(s.n)}</a>`).join('');
  }
  return `<div class="nsrc">${h}</div>`;
}

function nGauge(v, p) {
  const a = (x) => Math.PI * (1 - x / 100), pt = (x, r) => [60 + r * Math.cos(a(x)), 60 - r * Math.sin(a(x))];
  const [x1, y1] = pt(v, 42), d = v - p;
  return `<svg viewBox="0 0 120 70" class="ngauge"><defs><linearGradient id="ngg"><stop offset="0" stop-color="var(--dn)"/><stop offset=".5" stop-color="var(--warn)"/><stop offset="1" stop-color="var(--up)"/></linearGradient></defs><path d="M10 60A50 50 0 0 1 110 60" fill="none" stroke="url(#ngg)" stroke-width="8" stroke-linecap="round" opacity=".85"/><line x1="60" y1="60" x2="${x1}" y2="${y1}" stroke="var(--tx)" stroke-width="2.5" stroke-linecap="round" class="needle"/><circle cx="60" cy="60" r="4" fill="var(--tx)"/></svg><div class="ngv"><b>${v}</b> <span class="${d >= 0 ? 'up' : 'dn'}">${d >= 0 ? '▲' : '▼'} ${Math.abs(d)}</span> <small class="mut">${esc(T('nPrev'))} ${p}</small></div>`;
}


const nMoodLbl = (c) => LANG === 'th'
  ? ({ 'Extreme Fear': 'กลัวสุด ๆ', Fear: 'กลัว', Neutral: 'กลาง ๆ', Greed: 'โลภ', 'Extreme Greed': 'โลภสุด ๆ' }[c] || c)
  : c;
const nMoodLine = (c) => {
  const en = {
    'Extreme Fear': 'Fear is extreme. This index alone does not establish a market bottom.',
    Fear: 'The index shows fear, not a buy or sell signal.',
    Neutral: 'Neither fear nor greed is in charge right now.',
    Greed: 'Risk appetite is elevated. This does not predict the next move.',
    'Extreme Greed': 'Euphoria is high — easy to overpay here.'
  };
  const th = {
    'Extreme Fear': 'ตลาดกลัวหนัก แต่ดัชนีนี้อย่างเดียวยังบอกไม่ได้ว่าถึงจุดต่ำสุดแล้ว',
    Fear: 'ดัชนีอยู่ฝั่งกลัว ไม่ใช่สัญญาณซื้อหรือขาย',
    Neutral: 'ยังไม่มีฝั่งกลัวหรือโลภคุมชัด',
    Greed: 'ตลาดกล้ารับความเสี่ยงมากขึ้น แต่ไม่ได้บอกว่าราคาจะไปทางไหน',
    'Extreme Greed': 'คึกคักมาก — ง่ายที่จะซื้อแพงเกิน'
  };
  return (LANG === 'th' ? th : en)[c] || '';
};
function nSpark(series) {
  if (!series || series.length < 2) return '';
  const vals = series.slice(0, 7).map((x) => +x.value).filter((n) => Number.isFinite(n));
  if (vals.length < 2) return '';
  const chron = vals.slice().reverse();
  const w = 120, h = 28, pad = 2;
  const min = Math.min(...chron), max = Math.max(...chron);
  const span = Math.max(1, max - min);
  const pts = chron.map((v, i) => {
    const x = pad + (i / (chron.length - 1)) * (w - pad * 2);
    const y = pad + (1 - (v - min) / span) * (h - pad * 2);
    return x.toFixed(1) + ',' + y.toFixed(1);
  }).join(' ');
  const last = chron[chron.length - 1], first = chron[0];
  const cls = last >= first ? 'up' : 'dn';
  return '<svg class="nspark" viewBox="0 0 ' + w + ' ' + h + '" width="120" height="28" aria-hidden="true"><polyline fill="none" stroke="currentColor" class="' + cls + '" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" points="' + pts + '"/></svg>';
}

function nSentBody(e) {
  const f = S.fng;
  if (f && f[0] && !NX.sel) {
    const v = +f[0].value, p = f[1] ? +f[1].value : v, c = f[0].value_classification;
    const lbl = nMoodLbl(c), line = nMoodLine(c), spark = nSpark(f);
    return nGauge(v, p)
      + `<div class="nmood"><b class="nmood-lbl">${esc(lbl)}</b>${line ? `<p class="nmood-line">${esc(line)}</p>` : ''}${spark}</div>`;
  }
  if (!f && !NX.fw) {
    NX.fw = setInterval(() => { if (S.fng) { clearInterval(NX.fw); if (S.route === 'narrative') pNarrative(true); } }, 500);
    setTimeout(() => clearInterval(NX.fw), 30000);
  }
  const s = e.sentiment; // v114: optional (it was the X mood); without it an old edition shows its note only, or a dash
  if (!s || !Number.isFinite(+s.score)) { const n0 = s && nL(s.note); return n0 ? `<div class="nmood"><p class="nmood-line">${esc(n0)}</p></div>` : '<p class="mut">—</p>'; }
  const note = nL(s.note);
  return nGauge(s.score, s.prev) + (note ? `<div class="nmood"><p class="nmood-line">${esc(note)}</p></div>` : '');
}

function nDiff(e, pe) {
  if (!pe) return `<p class="mut">${esc(T('nFirst'))}</p>`;
  const k = (x) => x.title.en, a = new Set(e.narratives.map(k)), b = new Set(pe.narratives.map(k));
  // v92: a story whose title changed a little (same thread) is neither new nor dropped
  const Th = nThr(), ei = Th.idx.get(e.id), pi = Th.idx.get(pe.id), th = (ix, i) => (ix == null ? null : Th.T.of(ix, 'n', i));
  const inEd = (t, ix) => !!t && t.hits.some((h) => h.e === ix);
  const nw = e.narratives.filter((x, i) => !b.has(k(x)) && !inEd(th(ei, i), pi)), gone = pe.narratives.filter((x, i) => !a.has(k(x)) && !inEd(th(pi, i), ei));
  const mv = e.narratives.filter((x) => b.has(k(x)) && Number.isFinite(x.momentum) && Number.isFinite(pe.narratives.find((y) => k(y) === k(x)).momentum)).map((x) => { const o = pe.narratives.find((y) => k(y) === k(x)); return [x, x.momentum - o.momentum]; }).filter((z) => Math.abs(z[1]) >= 10);
  if (!nw.length && !gone.length && !mv.length) return `<p class="mut">${esc(T('nSame'))}</p>`;
  return `<ul class="ndiff">${nw.map((x) => `<li><span class="wtag up">${esc(T('nNew'))}</span>${esc(nL(x.title))}</li>`).join('')}${gone.map((x) => `<li><span class="wtag dn">${esc(T('nGone'))}</span>${esc(nL(x.title))}</li>`).join('')}${mv.map(([x, d]) => `<li><span class="${d > 0 ? 'up' : 'dn'}">${d > 0 ? '▲' : '▼'}${Math.abs(d)}</span> ${esc(nL(x.title))}</li>`).join('')}</ul>`;
}

function nStory(x, kind, e, sec, i) {
  const mom = x.momentum ?? 0;
  const score = kind === 'narr' && Number.isFinite(x.momentum) ? `<span class="nscore ${mom >= 0 ? 'up' : 'dn'}">${mom > 0 ? '+' : ''}${mom}</span>` : '';
  const bar = kind === 'narr' && Number.isFinite(x.momentum) ? `<div class="nbar"><i style="width:${Math.min(100, Math.abs(mom))}%" class="${mom >= 0 ? 'bu' : 'bd'}"></i></div>` : '';
  const t1 = nHasT1(x.src) ? `<span class="t1mark">T1</span>` : '';
  const unconf = x.confirmed === false ? ` <span class="wtag warn">${esc(T('nUnconf'))}</span>` : '';
  const tr = e ? nTrack(x, e, sec, i) : { chips: '', thr: '', note: '' };
  const hk = sec === 'hacks' ? `<div class="nhk-meta">${Number.isFinite(x.usd) ? `<b class="num dn">${esc(nHkUsd(x.usd))}</b>` : ''}${[x.project, x.chain, x.date && nDay(x.date)].filter(Boolean).map((v) => `<span>${esc(v)}</span>`).join('')}</div>` : '';
  return `<div class="nit" data-nstory data-nkey="${sec}:${i}">
    <div class="nmo"><b>${esc(nL(x.title))}${unconf}</b>${score}</div>${bar}${hk}${tr.chips}
    <p class="nprev">${esc(nL(x.body))}</p>${tr.note}${tr.thr}
    <div class="nfoot">${t1}<button type="button" class="nexp" data-nexp>${esc(T('nRead'))}</button>${nSrc(x.src)}</div>
  </div>`;
}

/* v92: how far each story's coins moved since the news, and the story followed across editions (narr-core.js, docs/news-tracking.md).
   Prices: Hyperliquid perps — the mark now, and the hourly candle the news came out in (4-hourly when older than 10 days). */
const NXP = { U: null, mark: {}, at: 0, c: {}, need: {}, fail: {}, arc: null, arcAt: 0, thr: null, thrKey: '' };
const NX_H1 = 10 * 864e5;
const nHL = (body) => getJSON('https://api.hyperliquid.xyz/info', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
async function nMarket() {
  if (NXP.busyM || Date.now() - NXP.at < 60e3) return; NXP.busyM = true;
  try {
    const [m, ctx] = await nHL({ type: 'metaAndAssetCtxs' }), names = [], mark = {};
    m.universe.forEach((u, i) => { if (u.isDelisted) return; names.push(u.name); const p = +(ctx[i] && (ctx[i].markPx ?? ctx[i].midPx)); if (p > 0) mark[u.name] = p; });
    const first = !NXP.U; NXP.U = NXC.universe(names); NXP.mark = mark; NXP.at = Date.now();
    if (S.route === 'narrative') { if (first) pNarrative(true); else nPaint(); }
  } catch (e) { NXP.at = Date.now() - 30e3; NXP.mfail = true; if (S.route === 'narrative') nPaint(); }
  finally { NXP.busyM = false; }
}
async function nArc() {
  if (NXP.arcBusy || (NXP.arcAt && Date.now() - NXP.arcAt < 30 * 6e4)) return; NXP.arcBusy = true;
  try { const a = await getJSON('data/narrative-archive.json?t=' + Math.floor(Date.now() / 6e5)); if (!Array.isArray(a.editions)) throw new Error('bad'); NXP.arc = a.editions; NXP.arcAt = Date.now(); if (S.route === 'narrative') pNarrative(true); }
  catch (e) { NXP.arcAt = Date.now(); }
  finally { NXP.arcBusy = false; }
}
function nThr() {
  if (typeof NXC === 'undefined') return { eds: [], T: { of: () => null }, idx: new Map() };
  const key = (NX.d.updated || '') + NX.d.editions.length + '|' + NXP.arcAt;
  if (NXP.thrKey !== key) { const eds = NXC.merge(NX.d.editions, NXP.arc || []); NXP.thr = { eds, T: NXC.threads(eds), idx: new Map(eds.map((x, i) => [x.id, i])) }; NXP.thrKey = key; }
  return NXP.thr;
}
const nNeed = (coin, t) => { if (coin && Number.isFinite(t)) (NXP.need[coin] = NXP.need[coin] || new Set()).add(t); };
function nPxAt(coin, t) {
  for (const k of ['h1', 'h4']) {
    const c = NXP.c[coin] && NXP.c[coin][k]; if (!c || t < c.from) continue;
    const r = c.rows; let lo = 0, hi = r.length - 1, j = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (r[m][0] <= t) { j = m; lo = m + 1; } else hi = m - 1; }
    if (j >= 0 && t - r[j][0] < c.iv) return r[j][1];
  }
  return null;
}
async function nFetchPx() {
  const now = Date.now(), jobs = [];
  for (const [coin, set] of Object.entries(NXP.need)) {
    if (NXP.fail[coin] > now) continue;
    const ts = [...set], recent = ts.filter((t) => t >= now - NX_H1), old = ts.filter((t) => t < now - NX_H1), c = NXP.c[coin] || (NXP.c[coin] = {});
    if (recent.length && !(c.h1 && c.h1.from <= Math.min(...recent))) jobs.push([coin, 'h1', '1h', Math.min(...recent), 36e5]);
    if (old.length && !(c.h4 && c.h4.from <= Math.min(...old))) jobs.push([coin, 'h4', '4h', Math.min(...old), 4 * 36e5]);
  }
  const run = async ([coin, k, iv, from, ms]) => {
    const key = coin + k; if (NXP['b' + key]) return; NXP['b' + key] = 1;
    try { const r = await nHL({ type: 'candleSnapshot', req: { coin, interval: iv, startTime: from - ms, endTime: Date.now() } }); if (!Array.isArray(r)) throw new Error('bad');
      NXP.c[coin][k] = { from, iv: ms, rows: r.map((x) => [+x.t, +x.o]).filter((x) => x[1] > 0).sort((a, b) => a[0] - b[0]) }; if (!NXP.c[coin][k].rows.length) NXP.c[coin][k].from = Infinity; }
    catch (e) { NXP.fail[coin] = Date.now() + 60e3; }
    finally { NXP['b' + key] = 0; }
  };
  for (let i = 0; i < jobs.length; i += 3) { await Promise.all(jobs.slice(i, i + 3).map(run)); if (S.route === 'narrative') nPaint(); }
}
const nUsd = (v) => '$' + (v >= 1000 ? Math.round(v).toLocaleString('en-US') : v >= 1 ? v.toFixed(2) : v.toPrecision(3));
const nPct = (c) => (c >= 0 ? '+' : '−') + Math.abs(c).toFixed(Math.abs(c) < 10 ? 1 : 0) + '%';
const nEdDay = (ed) => { const d = ed && ed.date ? new Date(ed.date + 'T12:00:00Z') : null; const day = d && Number.isFinite(d.getTime()) ? d.toLocaleDateString(loc(), { day: 'numeric', month: 'short', timeZone: 'UTC' }) : (ed && ed.id) || ''; const sl = { am: XL('AM', 'เช้า'), pm: XL('PM', 'ค่ำ'), special: XL('special', 'พิเศษ') }[ed && ed.slot] || ''; return day + (sl ? ' ' + sl : ''); };
/** Fill every price chip from what has loaded. */
function nPaint() {
  $$('[data-npx]').forEach((el) => {
    const coin = el.dataset.npx, t = +el.dataset.t, a = nPxAt(coin, t), b = NXP.mark[coin], k = coin.startsWith('k') && coin !== coin.toUpperCase() ? 1000 : 1, i = el.querySelector('i');
    if (a && b) {
      const c = (b / a - 1) * 100; el.classList.remove('wait'); i.className = c >= 0 ? 'up' : 'dn'; i.textContent = nPct(c);
      el.title = (el.dataset.since === 'start' ? XL('Since this story began', 'ตั้งแต่เรื่องนี้เริ่ม') : el.dataset.ex === '1' ? XL('Since the first source post of this story', 'ตั้งแต่แหล่งข่าวแรกที่รายงานเรื่องนี้') : XL('Since this edition came out', 'ตั้งแต่ฉบับนี้ออก')) + ` (${jstFull(t)}): ${nUsd(a / k)} → ${nUsd(b / k)}`;
    } else if (NXP.fail[coin] > Date.now() || NXP.mfail) { el.classList.add('wait'); i.textContent = '–'; el.title = XL('Price not available', 'ยังดึงราคาไม่ได้'); }
  });
  $$('[data-npa]').forEach((el) => { const coin = el.dataset.npa, a = nPxAt(coin, +el.dataset.t), k = coin.startsWith('k') && coin !== coin.toUpperCase() ? 1000 : 1; if (a) el.textContent = el.dataset.sym + ' ' + nUsd(a / k); });
}
function nChip(c, t, exact, since) {
  const coin = NXP.U.coin(c.sym); nNeed(coin, t);
  return `<span class="npx wait" data-npx="${esc(coin)}" data-t="${t}" data-ex="${exact ? 1 : 0}"${since ? ` data-since="${since}"` : ''}><b>${esc(c.sym)}</b>${c.by === 'proxy' ? `<small>${esc(XL('market', 'ตลาด'))}</small>` : ''}<i>…</i></span>`;
}
/** Coin chips, the thread row and its timeline for one story card. */
function nTrack(x, e, sec, i) {
  const out = { chips: '', thr: '', note: '' };
  if (typeof NXC === 'undefined' || !NXC.KINDS[sec]) return out;
  const tm = NXC.itemTime(x, e);
  let coins = NXP.U ? NXC.syms(x, NXP.U) : [];
  if (!coins.length && sec === 'macro' && NXP.U && NXP.U.has('BTC')) coins = [{ sym: 'BTC', by: 'proxy' }];
  if (coins.length && Number.isFinite(tm.t)) {
    out.chips = `<div class="npxs">${coins.map((c) => nChip(c, tm.t, tm.exact)).join('')}</div>`;
    out.note = `<p class="npx-note">${esc(tm.exact ? XL('Price move since the first source post of this story', 'ราคาขยับตั้งแต่แหล่งข่าวแรกที่รายงานเรื่องนี้') : XL('Price move since this edition came out', 'ราคาขยับตั้งแต่ฉบับนี้ออก'))} (${esc(jstFull(tm.t))})${coins.some((c) => c.by === 'proxy') ? esc(XL(' · no coin named: BTC stands for the market', ' · ไม่ได้ระบุเหรียญ ใช้ BTC แทนตลาด')) : coins.some((c) => c.by === 'text') ? esc(XL(' · coins picked from the text', ' · เหรียญเลือกจากเนื้อข่าว')) : ''}</p>`;
  }
  const Th = nThr(), ei = Th.idx.get(e.id), th = ei == null ? null : Th.T.of(ei, NXC.KINDS[sec], i);
  if (!th || th.hits.length < 2) return out;
  const hits = th.hits, h0 = hits[0], e0 = Th.eds[h0.e], t0 = NXC.timeOf(h0.x, e0).t, pos = hits.findIndex((h) => h.e === ei) + 1;
  const lbl = XL(`Followed in ${hits.length} editions · since ${nEdDay(e0)}`, `ติดตามมา ${hits.length} ฉบับ · ตั้งแต่ ${nEdDay(e0)}`) + (pos < hits.length ? XL(` · this is #${pos}`, ` · นี่คือฉบับที่ ${pos}`) : '');
  const c0 = coins.find((c) => c.by !== 'proxy');
  const since = c0 && Number.isFinite(t0) && h0.e !== ei ? `<span class="nthr-px">${esc(XL('since it began', 'ตั้งแต่เริ่มเรื่อง'))} ${nChip(c0, t0, true, 'start')}</span>` : '';
  const cur = new Set(NX.d.editions.map((d) => d.id)), dirT = { rising: ['▲', 'up'], fading: ['▼', 'dn'] };
  const rows = hits.slice().reverse().map((h, j) => {
    const ed = Th.eds[h.e], tt = NXC.timeOf(h.x, ed).t, d = dirT[h.x.dir], me = h.e === ei;
    const day = cur.has(ed.id) && !me ? `<button type="button" class="d" data-nted="${esc(ed.id)}">${esc(nEdDay(ed))}</button>` : `<span class="d">${esc(nEdDay(ed))}</span>`;
    if (c0 && Number.isFinite(tt)) nNeed(NXP.U.coin(c0.sym), tt);
    return `<li class="${me ? 'cur' : ''}${j >= 6 ? ' x' : ''}">${day}<span class="tt">${d ? `<span class="${d[1]}">${d[0]}</span> ` : ''}${esc(nL(h.x.title))}</span>${c0 && Number.isFinite(tt) ? `<span class="pa mut" data-npa="${esc(NXP.U.coin(c0.sym))}" data-t="${tt}" data-sym="${esc(c0.sym)}"></span>` : ''}</li>`;
  }).join('');
  out.thr = `<div class="nthr"><button type="button" data-nthr aria-expanded="false">${esc(lbl)}</button>${since}</div><ol class="nthr-list" hidden>${rows}${hits.length > 6 ? `<li class="more"><button type="button" data-nthrall>${esc(T('nShowAll'))} (${hits.length})</button></li>` : ''}</ol>`;
  return out;
}

function nNarrBlock(items, dir, e) {
  const sorted = items.map((x, i) => [x, i]).filter(([x]) => x.dir === dir).sort((a, b) => Math.abs(b[0].momentum) - Math.abs(a[0].momentum));
  const top = sorted.slice(0, 3), rest = sorted.slice(3), card = ([x, i]) => nStory(x, 'narr', e, 'narratives', i);
  let h = top.map(card).join('');
  if (rest.length) {
    h += `<div class="nrest" hidden>${rest.map(card).join('')}</div>`;
    h += `<button type="button" class="nmore" data-nmore>${esc(T('nShowAll'))} (${rest.length})</button>`;
  }
  return h || `<p class="mut">—</p>`;
}

async function nLoad() {
  if (NX.loading) return; NX.loading = true;
  try { const d = await getJSON('narrative.json?t=' + Date.now()); if (!Array.isArray(d.editions) || !d.editions.length) throw new Error('No editions'); NX.d = d; NX.loaded = Date.now(); NX.err = false; }
  catch (e) { NX.err = !NX.d; }
  finally { NX.loading = false; }
  if (NX.d) { nArc(); nMarket(); }
  if (S.route === 'narrative') pNarrative(true);
}

function pNarrative(soft) {
  const m = $('#main');
  if (!soft && NX.d && Date.now() - NX.loaded > 5 * 6e4) nLoad();
  if (NX.d) { nArc(); nMarket(); nHacksLoad(); }
  if (!NX.d && !NX.err) { m.innerHTML = pageHead(T('narrative')) + `<p class="mut">${esc(T('wLoading'))}</p>`; nLoad(); return; }
  if (NX.err) { m.innerHTML = pageHead(T('narrative')) + `<div class="empty empty-cat"><img class="cat-quiet" src="icons/favicon.png" alt="" width="40" height="40" decoding="async"><p class="err">${esc(T('nLoadErr'))}</p></div>`; return; }
  const eds = NX.d.editions || [], e = eds[NX.sel] || eds[0], pe = eds[NX.sel + 1];
  const F = (NX.filter === 'posts' && !(e.posts || []).length) || (NX.filter === 'hacks' && !(e.hacks || []).length && !NXH.d) ? 'all' : NX.filter || 'all';
  // v92: keep open cards and timelines open when the page re-renders (new archive, prices, a reload)
  const keep = NX._shown === e.id ? { open: $$('.nit.open[data-nkey]').map((x) => x.dataset.nkey), thr: $$('.nthr-list:not([hidden])').map((x) => x.closest('[data-nkey]').dataset.nkey), more: $$('.nrest:not([hidden])').map((x) => x.closest('[data-nsec]').dataset.nsec) } : null;
  NX._shown = e.id; NXP.need = {};
  const show = (k) => (F === 'all' || F === k) ? '' : ' hidden';
  const showMainCat = () => (F === 'catalysts' ? '' : ' hidden');

  const jumps = [
    ['all', 'nJumpAll'], ['rising', 'nJumpRising'], ['fading', 'nJumpFading'],
    ['macro', 'nJumpMacro'], ['hacks', 'nJumpHacks'], ['concerns', 'nJumpConc'], ['catalysts', 'nJumpCat'], ['posts', 'nJumpPosts']
  ].filter(([k]) => (k !== 'posts' || (e.posts || []).length) && (k !== 'hacks' || (e.hacks || []).length || NXH.d)); // v114: mentions and posts are optional (they came from X)
  const jump = `<div class="njump" role="tablist">${jumps.map(([k, t]) =>
    `<button type="button" data-njump="${k}" aria-pressed="${F === k}">${esc(T(t))}</button>`).join('')}</div>`;
  const sw = `<select id="nEd" class="nsel" aria-label="${esc(T('nEd'))}">${eds.map((x, i) =>
    `<option value="${i}" ${i === NX.sel ? 'selected' : ''}>${esc(x.date)} · ${esc(nL(x.label))}</option>`).join('')}</select>`;

  const tops = nL(e.top);
  const topOl = (Array.isArray(tops) ? tops : []).map((l) => `<li>${esc(l)}</li>`).join('');

  const pm = pe && pe.mentions ? Object.fromEntries((pe.mentions.items || []).map((i) => [i.sym, i.n])) : {};
  const ment = ((e.mentions && e.mentions.items) || []).map((i) => {
    const pv = e.mentions.comparison === 'explicit' ? i.prev : pm[i.sym] ?? i.prev, c = Number.isFinite(i.n) && Number.isFinite(pv) && pv > 0 ? (i.n / pv - 1) * 100 : null;
    return `<div class="nment"><b>${esc(i.sym)}</b><span class="mut">${Number.isFinite(i.n) ? i.n.toLocaleString() : '–'}</span><span class="${c == null ? 'mut' : c >= 0 ? 'up' : 'dn'}">${c == null ? '–' : (c >= 0 ? '+' : '') + c.toFixed(0) + '%'}</span></div>`;
  }).join('');
  const cats = e.catalysts.map((c) =>
    `<div class="ncat"><span class="mono">${esc(nCatDay(c))}</span><span>${esc(nL(c.title))}${c.at ? `<small class="sub" style="display:block">${esc(jstFull(c.at))}</small>` : ''}</span></div>`).join('');
  const wl = (a, cls) => a.map((x) =>
    `<div class="nwl"><div><b>${esc(x.sym)}</b><small>${esc(nL(x.why))}</small></div><span class="${cls} num">${esc(x.chg)}</span></div>`).join('');
  const posts = (e.posts || []).map((p) => { const tg = /^https:\/\/t\.me\//.test(p.u || ''), meta = [Number.isFinite(+p.likes) && p.likes != null ? `♥ ${(+p.likes).toLocaleString('en-US')}` : '', !Number.isFinite(+p.likes) && Number.isFinite(+p.views) && p.views != null ? `${(+p.views).toLocaleString('en-US')} ${XL('views', 'วิว')}` : '', relT(p.at)].filter(Boolean).join(' · ');
    return `<a class="npost" href="${esc(p.u)}" target="_blank" rel="noopener"><div>${nTier(p.tier)}<b>${tg ? esc(p.n || p.h) : '@' + esc(p.h)}</b>${tg ? ` <small class="mut">Telegram</small>` : ''} <small class="mut">${esc(meta)}</small></div><p>${esc(p.t)}</p></a>`; }).join('');

  m.innerHTML = pageHead(T('narrative')) + `
  <div class="npage">
    <div class="ntool">
      ${sw}
      ${jump}
    </div>
    <p class="mut nmeta">${esc(jstFull(e.generated_at))}</p><p class="mut npx-legend">${esc(XL('% next to a coin: how far it moved from the story\'s first source post to now (Hyperliquid perp price).', '% ข้างชื่อเหรียญ = ราคาขยับไปเท่าไหร่ตั้งแต่แหล่งข่าวแรกที่รายงานเรื่องนี้จนถึงตอนนี้ (ราคา perp บน Hyperliquid)'))}</p><div id="nFresh">${!NX.sel ? nFreshness(e) : ''}</div>

    <div class="nhero">
      <section class="nhero-top card">
        <h3>${esc(T('nTop'))}</h3>
        <ol class="ntop">${topOl}</ol>
        <div class="nhero-src">${nSrc(e.top.src)}</div>
      </section>
      <div class="nhero-col">
        <section class="nhero-sent card">
          <h3>${esc(T('nSent'))}</h3>
          ${nSentBody(e)}
        </section>
        ${!NX.sel ? '<div id="nX" class="nx-slot"></div>' : ''}
      </div>
    </div>

    <section class="ndiff-wrap card" data-ndiff>
      <h3>${esc(T('nDiff'))}</h3>
      ${nDiff(e, pe)}
    </section>

    <div class="nbody">
      <div class="nmain">
        <section class="card ncard nsec" data-nsec="rising"${show('rising')}><h3>${esc(T('nRising'))}</h3>${nNarrBlock(e.narratives, 'rising', e)}</section>
        <section class="card ncard nsec" data-nsec="fading"${show('fading')}><h3>${esc(T('nFading'))}</h3>${nNarrBlock(e.narratives, 'fading', e)}</section>
        <section class="card ncard nsec" data-nsec="macro"${show('macro')}><h3>${esc(T('nMacro'))}</h3>${e.macro.map((x, i) => nStory(x, 'item', e, 'macro', i)).join('')}</section>
        ${(e.hacks || []).length || NXH.d ? `<section class="card ncard nsec nhk" data-nsec="hacks"${show('hacks')}><h3>${esc(T('nHacks'))}</h3>${nHackBlock(e)}</section>` : ''}
        <section class="card ncard nsec" data-nsec="concerns"${show('concerns')}><h3>${esc(T('nConc'))}</h3>${e.concerns.map((x, i) => nStory(x, 'item', e, 'concerns', i)).join('')}</section>
        <section class="card ncard nsec" data-nsec="catalysts"${showMainCat()}><h3>${esc(T('nCat'))}</h3>${cats}</section>
        ${posts ? `<section class="card ncard nsec" data-nsec="posts"${show('posts')}><h3>${esc(T('nPosts'))}</h3>${posts}</section>` : ''}
      </div>
      <aside class="nrail">
        ${ment ? `<section class="card ncard"><h3>${esc(T('nMent'))}</h3>${ment}</section>` : ''}
        <section class="card ncard nsec" data-nsec="catalysts"${(F === 'all' ? '' : ' hidden')}><h3>${esc(T('nCat'))}</h3>${cats}</section>
        <section class="card ncard"><h3>${esc(T('nWin'))}</h3>${e.winners.length ? wl(e.winners, 'up') : `<p class="mut sm">${esc(XL('No positive price mover independently verified for this edition.', 'ฉบับนี้ยังไม่มีเหรียญฝั่งบวกที่ยืนยันตัวเลขได้'))}</p>`}</section>
        <section class="card ncard"><h3>${esc(T('nLose'))}</h3>${wl(e.losers, 'dn')}</section>
      </aside>
    </div>
  </div>`;

  const ed = $('#nEd');
  if (ed) ed.onchange = (ev) => { NX.sel = +ev.target.value; pNarrative(); };
  $$('[data-njump]').forEach((b) => { b.onclick = () => { NX.filter = b.dataset.njump; pNarrative(); }; });
  $$('[data-nexp]').forEach((b) => {
    b.onclick = () => {
      const nit = b.closest('[data-nstory]');
      const open = nit.classList.toggle('open');
      b.textContent = open ? T('nHide') : T('nRead');
    };
  });
  $$('[data-nmore]').forEach((b) => {
    b.onclick = () => {
      const rest = b.previousElementSibling;
      if (rest.hasAttribute('hidden')) { rest.removeAttribute('hidden'); b.textContent = T('nShowLess'); }
      else { rest.setAttribute('hidden', ''); b.textContent = `${T('nShowAll')} (${rest.querySelectorAll('[data-nstory]').length})`; }
    };
  });
  $$('[data-nsrc]').forEach((b) => { b.onclick = () => b.closest('.nsrc').classList.add('show'); });
  $$('[data-nthr]').forEach((b) => { b.onclick = () => { const l = b.closest('[data-nstory]').querySelector('.nthr-list'), open = l.hidden; l.hidden = !open; b.setAttribute('aria-expanded', open); }; });
  $$('[data-nthrall]').forEach((b) => { b.onclick = () => { b.closest('.nthr-list').classList.add('all'); b.closest('li').remove(); }; });
  $$('[data-nted]').forEach((b) => { b.onclick = () => { const i = NX.d.editions.findIndex((d) => d.id === b.dataset.nted); if (i >= 0) { NX.sel = i; pNarrative(); scrollTo({ top: 0 }); } }; });
  if (keep) {
    keep.open.forEach((k) => { const n = document.querySelector(`.nit[data-nkey="${k}"]`); if (n) { n.classList.add('open'); const b = n.querySelector('[data-nexp]'); if (b) b.textContent = T('nHide'); } });
    keep.thr.forEach((k) => { const n = document.querySelector(`.nit[data-nkey="${k}"] .nthr-list`); if (n) { n.hidden = false; n.previousElementSibling.querySelector('[data-nthr]').setAttribute('aria-expanded', 'true'); } });
    keep.more.forEach((k) => { const b = document.querySelector(`.nmain [data-nsec="${k}"] [data-nmore]`); if (b) b.click(); });
  }
  nPaint(); nFetchPx();
  if (typeof xMount === 'function') xMount(); // v118: the X card (xnow.js)
  const filterChanged = NX._prevFilter !== F;
  NX._prevFilter = F;
  if (filterChanged && F !== 'all') {
    const target = document.querySelector(`.nmain [data-nsec="${F}"]`);
    if (target) requestAnimationFrame(() => target.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }
}

(function () {
  const r = render;
  render = function (soft) {
    if (S.route === 'narrative') { renderShell(); killCharts(); pNarrative(soft); if (soft) scrollTo(0, scrollY); return; }
    r(soft);
  };
})();
if (/^#\/narrative\b/.test(location.hash)) S.route = 'narrative';

setInterval(() => { if (S.route !== 'narrative' || document.hidden || !NX.d) return; if (Date.now() - NX.loaded > 5 * 6e4) nLoad(); else { const el = $('#nFresh'); if (el) el.innerHTML = NX.sel ? '' : nFreshness(NX.d.editions[0]); if (typeof xMount === 'function' && !document.querySelector('#nX .xn-it.open, #dlg[open]')) xMount(); } }, 60e3);
