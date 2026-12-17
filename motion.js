'use strict';
/* v105 motion engine. Everything here is decoration: no feature waits for an animation, and nothing is hidden unless it
   is revealed again on its own (scroll reveal falls back to visible after 1.5 s). Off when the system asks for reduced
   motion, and off under automated browsers (navigator.webdriver) so layout tests measure settled pages; localStorage
   cw-motion = '1' forces it on, '0' forces it off.
   - page change: the old page lifts away, the new page's blocks cascade in, rows ripple, hero numbers count up,
     line charts draw themselves and bars grow; a thin progress bar runs at the top until the page has its data;
   - a pill slides between the active items of the side menu and the phone tab bar (shared-element morph on page change);
   - tab bodies and other in-page switches slide in from the side you moved towards; only what actually changed animates;
   - live prices roll when they tick; sections below the fold rise in as you scroll to them;
   - accordions open and close with real height; menus spring open with their items staggered;
   - cards follow the cursor with a soft light, clickable cards lift; taps press in; light/dark spreads from the button. */
const MO = { win: 0, mode: 'nav', dir: 0, sig: null, done: new WeakSet(), last: null, roll: new WeakMap(), ind: {} };
const moPref = () => { try { return localStorage.getItem('cw-motion'); } catch (e) { return null; } };
const moOff = () => { const p = moPref(); if (p === '0') return true; if (p === '1') return false; try { if (matchMedia('(prefers-reduced-motion: reduce)').matches) return true; } catch (e) { return true; } return !!navigator.webdriver; };
const MO_ON = !moOff() && !!Element.prototype.animate;
const EASE = 'cubic-bezier(.16,1,.3,1)', EASE_IO = 'cubic-bezier(.65,0,.35,1)', SPRING = 'linear(0, .009, .035 2.1%, .141 4.4%, .723 12.9%, .938 16.7%, 1.017 19.8%, 1.051 22.9%, 1.058 26.4%, 1.042 31.3%, 1.007 41.1%, .994 49.4%, 1.001 74%, 1)';
if (MO_ON) document.documentElement.classList.add('mo-on');
const moNow = () => performance.now();
const inView = (r, pad = 0) => r.bottom > -pad && r.top < innerHeight + pad && r.width > 0 && r.height > 0;

/* ---------- route order, so a page change knows which way it moved ---------- */
const moIdx = (r) => { const L = (typeof NAV !== 'undefined' ? NAV : []).concat(typeof MORE !== 'undefined' ? MORE : []); const i = L.indexOf(r); return i < 0 ? 99 : i; };

/* ---------- 1) page change (route() calls moNav) ---------- */
function moNav(fn) {
  if (!MO_ON) return fn();
  const prev = MO.last, cur = typeof S !== 'undefined' ? S.route + (S.route === 'onchain' ? '/' + (S.sub || '') : '') : '';
  MO.dir = prev == null ? 0 : Math.sign(moIdx(String(cur).split('/')[0]) - moIdx(String(prev).split('/')[0])) || (cur !== prev ? 1 : 0);
  MO.last = cur; moOpen('nav', 3200); moBar.start();
  if (!document.startViewTransition || prev == null || prev === cur) { fn(); return; }
  const h = document.documentElement; h.dataset.moDir = MO.dir < 0 ? 'back' : 'fwd'; h.classList.add('mo-nav');
  try { const vt = document.startViewTransition(fn); vt.finished.finally(() => h.classList.remove('mo-nav')); }
  catch (e) { h.classList.remove('mo-nav'); fn(); }
}
function moOpen(mode, ms, dir = 0) { MO.mode = mode; MO.win = moNow() + ms; if (mode !== 'nav') MO.dir = dir; else MO.seen = []; }

