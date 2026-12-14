/* KMS Capital – Liquidation heatmap over time (v96), the Leverage tab's "Heatmap" map. Loaded with the tab.
   Same estimate as the Estimated map (leverage.js heatmap()): each hour's open-interest increase is opened at that hour's price, split
   long / short by the venue's account ratio, across leverage tiers capped at each venue's max leverage; a decrease removes the same share
   from every open level and from the OI that was open before the window. Here every level is kept with the hour it was opened and the
   hour price first reached it (hourly candle high / low), so the chart shows each level from the hour it formed until price swept it.
   Rows: price; columns: hours; colour: USD that would be liquidated at that price, at that hour. The last column follows the live price. */
'use strict';
const LXC = (() => {
  const H1 = 36e5;
  const hourOf = (t) => Math.floor((t - 1) / H1) * H1; // an OI row at hh:00 closes the candle that opened at hh-1:00
  /* each assumed tier stands for the leverages around it (traders use 20x, 15x, 8x ... not only 25x or 10x): its weight is spread over
     0.85-1.18x of its leverage, never above the highest tier the venues allow; the total per tier is unchanged */
  const SPREAD = [[0.85, 0.15], [0.92, 0.2], [1, 0.3], [1.09, 0.2], [1.18, 0.15]];
  const spread = (tiers) => { const cap = Math.max(...tiers.map((x) => x[0]), 1); return tiers.flatMap(([L, w, mm]) => SPREAD.map(([f, s]) => [Math.max(1.5, Math.min(cap, L * f)), w * s, mm])); };
  /* rows: hourly OI [{ t, c (coins) | usd, px }]; K: hourly candles [{ t, o, h, l, c }] ascending; tiers [[L, w, mm]]; lsAt(t) -> long share
     -> { lv: [{ px, v, b, e, s }], F } where b = candle the level formed in, e = candle that first reached it (Infinity: still open),
        s = 1 short / 0 long, and a level's USD at candle c is v * F[c] / F[b] (F: running product of the OI-decrease factors) */
  function levels(rows, K, tiers, lsAt) {
    const n = K.length, at = new Map(K.map((k, i) => [k.t, i])), lv = [], fac = new Float64Array(n).fill(1);
    if (!n || rows.length < 3) return { lv, F: Float64Array.from(fac) };
    const col = (t) => { const h = hourOf(t); if (at.has(h)) return at.get(h); return h < K[0].t ? 0 : -1; };
    const cn = (x) => (x.c != null && Number.isFinite(x.c) ? x.c : x.px ? x.usd / x.px : 0);
    const reach = (b, f) => { for (let j = b + 1; j < n; j++) if (f(K[j])) return j; return Infinity; };
    let pool = Math.max(0, cn(rows[0])), open = 0;
    for (let i = 1; i < rows.length; i++) {
      const b = col(rows[i].t); if (b < 0) continue; const dc = cn(rows[i]) - cn(rows[i - 1]);
      if (dc < 0) { const tot = pool + open; if (tot > 0) { const k = Math.max(0, 1 + dc / tot); fac[b] *= k; pool *= k; open *= k; } continue; }
      if (!(dc > 0)) continue;
      const e = rows[i].px, d = dc * e, lf = lsAt(rows[i].t); let alive = 0;
      tiers.forEach(([L, w, mm]) => { // tiers: spread() of the assumed mix
        const lp = e * (1 - 1 / L + mm), sp = e * (1 + 1 / L - mm), eL = reach(b, (k) => k.l <= lp), eS = reach(b, (k) => k.h >= sp);
        if (eL === Infinity) alive += w * lf; if (eS === Infinity) alive += w * (1 - lf);
        lv.push({ px: lp, v: d * w * lf, b, e: eL, s: 0 }, { px: sp, v: d * w * (1 - lf), b, e: eS, s: 1 });
      });
      open += dc * alive;
    }
    const F = new Float64Array(n); let f = 1; for (let c = 0; c < n; c++) { f *= fac[c]; F[c] = f; }
    return { lv, F };
  }
  /* USD per cell for candles [c0, c1) and rows of equal price height between lo and hi (row 0 at the top) */
  function grid(L, c0, c1, lo, hi, R) {
    const W = c1 - c0, gL = new Float64Array(W * R), gS = new Float64Array(W * R);
    L.lv.forEach((l) => { if (!(l.v > 0) || l.px < lo || l.px >= hi) return; const r = Math.min(R - 1, Math.floor((hi - l.px) / (hi - lo) * R)), g = l.s ? gS : gL;
      const a = Math.max(c0, l.b), z = Math.min(c1, l.e); const base = L.F[l.b] || 1; for (let c = a; c < z; c++) g[(c - c0) * R + r] += l.v * L.F[c] / base; });
    return { gL, gS, W, R, c0, c1, lo, hi };
  }
  /* candles from hourly OI rows when no venue's candles load: close only, so wicks are not known */
  const fromRows = (rows) => rows.slice(1).map((x, i) => { const o = rows[i].px; return { t: hourOf(x.t), o, h: Math.max(o, x.px), l: Math.min(o, x.px), c: x.px }; });
  /* v97 real positions: Hyperliquid snapshots (data/hlh/<COIN>.json) -> cells. snaps = [{ t, L: [[px, usd]], S: [[px, usd]] }] ascending.
     A column shows the latest snapshot taken in or before its hour, up to CARRY hours old, less the levels a candle after the snapshot's
     hour has reached (those positions were liquidated); `live` (the newest snapshot with the live re-read, already without reached
     levels) replaces the last column. src[c] = the snapshot time a column shows (0: none). */
  const CARRY = 16;
  function gridSnaps(snaps, K, c0, c1, lo, hi, R, live) {
    const W = c1 - c0, gL = new Float64Array(W * R), gS = new Float64Array(W * R), src = new Array(W).fill(0), sh = snaps.map((s) => Math.floor(s.t / H1) * H1);
    const put = (a, g, c, keep) => a.forEach(([p, v]) => { if (p < lo || p >= hi || !keep(p)) return; g[c * R + Math.min(R - 1, Math.floor((hi - p) / (hi - lo) * R))] += v; });
    let j = -1, mn = Infinity, mx = -Infinity;
    for (let c = 0; c < c1; c++) {
      while (j + 1 < snaps.length && sh[j + 1] <= K[c].t) { j++; mn = Infinity; mx = -Infinity; }
      if (j >= 0 && K[c].t > sh[j]) { mn = Math.min(mn, K[c].l); mx = Math.max(mx, K[c].h); }
      if (c < c0) continue;
      if (live && c === c1 - 1) { put(live.L, gL, c - c0, () => true); put(live.S, gS, c - c0, () => true); src[c - c0] = live.t; continue; }
      if (j < 0 || K[c].t - sh[j] > CARRY * H1) continue;
      put(snaps[j].L, gL, c - c0, (p) => p < mn); put(snaps[j].S, gS, c - c0, (p) => p > mx); src[c - c0] = snaps[j].t;
    }
    return { gL, gS, W, R, c0, c1, lo, hi, src };
  }
  /* a data/hlh file -> snapshots at real prices (bin middle) */
  const snapsOf = (h) => h.t.map((t, k) => { const m = h.m[k], at = (i) => m * (1 + (i + 0.5) * h.step / 100); return { t, L: h.L[k].map(([i, v]) => [at(i), v]), S: h.S[k].map(([i, v]) => [at(i), v]) }; });
  const fname = (coin) => coin.replace(/[^A-Za-z0-9_-]/g, '_'); // as scripts/build_hl_hist.py
  return { H1, hourOf, levels, grid, fromRows, spread, SPREAD, CARRY, gridSnaps, snapsOf, fname };
})();
if (typeof module !== 'undefined') module.exports = LXC;

