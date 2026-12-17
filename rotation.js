/* KMS Capital – Rotation (v78, v79): which coins are getting stronger or weaker, as a relative rotation graph.
   Lenses: "vs BTC" = price / BTC; "Alpha" = the part of each day's move BTC does not explain (return − beta × BTC's return, beta from the
   previous 60 days), the "residual momentum" professionals use. Data: data/rotation.json (scripts/build_rotation.mjs, GitHub Action).
   Every number comes from that file except the live price in the hover window (exchange ticker; the hourly CoinGecko price if it fails).
   v79: every coin is a logo (no names on the chart; point at one for its window), a strip above the chart says what is compared,
   5-day tails fade towards the oldest day, zoom (wheel / pinch / buttons) and pan (drag), double-click resets.
   v82: hourly live head. data/rotation-live.json (same Action, every hour) holds each coin's point with the bar still forming (today; this
   week in the weekly view). When it sits on the same closed bars as rotation.json and is under 3 hours old, it becomes the coin's newest
   tail point (dashed last step, "not closed yet" in the window), and the lists follow it. The "Live" pill switches back to closed bars only. */
const RO = { d: null, err: '', req: null, sel: null, hov: null, list: 'top', px: {}, hp: null, z: { k: 1, cx: 100, cy: 100 }, ...(() => { try { return JSON.parse(localStorage.getItem('cw-rot') || '{}'); } catch (e) { return {}; } })() };
RO.tf = RO.tf === 'w' ? 'w' : 'd'; RO.lv = RO.lv !== false; Object.assign(RO, { all: false, expOpen: false, fs: false, filt: false, more: {}, dock: null }); RO.lens = RO.lens === 'ALPHA' ? 'ALPHA' : 'BTC'; RO.cat = RO.cat || 'all'; RO.q = ''; delete RO.bench;
const roMob = () => innerWidth <= 560; // v80: phones get their own, lighter layout; desktop and tablets keep v79
const roSave = () => { try { localStorage.setItem('cw-rot', JSON.stringify({ tf: RO.tf, lens: RO.lens, cat: RO.cat, lv: RO.lv })); } catch (e) {} };
const RQ = { L: ['Leading', 'นำ', '#22c55e'], W: ['Weakening', 'แผ่ว', '#f59e0b'], G: ['Lagging', 'ตาม', '#f05252'], I: ['Improving', 'ฟื้น', '#7c9cff'] };
const roQ = (k) => XL(RQ[k][0], RQ[k][1]);
function roLoad() { if (RO.req) return RO.req; const t = Math.floor(Date.now() / 3e5);
  return (RO.req = Promise.all([getJSON('data/rotation.json?t=' + t), getJSON('data/rotation-live.json?t=' + t).catch(() => null)]).then(([d, l]) => { RO.d = d; RO.live = l; RO.lvc = null; RO.err = ''; }).catch((e) => { RO.err = e.message; RO.req = null; })); }
const roClosed = () => (RO.d && RO.d.views[`${RO.lens}.${RO.tf}`]) || { coins: [] };
// the live points for this view, or null: missing, older than 3 hours, or built on other closed bars than rotation.json
function roLiveV() { const L = RO.live, v = L && L.views && L.views[`${RO.lens}.${RO.tf}`], c = roClosed();
  return v && v.base === c.asof && v.t > c.asof && Date.now() - Date.parse(L.updated) < 3 * 36e5 && Object.keys(v.coins).length && !(RO.tf === 'w' && v.n != null && v.n < 3) ? v : null; }
// v85: in the weekly view a week with under 3 days so far is too noisy to draw as a point: say so instead
function roWeekEarly() { const L = RO.live, v = L && L.views && L.views[`${RO.lens}.w`], c = roClosed(); return RO.tf === 'w' && v && v.base === c.asof && v.n != null && v.n < 3 && Date.now() - Date.parse(L.updated) < 3 * 36e5 ? v.n : 0; }
function roView() { const v = roClosed(), L = RO.lv ? roLiveV() : null; if (!L) return v; const ck = `${RO.lens}.${RO.tf}|${RO.live.updated}`; if (RO.lvc && RO.lvc.k === ck) return RO.lvc.v;
  const coins = v.coins.map((c) => { const x = L.coins[c.s]; if (!x) return c; const [r, m, chg, usd, up] = x;
    return { ...c, tail: c.tail.concat([[r, m]]).slice(-c.tail.length), q: r >= 100 && m >= 100 ? 'L' : r >= 100 ? 'W' : m < 100 ? 'G' : 'I', sc: +(r - 100 + m - 100).toFixed(2), chg, usd, up: !!up, px: (RO.live.px || {})[c.s] || c.px, lv: 1 }; }).sort((a, b) => b.sc - a.sc);
  RO.lvc = { k: ck, v: { ...v, coins, live: L } }; return RO.lvc.v; }
const roLiveAt = () => lTime(Date.parse(RO.live.updated));
const roMine = () => new Set(S.cfg.map((t) => t.symbol));
function roVisible() {
  const V = roView().coins, M = RO.d.coins, mine = roMine(), q = RO.q.trim().toUpperCase();
  return V.filter((c) => (RO.cat === 'all' || (RO.cat === 'mine' ? mine.has(c.s) : (M[c.s] || {}).cat === RO.cat)) && (!q || c.s.includes(q) || String((M[c.s] || {}).n || '').toUpperCase().includes(q)));
}
const roHead = (c) => c.tail[c.tail.length - 1];
const roLogo = (s, cls = '') => { const m = (RO.d && RO.d.coins[s]) || {}; return m.img ? `<img class="ro-lg ${cls}" src="${esc(m.img)}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'ro-lg lt ${cls}',textContent:'${esc(s.slice(0, 1))}'}))">` : `<span class="ro-lg lt ${cls}">${esc(s.slice(0, 1))}</span>`; };
const roPct = (v, d = 1) => `<b class="num ${cls(v)}">${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}%</b>`;
const roSpan = () => (RO.tf === 'd' ? XL('7 days', '7 วัน') : XL('4 weeks', '4 สัปดาห์'));
const roChgL = () => (RO.lens === 'ALPHA' ? XL(`${roSpan()} alpha`, `${roSpan()} alpha`) : XL(`${roSpan()} vs BTC`, `${roSpan()} เทียบ BTC`));
const roLensL = () => (RO.lens === 'ALPHA' ? 'Alpha' : XL('vs BTC', 'เทียบ BTC'));
function roGroups(V) {
  const by = (f, k = (c) => -c.sc) => V.filter(f).sort((a, b) => k(a) - k(b));
  return { real: by((c) => c.q === 'L' && c.up), less: by((c) => c.q === 'L' && !c.up), imp: by((c) => c.q === 'I', (c) => -roHead(c)[1]), weak: by(() => true, (c) => c.sc) };
}
/* ---------- live price for the window: your coins' live feed, else the exchange ticker (30 s cache), else the hourly CoinGecko price ---------- */
async function roPrice(s) {
  const t = tokBySym(s); if (t && t.price && t.liveAt && Date.now() - t.liveAt < 120e3) return { p: t.price, src: XL('live', 'สด') };
  const c = RO.px[s]; if (c && Date.now() - c.at < 30e3) return c;
  const ok = (p, src) => (RO.px[s] = { p, src, at: Date.now() });
  try { const r = await getJSON(`https://api.binance.com/api/v3/ticker/price?symbol=${s}USDT`, {}, 5000); const p = +r.price, ref = (roView().coins.find((x) => x.s === s) || {}).px; if (p > 0 && (!ref || Math.abs(p / ref - 1) < 0.4)) return ok(p, XL('live', 'สด')); } catch (e) {}
  try { const r = await getJSON(`https://www.okx.com/api/v5/market/ticker?instId=${s}-USDT`, {}, 5000); const p = +((r.data || [])[0] || {}).last; if (p > 0) return ok(p, XL('live', 'สด')); } catch (e) {}
  try { if (!RO.hp) RO.hp = await getJSON('health.json?t=' + Math.floor(Date.now() / 6e5)); const h = (RO.hp.coins || []).find((x) => x.s.toUpperCase() === s); if (h && h.p > 0) return ok(h.p, XL(`as of ${lTime(Date.parse(RO.hp.updated || RO.hp.at || Date.now()))}`, `ณ ${lTime(Date.parse(RO.hp.updated || RO.hp.at || Date.now()))}`)); } catch (e) {}
  const v = roView().coins.find((x) => x.s === s); return v && v.px ? { p: v.px, src: XL('last daily close', 'ราคาปิดล่าสุด'), at: Date.now() } : null;
}
/* ---------- chart ---------- */
const roBase = (V) => { const vals = V.flatMap((c) => c.tail.slice(-5)), pc = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))] || 0; };
  return [Math.max(1.6, pc(vals.map((p) => Math.abs(p[0] - 100)), 0.96)) * 1.12, Math.max(1.6, pc(vals.map((p) => Math.abs(p[1] - 100)), 0.96)) * 1.12]; };