/* ---------- 2) entrance: collect what was added to #main, then animate it in one batch ---------- */
const BLOCK = '.page-h,.card,.sec,section,.chips,.tabs,.lvtabs,.seg,.tbl-wrap,.dh,.what,.dmeta,.dlinks,.jstats>*,.bz-k,.wl-row,.jrow,.smhl,.empty,.hcard,.ncard,.n-item,.ev-card,.pcard,.ln-card,.kv>div,.lkv>div,.nhero,.bp-light,.gauge,.hm-gauge';
const ROWS = 'tbody>tr,.wl-row,.jrow,.smft-r,.bz-row,.ro-row,.n-item,li.nitem';
const NUMSEL = '.num,b,strong,.v,.big,.big2';
let moQ = [], moQT = 0;
function moQueue(nodes) { moQ.push(...nodes); if (!moQT) moQT = requestAnimationFrame(() => { moQT = 0; const q = moQ; moQ = []; moRun(q); }); }
function moSig(el) { return el.className + '|' + (el.textContent || '').trim().slice(0, 60); }
function moRun(added) {
  const m = document.getElementById('main'); if (!m) return;
  const blocks = [];
  for (const n of added) { if (!n.isConnected || n.nodeType !== 1 || !m.contains(n)) continue;
    if (n.matches(BLOCK)) blocks.push(n); n.querySelectorAll(BLOCK).forEach((e) => blocks.push(e)); }
  // keep the outermost new blocks; skip what already animated, what is inside an animated block, and (for in-page switches) what did not change
  const set = new Set(blocks), top = [];
  for (const b of blocks) { if (MO.done.has(b)) continue; let p = b.parentElement, inner = false; while (p && p !== m) { if (set.has(p) && !MO.done.has(p)) { inner = true; break; } p = p.parentElement; }
    if (inner) continue; if (MO.mode !== 'nav' && MO.sig && MO.sig.has(moSig(b))) continue; top.push(b); }
  if (!top.length) return;
  const rects = top.map((b) => b.getBoundingClientRect());
  const vis = [], below = [];
  top.forEach((b, i) => { const r = rects[i]; if (!r.width && !r.height) return; if (inView(r)) vis.push([b, r]); else if (r.top >= innerHeight) below.push(b); });
  vis.sort((a, b) => (a[1].top - b[1].top) || (a[1].left - b[1].left));
  // a page that re-renders once its data arrives: what lands where something already animated just fades in place (no second cascade)
  if (MO.mode === 'nav') { const sy = scrollY, again = (b, r) => (MO.seen || []).some((s) => s.c === b.className && Math.abs(s.t - (r.top + sy)) < 6 && Math.abs(s.l - r.left) < 6);
    for (let i = vis.length - 1; i >= 0; i--) { const [b, r] = vis[i]; if (again(b, r)) { vis.splice(i, 1); MO.done.add(b); b.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 380, easing: 'ease-out' }); moInner(b, 0); } }
    vis.forEach(([b, r]) => (MO.seen = MO.seen || []).push({ c: b.className, t: r.top + sy, l: r.left })); }
  const side = MO.mode === 'tab' && MO.dir;
  vis.slice(0, 26).forEach(([b], i) => moIn(b, Math.min(i, 14) * (MO.mode === 'nav' ? 55 : 35), side));
  vis.slice(26).forEach(([b]) => moIn(b, 14 * 55, side));
  below.slice(0, 60).forEach(moWatch);
}
function moIn(b, delay, side) {
  MO.done.add(b);
  const big = b.offsetHeight > 360, dy = big ? 18 : 26, from = side ? `translate3d(${side * 36}px,0,0)` : `translate3d(0,${dy}px,0) scale(${big ? 0.995 : 0.985})`;
  b.animate([{ opacity: 0, transform: from }, { opacity: 1, transform: 'none' }], { duration: side ? 520 : 760, delay, easing: EASE, fill: 'backwards' });
  moInner(b, delay);
}
function moInner(b, delay) {
  // rows ripple, numbers count up, lines draw, bars grow
  const rows = [...b.querySelectorAll(ROWS)].filter((r) => { const q = r.getBoundingClientRect(); return inView(q); }).slice(0, 18);
  rows.forEach((r, i) => { MO.done.add(r); r.animate([{ opacity: 0, transform: 'translate3d(0,10px,0)' }, { opacity: 1, transform: 'none' }], { duration: 560, delay: delay + 90 + i * 28, easing: EASE, fill: 'backwards' }); });
  moCount(b, delay + 120); moDraw(b, delay + 80); moBars(b, delay + 140);
}
/* below the fold: hide, then rise in when scrolled to (falls back to visible) */
const moIO = typeof IntersectionObserver !== 'undefined' ? new IntersectionObserver((es) => es.forEach((e) => { if (!e.isIntersecting) return; moIO.unobserve(e.target); const b = e.target; b.classList.remove('mo-hid'); MO.done.delete(b); moIn(b, 0, 0); }), { rootMargin: '0px 0px -6% 0px', threshold: 0.04 }) : null;
function moWatch(b) {
  if (!moIO || MO.done.has(b)) return; MO.done.add(b); b.classList.add('mo-hid'); moIO.observe(b);
  setTimeout(() => { if (b.classList.contains('mo-hid') && b.isConnected) { const r = b.getBoundingClientRect(); if (!inView(r)) return; moIO.unobserve(b); b.classList.remove('mo-hid'); } }, 1500);
}
addEventListener('scroll', () => { // anything still hidden that is already on screen (fast scroll, jump links) becomes visible
  if (!MO_ON) return; document.querySelectorAll('#main .mo-hid').forEach((b) => { if (!moIO) return; const r = b.getBoundingClientRect(); if (r.bottom < 0) { moIO.unobserve(b); b.classList.remove('mo-hid'); } }); }, { passive: true });