/* ---------- browser ---------- */
const LXV = { // hourly candles, oldest first; the first venue of the coin that answers is used
  binance: async (p) => (await getJSON(`https://fapi.binance.com/fapi/v1/klines?symbol=${p}&interval=1h&limit=220`)).map((x) => ({ t: +x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4] })),
  bybit: async (p) => (await getJSON(`https://api.bybit.com/v5/market/kline?category=linear&symbol=${p}&interval=60&limit=220`)).result.list.map((x) => ({ t: +x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4] })).reverse(),
  okx: async (p) => (await getJSON(`https://www.okx.com/api/v5/market/candles?instId=${p}&bar=1H&limit=220`)).data.map((x) => ({ t: +x[0], o: +x[1], h: +x[2], l: +x[3], c: +x[4] })).reverse(),
  hyperliquid: async (p, from) => (await getJSON('https://api.hyperliquid.xyz/info', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'candleSnapshot', req: { coin: p, interval: '1h', startTime: from, endTime: Date.now() } }) }))
    .map((x) => ({ t: +x.t, o: +x.o, h: +x.h, l: +x.l, c: +x.c })) };
const LXN = { binance: 'Binance', bybit: 'Bybit', okx: 'OKX', hyperliquid: 'Hyperliquid' };
const LX = { sym: null, M: null, K: null, src: null, L: null, span: 72, ctr: 1, G: null, busy: false, mode: 'est', R: null };
/* v97 real mode: the coin's on-chain history, read once per coin; null when the file has none */
async function lxReal() {
  if (LX.R && LX.R.sym === LX.sym) return LX.R.snaps; const sym = LX.sym, coin = (LX.M.vs.find((v) => v.venue === 'hyperliquid') || {}).pair || sym;
  let snaps = null; try { const h = await getJSON(`data/hlh/${LXC.fname(coin)}.json?t=${Math.floor(Date.now() / 6e5)}`); if (h && h.t && h.t.length) snaps = LXC.snapsOf(h); } catch (e) { /* none for this coin */ }
  if (LX.sym === sym) LX.R = { sym, snaps }; return snaps;
}
/* the newest snapshot with the live re-read of the largest accounts and the live price (the On-chain map's own model) */
function lxLive() {
  const C = typeof HLQ !== 'undefined' && HLQ.cur; if (!C || C.sym !== LX.sym || typeof hlqModel !== 'function') return null;
  const H = hlqModel(C.x, C.d, C.lastP || ((tokBySym(LX.sym) || {}).price), C.ext, C.live), md = (b) => (b.lo + b.hi) / 2, a = H.bands.filter((b) => !b.hit);
  return { t: C.live ? C.live.at : Date.parse(C.d.updated), L: a.filter((b) => !b.s).map((b) => [md(b), b.v]), S: a.filter((b) => b.s).map((b) => [md(b), b.v]), live: !!C.live };
}
const LXSPAN = [[24, '1D'], [72, '3D'], [168, '7D']];
/* viridis-like scale, dark (nothing) to bright (largest) */
const LXLUT = (() => { const st = [[24, 12, 38], [68, 1, 84], [59, 82, 139], [33, 145, 140], [94, 201, 98], [253, 231, 37]], out = [];
  for (let i = 0; i < 256; i++) { const x = i / 255 * (st.length - 1), k = Math.min(st.length - 2, Math.floor(x)), f = x - k; out.push(st[k].map((v, j) => Math.round(v + (st[k + 1][j] - v) * f))); } return out; })();