let roGeo = null; // last drawn geometry, for zoom / pan / the hover window
// phones: the logos worth seeing first: the 20 farthest from the middle (the strongest signals), your coins, the picked one
function roFocus(V) { const mine = roMine(), f = new Set([...V].sort((a, b) => Math.hypot(...roHead(b).map((v) => v - 100)) - Math.hypot(...roHead(a).map((v) => v - 100))).slice(0, 20).map((c) => c.s));
  V.forEach((c) => { if (mine.has(c.s)) f.add(c.s); }); if (RO.sel) f.add(RO.sel); if (RO.dock) f.add(RO.dock);
  const G = roGroups(V); G.real.slice(0, 3).concat(G.less.slice(0, 2)).forEach((c) => f.add(c.s)); return f; } // v81: a coin drawn with a tail is always a logo
function roChart(V, W) {
  const mob = W < 560, ph = roMob(), H = Math.round(ph ? (RO.fs ? Math.max(W, innerHeight - 150) : Math.max(W + 30, Math.min(innerHeight * 0.62, 620))) : mob ? W + 30 : Math.min(W * 0.9, 680)), pad = { l: 28, r: 10, t: 24, b: 46 }, z = RO.z;
  // v81: the range also holds the whole 5-step tails of the leaders (the tails drawn by default), so a leader's tail is never cut at the
  // edge; it grows at most 1.8x past the 96th-percentile range, so one extreme coin cannot squeeze the rest
  const G0 = roGroups(V), leaders = G0.real.slice(0, 3).concat(G0.less.slice(0, 2)), [b0x, b0y] = roBase(V), ext = (i) => Math.max(0, ...leaders.flatMap((c) => c.tail.slice(-5).map((p) => Math.abs(p[i] - 100)))) * 1.08;
  const bx = Math.min(b0x * 1.8, Math.max(b0x, ext(0))), by = Math.min(b0y * 1.8, Math.max(b0y, ext(1))), rx = bx / z.k, ry = by / z.k;
  const X = (v) => pad.l + ((v - (z.cx - rx)) / (2 * rx)) * (W - pad.l - pad.r), Y = (v) => pad.t + (1 - (v - (z.cy - ry)) / (2 * ry)) * (H - pad.t - pad.b);
  const inX = (x) => Math.max(pad.l, Math.min(W - pad.r, x)), inY = (y) => Math.max(pad.t, Math.min(H - pad.b, y));
  roGeo = { W, H, pad, bx, by, X, Y };
  const G = G0, lead = new Set(RO.sel ? [] : leaders.map((c) => c.s));
  const pick = ph ? RO.dock : null, foc = ph && !RO.all && !RO.q.trim() && z.k < 1.8 ? roFocus(V) : null; // phones: 20 logos + yours, the rest dots
  if (pick) lead.clear();
  const qf = (x1, y1, x2, y2, k) => { const a = inX(Math.min(x1, x2)), b = inX(Math.max(x1, x2)), c = inY(Math.min(y1, y2)), d = inY(Math.max(y1, y2)); return b > a && d > c ? `<rect x="${a}" y="${c}" width="${b - a}" height="${d - c}" fill="${RQ[k][2]}" opacity=".05"/>` : ''; };
  const F = 1e4; let s = `<defs><clipPath id="roPlot"><rect x="${pad.l}" y="${pad.t}" width="${W - pad.l - pad.r}" height="${H - pad.t - pad.b}"/></clipPath></defs>`;
  s += qf(X(100), Y(F), X(F), Y(100), 'L') + qf(X(100), Y(100), X(F), Y(-F), 'W') + qf(X(-F), Y(100), X(100), Y(-F), 'G') + qf(X(-F), Y(F), X(100), Y(100), 'I');
  if (X(100) > pad.l && X(100) < W - pad.r) s += `<line class="ro-ax" x1="${X(100)}" x2="${X(100)}" y1="${pad.t}" y2="${H - pad.b}"/>`;
  if (Y(100) > pad.t && Y(100) < H - pad.b) s += `<line class="ro-ax" y1="${Y(100)}" y2="${Y(100)}" x1="${pad.l}" x2="${W - pad.r}"/>`;
  const ql = (x, y, a, k) => `<text class="ro-ql" x="${x}" y="${y}" text-anchor="${a}" fill="${RQ[k][2]}">${esc(mob ? roQ(k) : `${XL(RQ[k][0], RQ[k][1])}${LANG === 'th' ? ' · ' + RQ[k][0] : ''}`)}</text>`;
  s += ql(W - pad.r, pad.t - 8, 'end', 'L') + ql(W - pad.r, H - pad.b + 17, 'end', 'W') + ql(pad.l, H - pad.b + 17, 'start', 'G') + ql(pad.l, pad.t - 8, 'start', 'I');
  s += `<text class="ro-axl" x="${(pad.l + W - pad.r) / 2}" y="${H - 9}" text-anchor="middle">${esc(RO.lens === 'ALPHA' ? XL('← less alpha · alpha vs its normal · more alpha →', '← alpha ต่ำกว่าปกติ · alpha · สูงกว่าปกติ →') : XL('← weaker than BTC · strength · stronger than BTC →', '← อ่อนกว่า BTC · ความแข็ง · แข็งกว่า BTC →'))}</text>`;
  s += `<text class="ro-axl" transform="translate(11 ${(pad.t + H - pad.b) / 2}) rotate(-90)" text-anchor="middle">${esc(XL('momentum →', 'โมเมนตัม →'))}</text><g clip-path="url(#roPlot)">`;
  // tails: 5 days, each step a bit stronger towards today; hidden unless a leader, pointed at or selected (CSS)
  const unz = z.k <= 1.001, ptOf = (p) => { const x = X(p[0]), y = Y(p[1]), cx = inX(x), cy = inY(y); return unz ? [cx, cy, cx !== x || cy !== y] : [x, y, false]; };
  for (const c of V) { const tl = c.tail.slice(-5), col = RQ[c.q][2], on = lead.has(c.s) || c.s === RO.sel, h = roHead(c);
    if (!unz && (X(h[0]) < pad.l || X(h[0]) > W - pad.r || Y(h[1]) < pad.t || Y(h[1]) > H - pad.b)) continue; // zoomed: its logo is out of view
    const Q = tl.map(ptOf);
    s += `<g class="ro-tl${on || c.s === pick ? ' on' : ''}${c.s === RO.sel || c.s === pick ? ' hov' : ''}" data-tl="${esc(c.s)}">` + tl.slice(0, -1).map((p, i) => { const a = Q[i], b = Q[i + 1], f = ((i + 1) / (tl.length - 1)).toFixed(2);
      return `<line class="sg${a[2] || b[2] ? ' ox' : ''}${c.lv && i === tl.length - 2 ? ' lv' : ''}" style="--f:${f}" x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}" stroke="${col}"/>${a[2] ? '' : `<circle class="sg" style="--f:${(i / (tl.length - 1) + 0.2).toFixed(2)}" cx="${a[0].toFixed(1)}" cy="${a[1].toFixed(1)}" r="${(1.6 + i * 0.5).toFixed(1)}" fill="${col}"/>`}`; }).join('') + '</g>'; }
  // logos: true spot, nudged at most 8 px away from a neighbour (a thin line goes back); zoom in for a crowded corner
  const R = ph && foc ? 11 : mob ? 9 : 10, P0 = V.map((c) => { const h = roHead(c), x0 = X(h[0]), y0 = Y(h[1]); return { c, x0, y0, x: x0, y: y0, r: c.s === RO.sel || c.s === pick ? R + 3 : R, o: x0 < pad.l || x0 > W - pad.r || y0 < pad.t || y0 > H - pad.b }; }).filter((p) => z.k <= 1.001 || !p.o);
  const P = foc ? P0.filter((p) => foc.has(p.c.s)) : P0;
  if (foc) for (const p of P0.filter((q) => !foc.has(q.c.s))) { const x = Math.max(pad.l + 3, Math.min(W - pad.r - 3, p.x0)), y = Math.max(pad.t + 3, Math.min(H - pad.b - 3, p.y0)); s += `<circle class="ro-dot" data-ros="${esc(p.c.s)}" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.5" fill="${RQ[p.c.q][2]}" opacity=".5"/>`; }
  P.forEach((p) => { p.x = Math.max(pad.l + p.r, Math.min(W - pad.r - p.r, p.x)); p.y = Math.max(pad.t + p.r, Math.min(H - pad.b - p.r, p.y)); });
  const CAP = foc ? 10 : 8; for (let it = 0; it < 60; it++) { let mv = false; for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) { const a = P[i], b = P[j]; let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy); const m = a.r + b.r + 1;
      if (d >= m) continue; if (d < 0.01) { dx = 0.7; dy = (i % 2 ? 1 : -1) * 0.7; d = 1; } const k = (m - d) / 2, ux = dx / d, uy = dy / d;
      for (const [q, sg] of [[a, -1], [b, 1]]) { let nx = q.x + sg * ux * k, ny = q.y + sg * uy * k; const ox = nx - q.x0, oy = ny - q.y0, od = Math.hypot(ox, oy); if (od > CAP && !q.o) { nx = q.x0 + (ox / od) * CAP; ny = q.y0 + (oy / od) * CAP; }
        nx = Math.max(pad.l + q.r, Math.min(W - pad.r - q.r, nx)); ny = Math.max(pad.t + q.r, Math.min(H - pad.b - q.r, ny)); if (Math.abs(nx - q.x) + Math.abs(ny - q.y) > 0.05) { q.x = nx; q.y = ny; mv = true; } } }
    if (!mv) break; }
  /* a dense cluster: the cap can leave a logo right on top of another (hidden); move it half a logo off so both show */
  for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) { const a = P[i], b = P[j]; let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy); if (d >= 4) continue; if (d < 0.01) { dx = 0; dy = 1; d = 1; }
    b.x = Math.max(pad.l + b.r, Math.min(W - pad.r - b.r, a.x + (dx / d) * R)); b.y = Math.max(pad.t + b.r, Math.min(H - pad.b - b.r, a.y + (dy / d) * R)); if (Math.hypot(b.x - a.x, b.y - a.y) < 4) b.x = a.x + (a.x - R > pad.l + b.r ? -R : R); }
  const order = P.slice().sort((a, b) => (a.c.s === RO.sel) - (b.c.s === RO.sel) || a.c.sc - b.c.sc);
  for (const p of order) { const c = p.c, m = RO.d.coins[c.s] || {}, sel = c.s === RO.sel || c.s === pick;
    if (!p.o && Math.hypot(p.x - p.x0, p.y - p.y0) > 3) s += `<line class="ro-lead" x1="${p.x0.toFixed(1)}" y1="${p.y0.toFixed(1)}" x2="${p.x.toFixed(1)}" y2="${p.y.toFixed(1)}"/>`;
    s += `<g class="ro-pt${sel ? ' sel' : ''}" data-ros="${esc(c.s)}" transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})" tabindex="0" role="button" aria-label="${esc(c.s)}"><circle r="${p.r + 2.5}" class="ro-ring ${c.up ? 'up' : 'dn'}"/>`
      + (m.img ? `<clipPath id="roc-${esc(c.s)}"><circle r="${p.r}"/></clipPath><image href="${esc(m.img)}" x="${-p.r}" y="${-p.r}" width="${2 * p.r}" height="${2 * p.r}" clip-path="url(#roc-${esc(c.s)})"/>` : `<text class="ro-lt" text-anchor="middle" y="4">${esc(c.s.slice(0, 1))}</text>`)
      + (p.o ? `<circle r="${p.r + 4}" class="ro-out"/>` : '') + '</g>'; }
  return `<svg class="ro-svg${RO.sel || pick ? ' has-sel' : ''}" data-plot="${pad.l},${pad.t},${W - pad.r},${H - pad.b}" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(XL('Relative rotation graph', 'กราฟการหมุนของเหรียญ'))}">${s}</g></svg>`;
}
/* ---------- the window when pointing at a coin (desktop) or tapping it (phone) ---------- */
function roDirOf(c) { const h = roHead(c), p = c.tail[c.tail.length - 2]; if (!p) return ''; const k = (Math.atan2(h[1] - p[1], h[0] - p[0]) * 180 / Math.PI + 360) % 360;
  return k < 22.5 || k >= 337.5 ? XL('stronger', 'แข็งขึ้น') : k < 67.5 ? XL('stronger, faster', 'แข็งขึ้นและเร่งขึ้น') : k < 112.5 ? XL('faster', 'เร่งขึ้น') : k < 157.5 ? XL('faster, weaker', 'เร่งขึ้นแต่อ่อนลง') : k < 202.5 ? XL('weaker', 'อ่อนลง') : k < 247.5 ? XL('weaker, slower', 'อ่อนลงและช้าลง') : k < 292.5 ? XL('slower', 'ช้าลง') : XL('stronger, slower', 'แข็งขึ้นแต่ช้าลง'); }