/* numbers: count up from zero, keeping the original format */
const NUMRX = /^([^\d]*?)(\d[\d,]*(?:\.\d+)?)([^\d]*)$/;
function moCount(root, delay) {
  let n = 0;
  for (const el of root.querySelectorAll(NUMSEL)) { if (n >= 14) break;
    if (el.childNodes.length !== 1 || el.firstChild.nodeType !== 3) continue;
    const t = el.textContent.trim(), m = t.match(NUMRX); if (!m || t.length > 16) continue;
    const fs = parseFloat(getComputedStyle(el).fontSize); if (fs < 17) continue;
    const r = el.getBoundingClientRect(); if (!inView(r)) continue;
    const raw = m[2], val = parseFloat(raw.replace(/,/g, '')), dec = (raw.split('.')[1] || '').length, comma = raw.includes(',');
    if (!isFinite(val) || val === 0) continue; n++;
    const fmt = (v) => { const s = v.toFixed(dec); if (!comma) return s; const [i, d] = s.split('.'); return i.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (d ? '.' + d : ''); };
    const w = el.getBoundingClientRect().width; el.style.minWidth = w + 'px'; el.style.display = getComputedStyle(el).display === 'inline' ? 'inline-block' : '';
    let last = m[1] + fmt(0) + m[3]; const t0 = moNow() + delay, D = 1100; MO.roll.set(el, moNow() + D + delay);
    el.textContent = last;
    const step = () => { if (el.textContent !== last) { el.style.minWidth = ''; return; } const k = Math.min(1, Math.max(0, (moNow() - t0) / D)), e = 1 - Math.pow(1 - k, 4);
      last = k >= 1 ? t : m[1] + fmt(val * e) + m[3]; el.textContent = last; if (k < 1) requestAnimationFrame(step); else el.style.minWidth = ''; };
    requestAnimationFrame(step);
  }
}
/* line charts draw themselves */
function moDraw(root, delay) {
  let n = 0;
  for (const p of root.querySelectorAll('svg path, svg polyline, svg line')) { if (n >= 24) break;
    const cs = getComputedStyle(p); if (cs.stroke === 'none' || (cs.fill !== 'none' && p.tagName !== 'line') || cs.strokeDasharray !== 'none' || !p.getTotalLength) continue;
    let L; try { L = p.getTotalLength(); } catch (e) { continue; } if (!(L > 30)) continue;
    const r = p.getBoundingClientRect(); if (!inView(r) || r.width < 30) continue; n++;
    p.style.strokeDasharray = L; p.animate([{ strokeDashoffset: L }, { strokeDashoffset: 0 }], { duration: 1300, delay, easing: EASE_IO, fill: 'backwards' }).finished.then(() => { p.style.strokeDasharray = ''; }, () => { p.style.strokeDasharray = ''; });
  }
}
/* bars grow from their start */
function moBars(root, delay) {
  let i = 0;
  for (const e of root.querySelectorAll('[style*="width:"],[style*="width: "]')) { if (i >= 40) break;
    const c = ((e.className && e.className.baseVal === undefined ? e.className : '') + ' ' + (e.parentElement && typeof e.parentElement.className === 'string' ? e.parentElement.className : '')).toLowerCase();
    if (!/bar|fill|meter|track|prog|lsb|gauge/.test(c)) continue;
    const r = e.getBoundingClientRect(); if (r.height > 28 || r.width < 3 || !inView(r)) continue; i++;
    e.animate([{ transform: 'scaleX(0)', transformOrigin: 'left center' }, { transform: 'scaleX(1)', transformOrigin: 'left center' }], { duration: 900, delay: delay + i * 18, easing: EASE, fill: 'backwards' });
  }
}

