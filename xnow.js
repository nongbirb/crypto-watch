/* v118: "X now" card on the News page. A Grok agent reads X three times a day (08:00, 16:00, 23:00 JST) and pushes x_now.json to the
   ai/x branch; .github/workflows/x-gate.yml checks it (scripts/check_x.mjs) and adds the round to data/x-archive.json (7 days) on main.
   This file only reads data/x-archive.json, plus data/telegram.json when X has been quiet for more than 12 hours. Nothing here uses AI.
   Instructions for the agent: docs/grok-x-now.md. */

/* ---- schedule and state (pure; tests/xnow.mjs runs this block in node) ---- */
const XN_SLOTS = [8, 16, 23], XN_GRACE = 60 * 6e4, XN_EARLY = 15 * 6e4, XN_STALE = 12 * 36e5;
const xnJst = (t) => new Date(t + 9 * 36e5); // a Date whose UTC fields read as JST wall time
/** The time of the slot at JST date d (YYYY-MM-DD) and hour h. */
const xnSlotAt = (d, h) => Date.parse(`${d}T${String(h).padStart(2, '0')}:00:00+09:00`);
/** The latest slot whose round should be out by now (slot time + grace <= now). */
function xnDue(now) {
  const w = xnJst(now - XN_GRACE), d = w.toISOString().slice(0, 10), h = w.getUTCHours();
  const past = XN_SLOTS.filter((s) => s <= h);
  if (past.length) return xnSlotAt(d, past[past.length - 1]);
  const y = new Date(Date.parse(d + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10);
  return xnSlotAt(y, XN_SLOTS[XN_SLOTS.length - 1]);
}
/** The next slot after now. */
function xnNext(now) {
  const w = xnJst(now), d = w.toISOString().slice(0, 10);
  for (const s of XN_SLOTS) { const t = xnSlotAt(d, s); if (t > now) return t; }
  return xnSlotAt(new Date(Date.parse(d + 'T00:00:00Z') + 864e5).toISOString().slice(0, 10), XN_SLOTS[0]);
}
/** 'none' (no round yet), 'stale' (latest round older than 12 h), 'missed' (the due round did not come) or 'fresh'. */
function xnState(latestAt, now) {
  const t = Date.parse(latestAt);
  if (!Number.isFinite(t)) return 'none';
  if (now - t > XN_STALE) return 'stale';
  return t < xnDue(now) - XN_EARLY ? 'missed' : 'fresh';
}
/** Narratives from the rounds newer than `seen`, one entry per id (latest wording), with how long each has run.
    Returns { missed: rounds newer than seen except the latest, items }. */
function xnUnread(rounds, seen) {
  const s = Date.parse(seen);
  if (!rounds.length || !Number.isFinite(s)) return { missed: [], items: [] };
  const fresh = rounds.filter((r) => Date.parse(r.generated_at) > s), latest = rounds[0], by = new Map();
  for (const r of rounds.slice().reverse()) for (const n of r.narratives || []) {
    const e = by.get(n.id) || { n, first: r.generated_at, firstN: n.posts_n, rounds: 0, unread: false };
    e.n = n; e.last = r.generated_at; e.lastN = n.posts_n; e.rounds++;
    if (Date.parse(r.generated_at) > s) e.unread = true;
    by.set(n.id, e);
  }
  const ids = new Set((latest.narratives || []).map((n) => n.id));
  const items = [...by.values()].filter((e) => e.unread).map((e) => ({ ...e, ended: !ids.has(e.n.id) }))
    .sort((a, b) => (a.ended - b.ended) || Date.parse(b.last) - Date.parse(a.last) || (b.lastN || 0) - (a.lastN || 0));
  return { missed: fresh.filter((r) => r !== latest), items };
}
const xnDayOf = (t) => xnJst(t).toISOString().slice(0, 10);
const xnSlotOf = (r) => { if (r.slot != null) return +r.slot; const h = xnJst(Date.parse(r.generated_at)).getUTCHours(); return XN_SLOTS.reduce((a, s) => (h >= s - 1 ? s : a), XN_SLOTS[XN_SLOTS.length - 1]); };
/** The round of JST day d and slot s, if there is one. */
const xnAt = (rs, d, s) => rs.find((r) => (r.date || xnDayOf(Date.parse(r.generated_at))) === d && xnSlotOf(r) === s);
/* ---- end of pure block ---- */

const XN = { d: null, at: 0, busy: false, tg: null, tgAt: 0, open: new Set(), all: false, seen: null, tab: 'unread', day: null, slot: null };
const XN_MY = () => new Set(((typeof S !== 'undefined' && Array.isArray(S.cfg) && S.cfg.length ? S.cfg : null) || []).map((t) => t.symbol));
const xnL = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? (o[LANG] ?? o.en ?? '') : (o ?? ''));
const xnTime = (t) => new Date(t).toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Tokyo' }) + XL('', ' น.');
const xnDayL = (t) => new Date(t).toLocaleDateString(loc(), { day: 'numeric', month: 'short', timeZone: 'Asia/Tokyo' });
const xnWhen = (t) => { const a = xnJst(Date.now()).toISOString().slice(0, 10), b = xnJst(Date.parse(t)).toISOString().slice(0, 10); return (a === b ? '' : xnDayL(t) + ' ') + xnTime(t); };
const xnK = (n) => !Number.isFinite(n) ? '' : '~' + (n >= 1000 ? (n / 1000).toFixed(n >= 1e4 ? 0 : 1) + 'K' : Math.round(n));
const xnAgoH = (t) => Math.max(1, Math.round((Date.now() - Date.parse(t)) / 36e5));
const XN_SEEN = 'cw-xseen';