const roTag = (c) => (c.q === 'L' && !c.up ? `<span class="ro-q less">${esc(XL('falling less', 'ลงน้อยกว่า'))}</span>` : `<span class="ro-q ${c.q}">${esc(roQ(c.q))}</span>`);
const roKv = (l, v, k = '') => `<div class="ro-kv"${k ? ` data-rok="${k}"` : ''}><span>${esc(l)}</span>${v}</div>`;
function roRows(c) { // the numbers shared by the window and the detail card
  return roKv(XL('Price', 'ราคาล่าสุด'), `<b class="num" data-ropx="${esc(c.s)}">…</b>`, 'px') + roKv(roChgL(), roPct(c.chg), 'chg') + roKv(XL(`${roSpan()} in USD`, `${roSpan()} ราคา USD`), roPct(c.usd), 'usd')
    + roKv(XL('USD trend', 'แนวโน้มราคา'), `<b class="${c.up ? 'up' : 'mut'}">${esc(c.up ? XL('above its average', 'เหนือค่าเฉลี่ย') : XL('below its average', 'ใต้ค่าเฉลี่ย'))}</b>`)
    + (c.beta != null ? roKv('Beta vs BTC', `<b class="num">${c.beta.toFixed(2)}</b>`, 'beta') : '') + roKv(XL('Heading', 'กำลังมุ่งไป'), `<b>${esc(roDirOf(c))}</b>`)
    + (c.lv ? roKv(XL('Newest point', 'จุดล่าสุด'), `<b class="ro-lvt">${esc(RO.tf === 'd' ? XL(`today, not closed · ${roLiveAt()}`, `วันนี้ ยังไม่ปิด · ${roLiveAt()}`) : XL(`this week, not closed · ${roLiveAt()}`, `สัปดาห์นี้ ยังไม่ปิด · ${roLiveAt()}`))}</b>`, 'lv') : '');
}
function roFillPx(s) { roPrice(s).then((r) => { $$(`[data-ropx="${s}"]`).forEach((el) => { el.innerHTML = r ? `${esc(px(r.p))} <small class="mut">${esc(r.src)}</small>` : '<span class="mut">–</span>'; }); }); }
function roTip(s, pinned) {
  const tip = $('#roTip'), g = roGeo, c = roVisible().find((x) => x.s === s), el = document.querySelector(`.ro-pt[data-ros="${s}"]`), box = $('#roCh');
  $$('.ro-tl.hov').forEach((e) => { if (e.dataset.tl !== RO.sel) e.classList.remove('hov'); }); const svg = $('.ro-svg');
  if (!tip || !c || !el || !g || !box) { if (tip) tip.hidden = true; if (svg) svg.classList.toggle('has-hov', false); return; }
  const tl = document.querySelector(`.ro-tl[data-tl="${s}"]`); if (tl) tl.classList.add('hov'); if (svg) svg.classList.add('has-hov'); $$('.ro-pt.hv').forEach((e) => e.classList.remove('hv')); el.classList.add('hv');
  const m = RO.d.coins[s] || {}, mob = innerWidth < 900;
  tip.innerHTML = `<div class="ro-th">${roLogo(s)}<div><b>${esc(s)}</b> <span class="mut">${esc(m.n || '')}</span><div>${roTag(c)}${m.cat ? ` <span class="ro-cat">${esc(m.cat)}</span>` : ''}</div></div></div>${roRows(c)}${mob ? `<button type="button" class="btn sm ro-more" data-romore="${esc(s)}">${esc(XL('More', 'ดูเพิ่ม'))} →</button>` : pinned ? '' : `<div class="ro-hint">${esc(XL('click to pin', 'คลิกเพื่อปักหมุด'))}</div>`}`;
  tip.hidden = false; roFillPx(s);
  // place the window beside the logo where it fits and covers neither the logo nor its tail: right, left, below, above
  const br = box.getBoundingClientRect(), r = el.getBoundingClientRect(), cx = r.left + r.width / 2 - br.left, cy = r.top + r.height / 2 - br.top, tw = tip.offsetWidth, th = tip.offsetHeight, gap = r.width / 2 + 10;
  const sx = br.width / g.W, tail = c.tail.slice(-5).map((p) => [g.X(p[0]) * sx, g.Y(p[1]) * sx]), cand = [[cx + gap, cy - th / 2], [cx - gap - tw, cy - th / 2], [cx - tw / 2, cy + gap], [cx - tw / 2, cy - gap - th]];
  const cost = ([x, y]) => { const out = Math.max(0, 4 - x) + Math.max(0, x + tw - br.width + 4) + Math.max(0, 4 - y) + Math.max(0, y + th - br.height + 4), hit = tail.filter(([px, py]) => px > x - 6 && px < x + tw + 6 && py > y - 6 && py < y + th + 6).length; return out * 10 + hit * 60; };
  let [x, y] = cand.reduce((a, b) => (cost(b) < cost(a) ? b : a)); x = Math.max(4, Math.min(br.width - tw - 4, x)); y = Math.max(4, Math.min(br.height - th - 4, y)); tip.style.left = x + 'px'; tip.style.top = y + 'px';
}
function roDockHtml(c) { const m = RO.d.coins[c.s] || {};
  return `<div class="ro-dk" data-rodk="${esc(c.s)}"><div class="ro-dkh">${roLogo(c.s)}<div class="ro-dkn"><b>${esc(c.s)}</b> <span class="mut">${esc(m.n || '')}</span><div>${roTag(c)}</div></div><button type="button" class="icon-btn" data-rodkx aria-label="${esc(XL('Close', 'ปิด'))}">✕</button></div>
    <div class="ro-dkv"><div><span>${esc(XL('Price', 'ราคา'))}</span><b class="num" data-ropx="${esc(c.s)}">…</b></div><div><span>${esc(roChgL())}</span>${roPct(c.chg)}</div><div><span>${esc(XL(`${roSpan()} USD`, `${roSpan()} USD`))}</span>${roPct(c.usd)}</div></div>
    <div class="ro-dkb"><button type="button" class="btn sm" data-rodkn="-1" aria-label="${esc(XL('Previous coin', 'เหรียญก่อนหน้า'))}">‹</button><button type="button" class="btn sm ro-dkm" data-romore="${esc(c.s)}">${esc(XL('More', 'ดูเพิ่ม'))} →</button><button type="button" class="btn sm" data-rodkn="1" aria-label="${esc(XL('Next coin', 'เหรียญถัดไป'))}">›</button></div></div>`; }