/* ---------- 6) progress bar at the top while a page gathers its data ---------- */
const moBar = (() => {
  let el = null, t = 0, st = 0;
  const get = () => { if (!el) { el = document.createElement('div'); el.id = 'moBar'; el.setAttribute('aria-hidden', 'true'); document.body.appendChild(el); } return el; };
  return {
    start() { if (!MO_ON) return; const b = get(); clearTimeout(t); st = moNow(); b.getAnimations().forEach((a) => a.cancel());
      b.animate([{ opacity: 1, transform: 'scaleX(0)' }, { opacity: 1, transform: 'scaleX(.72)' }], { duration: 1600, easing: 'cubic-bezier(.1,.7,.2,1)', fill: 'forwards' });
      t = setTimeout(() => this.done(), 5000); },
    done() { if (!el || !st) return; const wait = Math.max(0, 260 - (moNow() - st)); st = 0; clearTimeout(t);
      t = setTimeout(() => { const cur = getComputedStyle(el).transform; el.getAnimations().forEach((a) => a.cancel());
        el.animate([{ opacity: 1, transform: cur === 'none' ? 'scaleX(.72)' : cur }, { opacity: 1, transform: 'scaleX(1)', offset: 0.55 }, { opacity: 0, transform: 'scaleX(1)' }], { duration: 520, easing: 'ease-out', fill: 'forwards' }); }, wait); },
  };
})();

/* 2) sliding highlight. Pages re-render their controls on click, so the old element is gone by the time the new one is
   selected: remember where the highlight was (screen rect + the group's place in the DOM), then, once the new selection
   is drawn, slide a copy of the highlight from the old place to the new one. */