async function xnLoad() {
  if (XN.busy || (XN.at && Date.now() - XN.at < 5 * 6e4)) return; XN.busy = true;
  try { const d = await getJSON('data/x-archive.json?t=' + Math.floor(Date.now() / 3e5)); if (d && Array.isArray(d.rounds)) { XN.d = d; xnSeenInit(); xMount(); } }
  catch (e) { /* no rounds yet: the card stays hidden */ }
  finally { XN.at = Date.now(); XN.busy = false; }
}
async function xnLoadTg() {
  if (XN.tgBusy || (XN.tgAt && Date.now() - XN.tgAt < 10 * 6e4)) return; XN.tgBusy = true;
  try { const d = await getJSON('data/telegram.json?t=' + Math.floor(Date.now() / 6e5)); XN.tg = (d.posts || []).slice().sort((a, b) => String(b.at).localeCompare(String(a.at))); xMount(); }
  catch (e) { XN.tg = []; }
  finally { XN.tgAt = Date.now(); XN.tgBusy = false; }
}
/** "Since your last visit" is the latest round you had seen when this page session started; it moves on once you mark all as read. */
function xnSeenInit() {
  const r = XN.d.rounds[0]; if (!r || XN.seen !== null) return;
  let v = null; try { v = localStorage.getItem(XN_SEEN); } catch (e) {}
  XN.seen = v || r.generated_at;
  try { localStorage.setItem(XN_SEEN, r.generated_at); } catch (e) {}
}
function xnMarkRead() { const r = XN.d && XN.d.rounds[0]; if (!r) return; XN.seen = r.generated_at; try { localStorage.setItem(XN_SEEN, r.generated_at); } catch (e) {} }