function roDockShow(s) { const c = s && roVisible().find((x) => x.s === s), el = $('#roDock'); RO.dock = c ? s : null; roDraw(); if (!el) return; if (!c) { el.hidden = true; el.innerHTML = ''; return; }
  el.innerHTML = roDockHtml(c); el.hidden = false; roFillPx(s); }
const roOrder = () => roVisible().slice().sort((a, b) => b.sc - a.sc);
function roDockStep(d) { const O = roOrder(), i = O.findIndex((c) => c.s === RO.dock); if (!O.length) return; roDockShow(O[(i + d + O.length) % O.length].s); }
function roTipHide() { const tip = $('#roTip'); if (tip) tip.hidden = true; $$('.ro-tl.hov').forEach((e) => { if (e.dataset.tl !== RO.sel) e.classList.remove('hov'); }); $$('.ro-pt.hv').forEach((e) => e.classList.remove('hv')); const svg = $('.ro-svg'); if (svg) svg.classList.remove('has-hov'); RO.hov = null; }
/* ---------- list, detail, backtest ---------- */
const roRow = (c, i) => { const m = RO.d.coins[c.s] || {};
  return `<button type="button" class="ro-row${c.s === RO.sel ? ' on' : ''}" data-ros="${esc(c.s)}"><span class="rk num">${i + 1}</span>${roLogo(c.s)}<span class="nm"><b>${esc(c.s)}</b>${roTag(c)}<small>${esc(m.n || '')}${m.cat ? ' · ' + esc(m.cat) : ''}</small></span>${roSpark(c)}<span class="v">${roPct(c.chg)}<small>${esc(roChgL())}</small></span></button>`; };
function roSpark(c) { const T = c.tail.slice(-5), xs = T.map((p) => p[0]), ys = T.map((p) => p[1]), a = Math.min(...xs), b = Math.max(...xs), e = Math.min(...ys), f = Math.max(...ys), col = RQ[c.q][2];
  const P = T.map((p) => [3 + ((p[0] - a) / (b - a || 1)) * 44, 21 - ((p[1] - e) / (f - e || 1)) * 18]); return `<svg class="ro-sp" width="50" height="24" aria-hidden="true">${P.slice(1).map((p, i) => `<line x1="${P[i][0].toFixed(1)}" y1="${P[i][1].toFixed(1)}" x2="${p[0].toFixed(1)}" y2="${p[1].toFixed(1)}" stroke="${col}" stroke-width="1.6" stroke-linecap="round" opacity="${(0.3 + 0.7 * (i + 1) / (P.length - 1)).toFixed(2)}"/>`).join('')}<circle cx="${P[P.length - 1][0].toFixed(1)}" cy="${P[P.length - 1][1].toFixed(1)}" r="2.6" fill="${col}"/></svg>`; }