const MO_ATTR = ['aria-pressed', 'aria-selected', 'aria-current'];
const moSel = (el, a) => { const v = el.getAttribute(a); return a === 'aria-current' ? !!v && v !== 'false' : v === 'true'; };
const moPath = (el) => { const p = []; for (let n = el; n && n !== document.body; n = n.parentElement) { const par = n.parentElement; if (!par) break; p.unshift([...par.children].indexOf(n)); } return p; };
const moAt = (p) => { let n = document.body; for (const i of p) { n = n && n.children[i]; if (!n) return null; } return n; };
function moGroup(t) {
  for (const a of MO_ATTR) {
    const it = t.closest(`[${a}]`); if (!it || !it.parentElement) continue;
    const g = it.parentElement, items = [...g.children].filter((c) => c.hasAttribute(a)); if (items.length < 2) continue;
    const cur = items.find((c) => moSel(c, a)); if (!cur || cur === it) return null;
    return { a, g, cur };
  }
  return null;
}
function moStyle(el) { // the visible part of a selected item's highlight, or null when it has none (e.g. icon colour only)
  const s = getComputedStyle(el), clear = (c) => !c || c === 'transparent' || /rgba\([^)]*,\s*0\)$/.test(c);
  const bg = clear(s.backgroundColor) ? null : s.backgroundColor, sh = s.boxShadow !== 'none' ? s.boxShadow : null;
  const bb = parseFloat(s.borderBottomWidth) > 0 && !clear(s.borderBottomColor) && (!(parseFloat(s.borderTopWidth) > 0) || s.borderBottomColor !== s.borderTopColor) ? `${s.borderBottomWidth} solid ${s.borderBottomColor}` : null;
  const bd = parseFloat(s.borderTopWidth) > 0 && !clear(s.borderTopColor) && !bb ? `${s.borderTopWidth} solid ${s.borderTopColor}` : null;
  return bg || sh || bb || bd ? { bg, sh, bb, bd, r: s.borderRadius } : null;
}
document.addEventListener('click', (e) => {
  if (!MO_ON || e.button) return;
  if (e.target.closest('#sideNav,#tabBar')) return;
  if (e.target.closest('[data-theme]')) return; // the whole page is cross-fading then
  const g = moGroup(e.target); if (!g) return;
  const st = moStyle(g.cur); if (!st) return;
  MO.pend = { path: moPath(g.g), a: g.a, n: g.g.children.length, from: g.cur.getBoundingClientRect(), st, t: performance.now() };
  let tries = 0; const look = () => { if (!MO.pend || ++tries > 14) { MO.pend = null; return; } if (!moSlide()) requestAnimationFrame(look); };
  requestAnimationFrame(look);
}, true);
function moSlide() {
  const P = MO.pend, g = moAt(P.path); if (!g || g.children.length !== P.n) return false;
  const cur = [...g.children].find((c) => c.hasAttribute(P.a) && moSel(c, P.a)); if (!cur) return false;
  const to = cur.getBoundingClientRect(); if (Math.abs(to.left - P.from.left) < 1 && Math.abs(to.top - P.from.top) < 1) return false; // not re-drawn yet
  MO.pend = null;
  if (!to.width || to.bottom < 0 || to.top > innerHeight) return true;
  const gr = g.getBoundingClientRect(), cs = getComputedStyle(g);
  const ox = gr.left + g.clientLeft - g.scrollLeft, oy = gr.top + g.clientTop - g.scrollTop;
  const gh = document.createElement('i'); gh.className = 'mo-ghost'; gh.setAttribute('aria-hidden', 'true');
  Object.assign(gh.style, { left: (P.from.left - ox) + 'px', top: (P.from.top - oy) + 'px', width: P.from.width + 'px', height: P.from.height + 'px', borderRadius: P.st.r,
    background: P.st.bg || 'transparent', boxShadow: P.st.sh || 'none', borderBottom: P.st.bb || 'none', border: P.st.bd || undefined });
  if (cs.position === 'static') g.classList.add('mo-rel'); g.classList.add('mo-grp'); cur.classList.add('mo-hold'); g.prepend(gh);
  const dx = to.left - P.from.left, dy = to.top - P.from.top;
  const an = gh.animate([{ transform: 'translate(0,0)', width: P.from.width + 'px', height: P.from.height + 'px' }, { transform: `translate(${dx}px,${dy}px)`, width: to.width + 'px', height: to.height + 'px' }], { duration: 560, easing: SPRING, fill: 'forwards' });
  const done = () => { gh.remove(); cur.classList.remove('mo-hold'); g.classList.remove('mo-grp', 'mo-rel'); };
  an.onfinish = done; an.oncancel = done; setTimeout(done, 900);
  return true;
}


/* ---------- 3) watch #main: entrances in a window after a navigation or a tab switch; live prices roll ---------- */
(function moWatchMain() {
  const m = document.getElementById('main'); if (!m || !MO_ON) return;
  new MutationObserver((ms) => {
    const open = moNow() < MO.win, add = [];
    for (const r of ms) {
      if (r.type === 'childList') { if (open) r.addedNodes.forEach((n) => { if (n.nodeType === 1) add.push(n); });
        const t = r.target; if (t.nodeType === 1 && t.matches && t.matches('[data-px],[data-ch]')) moRoll(t); }
      else if (r.type === 'characterData') { const t = r.target.parentElement; if (t && t.matches('[data-px],[data-ch]')) moRoll(t); }
    }
    if (add.length) moQueue(add);
    if (!m.querySelector('.sk')) moBar.done();
  }).observe(m, { childList: true, subtree: true, characterData: true });
  // first paint
  MO.win = moNow() + 3200; MO.mode = 'nav'; moBar.start(); requestAnimationFrame(() => { if (m.firstElementChild) moQueue([m.firstElementChild]); if (!m.querySelector('.sk')) moBar.done(); });
})();
function moRoll(el) {
  const t = moNow(), l = MO.roll.get(el) || 0; if (t - l < 900) return; MO.roll.set(el, t);
  if (getComputedStyle(el).display === 'inline') el.style.display = 'inline-block';
  el.animate([{ transform: 'translate3d(0,.42em,0)', opacity: 0.25, filter: 'blur(2px)' }, { transform: 'none', opacity: 1, filter: 'blur(0)' }], { duration: 420, easing: EASE });
}