const XN_TR = { new: ['new', () => XL('New', 'ใหม่')], rising: ['up', () => XL('▲ Rising', '▲ แรงขึ้น')], steady: ['st', () => XL('Steady', 'ทรงตัว')], fading: ['dn', () => XL('▼ Fading', '▼ แผ่วลง')] };
function xnItem(n, key, extra = '') {
  const my = XN_MY(), tr = XN_TR[n.trend] || XN_TR.steady, open = XN.open.has(key), det = n.detail && (xnL(n.detail.says) || []).length;
  const coins = (n.coins || []).map((c) => `<span class="xn-c${my.has(c) ? ' my' : ''}">${my.has(c) ? '★ ' : ''}${esc(c)}</span>`).join('');
  const ok = n.confirmed && n.confirm_src && /^https:\/\//.test(n.confirm_src.u || '')
    ? `<a class="xn-ok" href="${esc(n.confirm_src.u)}" target="_blank" rel="noopener" title="${esc(n.confirm_src.n || '')}">✓ ${esc(XL('Confirmed by news', 'มีข่าวยืนยัน'))} ›</a>`
    : `<span class="xn-only">⚠ ${esc(XL('Only on X', 'มีแค่บน X'))}</span>`;
  const cnt = Number.isFinite(n.posts_n) ? `<span class="xn-n">${esc(xnK(n.posts_n))} ${esc(XL('posts', 'โพสต์'))}${Number.isFinite(n.posts_prev) ? ` (${esc(XL('prev', 'รอบก่อน'))} ${esc(xnK(n.posts_prev))})` : ''}</span>` : '';
  const posts = (n.posts || []).filter((p) => /^https:\/\/(x|twitter)\.com\//.test(p.u || ''));
  const plinks = posts.map((p, i) => `<a href="${esc(p.u)}" target="_blank" rel="noopener" title="@${esc(p.h)}">${i + 1}</a>`).join('');
  let body = '';
  if (det && open) {
    const says = xnL(n.detail.says) || [], other = xnL(n.detail.other);
    body = `<div class="xn-x"><h4>${esc(XL('What people on X are saying', 'คนบน X พูดอะไรกัน'))}</h4><ul>${says.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>
      ${other ? `<h4>${esc(XL('The other side', 'อีกฝั่งมองว่า'))}</h4><p class="xn-con">${esc(other)}</p>` : ''}
      <h4>${esc(XL('Posts behind this summary', 'โพสต์ที่ใช้สรุป'))}</h4>
      ${posts.map((p) => `<a class="xn-post" href="${esc(p.u)}" target="_blank" rel="noopener"><div><b>@${esc(p.h)}</b> <small>${[Number.isFinite(+p.likes) && p.likes != null ? '♥ ' + (+p.likes).toLocaleString('en-US') : '', p.at ? relT(p.at) : ''].filter(Boolean).map(esc).join(' · ')}</small></div>${p.t ? `<p>${esc(xnL(p.t))}</p>` : ''}</a>`).join('')}
      ${n.confirmed && n.confirm_src ? `<a class="xn-link" href="${esc(n.confirm_src.u)}" target="_blank" rel="noopener">✓ ${esc(XL('Confirmed by', 'ข่าวที่ยืนยัน:'))} ${esc(n.confirm_src.n || '')} ›</a>` : ''}</div>`;
  }
  return `<div class="xn-it${open ? ' open' : ''}" data-xkey="${esc(key)}">
    <div class="xn-t"><b>${extra && extra.dot ? '<span class="xn-dot"></span>' : ''}${esc(xnL(n.title))}</b><span class="xn-tr ${extra && extra.ended ? 'end' : tr[0]}">${esc(extra && extra.ended ? XL('Ended', 'จบแล้ว') : tr[1]())}</span></div>
    <p>${esc(xnL(n.summary))}</p>${extra && extra.span ? `<p class="xn-span">${extra.span}</p>` : ''}
    <div class="xn-row">${coins}${ok}${cnt}</div>
    ${plinks || det ? `<div class="xn-p">${plinks ? esc(XL('Posts', 'โพสต์')) + ' ' + plinks : ''}${det ? `<button type="button" class="xn-tap" data-xopen="${esc(key)}">${esc(open ? XL('Show less', 'ย่อ') : XL('Read more', 'อ่านต่อ'))} ${open ? '' : '›'}</button>` : ''}</div>` : ''}${body}
  </div>`;
}
const xnHead = (right) => `<div class="xn-h"><span class="xn-logo" aria-hidden="true">𝕏</span><h3>${esc(XL('On X right now', 'กระแสบน X ตอนนี้'))}</h3>${right || ''}</div>`;
const xnMeta = (txt) => `<div class="xn-mrow"><p class="xn-meta">${txt}</p><button type="button" class="xn-hist" data-xhist>${esc(XL('History', 'ย้อนหลัง'))} ›</button></div>`;
const xnFoot = () => `<p class="xn-foot">${esc(XL('Summarised by Grok from posts on X · ★ = a coin you follow · The check confirms format and links, not that the summary is right: open the posts to read them yourself.', 'สรุปโดย Grok จากโพสต์บน X · ★ = เหรียญที่คุณติดตาม · ระบบเช็กรูปแบบและลิงก์แล้ว แต่ไม่ได้เช็กว่าสรุปถูกต้อง กดโพสต์เพื่ออ่านเองได้'))}</p>`;

function xNowHTML(now = Date.now()) {
  const rs = XN.d && XN.d.rounds; if (!rs || !rs.length) return '';
  const r = rs[0], st = xnState(r.generated_at, now), list = r.narratives || [];
  if (st === 'stale') {
    if (!XN.tg) xnLoadTg();
    const tg = (XN.tg || []).filter((p) => !/[\u4e00-\u9fff]/.test(p.t || '')).slice(0, 4).map((p) => `<a class="xn-tg" href="${esc(p.u)}" target="_blank" rel="noopener"><div><b>${esc(p.ch)}</b> · Telegram · ${esc(relT(p.at))}</div><p>${esc(String(p.t || '').split('\n')[0].slice(0, 220))}</p></a>`).join('');
    return `<section class="xn">${xnHead(`<span class="xn-pause">${esc(XL('X paused', 'X พักอยู่'))}</span>`)}
      ${xnMeta(`${esc(XL('Last X update', 'X อัปเดตล่าสุด'))} <b>${esc(xnDayL(r.generated_at) + ' ' + xnTime(r.generated_at))}</b> (${esc(XL(xnAgoH(r.generated_at) + ' h ago', xnAgoH(r.generated_at) + ' ชม. ก่อน'))})`)}
      <div class="xn-warn">${esc(XL('X data is more than 12 hours old, so old narratives are hidden. Below are the latest Telegram posts instead (fetched every 30 min, no AI).', 'ข้อมูล X เก่าเกิน 12 ชม. จึงซ่อนกระแสเก่าไว้ ด้านล่างคือโพสต์ล่าสุดจาก Telegram แทน (ดึงทุก 30 นาที ไม่ใช้ AI)'))}</div>
      ${tg || `<p class="xn-meta">${esc(XL('Loading Telegram…', 'กำลังโหลด Telegram…'))}</p>`}
      <p class="xn-foot">${esc(XL('The X card comes back by itself with the next Grok round.', 'การ์ด X จะกลับมาเองเมื่อ Grok อัปเดตรอบถัดไป'))}</p></section>`;
  }
  const u = xnUnread(rs, XN.seen);
  const banner = u.missed.length && u.items.length ? `<div class="xn-unread"><span class="xn-dot"></span><span>${XL(`You missed <b>${u.missed.length} round${u.missed.length > 1 ? 's' : ''}</b> (${u.missed.map((x) => esc(xnWhen(x.generated_at))).join(', ')}) · <b>${u.items.length}</b> unread narratives`, `คุณพลาดไป <b>${u.missed.length} รอบ</b> (${u.missed.map((x) => esc(xnWhen(x.generated_at))).join(', ')}) มี <b>${u.items.length} กระแส</b>ที่ยังไม่ได้อ่าน`)}</span><button type="button" data-xhist="unread">${esc(XL('Read', 'อ่านเลย'))}</button></div>` : '';
  const miss = st === 'missed' ? `<div class="xn-warn">${esc(XL(`The ${xnTime(xnDue(now))} round did not come. Showing the ${xnWhen(r.generated_at)} round (${xnAgoH(r.generated_at)} h ago).`, `รอบ ${xnTime(xnDue(now))} ไม่มา กำลังแสดงกระแสจากรอบ ${xnWhen(r.generated_at)} (${xnAgoH(r.generated_at)} ชม. ก่อน)`))}</div>` : '';
  const shown = XN.all ? list : list.slice(0, 3);
  const items = shown.map((n, i) => (i === 5 ? `<p class="xn-div">${esc(XL('Ranks 6–10 · short summary with posts', 'อันดับ 6–10 · สรุปสั้นพร้อมลิงก์โพสต์'))}</p>` : '') + xnItem(n, 'c:' + r.id + ':' + n.id)).join('');
  const more = list.length > 3 ? `<button type="button" class="xn-more" data-xall>${esc(XN.all ? XL('Show less', 'ย่อรายการ') : XL(`Show ${list.length - 3} more`, `แสดงอีก ${list.length - 3} กระแส`))}</button>` : '';
  const empty = !list.length ? `<p class="xn-meta">${esc(XL('No narrative on X was big enough this round.', 'รอบนี้ไม่มีกระแสบน X ที่ดังพอ'))}</p>` : '';
  return `<section class="xn${st === 'missed' ? ' old' : ''}">${xnHead()}
    ${xnMeta(`${esc(XL('Updated', 'อัปเดต'))} <b>${esc(xnWhen(r.generated_at))}</b> · ${esc(XL('next', 'รอบถัดไป'))} ${esc(xnTime(xnNext(now)))}${list.length ? ' · ' + esc(XL(`${list.length} narratives`, `${list.length} กระแส`)) : ''}`)}
    ${banner}${miss}${items}${empty}${more}${xnFoot()}</section>`;
}

/* ---- history: unread since your last visit, or any round of the last 7 days ---- */
function xnHistHTML() {
  const rs = XN.d.rounds, u = xnUnread(rs, XN.seen);
  const tabs = `<div class="xn-tabs"><button type="button" data-xtab="unread" aria-pressed="${XN.tab === 'unread'}">${esc(XL('Unread', 'ยังไม่ได้อ่าน'))} (${u.items.length})</button><button type="button" data-xtab="round" aria-pressed="${XN.tab === 'round'}">${esc(XL('By round', 'ดูรายรอบ'))}</button></div>`;
  if (XN.tab === 'unread') {
    if (!u.items.length) return tabs + `<p class="xn-sub">${esc(XL('Nothing unread. You are up to date.', 'ไม่มีกระแสที่ยังไม่ได้อ่าน คุณอ่านครบแล้ว'))}</p>`;
    const span = (e) => e.rounds > 1
      ? XL(`On for <b>${e.rounds} rounds</b> · since ${esc(xnWhen(e.first))}${Number.isFinite(e.firstN) && Number.isFinite(e.lastN) ? ` · posts ${esc(xnK(e.firstN))} → ${esc(xnK(e.lastN))}` : ''}`, `อยู่มา <b>${e.rounds} รอบ</b> · เริ่ม ${esc(xnWhen(e.first))}${Number.isFinite(e.firstN) && Number.isFinite(e.lastN) ? ` · ยอดโพสต์ ${esc(xnK(e.firstN))} → ${esc(xnK(e.lastN))}` : ''}`)
      : XL(`Round of ${esc(xnWhen(e.first))}`, `รอบ ${esc(xnWhen(e.first))}`);
    return tabs + `<p class="xn-sub">${esc(XL(`Since your last visit (${xnWhen(XN.seen)}) · a narrative that ran over several rounds is shown once`, `ตั้งแต่คุณเข้ามาครั้งล่าสุด (${xnWhen(XN.seen)}) · กระแสที่อยู่หลายรอบรวมเป็นอันเดียว`))}</p>`
      + u.items.map((e) => xnItem(e.n, 'u:' + e.n.id, { dot: true, ended: e.ended, span: span(e) })).join('')
      + `<button type="button" class="xn-readall" data-xread>${esc(XL('Mark all as read', 'ทำเครื่องหมายว่าอ่านแล้วทั้งหมด'))}</button>`;
  }
  const today = xnDayOf(Date.now()), at = (d, s) => xnAt(rs, d, s);
  const days = []; for (let i = 0; i < 7; i++) days.push(new Date(Date.parse(today + 'T00:00:00Z') - i * 864e5).toISOString().slice(0, 10));
  if (!XN.day) { XN.day = rs[0].date || xnDayOf(Date.parse(rs[0].generated_at)); XN.slot = xnSlotOf(rs[0]); }
  const dl = (d) => d === today ? XL('Today', 'วันนี้') : d === days[1] ? XL('Yesterday', 'เมื่อวาน') : xnDayL(Date.parse(d + 'T12:00:00+09:00'));
  const dayB = days.map((d) => `<button type="button" data-xday="${d}" aria-pressed="${XN.day === d}">${esc(dl(d))}</button>`).join('');
  const slotB = XN_SLOTS.map((s) => { const r = at(XN.day, s), t = xnSlotAt(XN.day, s), fut = t + XN_GRACE > Date.now();
    return `<button type="button" data-xslot="${s}" aria-pressed="${XN.slot === s && !!r}" ${r ? '' : 'disabled'}>${String(s).padStart(2, '0')}:00<small>${esc(r ? XL(`${(r.narratives || []).length} narratives`, `${(r.narratives || []).length} กระแส`) : fut ? '—' : XL('missed', 'ไม่มา'))}</small></button>`; }).join('');
  const r = at(XN.day, XN.slot);
  const list = r ? `<p class="xn-sub">${esc(xnDayL(r.generated_at) + ' ' + xnTime(r.generated_at))} · ${esc(XL(`${(r.narratives || []).length} narratives`, `${(r.narratives || []).length} กระแส`))}</p>${(r.narratives || []).map((n, i) => (i === 5 ? `<p class="xn-div">${esc(XL('Ranks 6–10', 'อันดับ 6–10'))}</p>` : '') + xnItem(n, 'r:' + r.id + ':' + n.id)).join('') || `<p class="xn-sub">${esc(XL('No narrative this round.', 'รอบนี้ไม่มีกระแส'))}</p>`}`
    : `<p class="xn-sub">${esc(XL('Pick a round.', 'เลือกรอบที่ต้องการดู'))}</p>`;
  return tabs + `<div class="xn-days">${dayB}</div><div class="xn-slots">${slotB}</div>${list}<p class="xn-foot">${esc(XL('Kept for 7 days · a crossed-out round is one Grok did not post', 'เก็บย้อนหลัง 7 วัน · รอบที่ขีดฆ่าคือรอบที่ Grok ไม่ได้อัปเดต'))}</p>`;
}
function xnHist(tab) {
  if (!XN.d || !XN.d.rounds.length) return;
  if (tab) XN.tab = tab;
  const d = $('#dlg');
  const paint = () => {
    d.innerHTML = `<div class="dlg-h"><span class="xn-logo" aria-hidden="true">𝕏</span><h2>${esc(XL('X narratives: history', 'กระแสบน X ย้อนหลัง'))}</h2><button type="button" class="icon-btn" data-xclose aria-label="close"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M7 7l10 10M17 7L7 17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button></div><div class="dlg-b">${xnHistHTML()}</div>`;
    d.querySelector('[data-xclose]').onclick = () => d.close();
    d.querySelectorAll('[data-xtab]').forEach((b) => { b.onclick = () => { XN.tab = b.dataset.xtab; paint(); }; });
    d.querySelectorAll('[data-xday]').forEach((b) => { b.onclick = () => { XN.day = b.dataset.xday; const has = XN_SLOTS.filter((s) => xnAt(XN.d.rounds, XN.day, s)); XN.slot = has.length ? has[has.length - 1] : null; paint(); }; });
    d.querySelectorAll('[data-xslot]').forEach((b) => { b.onclick = () => { XN.slot = +b.dataset.xslot; paint(); }; });
    d.querySelectorAll('[data-xopen]').forEach((b) => { b.onclick = () => { const k = b.dataset.xopen; XN.open.has(k) ? XN.open.delete(k) : XN.open.add(k); paint(); }; });
    const rd = d.querySelector('[data-xread]'); if (rd) rd.onclick = () => { xnMarkRead(); d.close(); xMount(); };
  };
  paint();
  if (!d.open) { d.classList.add('xnd'); d.addEventListener('close', () => d.classList.remove('xnd'), { once: true }); d.showModal(); }
}

/** Fill the card slot on the News page (narrative.js puts <div id="nX"> under the sentiment gauge on the latest edition). */
function xMount() {
  const el = document.getElementById('nX'); if (!el) return;
  xnLoad();
  el.innerHTML = xNowHTML();
  el.querySelectorAll('[data-xopen]').forEach((b) => { b.onclick = () => { const k = b.dataset.xopen; XN.open.has(k) ? XN.open.delete(k) : XN.open.add(k); xMount(); }; });
  el.querySelectorAll('[data-xall]').forEach((b) => { b.onclick = () => { XN.all = !XN.all; xMount(); }; });
  el.querySelectorAll('[data-xhist]').forEach((b) => { b.onclick = () => xnHist(b.dataset.xhist || 'round'); });
}