function roList(V) {
  const ph = roMob(), lim = (k, n) => (ph && !RO.more[k] ? 5 : n), moreB = (k, arr, n) => (ph && !RO.more[k] && arr.length > 5 ? `<button type="button" class="ro-lmore" data-rolmore="${k}">${esc(XL(`Show all (${Math.min(arr.length, n)})`, `ดูทั้งหมด (${Math.min(arr.length, n)})`))}</button>` : '');
  const G = roGroups(V), sec = (t, n) => `<div class="ro-sec">${esc(t)} <span class="mut">· ${n}</span></div>`, none = (t) => `<p class="mut sm ro-none">${esc(t)}</p>`, A = RO.lens === 'ALPHA';
  const tabs = `<div class="seg sm ro-tabs" role="tablist">${[['top', XL('Strongest', 'แข็งสุด')], ['imp', XL('Turning up', 'กำลังฟื้น')], ['weak', XL('Weakest', 'อ่อนสุด')]].map(([k, l]) => `<button type="button" data-rolist="${k}" aria-pressed="${RO.list === k}">${esc(l)}</button>`).join('')}</div>`;
  let body;
  if (RO.list === 'imp') body = sec(A ? XL('Improving: alpha below normal, gaining momentum', 'ฟื้น: alpha ยังต่ำแต่เริ่มเร่งขึ้น') : XL('Improving: weaker than BTC, gaining momentum', 'ฟื้น: ยังอ่อนกว่า BTC แต่เริ่มเร่งขึ้น'), G.imp.length) + (G.imp.slice(0, lim('imp', 10)).map(roRow).join('') || none(XL('None right now.', 'ตอนนี้ไม่มี'))) + moreB('imp', G.imp, 10);
  else if (RO.list === 'weak') body = sec(XL('Lowest strength + momentum', 'ความแข็ง + โมเมนตัม ต่ำสุด'), V.length) + G.weak.slice(0, lim('weak', 10)).map(roRow).join('') + moreB('weak', G.weak, 10);
  else body = sec(A ? XL('Strong alpha and rising in USD', 'alpha แข็ง และราคาขึ้นจริง') : XL('Stronger than BTC and rising in USD', 'แข็งกว่า BTC และราคาขึ้นจริง'), G.real.length) + (G.real.slice(0, lim('real', 6)).map(roRow).join('') || none(XL('No coin in a USD uptrend leads right now.', 'ตอนนี้ไม่มีเหรียญที่นำและราคาเป็นขาขึ้น'))) + moreB('real', G.real, 6)
    + sec(A ? XL('Strong alpha, but the USD price is still falling', 'alpha แข็ง แต่ราคายังลง') : XL('Stronger than BTC, but the USD price is still falling', 'แข็งกว่า BTC แต่ราคายังลง'), G.less.length) + (G.less.slice(0, lim('less', 6)).map(roRow).join('') || none(XL('None.', 'ไม่มี'))) + moreB('less', G.less, 6);
  return `<div class="ro-lh"><h2>${esc(roLensL())}</h2>${tabs}</div>${body}`;
}
function roDetail(c) {
  const m = RO.d.coins[c.s] || {}, mine = roMine().has(c.s), A = RO.lens === 'ALPHA';
  const says = c.q === 'L' ? (c.up ? (A ? XL('More alpha than usual and the USD price is rising.', 'alpha สูงกว่าปกติ และราคา USD ขึ้นจริง') : XL('Stronger than BTC and the USD price is rising.', 'แข็งกว่า BTC และราคา USD ขึ้นจริง')) : (A ? XL('More alpha than usual, but the USD price is still falling.', 'alpha สูงกว่าปกติ แต่ราคา USD ยังลง') : XL('Stronger than BTC, but the USD price is still falling: it is falling less.', 'แข็งกว่า BTC แต่ราคา USD ยังลง คือแค่ลงน้อยกว่า')))
    : c.q === 'W' ? XL('Still strong, but losing momentum.', 'ยังแข็งอยู่ แต่แรงเริ่มแผ่ว') : c.q === 'G' ? XL('Weak and still losing ground.', 'อ่อนและยังแย่ลง') : XL('Weak, but gaining momentum.', 'ยังอ่อนอยู่ แต่เริ่มเร่งขึ้น');
  return `<div class="ro-det" data-rodet="${esc(c.s)}"><div class="ro-dh">${roLogo(c.s, 'lg')}<div><b>${esc(c.s)}</b> <span class="mut">${esc(m.n || '')}</span><div>${roTag(c)} ${m.cat ? `<span class="ro-cat">${esc(m.cat)}</span>` : ''}</div></div><button type="button" class="icon-btn ro-x" data-rox aria-label="${esc(XL('Close', 'ปิด'))}">✕</button></div>
    <p class="ro-says ${c.q === 'L' && c.up ? 'up' : ''}">${esc(says)}</p>${roRows(c)}${roKv(XL('Strength · momentum', 'ความแข็ง · โมเมนตัม'), `<b class="num">${roHead(c)[0].toFixed(1)} · ${roHead(c)[1].toFixed(1)}</b>`)}
    ${mine ? `<a class="btn sm ro-go" href="#/markets" data-rogo="${esc(c.s)}">${esc(XL(`Open ${c.s} chart`, `เปิดกราฟ ${c.s}`))} →</a>` : ''}</div>`;
}
// v85: the backtest includes the coins Binance has delisted (exit at their last close) and counts a date only when the coin was liquid
const roDeadL = (en) => { const n = RO.d.delisted; return n ? (en ? `Includes ${n} coins Binance has since delisted (they exit at their last close); a date counts only when the coin traded $10M+ a day.` : `รวม ${n} เหรียญที่ Binance ถอดออกไปแล้ว (นับขาดทุนถึงวันสุดท้าย) · นับเฉพาะวันที่เหรียญซื้อขาย $10M+ ต่อวัน`) : (en ? 'Coins in today\'s top 100 only (survivors).' : 'ทดสอบกับเหรียญที่อยู่ใน Top 100 วันนี้ (ตัวที่รอดมา)'); };
function roBt() {
  const B = RO.d.bt && RO.d.bt[`${RO.lens}.${RO.tf}`]; if (!B) return '';
  const per = RO.tf === 'd' ? XL('per week', 'ต่อสัปดาห์') : XL('next week', 'สัปดาห์ถัดไป');
  const tile = (k, l) => { const x = B[k]; if (!x) return ''; const clear = Math.abs(x.t) >= 2;
    return `<div class="ro-st"><span class="l">${esc(l)}</span><b class="num ${cls(x.ex)}">${x.ex > 0 ? '+' : x.ex < 0 ? '−' : ''}${Math.abs(x.ex).toFixed(2)}%</b><small>${esc(XL(`vs the average coin, ${per}`, `เทียบเหรียญเฉลี่ย ${per}`))}</small><span class="ro-sig ${clear ? 'ok' : ''}">${esc(clear ? XL('statistically clear', 'ชัดเจนทางสถิติ') : XL('not clear yet', 'ยังไม่ชัดทางสถิติ'))} · t ${x.t.toFixed(1)}</span></div>`; };
  const from = B.from ? new Date(B.from).toLocaleDateString(loc(), { month: 'short', year: 'numeric' }) : '';
  if (roMob()) { const u = B.lead_up; return `<details class="card ro-bt" data-robt><summary>${esc(XL('How it worked before', 'ทดสอบย้อนหลัง'))}${u ? `: ${esc(XL('leading + uptrend', 'นำ + ขาขึ้น'))} <b class="num ${cls(u.ex)}">${u.ex > 0 ? '+' : u.ex < 0 ? '−' : ''}${Math.abs(u.ex).toFixed(2)}%</b> ${esc(per)}` : ''}</summary>
    <div class="ro-sts">${tile('lead_up', XL('Leading + USD uptrend', 'นำ + ราคาขาขึ้น'))}${tile('lead_down', XL('Leading, USD downtrend', 'นำ แต่ราคาขาลง'))}${tile('top20', XL('Top 20% score', 'คะแนนสูงสุด 20%'))}${tile('bot20', XL('Bottom 20% score', 'คะแนนต่ำสุด 20%'))}</div>
    <p class="sub sm">${esc(XL(`${roLensL()} · since ${from}. Next move measured against BTC. Small edges that fade after about a week. ${roDeadL(true)} No fees. Not a buy or sell call.`, `${roLensL()} · ตั้งแต่ ${from} · วัดผลถัดไปเทียบ BTC · ข้อได้เปรียบเล็ก หายไปหลังราว 1 สัปดาห์ · ${roDeadL(false)} · ไม่หักค่าธรรมเนียม · ไม่ใช่สัญญาณซื้อขาย`))}</p></details>`; }
  return `<section class="card ro-bt" data-robt><div class="ro-bth"><h2>${esc(XL('How it worked before', 'ที่ผ่านมาใช้ได้แค่ไหน'))}</h2><span class="ro-pill">${esc(XL(`${roLensL()} · since ${from} · ${B.top20 ? B.top20.n : 0} weeks`, `${roLensL()} · ตั้งแต่ ${from} · ${B.top20 ? B.top20.n : 0} สัปดาห์`))}</span></div>
    <div class="ro-sts">${tile('lead_up', XL('Leading + USD uptrend', 'นำ + ราคาขาขึ้น'))}${tile('lead_down', XL('Leading, USD downtrend', 'นำ แต่ราคาขาลง'))}${tile('top20', XL('Top 20% score', 'คะแนนสูงสุด 20%'))}${tile('bot20', XL('Bottom 20% score', 'คะแนนต่ำสุด 20%'))}</div>
    <p class="sub sm">${esc(XL(`Next move measured against BTC for both lenses. Small edges that fade after about a week. ${roDeadL(true)} No fees. Not a buy or sell call.`, `วัดผลถัดไปเทียบ BTC ทั้งสองแบบ · ข้อได้เปรียบเล็ก และหายไปหลังราว 1 สัปดาห์ · ${roDeadL(false)} · ยังไม่หักค่าธรรมเนียม · ไม่ใช่สัญญาณซื้อขาย`))}</p></section>`;
}
const roZoomBtns = () => { const z = RO.z.k > 1.001; return `<button type="button" data-rozoom="in" aria-label="${esc(XL('Zoom in', 'ซูมเข้า'))}">+</button><button type="button" data-rozoom="out" aria-label="${esc(XL('Zoom out', 'ซูมออก'))}"${z ? '' : ' disabled'}>−</button><button type="button" data-rozoom="reset" aria-label="${esc(XL('Reset zoom', 'กลับขนาดเดิม'))}"${z ? '' : ' disabled'}>⟲</button>`; };
function roExplain() { // what is compared and how to read it, in one strip above the chart
  const d = RO.d, p = d.params[RO.tf], win = RO.tf === 'd' ? XL(`${p.n} days`, `${p.n} วัน`) : XL(`${p.n} weeks`, `${p.n} สัปดาห์`), aw = d.alpha ? d.alpha.win : 60;
  const what = RO.lens === 'ALPHA' ? XL(`<b>Alpha</b>: each day's return minus what BTC explains (beta × BTC's move, beta from the last ${aw} days) · left-right = alpha above or below its normal over ${win} · up-down = gaining or fading`, `<b>Alpha</b>: ผลตอบแทนที่ไม่ได้มาจาก BTC (ตัดส่วนที่ขยับตาม BTC ด้วย beta ${aw} วันออก) · แกนนอน = alpha สูงหรือต่ำกว่าปกติ ${win} · แกนตั้ง = กำลังเร่งขึ้นหรือแผ่วลง`)
    : XL(`<b>Compared</b>: coin price ÷ BTC price · left-right = stronger or weaker than BTC vs its own normal over ${win} · up-down = gaining or fading`, `<b>เทียบอะไร</b>: ราคาเหรียญ ÷ ราคา BTC · แกนนอน = แข็งหรืออ่อนกว่า BTC เทียบกับปกติ ${win}ของตัวเอง · แกนตั้ง = แรงกำลังเร่งขึ้นหรือแผ่วลง`);
  const step = (k, t) => `<span class="ro-step"><i style="background:${RQ[k][2]}"></i><b style="color:var(--ink-${{ L: 'g', W: 'y', G: 'r', I: 'b' }[k]})">${esc(roQ(k))}</b> ${esc(t)}</span>`;
  return `<div class="ro-exp"><p>${what}</p><div class="ro-flow">${step('I', XL('weak, speeding up', 'ยังอ่อน แต่เริ่มเร่ง'))}<span class="ro-arr">→</span>${step('L', XL('strong, speeding up', 'แข็งและเร่ง'))}<span class="ro-arr">→</span>${step('W', XL('strong, slowing', 'ยังแข็ง แต่แรงลด'))}<span class="ro-arr">→</span>${step('G', XL('weak, slowing', 'อ่อนและแย่ลง'))}<span class="ro-zb2">${roZoomBtns()}</span></div></div>`;
}
/* ---------- page ---------- */
function pRotation(soft) {
  if (soft && RO.d && $('#roCh') && !S.roPick) return; /* the app's price refresh: this page reads its own files, so an open window, zoom or scroll stays */
  const m = $('#main'), head = pageHead('Rotation');
  if (S.roPick) { const s = S.roPick; S.roPick = null; RO.cat = 'all'; RO.q = ''; RO.lens = 'BTC'; RO.tf = 'd'; RO.z = { k: 1, cx: 100, cy: 100 }; if (roMob()) RO.dock = s; else RO.sel = s; } // v84: opened from a coin's page
  if (!RO.d) { m.innerHTML = `<div class="page ro">${head}${RO.err ? `<p class="err">${esc(XL('Rotation data did not load', 'โหลดข้อมูล Rotation ไม่สำเร็จ'))}: ${esc(RO.err)}</p><button class="btn" data-roretry>${esc(T('retry'))}</button>` : '<div class="sk" style="height:420px;margin-top:12px"></div>'}</div>`;
    if (!RO.err) roLoad().then(() => { if (S.route === 'rotation') pRotation(); }); return; }
  if (!RO.d.views[`${RO.lens}.${RO.tf}`]) RO.lens = 'BTC';
  const d = RO.d, V = roVisible(), all = roView().coins, cats = Object.entries(all.reduce((a, c) => { const k = (d.coins[c.s] || {}).cat; if (k && k !== 'Other') a[k] = (a[k] || 0) + 1; return a; }, {})).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  if (RO.sel && !V.some((c) => c.s === RO.sel)) RO.sel = null;
  const asof = new Date(roView().asof || Date.parse(d.asof)).toLocaleDateString(loc(), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const help = uiHelp(XL(`Strength = 100 + z-score of the series (price / BTC, or the alpha index) against its ${d.params[RO.tf].n}-bar mean; momentum = the same for its ${d.params[RO.tf].sm}-bar change. Ring: solid green = the USD price is above its ${RO.tf === 'd' ? '50-day' : '10-week'} average; dashed grey = it is not. Coins with under $${(d.liq / 1e6).toFixed(0)}M daily volume are left out, except yours. Data from Binance, OKX, Gate and Hyperliquid daily candles, rebuilt by a GitHub Action every hour: the tail up to the last close never changes during the day; "Live" adds the bar still forming as the newest point (dashed), and it moves until the close.`,
    `ความแข็ง = 100 + z-score ของอนุกรม (ราคา ÷ BTC หรือดัชนี alpha) เทียบค่าเฉลี่ย ${d.params[RO.tf].n} แท่ง · โมเมนตัม = แบบเดียวกันกับการเปลี่ยนแปลง ${d.params[RO.tf].sm} แท่ง · วงเขียวทึบ = ราคา USD เหนือค่าเฉลี่ย ${RO.tf === 'd' ? '50 วัน' : '10 สัปดาห์'} วงเทาเส้นประ = ไม่ใช่ · ไม่แสดงเหรียญที่วอลุ่มต่อวันต่ำกว่า $${(d.liq / 1e6).toFixed(0)}M ยกเว้นเหรียญของคุณ · ข้อมูลแท่งรายวันจาก Binance, OKX, Gate และ Hyperliquid คำนวณใหม่ด้วย GitHub Action ทุกชั่วโมง · หางถึงแท่งที่ปิดแล้วไม่เปลี่ยนระหว่างวัน · "สด" เพิ่มแท่งที่ยังไม่ปิดเป็นจุดล่าสุด (เส้นประ) ซึ่งจะขยับไปจนกว่าจะปิดแท่ง`), XL('How Rotation is calculated', 'Rotation คำนวณยังไง'));
  const seg = (k, opts) => `<div class="seg sm">${opts.map(([v, l]) => `<button type="button" data-ro${k}="${v}" aria-pressed="${RO[k] === v}">${esc(l)}</button>`).join('')}</div>`;
  const chips = [['all', XL('All', 'ทั้งหมด')], ['mine', XL('My coins', 'เหรียญของฉัน')], ...cats.map((k) => [k, k])].map(([k, l]) => `<button type="button" class="ro-chip" data-rocat="${esc(k)}" aria-pressed="${RO.cat === k}">${esc(l)}</button>`).join('');
  const sel = RO.sel && V.find((c) => c.s === RO.sel), zoomed = RO.z.k > 1.001, LV = roLiveV(), lvOn = !!(LV && RO.lv);
  const now = RO.tf === 'd' ? XL('today', 'วันนี้') : XL('this week', 'สัปดาห์นี้');
  const pill = LV ? `<button type="button" class="ro-lv${lvOn ? ' on' : ''}" data-rolv aria-pressed="${lvOn}" title="${esc(lvOn ? XL(`Showing ${now} so far (not closed). Tap for closed bars only.`, `แสดง${now}ถึงตอนนี้ (ยังไม่ปิด) แตะเพื่อดูเฉพาะแท่งที่ปิดแล้ว`) : XL(`Closed bars only. Tap to add ${now} so far.`, `แสดงเฉพาะแท่งที่ปิดแล้ว แตะเพื่อรวม${now}`))}"><i></i>${esc(XL('Live', 'สด'))}</button>` : '';
  const upd = lvOn ? XL(` + ${now} to ${roLiveAt()}`, ` + ${now}ถึง ${roLiveAt()}`) : '';
  const lvLeg = lvOn ? `<span><i class="lvl"></i>${esc(XL(`${now}, not closed`, `${now} ยังไม่ปิด`))}</span>` : '', early = roWeekEarly();
  const earlyNote = early ? ` <span class="ro-early">${esc(XL(`this week has ${early} day${early > 1 ? 's' : ''} so far: its live point shows from day 3`, `สัปดาห์นี้เพิ่ง ${early} วัน จุดสดจะแสดงตั้งแต่วันที่ 3`))}</span>` : '';
  if (roMob()) return roPagePhone({ m, head, d, V, all, cats, sel, asof, help, seg, chips, pill, upd, lvLeg, earlyNote });
  m.innerHTML = `<div class="page ro" id="roPg">${head}
    <div class="ro-top"><p class="sub ro-asof">${esc(XL(`${RO.tf === 'd' ? 'Daily' : 'Weekly'} · closed to ${asof}${upd} · ${all.length} coins · updated hourly`, `${RO.tf === 'd' ? 'รายวัน' : 'รายสัปดาห์'} · ปิดแท่งถึง ${asof}${upd} · ${all.length} เหรียญ · อัปเดตทุกชั่วโมง`))}${earlyNote} ${pill} ${help}</p>
      <div class="ro-ctl">${seg('tf', [['d', XL('Daily', 'รายวัน')], ['w', XL('Weekly', 'รายสัปดาห์')]])}${seg('lens', [['BTC', XL('vs BTC', 'เทียบ BTC')], ['ALPHA', XL('Alpha (BTC removed)', 'Alpha (ตัดผล BTC)')]])}</div></div>
    <div class="ro-bar"><div class="ro-chips">${chips}</div><input class="input ro-search" type="search" placeholder="${esc(XL('Find a coin', 'ค้นหาเหรียญ'))}" value="${esc(RO.q)}" data-roq aria-label="${esc(XL('Find a coin', 'ค้นหาเหรียญ'))}"></div>
    <div class="ro-grid"><section class="card ro-ch">${roExplain()}<div class="ro-cw"><div id="roCh"></div><div class="ro-tip" id="roTip" hidden></div></div>${V.length ? '' : `<p class="mut ro-empty">${esc(XL('No coin matches.', 'ไม่มีเหรียญที่ตรงกับตัวกรอง'))}</p>`}
      <div class="ro-leg"><span><i class="ring up"></i>${esc(XL('USD price in an uptrend', 'ราคา USD ขาขึ้น'))}</span><span><i class="ring dn"></i>${esc(XL('USD price falling', 'ราคา USD ขาลง'))}</span><span><i class="ring out"></i>${esc(XL('beyond the edge', 'เกินขอบกราฟ'))}</span>${lvLeg}<span class="mut">${esc(XL(`tail = last 5 ${RO.tf === 'd' ? 'days' : 'weeks'}, faint = older · scroll or pinch to zoom, drag to move`, `หาง = ${RO.tf === 'd' ? '5 วัน' : '5 สัปดาห์'}ล่าสุด จาง = เก่ากว่า · หมุนล้อหรือถ่างนิ้วเพื่อซูม ลากเพื่อเลื่อน`))}</span></div></section>
      <aside class="ro-side">${sel ? `<section class="card ro-dcard">${roDetail(sel)}</section>` : ''}<section class="card ro-list">${roList(V)}</section></aside></div>
    ${roBt()}
    <div class="ro-sheet" id="roSheet"${sel && innerWidth < 900 ? '' : ' hidden'}>${sel ? roDetail(sel) : ''}</div></div>`;
  roDraw(V); if (sel) roFillPx(sel.s);
}
function roPagePhone({ m, head, d, V, all, cats, sel, asof, help, seg, chips, pill, upd, lvLeg, earlyNote }) {
  const fl = RO.cat === 'all' && !RO.q.trim() ? '' : RO.cat === 'mine' ? XL('Mine', 'ของฉัน') : RO.cat !== 'all' ? RO.cat : `“${RO.q.trim()}”`;
  const one = RO.lens === 'ALPHA' ? XL('Alpha (BTC removed) · right = more alpha · up = speeding up', 'Alpha (ตัดผล BTC) · ขวา = alpha สูง · บน = เร่งขึ้น') : XL('vs BTC · right = stronger · up = speeding up', 'เทียบ BTC · ขวา = แข็งกว่า · บน = เร่งขึ้น');
  const z = RO.z.k > 1.001, n = V.length, nf = roFocus(V).size;
  m.innerHTML = `<div class="page ro ro-ph" id="roPg">${head}
    <p class="sub ro-asof">${esc(XL(`${RO.tf === 'd' ? 'Daily' : 'Weekly'} · to ${asof}${upd} · ${all.length} coins`, `${RO.tf === 'd' ? 'รายวัน' : 'รายสัปดาห์'} · ถึง ${asof}${upd} · ${all.length} เหรียญ`))}${earlyNote} ${pill}</p>
    <div class="ro-ctl1">${seg('tf', [['d', XL('Daily', 'รายวัน')], ['w', XL('Weekly', 'สัปดาห์')]])}${seg('lens', [['BTC', 'BTC'], ['ALPHA', 'Alpha']])}<button type="button" class="ro-fbtn${fl ? ' on' : ''}" data-rofilt aria-expanded="${RO.filt}">${esc(XL('Filter', 'ตัวกรอง'))}${fl ? ` <b>${esc(fl)}</b>` : ''}</button></div>
    <section class="card ro-ch${RO.fs ? ' fs' : ''}"><div class="ro-exp1"><span>${esc(one)}</span><button type="button" class="ro-ib" data-roexp aria-expanded="${RO.expOpen}" aria-label="${esc(XL('How to read', 'อ่านยังไง'))}">i</button></div>${RO.expOpen ? roExplain().replace(/<span class="ro-zb2">[\s\S]*?<\/span><\/div><\/div>$/, '</div></div>') + `<div class="ro-hlp">${help}</div>` : ''}
      <div class="ro-tb"><div class="seg sm">${[[false, XL(`Top ${nf}`, `เด่น ${nf}`)], [true, XL(`All ${n}`, `ทั้งหมด ${n}`)]].map(([v, l]) => `<button type="button" data-roall="${v ? 1 : 0}" aria-pressed="${RO.all === v}">${esc(l)}</button>`).join('')}</div>
        <span class="ro-zb2"><button type="button" data-rozoom="in" aria-label="${esc(XL('Zoom in', 'ซูมเข้า'))}">+</button><button type="button" data-rozoom="reset" aria-label="${esc(XL('Reset zoom', 'กลับขนาดเดิม'))}"${z ? '' : ' disabled'}>⟲</button><button type="button" data-rofs aria-pressed="${RO.fs}" aria-label="${esc(RO.fs ? XL('Exit full screen', 'ออกจากเต็มจอ') : XL('Full screen', 'เต็มจอ'))}">${RO.fs ? '✕' : '⛶'}</button></span></div>
      <div class="ro-cw"><div id="roCh"></div></div>${V.length ? '' : `<p class="mut ro-empty">${esc(XL('No coin matches.', 'ไม่มีเหรียญที่ตรงกับตัวกรอง'))}</p>`}
      <div class="ro-leg ro-leg1"><span><i class="ring up"></i>${esc(XL('USD up', 'ขาขึ้น'))}</span><span><i class="ring dn"></i>${esc(XL('USD down', 'ขาลง'))}</span>${lvLeg}<span class="mut">${esc(XL('tap a crowded spot to zoom', 'แตะจุดที่แน่นเพื่อซูม'))}</span></div>
      <div class="ro-dock" id="roDock" hidden></div></section>
    <section class="card ro-list">${roList(V)}</section>
    ${roBt()}
    <div class="ro-sheet ro-filt" id="roFilt"${RO.filt ? '' : ' hidden'}><div class="ro-fh"><b>${esc(XL('Filter', 'ตัวกรอง'))}</b><button type="button" class="btn sm" data-rofiltdone>${esc(XL('Done', 'เสร็จ'))}</button></div><input class="input ro-search" type="search" placeholder="${esc(XL('Find a coin', 'ค้นหาเหรียญ'))}" value="${esc(RO.q)}" data-roq aria-label="${esc(XL('Find a coin', 'ค้นหาเหรียญ'))}"><div class="ro-chips ro-chipw">${chips}</div></div>
    <div class="ro-sheet" id="roSheet"${sel ? '' : ' hidden'}>${sel ? roDetail(sel) : ''}</div></div>`;
  roDraw(V); if (RO.dock) roDockShow(RO.dock); if (sel) roFillPx(sel.s);
}
// phones: the marks within 26 px of a tap; three or more = a crowded spot worth zooming into
function roCrowd(x, y) { const svg = $('.ro-svg'); if (!svg) return 0; const r = svg.getBoundingClientRect(); return [...svg.querySelectorAll('.ro-pt .ro-ring, .ro-dot')].filter((e) => { const b = e.getBoundingClientRect(); return Math.hypot(b.x + b.width / 2 - x, b.y + b.height / 2 - y) < 26; }).length; }
function roDraw(V) { const box = $('#roCh'); if (!box) return; const W = Math.round(box.getBoundingClientRect().width); if (!W) return; box.innerHTML = roChart(V || roVisible(), W); roTipHide(); if (roMob()) { const z = RO.z.k > 1.001; $$('[data-rozoom="reset"]').forEach((b) => { b.disabled = !z; }); } }
const roPick = (s) => { RO.sel = RO.sel === s ? null : s; pRotation(); if (RO.sel && innerWidth >= 900) { const c = $('.ro-dcard'); if (c && c.getBoundingClientRect().top < 0) c.scrollIntoView({ block: 'nearest' }); } };
// zoom around a point (chart pixels); k from 1 to 8; the view never leaves the data
function roZoom(f, px0, py0) { const g = roGeo; if (!g) return; const z = RO.z, k = Math.max(1, Math.min(8, z.k * f)); if (k === z.k) return;
  const vx = (px0 == null ? (g.pad.l + g.W - g.pad.r) / 2 : px0), vy = (py0 == null ? (g.pad.t + g.H - g.pad.b) / 2 : py0), rx = g.bx / z.k, ry = g.by / z.k;
  const dx = z.cx - rx + ((vx - g.pad.l) / (g.W - g.pad.l - g.pad.r)) * 2 * rx, dy = z.cy + ry - ((vy - g.pad.t) / (g.H - g.pad.t - g.pad.b)) * 2 * ry; // data point under the pointer stays put
  const s = z.k / k; z.cx = dx + (z.cx - dx) * s; z.cy = dy + (z.cy - dy) * s; z.k = k; if (k === 1) { z.cx = 100; z.cy = 100; } roClampPan(); pRotationChartOnly(); }
function roClampPan() { const g = roGeo, z = RO.z; if (!g) return; const lx = g.bx - g.bx / z.k, ly = g.by - g.by / z.k; z.cx = Math.max(100 - lx, Math.min(100 + lx, z.cx)); z.cy = Math.max(100 - ly, Math.min(100 + ly, z.cy)); }
function pRotationChartOnly() { roDraw(); const z = RO.z.k > 1.001; $$('[data-rozoom="out"], [data-rozoom="reset"]').forEach((b) => { b.disabled = !z; }); }
document.addEventListener('click', (e) => {
  if (S.route !== 'rotation') return; let el;
  if (RO.drag && RO.drag.moved) { RO.drag = null; return; } // the end of a pan is not a click
  if ((el = e.target.closest('[data-romore]'))) { RO.sel = el.dataset.romore; return pRotation(); }
  if (roMob()) {
    if (e.target.closest('[data-rofilt]')) { RO.filt = !RO.filt; const f = $('#roFilt'); if (f) f.hidden = !RO.filt; return; }
    if (e.target.closest('[data-rofiltdone]')) { RO.filt = false; return pRotation(); }
    if ((el = e.target.closest('[data-roall]'))) { RO.all = el.dataset.roall === '1'; return pRotation(); }
    if (e.target.closest('[data-rofs]')) { RO.fs = !RO.fs; RO.z = { k: 1, cx: 100, cy: 100 }; document.documentElement.classList.toggle('ro-fs-on', RO.fs); return pRotation(); }
    if (e.target.closest('[data-roexp]')) { RO.expOpen = !RO.expOpen; return pRotation(); }
    if ((el = e.target.closest('[data-rolmore]'))) { RO.more[el.dataset.rolmore] = true; const l = $('.ro-list'); if (l) l.innerHTML = roList(roVisible()); return; }
    if (e.target.closest('[data-rodkx]')) return roDockShow(null);
    if ((el = e.target.closest('[data-rodkn]'))) return roDockStep(+el.dataset.rodkn);
    // where the finger touched: the phone moves a tap onto the nearest logo, so a tap on a crowded spot would open some logo's card
    const svg = e.target.closest('.ro-svg'), tp = roTap && performance.now() - roTap.t < 1500 ? roTap : { x: e.clientX, y: e.clientY }, under = svg && document.elementFromPoint(tp.x, tp.y), onPt = under && under.closest('.ro-pt[data-ros]'); roTap = null;
    if (svg && !onPt && RO.z.k < 6 && roCrowd(tp.x, tp.y) >= 3) { const r = svg.getBoundingClientRect(); roZoom(2.2, tp.x - r.left, tp.y - r.top); return; } // a crowded spot: zoom there
    if ((el = onPt || e.target.closest('.ro-pt[data-ros]'))) return roDockShow(el.dataset.ros); // a logo: its card under the chart
    if (svg) { const dot = e.target.closest('.ro-dot[data-ros]'); return roDockShow(dot ? dot.dataset.ros : null); }
  }
  if ((el = e.target.closest('.ro-pt[data-ros]'))) { if (innerWidth < 900 && RO.hov !== el.dataset.ros) { RO.hov = el.dataset.ros; return roTip(RO.hov, false); } return roPick(el.dataset.ros); } // phone: first tap = window, second = details
  if ((el = e.target.closest('[data-ros]'))) return roPick(el.dataset.ros);
  if (e.target.closest('[data-rox]')) { RO.sel = null; return pRotation(); }
  if ((el = e.target.closest('[data-rozoom]'))) { const k = el.dataset.rozoom; if (k === 'reset') { RO.z = { k: 1, cx: 100, cy: 100 }; pRotationChartOnly(); } else roZoom(k === 'in' ? 1.6 : 1 / 1.6); return; }
  if (e.target.closest('[data-rolv]')) { RO.lv = !RO.lv; RO.lvc = null; roSave(); return pRotation(); }
  if ((el = e.target.closest('[data-rotf]'))) { RO.tf = el.dataset.rotf; RO.z = { k: 1, cx: 100, cy: 100 }; roSave(); return pRotation(); }
  if ((el = e.target.closest('[data-rolens]'))) { RO.lens = el.dataset.rolens; RO.z = { k: 1, cx: 100, cy: 100 }; roSave(); return pRotation(); }
  if ((el = e.target.closest('[data-rocat]'))) { RO.cat = el.dataset.rocat; RO.sel = null; RO.filt = false; RO.dock = null; /* phones: picking a filter closes the sheet */ RO.z = { k: 1, cx: 100, cy: 100 }; roSave(); return pRotation(); }
  if ((el = e.target.closest('[data-rolist]'))) { RO.list = el.dataset.rolist; return pRotation(); }
  if ((el = e.target.closest('[data-rogo]'))) { S.sel = el.dataset.rogo; try { localStorage.setItem('cw-sel', S.sel); } catch (er) {} return; }
  if (e.target.closest('[data-roretry]')) { RO.err = ''; return pRotation(); }
  if (!e.target.closest('#roTip')) roTipHide();
  if (RO.sel && innerWidth < 900 && !e.target.closest('#roSheet, .ro-svg')) { RO.sel = null; pRotation(); } // tap outside closes the phone sheet
});
// pointing (mouse): window + stronger tail; leaving hides it
document.addEventListener('pointerover', (e) => { if (S.route !== 'rotation' || e.pointerType === 'touch' || RO.drag) return; const el = e.target.closest && e.target.closest('.ro-pt[data-ros]'); if (el && RO.hov !== el.dataset.ros) { RO.hov = el.dataset.ros; roTip(RO.hov, el.dataset.ros === RO.sel); } });
document.addEventListener('pointerout', (e) => { if (S.route !== 'rotation' || e.pointerType === 'touch') return; const el = e.target.closest && e.target.closest('.ro-pt[data-ros]'); if (el && !(e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest(`.ro-pt[data-ros="${el.dataset.ros}"]`))) roTipHide(); });
// zoom: wheel / pinch; pan: drag on the chart
document.addEventListener('wheel', (e) => { if (S.route !== 'rotation') return; const svg = e.target.closest && e.target.closest('.ro-svg'); if (!svg) return; e.preventDefault(); const r = svg.getBoundingClientRect(); roZoom(e.deltaY < 0 ? 1.25 : 1 / 1.25, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
const roPtrs = new Map(); let roTap = null; // the last touch on the chart, before the phone's tap adjustment
document.addEventListener('pointerdown', (e) => { if (S.route !== 'rotation') return; const svg = e.target.closest && e.target.closest('.ro-svg'); if (!svg) return; roPtrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); roTap = { x: e.clientX, y: e.clientY, t: performance.now() };
  if (roPtrs.size === 2) { const [a, b] = [...roPtrs.values()]; RO.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), k: RO.z.k }; RO.drag = null; } else if (RO.z.k > 1.001) RO.drag = { x: e.clientX, y: e.clientY, cx: RO.z.cx, cy: RO.z.cy, moved: false }; });
document.addEventListener('pointermove', (e) => { if (S.route !== 'rotation' || !roPtrs.has(e.pointerId)) return; roPtrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); const g = roGeo; if (!g) return;
  if (RO.pinch && roPtrs.size === 2) { const [a, b] = [...roPtrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y), svg = $('.ro-svg'), r = svg.getBoundingClientRect(); roZoom((RO.pinch.k * d / RO.pinch.d) / RO.z.k, (a.x + b.x) / 2 - r.left, (a.y + b.y) / 2 - r.top); return; }
  const D = RO.drag; if (!D) return; const dx = e.clientX - D.x, dy = e.clientY - D.y; if (!D.moved && Math.hypot(dx, dy) < 4) return; D.moved = true; roTipHide();
  RO.z.cx = D.cx - (dx / (g.W - g.pad.l - g.pad.r)) * 2 * (g.bx / RO.z.k); RO.z.cy = D.cy + (dy / (g.H - g.pad.t - g.pad.b)) * 2 * (g.by / RO.z.k); roClampPan(); roDraw(); });
