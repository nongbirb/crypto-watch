'use strict';
/* v104 motion layer: small, calm feedback so a tap never looks like nothing happened.
   - pages fade up when you change page (also when a lazy page arrives a moment later);
   - the highlight of a segmented control, tab row, filter chips or the side menu slides to what you picked;
   - buttons, chips and cards press in slightly;
   - switching light/dark spreads from the button you pressed (View Transitions, where supported).
   Only opacity and transforms are animated; nothing waits for an animation, and "reduce motion" turns all of it off. */
const MO = { navAt: 0, pend: null };
const moOff = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return true; } };
const moEase = 'cubic-bezier(.2,.8,.2,1)';

/* 1) page enter: route() and the lazy page loaders replace #main's first child; animate the new one */
function moEnter(el) { if (!el || moOff() || !el.animate) return; el.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: moEase }); }
addEventListener('hashchange', () => { MO.navAt = Date.now(); });
(function moWatchMain() {
  const m = document.getElementById('main'); if (!m || typeof MutationObserver === 'undefined') return;
  let last = m.firstElementChild;
  new MutationObserver(() => { const f = m.firstElementChild; if (f && f !== last) { last = f; if (Date.now() - MO.navAt < 2500) moEnter(f); } }).observe(m, { childList: true });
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
  if (moOff() || e.button) return;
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
  const an = gh.animate([{ transform: 'translate(0,0)', width: P.from.width + 'px', height: P.from.height + 'px' }, { transform: `translate(${dx}px,${dy}px)`, width: to.width + 'px', height: to.height + 'px' }], { duration: 280, easing: moEase, fill: 'forwards' });
  const done = () => { gh.remove(); cur.classList.remove('mo-hold'); g.classList.remove('mo-grp', 'mo-rel'); };
  an.onfinish = done; an.oncancel = done; setTimeout(done, 600);
  return true;
}

/* 3) press: a quick scale on the individual "scale" property, so existing transforms and transitions are untouched */
const MO_PRESS = 'button,.btn,.chip,.tab,[role=button],.hcard,.bz-h,.icon-btn,.tabbar a,.nav a,.subitems a,.subnav a,.gear-menu a,.ln-card>summary,.ncard';
document.addEventListener('pointerdown', (e) => {
  if (moOff() || e.button) return; const el = e.target.closest(MO_PRESS); if (!el || el.disabled || el.closest('svg,canvas,.no-press')) return;
  const w = el.getBoundingClientRect().width, k = w > 420 ? 0.992 : w > 160 ? 0.98 : 0.95;
  const a = el.animate ? el.animate([{ scale: 1 }, { scale: k }], { duration: 90, easing: 'ease-out', fill: 'forwards' }) : null; if (!a) return;
  const up = () => { removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true); el.animate([{ scale: k }, { scale: 1 }], { duration: 220, easing: moEase }); a.cancel(); };
  addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
}, { passive: true });

/* 4) light / dark: the new theme spreads in a circle from the button (Chrome, Edge, Safari 18+); elsewhere it just switches */
let moLast = { x: innerWidth - 40, y: 40 };
document.addEventListener('pointerdown', (e) => { moLast = { x: e.clientX, y: e.clientY }; }, { capture: true, passive: true });
function moTheme(fn) {
  if (moOff() || !document.startViewTransition) return fn();
  const { x, y } = moLast, r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const vt = document.startViewTransition(fn);
  vt.ready.then(() => document.documentElement.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] }, { duration: 520, easing: moEase, pseudoElement: '::view-transition-new(root)' })).catch(() => {});
}
if (typeof module !== 'undefined') module.exports = { moStyle, moPath };
