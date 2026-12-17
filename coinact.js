/* KMS Capital – coin page actions (v112): share a coin as an image, and price alerts.
   Share: a 1200 x 675 card drawn on a canvas in the site's current theme (price, 24 h, 7 d, 30 d, 30-day chart, trend, market cap),
   then shared through the phone's share sheet, copied, or downloaded. Nothing is uploaded anywhere.
   Alerts: the popover adds and removes alerts; the check itself runs in app.js on every live price tick. */
'use strict';
const CA = { pop: null };
const caImg = (src) => new Promise((ok) => { if (!src) return ok(null); const i = new Image(); const to = setTimeout(() => ok(null), 4000);
  i.onload = () => { clearTimeout(to); ok(i); }; i.onerror = () => { clearTimeout(to); ok(null); }; i.src = src; });
const caVar = (n, d) => (getComputedStyle(document.documentElement).getPropertyValue(n).trim() || d);
function caRound(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
async function shDraw(t) {
  const W = 1200, H = 675, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d');
  const C = { bg: caVar('--bg', '#fafaf9'), sf: caVar('--sf2', '#f4f4f2'), tx: caVar('--tx', '#18181b'), tx2: caVar('--tx2', '#52525b'), tx3: caVar('--tx3', '#6b6b73'), up: caVar('--up', '#15803d'), dn: caVar('--dn', '#c81e1e'), line: caVar('--line', '#e7e6e3') };
  const F = getComputedStyle(document.body).fontFamily || 'sans-serif';
  try { await document.fonts.ready; } catch (e) { /* fonts not ready: system font */ }
  const [cat, lg] = await Promise.all([caImg('icons/icon-192.png'), caImg(t.logo)]);
  const cg = S.cg[t.coingecko] || {}, d24 = ch24(t), d1 = t.d1 || [], ago = (n) => { const c = d1[d1.length - 1 - n]; return c && c.c > 0 && t.price ? (t.price / c.c - 1) * 100 : null; }; // CoinGecko, else our own daily closes
  const d7 = cg.price_change_percentage_7d_in_currency ?? ago(7), d30 = cg.price_change_percentage_30d_in_currency ?? ago(30);
  const col = (v) => (v > 0 ? C.up : v < 0 ? C.dn : C.tx2), font = (w, s) => `${w} ${s}px ${F}`;
  c.fillStyle = C.bg; c.fillRect(0, 0, W, H);
  // header
  if (cat) { c.save(); caRound(c, 64, 52, 44, 44, 11); c.clip(); c.drawImage(cat, 64, 52, 44, 44); c.restore(); }
  c.fillStyle = C.tx; c.font = font(650, 26); c.textBaseline = 'middle'; c.fillText('KMS Capital', 120, 75);
  const now = new Date(), stamp = now.toLocaleString(LANG === 'th' ? 'th-TH' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC';
  c.fillStyle = C.tx3; c.font = font(500, 20); c.textAlign = 'right'; c.fillText(stamp, W - 64, 75); c.textAlign = 'left';
  // coin
  if (lg) { c.save(); c.beginPath(); c.arc(64 + 34, 172, 34, 0, Math.PI * 2); c.clip(); c.drawImage(lg, 64, 138, 68, 68); c.restore(); }
  else { c.fillStyle = C.sf; c.beginPath(); c.arc(98, 172, 34, 0, Math.PI * 2); c.fill(); c.fillStyle = C.tx2; c.font = font(700, 28); c.textAlign = 'center'; c.fillText(t.symbol.slice(0, 1), 98, 173); c.textAlign = 'left'; }
  c.fillStyle = C.tx; c.font = font(700, 44); c.fillText(t.symbol, 150, 160);
  c.fillStyle = C.tx2; c.font = font(500, 22); c.fillText(t.name || '', 150, 196);
  c.fillStyle = C.tx; c.font = font(700, 76); const pTxt = px(t.price); c.fillText(pTxt, 64, 290);
  const pw = c.measureText(pTxt).width; c.font = font(650, 32); c.fillStyle = col(d24); c.fillText(pct(d24) + '  ' + XL('24h', '24 ชม.'), 64 + pw + 22, 296);
  // 30-day chart, closes of the last 30 days and the live price
  const k = (t.d1 || []).slice(-31).map((x) => x.c); if (t.price) k[k.length - 1] = t.price;
  const gx = 64, gy = 352, gw = W - 128, gh = 150;
  if (k.length > 2) {
    const lo = Math.min(...k), hi = Math.max(...k), sp = hi - lo || 1, X = (i) => gx + (i / (k.length - 1)) * gw, Y = (v) => gy + gh - ((v - lo) / sp) * gh, up = k[k.length - 1] >= k[0], lc = up ? C.up : C.dn;
    const g = c.createLinearGradient(0, gy, 0, gy + gh); g.addColorStop(0, lc + '33'); g.addColorStop(1, lc + '00');
    c.beginPath(); k.forEach((v, i) => (i ? c.lineTo(X(i), Y(v)) : c.moveTo(X(i), Y(v)))); c.lineTo(X(k.length - 1), gy + gh); c.lineTo(gx, gy + gh); c.closePath(); c.fillStyle = g; c.fill();
    c.beginPath(); k.forEach((v, i) => (i ? c.lineTo(X(i), Y(v)) : c.moveTo(X(i), Y(v)))); c.strokeStyle = lc; c.lineWidth = 3.5; c.lineJoin = 'round'; c.stroke();
    c.beginPath(); c.arc(X(k.length - 1), Y(k[k.length - 1]), 6, 0, Math.PI * 2); c.fillStyle = lc; c.fill();
    c.fillStyle = C.tx3; c.font = font(500, 17); c.fillText(XL('30 days', '30 วัน'), gx, gy - 14); c.textAlign = 'right'; c.fillText(`${px(lo)} – ${px(hi)}`, gx + gw, gy - 14); c.textAlign = 'left';
  }
  // stats
  const I = t.I || {}, P = I.plan || {}, stats = [[XL('7 days', '7 วัน'), pct(d7), col(d7)], [XL('30 days', '30 วัน'), pct(d30), col(d30)], [XL('Market cap', 'มูลค่าตลาด'), big(cg.market_cap), C.tx],
    [XL('Trend', 'เทรนด์'), I.trend ? T(I.trend) : '–', C.tx]];
  const bw = (W - 128 - 3 * 16) / 4;
  stats.forEach(([l, v, cl], i) => { const x = 64 + i * (bw + 16), y = 536; c.fillStyle = C.sf; caRound(c, x, y, bw, 76, 14); c.fill();
    c.fillStyle = C.tx3; c.font = font(500, 17); c.fillText(l, x + 18, y + 24); c.fillStyle = cl; c.font = font(650, 26); c.fillText(String(v), x + 18, y + 54); });
  c.fillStyle = C.tx3; c.font = font(500, 17); c.fillText('nongbirb.github.io/crypto-watch', 64, H - 28);
  c.textAlign = 'right'; c.fillText(XL('Live from public exchange data · not financial advice', 'ข้อมูลสดจากกระดานเทรด · ไม่ใช่คำแนะนำการลงทุน'), W - 64, H - 28); c.textAlign = 'left';
  void P;
  return cv;
}
const caBlob = (cv) => new Promise((ok) => cv.toBlob((b) => ok(b), 'image/png'));
function caClose() { const w = $('#shWrap'); if (w) w.remove(); document.documentElement.classList.remove('sr-lock'); if (CA.back && CA.back.focus) try { CA.back.focus(); } catch (e) { /* gone */ } }
async function shOpen(sym) {
  const t = tokBySym(sym); if (!t || !t.price) return toast(XL('Price not loaded yet', 'ยังไม่ได้ราคา'));
  caClose(); CA.back = document.activeElement;
  const w = document.createElement('div'); w.id = 'shWrap'; w.className = 'sr-wrap sh-wrap';
  w.innerHTML = `<div class="sr sh" role="dialog" aria-modal="true" aria-label="${esc(XL('Share as image', 'แชร์เป็นรูป'))}"><div class="sh-top"><b>${esc(XL('Share as image', 'แชร์เป็นรูป'))}</b><button type="button" class="icon-btn" data-shclose aria-label="${esc(XL('Close', 'ปิด'))}"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></button></div>
    <div class="sh-img"><div class="sk" style="aspect-ratio:16/9"></div></div><div class="sh-act"></div></div>`;
  document.body.appendChild(w); document.documentElement.classList.add('sr-lock');
  const cv = await shDraw(t), blob = await caBlob(cv); if (!$('#shWrap')) return;
  const url = URL.createObjectURL(blob), name = `kms-${sym.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.png`, file = new File([blob], name, { type: 'image/png' });
  const canShare = !!(navigator.canShare && navigator.canShare({ files: [file] })), canCopy = !!(navigator.clipboard && window.ClipboardItem);
  w.querySelector('.sh-img').innerHTML = `<img src="${url}" alt="${esc(`${sym} ${px(t.price)} ${pct(ch24(t))}`)}">`;
  w.querySelector('.sh-act').innerHTML = (canShare ? `<button type="button" class="btn pri" data-shgo="share">${esc(XL('Share', 'แชร์'))}</button>` : '')
    + (canCopy ? `<button type="button" class="btn" data-shgo="copy">${esc(XL('Copy image', 'คัดลอกรูป'))}</button>` : '')
    + `<a class="btn" href="${url}" download="${esc(name)}">${esc(XL('Download', 'ดาวน์โหลด'))}</a>`;
  CA.share = { file, blob, sym, t };
}
document.addEventListener('click', async (e) => {
  const w = $('#shWrap'); if (!w) return;
  if (e.target === w || e.target.closest('[data-shclose]')) return caClose();
  const b = e.target.closest('[data-shgo]'); if (!b || !CA.share) return;
  const { file, blob, sym, t } = CA.share;
  if (b.dataset.shgo === 'share') { try { await navigator.share({ files: [file], title: `${sym} ${px(t.price)}`, text: `${sym} ${px(t.price)} (${pct(ch24(t))} 24h) · KMS Capital https://nongbirb.github.io/crypto-watch/#/markets/${sym}` }); } catch (er) { /* cancelled */ } }
  else { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); toast(XL('Image copied', 'คัดลอกรูปแล้ว')); } catch (er) { toast(XL('Copy not allowed here: use Download', 'คัดลอกไม่ได้ในเบราว์เซอร์นี้ ใช้ดาวน์โหลดแทน')); } }
});