const roUp = (e) => { roPtrs.delete(e.pointerId); if (roPtrs.size < 2) RO.pinch = null; if (RO.drag) { if (RO.drag.moved) setTimeout(() => { RO.drag = null; }, 0); else RO.drag = null; } };
document.addEventListener('pointerup', roUp); document.addEventListener('pointercancel', roUp);
document.addEventListener('dblclick', (e) => { if (S.route !== 'rotation' || !(e.target.closest && e.target.closest('.ro-svg'))) return; RO.z = { k: 1, cx: 100, cy: 100 }; pRotationChartOnly(); });
document.addEventListener('keydown', (e) => { if (S.route !== 'rotation') return; const el = e.target.closest && e.target.closest('g[data-ros]'); if (el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); roPick(el.dataset.ros); } if (e.key === 'Escape' && RO.sel) { RO.sel = null; pRotation(); } });
document.addEventListener('focusin', (e) => { if (S.route !== 'rotation') return; const el = e.target.closest && e.target.closest('.ro-pt[data-ros]'); if (el) roTip(el.dataset.ros, el.dataset.ros === RO.sel); });
document.addEventListener('input', (e) => { if (S.route !== 'rotation' || !e.target.matches('[data-roq]')) return; RO.q = e.target.value; const V = roVisible(), l = $('.ro-list'); roDraw(V); if (l) l.innerHTML = roList(V); });
let roRz = 0, roWasMob = null; addEventListener('resize', () => { if (S.route !== 'rotation') return; cancelAnimationFrame(roRz); roRz = requestAnimationFrame(() => { const m = roMob(); if (roWasMob !== null && m !== roWasMob) { roWasMob = m; return pRotation(); } roWasMob = m; roDraw(); }); }, { passive: true });
// phones: swipe the docked card for the next / previous coin
let roSw = null;
document.addEventListener('touchstart', (e) => { if (S.route !== 'rotation' || !e.target.closest('#roDock')) return; const t = e.touches[0]; roSw = { x: t.clientX, y: t.clientY }; }, { passive: true });
document.addEventListener('touchend', (e) => { if (!roSw || S.route !== 'rotation') return; const t = e.changedTouches[0], dx = t.clientX - roSw.x, dy = t.clientY - roSw.y; roSw = null; if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) roDockStep(dx < 0 ? 1 : -1); }, { passive: true });