/* ---------- 4) in-page switches: tabs slide in from the side you moved to; other clicks animate only what changed ---------- */
document.addEventListener('click', (e) => {
  if (!MO_ON || e.button) return; const m = document.getElementById('main'); if (!m || !m.contains(e.target)) return;
  const c = e.target.closest('button,a[href^="#"],[role=tab],summary,[data-sel],[data-tab]'); if (!c || c.closest('details>summary') === c) return;
  if (c.tagName === 'A' && c.getAttribute('href').startsWith('#/')) return; // a page change: route() handles it
  MO.sig = new Set([...m.querySelectorAll(BLOCK)].map(moSig));
  const tab = c.closest('[role=tab],.tab,.lvtab,[data-tab]');
  let dir = 0; if (tab && tab.parentElement) { const sib = [...tab.parentElement.children], cur = sib.findIndex((x) => x.getAttribute('aria-selected') === 'true' || x.getAttribute('aria-pressed') === 'true' || x.classList.contains('on')); dir = Math.sign(sib.indexOf(tab) - cur); }
  moOpen(tab ? 'tab' : 'pick', 1400, dir);
}, true);

/* ---------- 5) the sliding pill in the side menu and the phone tab bar ---------- */
function moPill(nav, sel, cls) {
  if (!nav) return;
  const place = () => {
    const act = [...nav.querySelectorAll(sel)].pop(); let p = nav.querySelector(':scope>.' + cls);
    if (!p) { p = document.createElement('i'); p.className = cls; p.setAttribute('aria-hidden', 'true'); nav.prepend(p); const o = MO.ind[cls]; if (o) { p.style.cssText = o + ';transition:none'; p.getBoundingClientRect(); p.style.transition = ''; } }
    if (!act) { p.style.opacity = '0'; return; }
    const nr = nav.getBoundingClientRect(), ic = cls === 'mo-tpill' && act.querySelector('svg'), r = (ic || act).getBoundingClientRect(), px = ic ? 16 : 0, py = ic ? 5 : 0;
    const s = `opacity:1;width:${r.width + px * 2}px;height:${r.height + py * 2}px;transform:translate3d(${r.left - nr.left - px + nav.scrollLeft}px,${r.top - nr.top - py + nav.scrollTop}px,0)`;
    if (p.dataset.s !== s) { p.style.cssText = s; p.dataset.s = s; } MO.ind[cls] = s;
    if (ic && MO.popFor !== MO.last) { MO.popFor = MO.last; ic.animate([{ transform: 'scale(.7) translateY(2px)' }, { transform: 'none' }], { duration: 620, easing: SPRING }); }
  };
  new MutationObserver(place).observe(nav, { childList: true });
  addEventListener('resize', place, { passive: true }); requestAnimationFrame(place);
}
if (MO_ON) { moPill(document.getElementById('sideNav'), 'a[aria-current=page]', 'mo-spill'); moPill(document.getElementById('tabBar'), 'a[aria-current=page],.tb-more.on', 'mo-tpill'); }

/* ---------- 7) accordions open and close with real height ---------- */
document.addEventListener('click', (e) => {
  if (!MO_ON) return; const s = e.target.closest('summary'); if (!s || e.defaultPrevented) return; const d = s.parentElement; if (!d || d.tagName !== 'DETAILS' || d.dataset.moBusy) return;
  if (d.closest('.ui-help') && d.classList.contains('ui-help')) return; // the small "?" popovers keep their own look
  e.preventDefault(); d.dataset.moBusy = '1';
  const h0 = d.offsetHeight, sh = s.offsetHeight + parseFloat(getComputedStyle(d).paddingTop) + parseFloat(getComputedStyle(d).paddingBottom);
  const fin = () => { d.style.height = ''; d.style.overflow = ''; delete d.dataset.moBusy; };
  if (!d.open) { d.open = true; const h1 = d.offsetHeight; d.style.overflow = 'hidden';
    d.animate([{ height: h0 + 'px' }, { height: h1 + 'px' }], { duration: Math.min(700, 280 + h1 * 0.35), easing: EASE }).onfinish = fin;
    [...d.children].filter((c) => c !== s).forEach((c, i) => c.animate([{ opacity: 0, transform: 'translate3d(0,-6px,0)' }, { opacity: 1, transform: 'none' }], { duration: 480, delay: 60 + i * 40, easing: EASE, fill: 'backwards' })); }
  else { d.style.overflow = 'hidden'; const a = d.animate([{ height: h0 + 'px' }, { height: sh + 'px' }], { duration: Math.min(520, 220 + h0 * 0.25), easing: EASE_IO }); a.onfinish = () => { d.open = false; fin(); }; a.oncancel = fin; }
}, true);