/* ---------- price alerts popover ---------- */
const alFmt = (v) => (v >= 1000 ? Math.round(v) : v >= 1 ? +v.toFixed(2) : +v.toPrecision(4));
function alBody(sym) {
  const t = tokBySym(sym), now = t && t.price, mine = ALERTS.filter((a) => a.sym === sym);
  const row = (a) => `<li class="${a.hit ? 'hit' : ''}"><span>${esc(a.dir === 'above' ? XL('Above', 'สูงกว่า') : XL('Below', 'ต่ำกว่า'))} <b class="num">${esc(px(a.px))}</b>${now && !a.hit ? ` <small class="mut">${esc(pct((a.px / now - 1) * 100, 1))}</small>` : ''}${a.hit ? ` <small class="mut">${esc(XL('hit', 'ถึงแล้ว'))} ${esc(new Date(a.hit).toLocaleString(LANG === 'th' ? 'th-TH' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</small>` : ''}</span><button type="button" class="link sm" data-aldel="${esc(a.id)}" aria-label="${esc(XL('Remove', 'ลบ'))}">${esc(XL('Remove', 'ลบ'))}</button></li>`;
  const perm = typeof Notification === 'undefined' ? XL('This browser has no notifications: you will see a message on the page.', 'เบราว์เซอร์นี้ไม่มีการแจ้งเตือน: จะเห็นข้อความบนหน้าเว็บแทน')
    : Notification.permission === 'denied' ? XL('Notifications are blocked for this site, so alerts show only on the page.', 'การแจ้งเตือนของเว็บนี้ถูกปิดไว้ จึงเห็นได้เฉพาะบนหน้าเว็บ') : '';
  return `<div class="al-h"><b>${esc(XL('Price alert', 'แจ้งเตือนราคา'))} · ${esc(sym)}</b><span class="mut num">${esc(XL('now', 'ตอนนี้'))} ${esc(px(now))}</span></div>
    <form class="al-f" data-alform="${esc(sym)}"><input id="alPx" class="num" type="text" inputmode="decimal" autocomplete="off" aria-label="${esc(XL('Alert price in USD', 'ราคาที่ต้องการให้เตือน (USD)'))}" value="${now ? alFmt(now * 1.02) : ''}"><button class="btn pri" type="submit">${esc(XL('Add', 'เพิ่ม'))}</button></form>
    <div class="al-q">${[-5, -2, 2, 5].map((p) => `<button type="button" class="chip" data-alq="${p}">${p > 0 ? '+' : '−'}${Math.abs(p)}%</button>`).join('')}</div>
    ${mine.length ? `<ul class="al-l">${mine.map(row).join('')}</ul>` : ''}
    <p class="al-n mut">${esc(XL('Works while this site is open in a tab, even in the background. Kept on this device only.', 'ทำงานขณะเปิดเว็บนี้ค้างไว้ในแท็บ (อยู่เบื้องหลังได้) · เก็บไว้ในเครื่องนี้เท่านั้น'))}${perm ? ' ' + esc(perm) : ''}</p>`;
}
function alPlace(pop, btn) {
  const r = btn.getBoundingClientRect(), w = Math.min(320, innerWidth - 24);
  pop.style.width = w + 'px'; pop.style.left = Math.max(12, Math.min(innerWidth - w - 12, r.right - w)) + 'px'; pop.style.top = (r.bottom + 8) + 'px';
}
function alOpen(sym, btn) {
  if (CA.pop && CA.pop.dataset.sym === sym) return alClose();
  alClose(); const p = document.createElement('div'); p.className = 'al-pop'; p.dataset.sym = sym; p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', XL('Price alert', 'แจ้งเตือนราคา'));
  p.innerHTML = alBody(sym); document.body.appendChild(p); CA.pop = p; CA.btn = btn; btn.setAttribute('aria-expanded', 'true'); alPlace(p, btn);
  const i = $('#alPx'); if (i && matchMedia('(pointer:fine)').matches) { i.focus(); i.select(); }
}
function alClose() { if (CA.pop) { CA.pop.remove(); CA.pop = null; } if (CA.btn) { CA.btn.setAttribute('aria-expanded', 'false'); CA.btn = null; } }
const alRedraw = () => { if (CA.pop) { CA.pop.innerHTML = alBody(CA.pop.dataset.sym); if (CA.btn && CA.btn.isConnected) alPlace(CA.pop, CA.btn); else alClose(); } };
document.addEventListener('submit', (e) => {
  const f = e.target.closest && e.target.closest('[data-alform]'); if (!f) return; e.preventDefault();
  const sym = f.dataset.alform, t = tokBySym(sym), v = parseFloat(String($('#alPx').value).replace(/[^0-9.]/g, ''));
  if (!(v > 0) || !t || !t.price) return toast(XL('Enter a price', 'ใส่ราคา'));
  if (Math.abs(v / t.price - 1) < 0.0005) return toast(XL('That is the current price: pick a price above or below it', 'ราคานี้คือราคาปัจจุบัน: เลือกราคาที่สูงหรือต่ำกว่า'));
  ALERTS.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), sym, px: v, dir: v > t.price ? 'above' : 'below', at: Date.now() }); alSave(); alRedraw();
  toast(XL(`Alert set: ${sym} ${v > t.price ? 'above' : 'below'} ${px(v)}`, `ตั้งเตือนแล้ว: ${sym} ${v > t.price ? 'สูงกว่า' : 'ต่ำกว่า'} ${px(v)}`));
  try { if (typeof Notification !== 'undefined' && Notification.permission === 'default') Notification.requestPermission().then(alRedraw); } catch (er) { /* old API */ }
});
document.addEventListener('click', (e) => {
  if (!CA.pop) return;
  const q = e.target.closest('[data-alq]'); if (q) { const t = tokBySym(CA.pop.dataset.sym); if (t && t.price) $('#alPx').value = alFmt(t.price * (1 + q.dataset.alq / 100)); return; }
  const d = e.target.closest('[data-aldel]'); if (d) { ALERTS = ALERTS.filter((a) => a.id !== d.dataset.aldel); alSave(); alRedraw(); return; }
  if (!CA.pop.contains(e.target) && !e.target.closest('[data-alert]')) alClose();
});
addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; if (CA.pop) { const b = CA.btn; alClose(); if (b) b.focus(); } else if ($('#shWrap')) caClose(); });
addEventListener('resize', () => { if (CA.pop && CA.btn) alPlace(CA.pop, CA.btn); });
addEventListener('scroll', () => { if (CA.pop && CA.btn) alPlace(CA.pop, CA.btn); }, { passive: true });
addEventListener('hashchange', alClose);