const lxLsAt = (lsV) => (tm) => { if (!lsV || !lsV.ls || !lsV.ls.length) return 0.5; let r = lsV.ls[0].r; for (const x of lsV.ls) if (x.t <= tm) r = x.r; return r / (1 + r); };

async function lxStart(t, M) {
  const box = $('#lvX'); if (!box) return; LX.sym = t.symbol; LX.M = M; LX.K = null; LX.L = null;
  box.innerHTML = `<div class="sk" style="height:360px"></div>`;
  const rows = M.agg || [], from = rows.length ? rows[0].t - 2 * LXC.H1 : Date.now() - 200 * LXC.H1;
  let K = null, src = null;
  for (const v of M.vs) { if (!LXV[v.venue] || !v.pair) continue; try { const k = await LXV[v.venue](v.pair, from); if (k.length > 24) { K = k; src = v.venue; break; } } catch (e) { /* next venue */ } }
  if (S.lvM !== M || S.sel !== t.symbol) return;
  if (!K) K = LXC.fromRows(rows);
  K = K.filter((k) => k.t >= from && k.h > 0 && k.l > 0).sort((a, b) => a.t - b.t);
  LX.K = K; LX.src = src;
  // the Estimated map uses the same wicks: each OI row learns its hour's high and low, so both maps drop the same swept levels
  if (src) { const byT = new Map(K.map((k) => [k.t, k])); rows.forEach((x) => { const k = byT.get(LXC.hourOf(x.t)); if (k) { x.lo = k.l; x.hi = k.h; } });
    if (M.reheat && $('#lvH')) { const H = M.reheat(); if (H) { M.heat = H; liqHeat($('#lvH'), H, M.agg); } } }
  lxBuild(); LX.mode = 'est'; if (S.lxMode === 'real' && await lxReal()) LX.mode = 'real'; if (S.lvM !== M || S.sel !== t.symbol) return; lxShell(box); lxDraw();
}
function lxBuild() { const M = LX.M; LX.L = LXC.levels(M.agg || [], LX.K, LXC.spread(levMix(M.vs || [])), lxLsAt(M.lsV)); }
/* live price: the current hour's candle moves with it, and levels it reaches close */
function lxTick(price) {
  if (!LX.K || !LX.K.length || !(price > 0) || S.sel !== LX.sym) return;
  const h = LXC.hourOf(Date.now() + 1), K = LX.K, last = K[K.length - 1];
  if (h > last.t) K.push({ t: h, o: last.c, h: price, l: price, c: price }); else { last.h = Math.max(last.h, price); last.l = Math.min(last.l, price); last.c = price; }
  lxBuild(); if (S.lvTab === 'heat' || !S.lvTab) lxDraw(); // real mode: the last column re-reads the live On-chain model too
}
function lxShell(box) {
  const btn = LXSPAN.map(([h, l]) => `<button type="button" class="lx-sp${LX.span === h ? ' on' : ''}" data-lxspan="${h}" aria-pressed="${LX.span === h}">${l}</button>`).join('');
  const nv = (LX.M && LX.M.vs && LX.M.vs.length) || 4, mb = [['est', X(`Model · ${nv} venues`, `ประมาณการ ${nv} กระดาน`)], ['real', X('Real · Hyperliquid', 'พอร์ตจริง Hyperliquid')]].map(([k, l]) => `<button type="button" class="lx-sp${LX.mode === k ? ' on' : ''}" data-lxmode="${k}" aria-pressed="${LX.mode === k}">${esc(l)}</button>`).join('');
  box.innerHTML = `<div class="lx-bar"><div class="lx-spans lx-modes" role="group" aria-label="${esc(X('Source', 'ที่มา'))}">${mb}</div><div class="lx-spans" role="group" aria-label="${esc(X('Time range', 'ช่วงเวลา'))}">${btn}</div>
      <label class="lx-ctr"><span>${esc(X('Contrast', 'ความเข้ม'))}</span><input type="range" min="0.2" max="3" step="0.1" value="${LX.ctr}" data-lxctr aria-label="${esc(X('Contrast', 'ความเข้ม'))}"></label></div>
    <div class="lx-wrap" data-lxwrap><canvas class="lx-cv" data-lxcv role="img" aria-label="${esc(X('Liquidation heatmap: price over time, brighter where more would be liquidated', 'Liquidation heatmap: ราคาตามเวลา สีสว่างคือจุดที่จะโดนล้างมาก'))}"></canvas><div class="lx-tip" data-lxtip hidden></div></div>
    <div class="lx-leg"><span class="mut">${esc(X('Less', 'น้อย'))}</span><i class="lx-grad"></i><span class="mut" data-lxmax></span><span class="mut" data-lxsrc></span></div>`;
  box.querySelector('.lx-modes').addEventListener('click', async (e) => { const x = e.target.closest('[data-lxmode]'); if (!x || LX.busy) return; const k = x.dataset.lxmode;
    const set = (m) => { LX.mode = S.lxMode = m; box.querySelectorAll('[data-lxmode]').forEach((b) => { const on = b.dataset.lxmode === m; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }); };
    if (k === 'real') { LX.busy = true; x.classList.add('wait'); const s = await lxReal(); LX.busy = false; x.classList.remove('wait');
      if (!s) { const n = box.querySelector('[data-lxsrc]'); if (n) n.textContent = X('· no real Hyperliquid data for this coin', '· เหรียญนี้ไม่มีข้อมูลพอร์ตจริงบน Hyperliquid'); x.disabled = true; return; } }
    set(k); box.querySelector('[data-lxtip]').hidden = true; lxDraw(); });
  box.querySelector('.lx-spans:not(.lx-modes)').addEventListener('click', (e) => { const x = e.target.closest('[data-lxspan]'); if (!x) return; LX.span = +x.dataset.lxspan;
    box.querySelectorAll('[data-lxspan]').forEach((b) => { const on = +b.dataset.lxspan === LX.span; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }); lxDraw(); });
  box.querySelector('[data-lxctr]').addEventListener('input', (e) => { LX.ctr = +e.target.value; lxDraw(); });
  const cv = box.querySelector('[data-lxcv]'), tip = box.querySelector('[data-lxtip]');
  const hover = (e) => { const G = LX.G; if (!G) return; const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (x < 0 || x > G.pw || y < G.top || y > G.top + G.ph) { tip.hidden = true; return; }
    const c = Math.min(G.W - 1, Math.floor(x / G.pw * G.W)), row = Math.min(G.R - 1, Math.floor((y - G.top) / G.ph * G.R)), i = c * G.R + row, k = LX.K[G.c0 + c];
    const pLo = G.hi - (row + 1) * (G.hi - G.lo) / G.R, pHi = G.hi - row * (G.hi - G.lo) / G.R, vl = G.gL[i], vs = G.gS[i];
    tip.innerHTML = `<b>${esc(new Date(k.t).toLocaleString(loc(), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }))}</b><br>${esc(X('Price', 'ราคา'))} ${px(pLo)}–${px(pHi)}<br>`
      + (vl > 0 ? `<span class="l">${esc(X('Longs liquidated here', 'Long โดนล้างตรงนี้'))} ≈ ${big(vl)}</span><br>` : '') + (vs > 0 ? `<span class="s">${esc(X('Shorts liquidated here', 'Short โดนล้างตรงนี้'))} ≈ ${big(vs)}</span><br>` : '')
      + (vl > 0 || vs > 0 ? '' : `<span class="mut">${esc(G.src ? (G.src[c] ? X('No open position here', 'ไม่มีสถานะที่ราคานี้') : X('No snapshot for this hour', 'ไม่มีรอบเก็บข้อมูลช่วงนี้')) : X('No estimated level', 'ไม่มีระดับที่ประมาณได้'))}</span><br>`)
      + (G.src && G.src[c] ? `<span class="mut">${esc(c === G.W - 1 && G.live ? X('Live: latest snapshot + largest accounts re-read', 'สด: รอบล่าสุด + บัญชีใหญ่อ่านใหม่') : X(`Snapshot ${new Date(G.src[c]).toLocaleString(loc(), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`, `ข้อมูลรอบ ${new Date(G.src[c]).toLocaleString(loc(), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}`))}</span><br>` : '')
      + `<span class="mut">O ${px(k.o)} H ${px(k.h)} L ${px(k.l)} C ${px(k.c)}</span>`;
    tip.hidden = false; tip.dataset.lxc = G.c0 + c; tip.dataset.lxr = row;
    const tw = tip.offsetWidth, th = tip.offsetHeight; tip.style.left = Math.max(0, Math.min(r.width - tw, x + 12 > r.width - tw ? x - tw - 12 : x + 12)) + 'px'; tip.style.top = Math.max(0, Math.min(r.height - th, y - th - 10 < 0 ? y + 14 : y - th - 10)) + 'px'; };
  cv.addEventListener('pointermove', hover); cv.addEventListener('pointerdown', hover);
  cv.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') tip.hidden = true; });
}
function lxDraw() {
  const box = $('#lvX'); if (!box || !LX.L || !LX.K || !LX.K.length) return; const cv = box.querySelector('[data-lxcv]'); if (!cv) return;
  const wrap = box.querySelector('[data-lxwrap]'), Wpx = wrap.clientWidth; if (!Wpx) return; // hidden tab: drawn when shown
  const ph0 = innerWidth < 600 ? 340 : 440, dpr = window.devicePixelRatio || 1, axR = innerWidth < 600 ? 50 : 64, axB = 22, top = 6, pw = Wpx - axR, ph = ph0 - top - axB;
  cv.width = Math.round(Wpx * dpr); cv.height = Math.round(ph0 * dpr); cv.style.height = ph0 + 'px'; const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, Wpx, ph0);
  const K = LX.K, n = K.length, c1 = n, c0 = Math.max(0, n - LX.span), V = K.slice(c0, c1), live = (tokBySym(LX.sym) || {}).price || V[V.length - 1].c;
  let lo = Math.min(...V.map((k) => k.l), live), hi = Math.max(...V.map((k) => k.h), live); const pad = Math.max((hi - lo) * 0.2, live * 0.025); lo -= pad; hi += pad;
  const real = LX.mode === 'real' && LX.R && LX.R.sym === LX.sym && LX.R.snaps, lv = real ? lxLive() : null;
  const R = Math.max(60, Math.round(ph / 3)), G = real ? LXC.gridSnaps(real, K, c0, c1, lo, hi, R, lv) : LXC.grid(LX.L, c0, c1, lo, hi, R); Object.assign(G, { pw, ph, top, live: !!(lv && lv.live) });
  const sums = []; for (let i = 0; i < G.gL.length; i++) { const v = G.gL[i] + G.gS[i]; if (v > 0) sums.push(v); } sums.sort((a, b) => a - b);
  const q = sums.length ? sums[Math.min(sums.length - 1, Math.floor(sums.length * 0.9))] : 1, ref = q * LX.ctr; // brightest from the top 10 % of cells up; the slider moves it
  // cells: one pixel per cell, scaled up without smoothing
  const off = document.createElement('canvas'); off.width = G.W; off.height = R; const og = off.getContext('2d'), im = og.createImageData(G.W, R);
  for (let c = 0; c < G.W; c++) for (let r = 0; r < R; r++) { const v = G.gL[c * R + r] + G.gS[c * R + r], x = v > 0 ? Math.min(1, Math.pow(v / ref, 0.5)) : 0, col = LXLUT[Math.round(x * 255)], o = (r * G.W + c) * 4;
    im.data[o] = col[0]; im.data[o + 1] = col[1]; im.data[o + 2] = col[2]; im.data[o + 3] = 255; }
  og.putImageData(im, 0, 0); g.imageSmoothingEnabled = false; g.drawImage(off, 0, top, pw, ph);
  const y = (v) => top + (hi - v) / (hi - lo) * ph, cw = pw / G.W, cs = getComputedStyle(document.documentElement), tx = (cs.getPropertyValue('--tx2') || '#888').trim() || '#888';
  // candles
  V.forEach((k, i) => { const x = i * cw + cw / 2, up = k.c >= k.o; g.strokeStyle = g.fillStyle = up ? 'rgba(38,198,160,.95)' : 'rgba(255,92,92,.95)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(Math.round(x) + 0.5, y(k.h)); g.lineTo(Math.round(x) + 0.5, y(k.l)); g.stroke();
    const bw = Math.max(1, cw * 0.6), yt = y(Math.max(k.o, k.c)), yb = y(Math.min(k.o, k.c)); g.fillRect(x - bw / 2, yt, bw, Math.max(1, yb - yt)); });
  // live price
  const yp = y(live); g.setLineDash([4, 4]); g.strokeStyle = 'rgba(255,255,255,.85)'; g.beginPath(); g.moveTo(0, yp); g.lineTo(pw, yp); g.stroke(); g.setLineDash([]);
  // axes
  g.font = '11px system-ui, sans-serif'; g.fillStyle = tx; g.textBaseline = 'middle';
  const raw = (hi - lo) / 6, mag = Math.pow(10, Math.floor(Math.log10(raw))), fr = raw / mag, step = (fr < 1.5 ? 1 : fr < 3 ? 2 : fr < 7 ? 5 : 10) * mag;
  for (let v = Math.ceil(lo / step) * step; v < hi; v += step) { const yy = y(v); if (yy < top + 6 || yy > top + ph - 6) continue; g.fillText(px(v), pw + 4, yy); }
  g.fillStyle = '#3b82f6'; const lbl = px(live), lw = g.measureText(lbl).width + 8; g.fillRect(pw + 1, yp - 9, Math.min(axR - 2, lw), 18); g.fillStyle = '#fff'; g.fillText(lbl, pw + 4, yp);
  g.fillStyle = tx; g.textBaseline = 'alphabetic'; const every = LX.span <= 24 ? 4 : LX.span <= 72 ? 12 : 24, minGap = innerWidth < 600 ? 70 : 90; let lastX = -1e9;
  V.forEach((k, i) => { const d = new Date(k.t); if (d.getHours() % every || (every >= 12 && d.getMinutes())) return; const x = i * cw; if (x - lastX < minGap || x > pw - 30) return; lastX = x;
    const s = every >= 12 ? d.toLocaleString(loc(), { month: 'short', day: 'numeric', ...(every === 12 ? { hour: '2-digit', minute: '2-digit' } : {}) }) : d.toLocaleTimeString(loc(), { hour: '2-digit', minute: '2-digit' });
    g.fillRect(x, top + ph, 1, 4); g.fillText(s, x + 3, ph0 - 5); });
  LX.G = G;
  const mx = box.querySelector('[data-lxmax]'); if (mx) mx.textContent = X(`More (${big(ref)}+ in a cell)`, `มาก (ช่องละ ${big(ref)} ขึ้นไป)`);
  const sr = box.querySelector('[data-lxsrc]'); if (sr) sr.textContent = (real ? X(`· real positions of the largest 5,000 Hyperliquid accounts, ${real.length} hourly snapshots`, `· พอร์ตจริง 5,000 บัญชีใหญ่สุดบน Hyperliquid ${real.length} รอบ`) : '')
    + (LX.src ? X(` · candles: ${LXN[LX.src]} 1h`, ` · แท่งเทียน: ${LXN[LX.src]} 1 ชม.`) : X(' · hourly closes (no candles loaded)', ' · ราคาปิดรายชั่วโมง (ดึงแท่งเทียนไม่ได้)'));
}
let lxRz; if (typeof window !== 'undefined') window.addEventListener('resize', () => { clearTimeout(lxRz); lxRz = setTimeout(lxDraw, 150); });