/* ---------- 8) menus spring open, their items cascade ---------- */
function moMenu(el, origin) {
  if (!el || !MO_ON) return;
  new MutationObserver(() => { if (el.hidden) return; el.style.transformOrigin = origin;
    el.animate([{ opacity: 0, transform: 'scale(.94) translate3d(0,-6px,0)', filter: 'blur(4px)' }, { opacity: 1, transform: 'none', filter: 'blur(0)' }], { duration: 460, easing: SPRING });
    [...el.querySelectorAll(':scope>a,:scope>.gm-sep,:scope>.gm-row,:scope>button,.bell-item,li')].slice(0, 24).forEach((c, i) => c.animate([{ opacity: 0, transform: 'translate3d(0,6px,0)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: 40 + i * 16, easing: EASE, fill: 'backwards' })); })
    .observe(el, { attributes: true, attributeFilter: ['hidden'] });
}
moMenu(document.getElementById('gearMenu'), 'top left'); moMenu(document.getElementById('langMenu'), 'top right'); moMenu(document.getElementById('bellPanel'), 'top right');

/* ---------- 9) cursor light on cards (desktop), press feedback everywhere ---------- */
if (MO_ON && matchMedia('(hover:hover) and (pointer:fine)').matches) {
  let spot = null;
  document.addEventListener('pointermove', (e) => { const c = e.target.closest && e.target.closest('#main .card'); if (spot && spot !== c) { spot.classList.remove('mo-spot'); spot = null; } if (!c) return;
    const r = c.getBoundingClientRect(); c.style.setProperty('--mx', (e.clientX - r.left) + 'px'); c.style.setProperty('--my', (e.clientY - r.top) + 'px'); if (spot !== c) { c.classList.add('mo-spot'); spot = c; } }, { passive: true });
}
const MO_PRESS = 'button,.btn,.chip,.tab,[role=button],.hcard,.bz-h,.icon-btn,.tabbar a,.nav a,.subitems a,.gear-menu a,.ncard,tbody tr[data-sel],tbody tr[data-dnsel],.wl-row a';
document.addEventListener('pointerdown', (e) => {
  if (!MO_ON || e.button) return; const el = e.target.closest(MO_PRESS); if (!el || el.disabled || el.closest('svg,canvas,.no-press')) return;
  const w = el.getBoundingClientRect().width, k = w > 420 ? 0.992 : w > 160 ? 0.975 : 0.93;
  const a = el.animate([{ scale: 1 }, { scale: k }], { duration: 120, easing: 'ease-out', fill: 'forwards' });
  const up = () => { removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true); el.animate([{ scale: k }, { scale: 1 }], { duration: 520, easing: SPRING }); a.cancel(); };
  addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
}, { passive: true });

/* ---------- 10) light / dark: the new theme spreads in a circle from the button ---------- */
let moLastPt = { x: innerWidth - 40, y: 40 };
document.addEventListener('pointerdown', (e) => { moLastPt = { x: e.clientX, y: e.clientY }; }, { capture: true, passive: true });
function moTheme(fn) {
  if (!MO_ON || !document.startViewTransition) return fn();
  const { x, y } = moLastPt, r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)), h = document.documentElement;
  h.classList.add('mo-theme'); const vt = document.startViewTransition(fn);
  vt.ready.then(() => h.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] }, { duration: 820, easing: EASE_IO, pseudoElement: '::view-transition-new(root)' })).catch(() => {});
  vt.finished.finally(() => h.classList.remove('mo-theme'));
}
if (typeof module !== 'undefined') module.exports = { NUMRX, moIdx };
