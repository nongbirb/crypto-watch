/* KMS Capital – Options tab (v111). Live, in the browser, from Deribit's public API (no key): the largest crypto options venue.
   BTC and ETH: coin-settled options (BTC-..., ETH-...) plus USDC-settled ones (BTC_USDC-..., ETH_USDC-...), added together.
   SOL, XRP, HYPE, AVAX, TRX: USDC-settled options only.
   Open interest on Deribit options is in coins (docs: "for options ... the underlying base currency coin"), so USD = coins x index price.
   Implied volatility is Deribit's own mark IV per option. ATM IV, 25-delta skew and 30-day IV are worked out here from those marks:
   delta is Black-76 on the option's own forward (Deribit's underlying_price; its interest rate is 0), ATM IV is read at the forward
   from out-of-the-money options, and 30-day IV interpolates total variance between the two expiries around 30 days.
   For BTC and ETH the 30-day implied volatility shown is Deribit's own DVOL index. */
'use strict';
const OPC = (() => {
  const MON = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };
  const YR = 365 * 864e5;
  /* BTC-25DEC26-95000-P | SOL_USDC-25DEC26-150d5-C -> { base, exp (08:00 UTC), k, cp } */
  function parse(name) {
    const p = String(name).split('-'); if (p.length !== 4 || (p[3] !== 'C' && p[3] !== 'P')) return null;
    const m = /^(\d{1,2})([A-Z]{3})(\d{2})$/.exec(p[1]); if (!m || !(m[2] in MON)) return null;
    const k = +p[2].replace('d', '.'); if (!(k > 0)) return null;
    return { base: p[0].split('_')[0], exp: Date.UTC(2000 + +m[3], MON[m[2]], +m[1], 8), k, cp: p[3] };
  }
  /* standard normal CDF (Abramowitz-Stegun 7.1.26 on erf, error < 1.5e-7) */
  function ncdf(x) {
    const z = Math.abs(x) / Math.SQRT2, t = 1 / (1 + 0.3275911 * z);
    const e = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z);
    return x >= 0 ? 0.5 * (1 + e) : 0.5 * (1 - e);
  }
  /* Black-76 call delta on the forward (rate 0); put delta = call delta - 1 */
  function delta(F, K, iv, T, cp) {
    if (!(F > 0 && K > 0 && iv > 0 && T > 0)) return null;
    const s = iv / 100, d1 = (Math.log(F / K) + 0.5 * s * s * T) / (s * Math.sqrt(T)), c = ncdf(d1);
    return cp === 'C' ? c : c - 1;
  }
  /* linear interpolation of y at x over points sorted by x; null outside the range */
  function interp(pts, x) {
    for (let i = 1; i < pts.length; i++) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
      if ((x0 <= x && x <= x1) || (x1 <= x && x <= x0)) return x1 === x0 ? (y0 + y1) / 2 : y0 + (y1 - y0) * (x - x0) / (x1 - x0); }
    return null;
  }
  /* Deribit book summaries (any mix of coin- and USDC-settled) -> expiries for one coin, live ones only, nearest first */
  function build(rows, base, now) {
    const E = new Map(); let idx = 0, idxN = 0;
    rows.forEach((r) => { const o = parse(r.instrument_name); if (!o || o.base !== base || o.exp <= now) return;
      if (r.estimated_delivery_price > 0) { idx += r.estimated_delivery_price; idxN++; }
      let e = E.get(o.exp); if (!e) E.set(o.exp, (e = { exp: o.exp, K: new Map(), F: [], vol: 0, vC: 0, vP: 0 }));
      let s = e.K.get(o.k); if (!s) e.K.set(o.k, (s = { k: o.k, C: { oi: 0, ivw: 0 }, P: { oi: 0, ivw: 0 } }));
      const side = s[o.cp], oi = +r.open_interest || 0, iv = +r.mark_iv || 0;
      side.oi += oi; if (iv > 0) { const w = Math.max(oi, 1e-9); side.ivw += iv * w; side.w = (side.w || 0) + w; }
      if (r.underlying_price > 0) e.F.push(+r.underlying_price);
      e.vol += +r.volume_usd || 0; e['v' + o.cp] += +r.volume || 0; });
    const index = idxN ? idx / idxN : null;
    const out = [...E.values()].sort((a, b) => a.exp - b.exp).map((e) => {
      const F = e.F.length ? e.F.sort((a, b) => a - b)[e.F.length >> 1] : index, T = (e.exp - now) / YR;
      const strikes = [...e.K.values()].sort((a, b) => a.k - b.k).map((s) => ({ k: s.k, oiC: s.C.oi, oiP: s.P.oi,
        ivC: s.C.w ? s.C.ivw / s.C.w : null, ivP: s.P.w ? s.P.ivw / s.P.w : null }));
      const oiC = strikes.reduce((a, s) => a + s.oiC, 0), oiP = strikes.reduce((a, s) => a + s.oiP, 0);
      return { exp: e.exp, T, F, strikes, oiC, oiP, vol: e.vol, vC: e.vC, vP: e.vP, maxPain: maxPain(strikes), atm: atmIV(strikes, F), skew: skew25(strikes, F, T) };
    });
    return { index, exp: out };
  }
  /* the settlement price, among the listed strikes, at which open options would pay their holders the least */
  function maxPain(strikes) {
    let best = null, bestV = Infinity;
    strikes.forEach(({ k: S }) => { let v = 0;
      strikes.forEach((s) => { if (S > s.k) v += s.oiC * (S - s.k); else if (S < s.k) v += s.oiP * (s.k - S); });
      if (v < bestV) { bestV = v; best = S; } });
    return strikes.some((s) => s.oiC + s.oiP > 0) ? best : null;
  }
  /* IV at the forward, from out-of-the-money options (puts below the forward, calls above) */
  function atmIV(strikes, F) {
    if (!(F > 0)) return null;
    const pts = strikes.map((s) => [s.k, s.k >= F ? (s.ivC || s.ivP) : (s.ivP || s.ivC)]).filter((p) => p[1] > 0);
    return interp(pts, F);
  }
  /* 25-delta skew: IV of the 25-delta put minus IV of the 25-delta call, in vol points (> 0: downside protection costs more) */
  function skew25(strikes, F, T) {
    if (!(T > 1 / 365) || !(F > 0)) return null;
    const side = (cp, target) => { const pts = strikes.map((s) => { const iv = cp === 'C' ? s.ivC : s.ivP; return iv > 0 ? [delta(F, s.k, iv, T, cp), iv] : null; })
      .filter((p) => p && p[0] != null).sort((a, b) => a[0] - b[0]); return interp(pts, target); };
    const p = side('P', -0.25), c = side('C', 0.25);
    return p == null || c == null ? null : p - c;
  }
  /* 30-day implied vol: total variance (iv^2 T) interpolated between the expiries either side of 30 days */
  function iv30(exps) {
    const T30 = 30 / 365, e = exps.filter((x) => x.atm > 0 && x.T > 0);
    for (let i = 1; i < e.length; i++) { const a = e[i - 1], b = e[i];
      if (a.T <= T30 && T30 <= b.T) { const va = (a.atm / 100) ** 2 * a.T, vb = (b.atm / 100) ** 2 * b.T;
        return Math.sqrt((va + (vb - va) * (T30 - a.T) / (b.T - a.T)) / T30) * 100; } }
    return null;
  }
  /* 30-day skew at the same blend of the two expiries around 30 days */
  function skew30(exps) {
    const T30 = 30 / 365, e = exps.filter((x) => x.skew != null);
    for (let i = 1; i < e.length; i++) { const a = e[i - 1], b = e[i]; if (a.T <= T30 && T30 <= b.T) return a.skew + (b.skew - a.skew) * (T30 - a.T) / (b.T - a.T); }
    return null;
  }
  /* realized volatility, annualized (365 days), from the last n daily closes (closed candles only) */
  function realized(d1, now, n = 30) {
    const c = (d1 || []).filter((x) => x.t + 864e5 <= now).map((x) => x.c).slice(-(n + 1)); if (c.length < n + 1) return null;
    const r = []; for (let i = 1; i < c.length; i++) r.push(Math.log(c[i] / c[i - 1]));
    const m = r.reduce((a, b) => a + b, 0) / r.length, v = r.reduce((a, b) => a + (b - m) ** 2, 0) / (r.length - 1);
    return Math.sqrt(v * 365) * 100;
  }
  /* totals over every live expiry, in coins and USD. Volume: notional (coins traded x index, as most sites quote it) and premium paid (Deribit's volume_usd) */
  function totals(B) {
    const oiC = B.exp.reduce((a, e) => a + e.oiC, 0), oiP = B.exp.reduce((a, e) => a + e.oiP, 0);
    const vC = B.exp.reduce((a, e) => a + e.vC, 0), vP = B.exp.reduce((a, e) => a + e.vP, 0);
    return { oiC, oiP, oiUsd: B.index ? (oiC + oiP) * B.index : null, pc: oiC ? oiP / oiC : null, vol: B.exp.reduce((a, e) => a + e.vol, 0),
      volUsd: B.index ? (vC + vP) * B.index : null, vpc: vC ? vP / vC : null };
  }
  /* the expiry to watch: the nearest one holding at least 10 % of all open interest */
  function keyExpiry(B) {
    const all = B.exp.reduce((a, e) => a + e.oiC + e.oiP, 0); if (!all) return null;
    return B.exp.find((e) => (e.oiC + e.oiP) / all >= 0.1) || null;
  }
  return { parse, ncdf, delta, build, maxPain, atmIV, skew25, iv30, skew30, realized, totals, keyExpiry };
})();
if (typeof module !== 'undefined') module.exports = OPC;

