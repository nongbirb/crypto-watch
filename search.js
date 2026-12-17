/* KMS Capital – search (v111): one box for coins, a coin's sections and every page. Opens from the header button, Ctrl+K / Cmd+K or "/".
   Arrow keys move, Enter opens, Esc closes. Recent picks are kept on this device only. */
'use strict';
const SR = { open: false, items: [], i: 0, back: null };
const SR_KW = { // extra words each page answers to (English and Thai)
  markets: 'price chart coin watch ราคา กราฟ เหรียญ', screener: 'scan filter find coins momentum สแกน คัดกรอง', smart: 'whale wallet hyperliquid lighter top traders วาฬ กระเป๋า',
  onchain: 'chain tvl fees stablecoin เชน', calendar: 'events fomc cpi unlock schedule ปฏิทิน อีเวนต์', bigpicture: 'macro fed rates dxy liquidity m2 มาโคร ดอกเบี้ย',
  breadth: 'market health breadth สุขภาพตลาด', rotation: 'sector rotation narrative หมุนเวียน', defimap: 'defi protocols yields', delta: 'delta neutral funding basis',
  journal: 'trades notes บันทึก', reports: 'weekly report รายงาน', record: 'track record accuracy ผลงาน', learn: 'guide glossary help เรียนรู้ คู่มือ',
  watchlist: 'add remove coins my list รายการ', status: 'data freshness health cross-check feeds สถานะ', settings: 'theme language preferences ตั้งค่า', portfolio: 'holdings พอร์ต',
};
const SR_TABS = { chart: 'indicators rsi macd', pat: 'patterns', plan: 'trade plan entry stop target', lev: 'leverage liquidation heatmap open interest funding', flow: 'order flow taker book premium cvd', pos: 'positioning long short ratio', opt: 'options deribit max pain iv skew' };
const srNorm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').trim();
function srScore(q, title, keys) {
  const t = srNorm(title), k = srNorm(keys); if (!q) return 1;
  if (t === q) return 100; if (t.startsWith(q)) return 80;
  if (t.split(/[\s·/]+/).some((w) => w.startsWith(q))) return 60; if (t.includes(q)) return 45;
  const words = q.split(/\s+/); if (words.every((w) => t.includes(w) || k.includes(w))) return 35;
  return 0;
}
const srBoth = (k, sub) => { const g = (L) => { const d = (typeof I18N !== 'undefined' && I18N[L]) || {}; return sub ? (d[sub] || {})[k] : d[k]; }; return [g('en'), g('th')].filter(Boolean).join(' '); };
function srAll() {
  const out = [], hasOpt = (s) => typeof OPT_COINS !== 'undefined' && OPT_COINS[s];
  (S.cfg || []).forEach((t) => {
    const sub = t.price ? `${px(t.price)} · ${pct(ch24(t))}` : (t.name || ''), coin = t.symbol + ' ' + (t.name || '');
    out.push({ kind: 'coin', id: 'c:' + t.symbol, title: `${t.symbol} · ${t.name || t.symbol}`, keys: coin, sub, sym: t.symbol, logo: t });
    Object.keys(SR_TABS).forEach((k) => { if (k === 'opt' && !hasOpt(t.symbol)) return;
      out.push({ kind: 'tab', id: 'c:' + t.symbol + ':' + k, title: `${t.symbol} · ${T('tabs')[k] || k}`, coin, part: srBoth(k, 'tabs') + ' ' + SR_TABS[k], sub: XL('Coin page section', 'ส่วนในหน้าเหรียญ'), sym: t.symbol, tab: k, logo: t }); });
  });
  out.push({ kind: 'act', id: 'a:report', title: XL('Report a problem', 'แจ้งปัญหา'), keys: 'report problem bug issue feedback error แจ้งปัญหา บั๊ก ผิดพลาด', sub: 'GitHub', act: 'report', icon: 'status' });
  ROUTES.forEach((r) => {
    if (r === 'onchain') ['chains', 'flows', 'health', 'bridges'].forEach((s) => out.push({ kind: 'page', id: 'p:onchain/' + s, title: `${T('onchain')} · ${T(s)}`, keys: srBoth('onchain') + ' ' + srBoth(s) + ' ' + SR_KW.onchain + ' ' + s, sub: XL('Page', 'หน้า'), href: '#/onchain/' + s, icon: 'onchain' }));
    else out.push({ kind: 'page', id: 'p:' + r, title: T(r), keys: srBoth(r) + ' ' + r + ' ' + (SR_KW[r] || ''), sub: XL('Page', 'หน้า'), href: '#/' + r, icon: r });
  });
  return out;
}
const srRecent = () => { try { return JSON.parse(localStorage.getItem('cw-srch') || '[]'); } catch (e) { return []; } };
/* a coin section matches only when the words name both the coin and the section ("btc options", "eth lev"); typing only a coin shows the coin */
function srTabScore(q, x) {
  const c = srNorm(x.coin), p = srNorm(x.part), words = q.split(/\s+/), hit = (s, w) => s.split(/\s+/).some((y) => y.startsWith(w)) || (w.length > 2 && s.includes(w));
  let coin = 0, part = 0; for (const w of words) { if (hit(c, w)) coin++; else if (hit(p, w)) part++; else return 0; }
  return part ? 40 + (coin ? 25 : 0) : 0;
}
function srFind(qRaw) {
  const q = srNorm(qRaw), all = srAll();
  if (!q) { const rec = srRecent().map((id) => all.find((x) => x.id === id)).filter(Boolean);
    const coins = all.filter((x) => x.kind === 'coin'), pages = all.filter((x) => x.kind === 'page' && ['screener', 'smart', 'calendar', 'bigpicture', 'status'].includes(x.id.slice(2)));
    const seen = new Set(); return [...rec, ...coins.slice(0, 6), ...pages].filter((x) => !seen.has(x.id) && seen.add(x.id)).slice(0, 12); }
  return all.map((x) => ({ x, s: x.kind === 'tab' ? srTabScore(q, x) : srScore(q, x.title, x.keys) + (x.kind === 'coin' ? 5 : 0) }))
    .filter((r) => r.s > 10).sort((a, b) => b.s - a.s).slice(0, 14).map((r) => r.x);
}
function srRow(x, i) {
  const ic = x.logo && typeof logo === 'function' ? logo(x.logo, 'sm') : `<span class="sr-ic">${svg(x.icon && ICONS[x.icon] ? x.icon : 'markets', 16)}</span>`;
  return `<li role="option" id="sr${i}" class="sr-it${i === SR.i ? ' on' : ''}" aria-selected="${i === SR.i}" data-sri="${i}">${ic}<span class="sr-t">${esc(x.title)}</span><span class="sr-s">${esc(x.sub || '')}</span></li>`;
}
function srDraw() {
  const q = $('#srQ'), L = $('#srL'); if (!q || !L) return;
  SR.items = srFind(q.value); if (SR.i >= SR.items.length) SR.i = 0;
  L.innerHTML = SR.items.length ? SR.items.map(srRow).join('') : `<li class="sr-none">${esc(XL('Nothing found. Coins not on your watchlist can be added on the Watchlist page.', 'ไม่พบ · เหรียญที่ไม่อยู่ในรายการ เพิ่มได้ที่หน้ารายการเหรียญ'))}</li>`;
  q.setAttribute('aria-activedescendant', SR.items.length ? 'sr' + SR.i : '');
  const on = L.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' });
}
function srOpen() {
  if (SR.open) return; SR.open = true; SR.i = 0; SR.back = document.activeElement;
  const w = document.createElement('div'); w.id = 'srWrap'; w.className = 'sr-wrap';
  w.innerHTML = `<div class="sr" role="dialog" aria-modal="true" aria-label="${esc(XL('Search', 'ค้นหา'))}"><div class="sr-in"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M16 16l4.5 4.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
    <input id="srQ" type="search" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="true" aria-controls="srL" placeholder="${esc(XL('Search coins and pages', 'ค้นหาเหรียญและหน้า'))}"><kbd class="sr-esc" data-srclose>Esc</kbd></div>
    <ul id="srL" class="sr-l" role="listbox"></ul><div class="sr-ft mut">${esc(XL('↑ ↓ to move · Enter to open · Ctrl K any time', '↑ ↓ เลื่อน · Enter เปิด · กด Ctrl K ได้ทุกหน้า'))}</div></div>`;
  document.body.appendChild(w); document.documentElement.classList.add('sr-lock');
  const q = $('#srQ'); q.addEventListener('input', () => { SR.i = 0; srDraw(); }); srDraw(); q.focus();
}
function srClose(restore = true) {
  const w = $('#srWrap'); if (!w) return; SR.open = false; w.remove(); document.documentElement.classList.remove('sr-lock');
  if (restore && SR.back && SR.back.focus) try { SR.back.focus(); } catch (e) { /* gone */ }
}
function srGo(x) {
  if (!x) return; try { localStorage.setItem('cw-srch', JSON.stringify([x.id, ...srRecent().filter((y) => y !== x.id)].slice(0, 5))); } catch (e) { /* private mode */ }
  srClose(false);
  if (x.act === 'report' && typeof reportURL === 'function') { window.open(reportURL(), '_blank', 'noopener'); return; }
  if (x.href) { if (location.hash === x.href) route(); else location.hash = x.href; return; }
  if (x.tab) S.tab = x.tab;
  const h = '#/markets/' + x.sym;
  if (location.hash === h || (S.route === 'markets' && S.sel === x.sym)) { if (S.sel !== x.sym) select(x.sym); else renderDetail(); const d = $('#detail'); if (d) d.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  else location.hash = h;
}
document.addEventListener('keydown', (e) => {
  if (!SR.open) return;
  if (e.key === 'Escape') { e.preventDefault(); srClose(); }
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = SR.items.length; if (n) { SR.i = (SR.i + (e.key === 'ArrowDown' ? 1 : n - 1)) % n; srDraw(); } }
  else if (e.key === 'Enter') { e.preventDefault(); srGo(SR.items[SR.i]); }
  else if (e.key === 'Tab') e.preventDefault();
});
document.addEventListener('click', (e) => {
  if (!SR.open) return; const it = e.target.closest('[data-sri]');
  if (it) return srGo(SR.items[+it.dataset.sri]);
  if (e.target.closest('[data-srclose]') || e.target.id === 'srWrap') srClose();
});
document.addEventListener('mousemove', (e) => { if (!SR.open) return; const it = e.target.closest && e.target.closest('[data-sri]'); if (it && +it.dataset.sri !== SR.i) { SR.i = +it.dataset.sri; $$('#srL .sr-it').forEach((x, i) => { x.classList.toggle('on', i === SR.i); x.setAttribute('aria-selected', i === SR.i); }); $('#srQ').setAttribute('aria-activedescendant', 'sr' + SR.i); } });