/* ---------- live state: one coin, refreshed every minute while its Options tab is open ---------- */
const OPT_SRC = { BTC: ['BTC', 'USDC'], ETH: ['ETH', 'USDC'], SOL: ['USDC'], XRP: ['USDC'], HYPE: ['USDC'], AVAX: ['USDC'], TRX: ['USDC'] };
const OPT_DVOL = { BTC: 1, ETH: 1 };
const OP = { sym: null, B: null, at: 0, err: null, dv: null, dvAt: 0, loop: null, sel: null, busy: false };
const opJ = (path) => { const c = new AbortController(), to = setTimeout(() => c.abort(), 15e3);
  return fetch('https://www.deribit.com/api/v2/public/' + path, { signal: c.signal }).then((r) => { if (!r.ok) throw new Error('Deribit HTTP ' + r.status); return r.json(); })
    .then((j) => { if (!j || !j.result) throw new Error('Deribit: no result'); return j.result; }).finally(() => clearTimeout(to)); };
function opStop() { clearInterval(OP.loop); Object.assign(OP, { sym: null, B: null, at: 0, err: null, dv: null, dvAt: 0, loop: null, sel: null, busy: false }); }
async function opRead(sym) {
  if (OP.busy) return; OP.busy = true;
  try {
    const parts = await Promise.all(OPT_SRC[sym].map((c) => opJ(`get_book_summary_by_currency?currency=${c}&kind=option`)));
    if (OP.sym !== sym) return;
    OP.B = OPC.build([].concat(...parts), sym, Date.now()); OP.at = Date.now(); OP.err = null;
    if (OPT_DVOL[sym] && Date.now() - OP.dvAt > 300e3) {
      const end = Date.now(), r = await opJ(`get_volatility_index_data?currency=${sym}&start_timestamp=${end - 31 * 864e5}&end_timestamp=${end}&resolution=3600`).catch(() => null);
      if (OP.sym === sym && r && Array.isArray(r.data) && r.data.length) { OP.dv = r.data.map((x) => [x[0], x[4]]).sort((a, b) => a[0] - b[0]); OP.dvAt = Date.now(); }
    }
  } catch (e) { if (OP.sym === sym) OP.err = e.name === 'AbortError' ? 'Deribit did not answer in 15 s' : e.message; }
  finally { OP.busy = false; }
}
function renderOpt(t, b) {
  const sym = t.symbol;
  if (OP.sym !== sym) { opStop(); OP.sym = sym; }
  b.innerHTML = `<div id="opBox" class="op">${OP.B ? '' : '<div class="sk" style="height:16px;width:40%"></div><div class="sk" style="height:240px;margin-top:14px"></div>'}</div>`;
  const draw = () => { const box = $('#opBox'); if (box && S.tab === 'opt' && S.sel === sym) opDraw(box, t); };
  if (OP.B) draw();
  opRead(sym).then(draw);
  clearInterval(OP.loop);
  OP.loop = setInterval(() => { if (S.tab !== 'opt' || S.sel !== sym || !$('#opBox')) return opStop(); if (document.hidden) return; opRead(sym).then(draw); }, 60e3);
}
const opAgo = (ms) => { const s = Math.max(0, Math.round((Date.now() - ms) / 1e3)); return s < 60 ? XL(s + 's ago', s + ' วินาทีก่อน') : XL(Math.round(s / 60) + ' min ago', Math.round(s / 60) + ' นาทีก่อน'); };
const opDate = (ms) => new Date(ms).toLocaleDateString(LANG === 'th' ? 'th-TH' : 'en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const opLeft = (ms) => { const h = (ms - Date.now()) / 36e5; return h < 48 ? XL(Math.max(0, Math.round(h)) + ' h', Math.max(0, Math.round(h)) + ' ชม.') : XL(Math.round(h / 24) + ' days', Math.round(h / 24) + ' วัน'); };
const opV = (v, d = 1) => (v == null || isNaN(v) ? '–' : v.toFixed(d) + '%');
const opPC = (v) => (v == null || !isFinite(v) ? '–' : v.toFixed(2));
function opSpark(pts) {
  if (!pts || pts.length < 2) return '';
  const W = 240, H = 44, xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x0 = xs[0], x1 = xs[xs.length - 1], lo = Math.min(...ys), hi = Math.max(...ys), sp = hi - lo || 1;
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${((p[0] - x0) / (x1 - x0 || 1) * W).toFixed(1)},${(H - 3 - (p[1] - lo) / sp * (H - 6)).toFixed(1)}`).join('');
  return `<svg class="op-spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/></svg>`;
}
/* open interest by strike for one expiry: calls up, puts down, within about +-35 % of the forward */
function opStrikes(e, price, boxW) {
  const F = e.F || price, lo = Math.min(F * 0.65, e.maxPain ? e.maxPain * 0.97 : Infinity), hi = Math.max(F * 1.35, e.maxPain ? e.maxPain * 1.03 : 0);
  const s = e.strikes.filter((x) => x.k >= lo && x.k <= hi && x.oiC + x.oiP > 0); if (!s.length) return `<p class="mut">${esc(XL('No open interest near the price for this expiry.', 'ไม่มีสัญญาค้างใกล้ราคาในรอบนี้'))}</p>`;
  const W = Math.max(300, Math.round(boxW || 720)), H = W < 560 ? 200 : 240, mid = H / 2, top = 14, bw = W / s.length, m = Math.max(...s.map((x) => Math.max(x.oiC, x.oiP))) || 1, k0 = s[0].k, k1 = s[s.length - 1].k;
  const xOf = (k) => { if (k <= k0) return 0; if (k >= k1) return W; for (let i = 1; i < s.length; i++) if (k <= s[i].k) return (i - 1 + (k - s[i - 1].k) / (s[i].k - s[i - 1].k)) * bw + bw / 2; return W; };
  const step = Math.ceil(s.length / Math.max(3, Math.floor(W / 64)));
  const bars = s.map((x, i) => { const hc = x.oiC / m * (mid - top), hp = x.oiP / m * (mid - top), X = (i * bw + bw * 0.15).toFixed(1), w = (bw * 0.7).toFixed(1);
    const tip = `${px(x.k)} · ${XL('calls', 'call')} ${x.oiC.toLocaleString('en-US', { maximumFractionDigits: 1 })} · ${XL('puts', 'put')} ${x.oiP.toLocaleString('en-US', { maximumFractionDigits: 1 })} ${t0()}`;
    return `<g><title>${esc(tip)}</title><rect class="cl" x="${X}" y="${(mid - hc).toFixed(1)}" width="${w}" height="${hc.toFixed(1)}"/><rect class="pt" x="${X}" y="${mid}" width="${w}" height="${hp.toFixed(1)}"/></g>`
      + (i % step === 0 ? `<text x="${(i * bw + bw / 2).toFixed(1)}" y="${H - 2}">${esc(opK(x.k))}</text>` : ''); }).join('');
  const near = price > 0 && e.maxPain > 0 && Math.abs(xOf(price) - xOf(e.maxPain)) < 90;
  const line = (k, cls, lbl) => (k > 0 ? `<line class="${cls}" x1="${xOf(k).toFixed(1)}" x2="${xOf(k).toFixed(1)}" y1="${top - 6}" y2="${H - 14}"/><text class="${cls}" x="${Math.min(W - 4, Math.max(4, xOf(k))).toFixed(1)}" y="${cls === 'mp' && near ? top + 10 : top - 8}" text-anchor="${xOf(k) > W * 0.8 ? 'end' : xOf(k) < W * 0.2 ? 'start' : 'middle'}">${esc(lbl)}</text>` : '');
  return `<svg class="op-oi" viewBox="0 0 ${W} ${H + 8}" role="img" aria-label="${esc(XL('Open interest by strike', 'สัญญาค้างตามราคาใช้สิทธิ'))}"><line class="ax" x1="0" x2="${W}" y1="${mid}" y2="${mid}"/>${bars}${line(price, 'now', XL('Price', 'ราคา'))}${line(e.maxPain, 'mp', 'Max pain')}</svg>`;
  function t0() { return XL('coins', 'เหรียญ'); }
}
const opK = (k) => (k >= 1e4 ? (k / 1e3).toFixed(k % 1e3 ? 1 : 0) + 'k' : k >= 100 ? String(Math.round(k)) : String(+k.toFixed(4)));
function opDraw(box, t) {
  const sym = t.symbol, B = OP.B;
  if (!B) { box.innerHTML = `<p class="err">${esc(XL('Could not read Deribit options', 'อ่านข้อมูลออปชันจาก Deribit ไม่ได้'))}${OP.err ? ': ' + esc(OP.err) : ''}</p>`; return; }
  if (!B.exp.length) { box.innerHTML = `<p class="mut">${esc(XL(`Deribit lists no live ${sym} options right now.`, `ตอนนี้ Deribit ไม่มีออปชัน ${sym} ที่ยังไม่หมดอายุ`))}</p>`; return; }
  const now = Date.now(), T = OPC.totals(B), K = OPC.keyExpiry(B), price = t.price || B.index;
  const rv = OPC.realized(t.d1, now), dv = OPT_DVOL[sym] && OP.dv ? OP.dv[OP.dv.length - 1][1] : null;
  const dv24 = dv != null ? (() => { const a = OP.dv.filter((p) => p[0] <= OP.dv[OP.dv.length - 1][0] - 864e5); return a.length ? dv - a[a.length - 1][1] : null; })() : null;
  const iv = dv != null ? dv : OPC.iv30(B.exp), sk = OPC.skew30(B.exp);
  const ivSrc = dv != null ? XL(`Deribit DVOL index (30-day implied vol)${dv24 != null ? ' · ' + (dv24 >= 0 ? '+' : '−') + Math.abs(dv24).toFixed(1) + ' in 24 h' : ''}`, `ดัชนี DVOL ของ Deribit (vol คาดการณ์ 30 วัน)${dv24 != null ? ' · ' + (dv24 >= 0 ? '+' : '−') + Math.abs(dv24).toFixed(1) + ' ใน 24 ชม.' : ''}`)
    : XL('At-the-money IV, blended to 30 days', 'IV ที่ราคาปัจจุบัน ปรับเป็นระยะ 30 วัน');
  const ivVs = iv != null && rv != null ? (iv > rv * 1.15 ? XL('Options price in bigger moves than the last 30 days had.', 'ตลาดออปชันคาดว่าจะผันผวนมากกว่า 30 วันที่ผ่านมา') : iv < rv * 0.85 ? XL('Options price in smaller moves than the last 30 days had.', 'ตลาดออปชันคาดว่าจะผันผวนน้อยกว่า 30 วันที่ผ่านมา') : XL('About in line with the last 30 days.', 'ใกล้เคียงกับ 30 วันที่ผ่านมา')) : '';
  const skTxt = sk == null ? '' : sk > 1 ? XL('Puts cost more than calls: traders pay up for downside protection.', 'put แพงกว่า call: คนยอมจ่ายเพื่อป้องกันขาลง') : sk < -1 ? XL('Calls cost more than puts: traders pay up for upside.', 'call แพงกว่า put: คนยอมจ่ายเพื่อเก็งขาขึ้น') : XL('Puts and calls priced about the same.', 'put กับ call ราคาใกล้กัน');
  const card = (h, v, d, cls = '') => `<div class="of-card"><div class="mut">${esc(h)}</div><div class="v ${cls}">${v}</div><div class="d">${d}</div></div>`;
  const cards = [
    card(XL('Open interest', 'สัญญาค้าง (OI)'), esc(big(T.oiUsd)), esc(XL(`Calls ${big(T.oiC * B.index)} · puts ${big(T.oiP * B.index)} · put/call ${opPC(T.pc)}`, `Call ${big(T.oiC * B.index)} · Put ${big(T.oiP * B.index)} · put/call ${opPC(T.pc)}`))),
    card(XL('Volume, 24 h', 'วอลุ่ม 24 ชม.'), esc(big(T.volUsd)), esc(XL(`Notional traded · premium paid ${big(T.vol)} · put/call ${opPC(T.vpc)}`, `มูลค่าสัญญาที่ซื้อขาย · ค่าพรีเมียมที่จ่าย ${big(T.vol)} · put/call ${opPC(T.vpc)}`))),
    card(XL('Implied volatility', 'ความผันผวนคาดการณ์ (IV)'), esc(opV(iv)), esc(ivSrc) + (rv != null ? '<br>' + esc(XL(`Realized 30 d: ${opV(rv)}. `, `ที่เกิดจริง 30 วัน: ${opV(rv)} · `)) + esc(ivVs) : '') + (dv != null ? opSpark(OP.dv) : '')),
    card(XL('Skew, 30 d (25-delta)', 'Skew 30 วัน (25-delta)'), sk == null ? '–' : (sk >= 0 ? '+' : '−') + Math.abs(sk).toFixed(1), esc(XL('Put IV minus call IV, vol points. ', 'IV ของ put ลบ IV ของ call (จุด vol) · ') + skTxt), sk > 1 ? 'dn' : sk < -1 ? 'up' : ''),
  ].join('');
  if (!OP.sel || !B.exp.some((e) => e.exp === OP.sel)) OP.sel = (K || B.exp[0]).exp;
  const E = B.exp.find((e) => e.exp === OP.sel), list = B.exp.slice(0, 8);
  if (!list.some((e) => e.exp === E.exp)) list.push(E);
  const mpd = E.maxPain && price ? (E.maxPain / price - 1) * 100 : null;
  const key = K ? `<div class="op-key"><b>${esc(XL('Next big expiry', 'วันหมดอายุก้อนใหญ่ถัดไป'))}:</b> ${esc(opDate(K.exp))} 08:00 UTC (${esc(XL('in ', 'อีก '))}${esc(opLeft(K.exp))}) · ${esc(big((K.oiC + K.oiP) * B.index))} · max pain ${esc(px(K.maxPain))}${K.maxPain && price ? ` (${esc(pct((K.maxPain / price - 1) * 100, 1))} ${esc(XL('from price', 'จากราคา'))})` : ''} · put/call ${esc(opPC(K.oiC ? K.oiP / K.oiC : null))}${K.maxPain && price && Math.abs(K.maxPain / price - 1) > 0.2 ? '<br><span class="mut">' + esc(XL('Max pain is far from the price: much of this open interest was opened when the price was elsewhere.', 'Max pain อยู่ห่างจากราคามาก: สัญญาค้างส่วนใหญ่ของรอบนี้เปิดไว้ตอนราคาอยู่ระดับอื่น')) + '</span>' : ''}</div>` : '';
  const seg = `<div class="seg sm op-seg" role="group" aria-label="${esc(XL('Expiry', 'วันหมดอายุ'))}">${list.map((e) => `<button data-opexp="${e.exp}" aria-pressed="${e.exp === E.exp}">${esc(opDate(e.exp))}</button>`).join('')}</div>`;
  const rows = B.exp.map((e) => `<tr${e.exp === E.exp ? ' class="sel"' : ''} data-opexp="${e.exp}"><td>${esc(opDate(e.exp))}</td><td class="num">${esc(opLeft(e.exp))}</td><td class="num">${esc(big((e.oiC + e.oiP) * B.index))}</td><td class="num">${esc(opPC(e.oiC ? e.oiP / e.oiC : null))}</td><td class="num">${esc(px(e.maxPain))}</td><td class="num">${esc(opV(e.atm))}</td><td class="num">${e.skew == null ? '–' : (e.skew >= 0 ? '+' : '−') + Math.abs(e.skew).toFixed(1)}</td></tr>`).join('');
  box.innerHTML = `<div class="chartbar"><span class="sub">${esc(XL(`Deribit options · ${sym} · read ${opAgo(OP.at)} · every minute`, `ออปชันบน Deribit · ${sym} · อ่านเมื่อ ${opAgo(OP.at)} · ทุก 1 นาที`))}${OP.err ? ' · <span class="dn">' + esc(XL('last read failed', 'อ่านรอบล่าสุดไม่ได้')) + '</span>' : ''}</span></div>
    <div class="of-cards of-c4">${cards}</div>${key}
    <div class="op-h"><h3>${esc(XL('Open interest by strike', 'สัญญาค้างตามราคาใช้สิทธิ (strike)'))}</h3>${seg}</div>
    <div class="op-sub mut">${esc(opDate(E.exp))} · ${esc(big((E.oiC + E.oiP) * B.index))} · max pain ${esc(px(E.maxPain))}${mpd != null ? ' (' + esc(pct(mpd, 1)) + ')' : ''} · <span class="op-lg op-lc">${esc(XL('calls', 'call'))}</span> <span class="op-lg op-lp">${esc(XL('puts', 'put'))}</span></div>
    <div id="opOi">${opStrikes(E, price, box.clientWidth)}</div>
    <div class="tbl-wrap"><table class="op-tbl"><thead><tr><th>${esc(XL('Expiry', 'หมดอายุ'))}</th><th>${esc(XL('Left', 'เหลือ'))}</th><th>${esc(XL('Open interest', 'สัญญาค้าง'))}</th><th>Put/Call</th><th>Max pain</th><th>${esc(XL('ATM IV', 'IV ATM'))}</th><th>${esc(XL('Skew 25Δ', 'Skew 25Δ'))}</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="of-note mut">${esc(XL(
      `Open interest is the options still open, in USD at the ${sym} index price. Put/call above 1 means more puts (bets or hedges on a fall) than calls. Max pain is the price at expiry where open options would pay their buyers the least; prices sometimes drift toward it near a big expiry, but it is not a forecast. ATM IV is the yearly move options price in around today's price. Skew is the 25-delta put's IV minus the 25-delta call's (Black-76 from Deribit's mark IV). Deribit only; other options venues are not included.${sym === 'BTC' || sym === 'ETH' ? ' Coin-settled and USDC-settled options are added together.' : ' USDC-settled options.'}`,
      `สัญญาค้าง = ออปชันที่ยังเปิดอยู่ คิดเป็น USD ด้วยราคาดัชนี ${sym} · put/call มากกว่า 1 แปลว่ามี put (เดิมพันหรือป้องกันขาลง) มากกว่า call · Max pain คือราคา ณ วันหมดอายุที่ทำให้ผู้ซื้อออปชันได้เงินน้อยที่สุด ใกล้วันหมดอายุก้อนใหญ่ราคาบางครั้งเข้าหาจุดนี้ แต่ไม่ใช่การพยากรณ์ · IV ATM คือความผันผวนต่อปีที่ตลาดออปชันคาดไว้ที่ราคาปัจจุบัน · Skew คือ IV ของ put 25-delta ลบ call 25-delta (คำนวณแบบ Black-76 จาก mark IV ของ Deribit) · ข้อมูลจาก Deribit เท่านั้น ไม่รวมกระดานอื่น${sym === 'BTC' || sym === 'ETH' ? ' · รวมออปชันที่ชำระด้วยเหรียญและด้วย USDC' : ' · ออปชันที่ชำระด้วย USDC'}`))}</p>`;
}
if (typeof document !== 'undefined') document.addEventListener('click', (ev) => { const el = ev.target.closest && ev.target.closest('[data-opexp]'); if (!el || !OP.B) return;
  OP.sel = +el.dataset.opexp; const box = $('#opBox'), t = typeof tokBySym === 'function' ? tokBySym(S.sel) : null; if (box && t) opDraw(box, t); });
if (typeof I18N !== 'undefined') { I18N.en.tabs.opt = 'Options'; I18N.th.tabs.opt = 'ออปชัน'; }
