/* KMS Capital – Big Picture (v83): the slow backdrop for crypto on one page. Five lights on top (liquidity, dollar & real rates,
   stablecoins, BTC valuation, institutions), each with its rule and how BTC did over the next 90 days in the past when it had that colour;
   then one section per light with its chart, the companies holding BTC / ETH, and month-by-month seasonality.
   Data: data/bigpicture.json (scripts/build_bigpicture.mjs, GitHub Action). Sources are named in each section. Not a buy or sell call. */
const BP = { d: null, err: '', req: null, sea: 'btc', tre: 'btc', ch: {} };
function bpLoad() { if (BP.req) return BP.req; return (BP.req = getJSON('data/bigpicture.json?t=' + Math.floor(Date.now() / 6e5)).then((d) => { BP.d = d; BP.err = ''; }).catch((e) => { BP.err = e.message; BP.req = null; })); }
const BPC = { g: ['#22c55e', 'Supportive', 'หนุน'], y: ['#f59e0b', 'Neutral', 'กลางๆ'], r: ['#f05252', 'Headwind', 'กดดัน'] };
const bpCol = (c) => (c ? XL(BPC[c][1], BPC[c][2]) : XL('No data', 'ไม่มีข้อมูล'));
const bpD = (t) => new Date(t).toLocaleDateString(loc(), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const bpP = (v, d = 1) => (v == null ? '–' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}%`);
const bpPt = (v) => (v == null ? '–' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(2)}`);
const bpR0 = (v) => { const r = Math.round(v); return (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r); };
const bpUsdB = (b) => (b == null ? '–' : b >= 1000 ? `$${(b / 1000).toFixed(2)}T` : `$${b.toFixed(0)}B`);
const bpNum = (v, d = 0) => (v == null ? '–' : (+v).toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }));
/* ---------- the five lights ---------- */
function bpLightInfo(l) {
  const R = l.rule, v = l.v, v2 = l.v2;
  switch (l.k) {
    case 'liq': return { t: XL('Liquidity', 'สภาพคล่อง'), q: XL('Is the Fed adding money to the system?', 'Fed กำลังเติมเงินเข้าระบบไหม'), now: v == null ? '–' : XL(`Net liquidity ${bpP(v * 100)} in 13 weeks`, `สภาพคล่องสุทธิ ${bpP(v * 100)} ใน 13 สัปดาห์`),
      rule: XL(`Green above +${R.up * 100}%, red below ${R.dn * 100}% (13-week change of Fed balance sheet − Treasury account − reverse repo)`, `เขียวเมื่อเพิ่มเกิน +${R.up * 100}% · แดงเมื่อลดเกิน ${R.dn * 100}% (งบดุล Fed − บัญชี TGA − Reverse Repo เปลี่ยนใน 13 สัปดาห์)`), sec: 'bp-liq' };
    case 'macro': return { t: XL('Dollar & real rates', 'ดอลลาร์และดอกเบี้ยจริง'), q: XL('Is money getting cheaper?', 'ต้นทุนเงินกำลังถูกลงไหม'), now: v == null ? '–' : XL(`Dollar ${bpP(v * 100)}, real yield ${bpPt(v2)} pt in 60 days`, `ดอลลาร์ ${bpP(v * 100)} · ดอกเบี้ยจริง ${bpPt(v2)} จุด ใน 60 วัน`),
      rule: XL(`Green when the dollar falls over ${R.usd * 100}% and the 10-year real yield falls (60 days); red when both rise`, `เขียวเมื่อดอลลาร์ลงเกิน ${R.usd * 100}% และดอกเบี้ยจริง 10 ปีลด (60 วัน) · แดงเมื่อขึ้นทั้งคู่`), sec: 'bp-macro' };
    case 'stable': return { t: XL('Stablecoins', 'สเตเบิลคอยน์'), q: XL('Is new cash coming into crypto?', 'เงินใหม่ไหลเข้าคริปโตไหม'), now: v == null ? '–' : XL(`Supply ${bpP(v * 100)} in 30 days`, `ซัพพลาย ${bpP(v * 100)} ใน 30 วัน`),
      rule: XL(`Green above +${R.up * 100}%, red when it shrinks (30-day change of all USD stablecoins)`, `เขียวเมื่อเพิ่มเกิน +${R.up * 100}% · แดงเมื่อหดตัว (สเตเบิลคอยน์ USD ทั้งหมด 30 วัน)`), sec: 'bp-stable' };
    case 'cycle': return { t: XL('BTC valuation', 'มูลค่า BTC'), q: XL('Is BTC cheap against what holders paid?', 'BTC ถูกหรือแพงเทียบต้นทุนคนถือ'), now: v == null ? '–' : XL(`MVRV ${v.toFixed(2)} · rank ${Math.round(v2)}/100 of its history`, `MVRV ${v.toFixed(2)} · อันดับ ${Math.round(v2)}/100 ของประวัติ`),
      rule: XL(`Green at or below rank ${R.lo} (cheap), red at or above ${R.hi} (hot). MVRV = market value ÷ what every coin last moved at`, `เขียวเมื่ออันดับ ≤ ${R.lo} (ถูก) · แดงเมื่อ ≥ ${R.hi} (ร้อน) · MVRV = มูลค่าตลาด ÷ ต้นทุนรวมของเหรียญทุกเหรียญ`), sec: 'bp-cycle' };
    case 'inst': return { t: XL('Institutions', 'สถาบัน'), q: XL('Are funds adding CME Bitcoin longs?', 'กองทุนเพิ่ม long BTC ใน CME ไหม'), now: v == null ? '–' : XL(`Asset managers ${bpP(v * 100)} of open interest in 4 weeks`, `ผู้จัดการกองทุน ${bpP(v * 100)} ของ OI ใน 4 สัปดาห์`),
      rule: XL(`Green above +${R.up * 100}%, red below ${R.dn * 100}% (4-week change of asset managers' net long ÷ open interest, CFTC)`, `เขียวเมื่อเพิ่มเกิน +${R.up * 100}% · แดงเมื่อลดเกิน ${R.dn * 100}% (สถานะสุทธิของผู้จัดการกองทุน เปลี่ยนใน 4 สัปดาห์ ÷ OI จาก CFTC)`), sec: 'bp-inst' };
  }
  return { t: l.k, q: '', now: '', rule: '', sec: '' };
}
/* v85: over a year (BTC valuation) the median is shown, since a few years of +1,000% swamp the average; the line under it says whether
   the pattern (colour vs all dates) pointed the same way in the first and second half of the history */
function bpBt(l) { const B = l.bt; if (!B || !B.all) return ''; const yr = B.h >= 365, m = yr ? 'med' : 'avg', cell = (c) => { const x = B[c]; return x ? `<span class="bp-btc ${c}"><i></i>${esc(bpP(x[m]))}<small>${esc(XL(`${x.up}% up · ${x.n} wk`, `ขึ้น ${x.up}% · ${x.n} สัปดาห์`))}</small></span>` : ''; };
  const H = B.halves, yy = (t) => new Date(t).getUTCFullYear(), st = !H || H.stable == null ? '' : H.stable
    ? `<span class="bp-stab ok">✓ ${esc(XL(`same direction in both halves (${yy(H.h1.from)}–${yy(H.split)} · ${yy(H.split)}–${yy(H.h2.to)})`, `ได้ผลทางเดียวกันทั้งสองช่วง (${yy(H.h1.from)}–${yy(H.split)} · ${yy(H.split)}–${yy(H.h2.to)})`))}</span>`
    : `<span class="bp-stab no">⚠ ${esc(XL(`not consistent: ${yy(H.h1.from)}–${yy(H.split)} and ${yy(H.split)}–${yy(H.h2.to)} disagree, trust it less`, `ผลไม่คงที่: ช่วง ${yy(H.h1.from)}–${yy(H.split)} กับ ${yy(H.split)}–${yy(H.h2.to)} ให้ผลต่างกัน เชื่อได้น้อย`))}</span>`;
  const lbl = yr ? XL('BTC over the next year (median) when it was:', 'BTC 1 ปีถัดไป (มัธยฐาน) เมื่อไฟเป็น:') : XL(`BTC over the next ${B.h} days, on average, when it was:`, `BTC ${B.h} วันถัดไปเฉลี่ย เมื่อไฟเป็น:`);
  return `<div class="bp-bt"><span class="bp-btl">${esc(lbl)}</span><div class="bp-btr">${cell('g')}${cell('y')}${cell('r')}<span class="bp-btc all">${esc(XL('all', 'ทุกช่วง'))} ${esc(bpP(B.all[m]))}</span></div>${st}</div>`; }
function bpLights(d) {
  const L = d.lights || [], cnt = { g: 0, y: 0, r: 0 }; L.forEach((l) => { if (l.c) cnt[l.c]++; });
  const head = `<div class="bp-sum"><b>${esc(XL('Today', 'วันนี้'))}</b>${['g', 'y', 'r'].map((c) => `<span class="bp-cnt ${c}"><i></i>${cnt[c]} ${esc(bpCol(c))}</span>`).join('')}</div>`;
  return head + `<div class="bp-lights">${L.map((l) => { const I = bpLightInfo(l);
    return `<a class="bp-light ${l.c || 'na'}" href="#/bigpicture" data-bpgo="${I.sec}"><div class="bp-lh"><span class="bp-dot"></span><b>${esc(I.t)}</b><span class="bp-st">${esc(bpCol(l.c))}</span></div><p class="bp-q">${esc(I.q)}</p><p class="bp-now num">${esc(I.now)}</p>${l.carried ? `<p class="bp-old">${esc(XL('Last run\'s value: the source did not answer this time', 'ใช้ค่ารอบก่อน: แหล่งข้อมูลไม่ตอบรอบนี้'))}</p>` : ''}${bpBt(l)}${uiHelp(I.rule, XL('The rule', 'เกณฑ์'))}</a>`; }).join('')}</div>`;
}
/* ---------- charts: SVG lines with a crosshair; series [{d: [[t, v]], col, fmt, label, axis: 'l' | 'r', log}] ---------- */
let bpN = 0;
function bpChart(series, { h = 200, bands = null, note = '' } = {}) {
  const id = 'bpc' + ++bpN, S = series.filter((s) => s.d && s.d.length > 1); if (!S.length) return `<p class="mut">${esc(XL('No data', 'ไม่มีข้อมูล'))}</p>`;
  BP.ch[id] = { S, bands, h }; return `<div class="bp-ch" id="${id}" data-bpch="${id}" style="height:${h}px">${note ? `<span class="bp-chn">${esc(note)}</span>` : ''}</div>`;
}
function bpDraw(el) {
  const C = BP.ch[el.dataset.bpch]; if (!C) return; const W = Math.round(el.getBoundingClientRect().width); if (!W) return; const H = C.h, pad = { l: 6, r: 6, t: 10, b: 20 };
  const t0 = Math.min(...C.S.map((s) => s.d[0][0])), t1 = Math.max(...C.S.map((s) => s.d[s.d.length - 1][0])), X = (t) => pad.l + ((t - t0) / (t1 - t0 || 1)) * (W - pad.l - pad.r);
  const ax = {}; for (const s of C.S) { const k = s.axis || 'l', f = s.log ? Math.log : (v) => v, vs = s.d.map((p) => f(p[1])).filter(Number.isFinite), a = ax[k] || { lo: Infinity, hi: -Infinity, f };
    a.lo = Math.min(a.lo, ...vs); a.hi = Math.max(a.hi, ...vs); if (C.bands && k === 'l') { for (const b of C.bands) { if (b.v != null) { a.lo = Math.min(a.lo, f(b.v)); a.hi = Math.max(a.hi, f(b.v)); } } } ax[k] = a; }
  for (const a of Object.values(ax)) { const m = (a.hi - a.lo) * 0.06 || 1; a.lo -= m; a.hi += m; }
  const Y = (s, v) => { const a = ax[s.axis || 'l']; return pad.t + (1 - (a.f(v) - a.lo) / (a.hi - a.lo)) * (H - pad.t - pad.b); };
  let g = ''; const yr = new Date(t0).getUTCFullYear(), y1 = new Date(t1).getUTCFullYear(), step = Math.max(1, Math.ceil((y1 - yr + 1) / Math.max(2, Math.floor(W / 90))));
  for (let y = yr + 1; y <= y1; y += step) { const x = X(Date.UTC(y, 0, 1)); g += `<line class="bp-gx" x1="${x}" x2="${x}" y1="${pad.t}" y2="${H - pad.b}"/><text class="bp-tx" x="${x + 3}" y="${H - 6}">${y}</text>`; }
  if (C.bands) for (const b of C.bands) { const s0 = C.S[0], y = Y(s0, b.v); if (y > pad.t && y < H - pad.b) g += `<line class="bp-band" x1="${pad.l}" x2="${W - pad.r}" y1="${y}" y2="${y}" stroke="${b.col}"/><text class="bp-bl" x="${W - pad.r - 2}" y="${y - 3}" text-anchor="end" fill="${b.col}">${esc(b.label)}</text>`; }
  for (const s of C.S) { const pts = s.d.map((p) => `${X(p[0]).toFixed(1)},${Y(s, p[1]).toFixed(1)}`).join(' ');
    if (s.fill) g += `<polygon points="${X(s.d[0][0]).toFixed(1)},${H - pad.b} ${pts} ${X(s.d[s.d.length - 1][0]).toFixed(1)},${H - pad.b}" fill="${s.col}" opacity=".08"/>`;
    g += `<polyline points="${pts}" fill="none" stroke="${s.col}" stroke-width="${s.w || 1.7}" ${s.dash ? 'stroke-dasharray="4 3"' : ''} opacity="${s.op || 1}" stroke-linejoin="round"/>`; }
  el.innerHTML = (el.querySelector('.bp-chn') ? el.querySelector('.bp-chn').outerHTML : '') + `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img">${g}<line class="bp-x" x1="-9" x2="-9" y1="${pad.t}" y2="${H - pad.b}"/></svg><div class="bp-tip" hidden></div>`;
  C.geo = { W, H, pad, X, t0, t1 };
}
function bpHover(el, cx) { const C = BP.ch[el.dataset.bpch]; if (!C || !C.geo) return; const r = el.getBoundingClientRect(), g = C.geo, x = Math.max(g.pad.l, Math.min(g.W - g.pad.r, cx - r.left)), t = g.t0 + ((x - g.pad.l) / (g.W - g.pad.l - g.pad.r)) * (g.t1 - g.t0);
  const near = (d) => { let lo = 0, hi = d.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (d[m][0] <= t) lo = m; else hi = m; } return Math.abs(d[lo][0] - t) <= Math.abs(d[hi][0] - t) ? d[lo] : d[hi]; };
  const rows = C.S.map((s) => { const p = near(s.d); return [p[0], `<div><i style="background:${s.col}"></i>${esc(s.label)} <b class="num">${esc(s.fmt(p[1]))}</b></div>`]; });
  const ln = el.querySelector('.bp-x'), tip = el.querySelector('.bp-tip'), tx = g.X(rows[0][0]); ln.setAttribute('x1', tx); ln.setAttribute('x2', tx);
  tip.innerHTML = `<div class="bp-td">${esc(bpD(rows[0][0]))}</div>${rows.map((x) => x[1]).join('')}`; tip.hidden = false; const tw = tip.offsetWidth; tip.style.left = (tx + 12 + tw > g.W ? Math.max(0, tx - tw - 12) : tx + 12) + 'px'; }
/* ---------- sections ---------- */
const bpSec = (id, title, q, body, src, asof = null, maxD = 0) => { const old = asof && maxD && Date.now() - asof > maxD * 864e5;
  const tag = asof ? `<span class="bp-asofs${old ? ' old' : ''}" title="${esc(old ? XL('Older than this source usually is: its last update may have failed', 'เก่ากว่าปกติของแหล่งนี้ อาจดึงข้อมูลรอบล่าสุดไม่สำเร็จ') : XL('The latest value from this source', 'ค่าล่าสุดจากแหล่งนี้'))}">${esc(XL(`data as of ${bpD(asof)}`, `ข้อมูล ณ ${bpD(asof)}`))}</span>` : '';
  return `<section class="card bp-sec" id="${id}"><div class="bp-sh"><h2>${esc(title)}</h2><span class="mut">${esc(q)}</span>${tag}</div>${body}<p class="bp-src">${src}</p></section>`; };
const bpLink = (u, l) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(l)}</a>`;
const bpKv = (l, v, sub = '') => `<div class="bp-kv"><span>${esc(l)}</span><b class="num">${v}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
const bpLast = (d) => (d && d.length ? d[d.length - 1] : [null, null]);
const bpAgo = (d, days) => { if (!d || !d.length) return null; const t = d[d.length - 1][0] - days * 864e5; let v = null; for (const p of d) { if (p[0] <= t) v = p[1]; else break; } return v; };
/* v104: each macro series names where it came from this run: FRED, or (when FRED could not be reached) the agency FRED copies it from */
const BP_SRC = { WALCL: ['https://www.federalreserve.gov/releases/h41/', 'Fed H.4.1 total assets'], WTREGEN: ['https://www.federalreserve.gov/releases/h41/', 'H.4.1 Treasury account'],
  RRPONTSYD: ['https://www.newyorkfed.org/markets/desk-operations/reverse-repo', 'NY Fed reverse repo'], DTWEXBGS: ['https://www.federalreserve.gov/releases/h10/', 'Fed H.10 broad dollar'],
  DFII10: ['https://home.treasury.gov/resource-center/data-chart-center/interest-rates/TextView?type=daily_treasury_real_yield_curve', 'US Treasury real yield']};
function bpSrcLine(d, ids, tail) { const via = d.via || {};
  const one = (x) => { const [id, t] = Array.isArray(x) ? x : [x, null], g = via[id] === 'gov' && BP_SRC[id];
    return (g ? bpLink(g[0], g[1]) : bpLink('https://fred.stlouisfed.org/series/' + id, 'FRED ' + id)) + (t ? ` (${bpD(t)})` : ''); };
  const gov = ids.some((x) => via[Array.isArray(x) ? x[0] : x] === 'gov');
  return XL(`Source: ${ids.map(one).join(', ')}${tail}${gov ? ' · FRED was unreachable, so this is the original government source (same series)' : ''}`,
    `ที่มา: ${ids.map(one).join(', ')}${tail}${gov ? ' · FRED เข้าไม่ได้ จึงใช้ข้อมูลชุดเดียวกันจากหน่วยงานรัฐต้นทาง' : ''}`); }
function bpLiq(d) { const w = d.liq && d.liq.w; if (!w) return ''; const [t, v] = bpLast(w), a = bpAgo(w, 91), btc = (d.cycle && d.cycle.d || []).filter((p) => p[0] >= w[0][0]).map((p) => [p[0], p[2]]);
  return bpSec('bp-liq', XL('Liquidity', 'สภาพคล่อง'), XL('Fed balance sheet − Treasury General Account − reverse repo', 'งบดุล Fed − บัญชีกระทรวงการคลัง (TGA) − Reverse Repo'),
    `<div class="bp-kvs">${bpKv(XL('Net liquidity', 'สภาพคล่องสุทธิ'), bpUsdB(v), esc(XL(`week of ${bpD(t)}`, `สัปดาห์ ${bpD(t)}`)))}${bpKv(XL('13 weeks', '13 สัปดาห์'), `<span class="${cls(v - a)}">${esc(bpP(a ? (v / a - 1) * 100 : null))}</span>`)}</div>`
    + bpChart([{ d: w, col: '#7c9cff', label: XL('Net liquidity', 'สภาพคล่องสุทธิ'), fmt: bpUsdB, fill: 1 }, { d: btc, col: '#f7931a', label: 'BTC', fmt: px, axis: 'r', log: 1, op: 0.55, w: 1.2 }], { h: 210, note: XL('blue = net liquidity · orange = BTC (log)', 'น้ำเงิน = สภาพคล่องสุทธิ · ส้ม = BTC (log)') }),
    bpSrcLine(d, ['WALCL', 'WTREGEN', 'RRPONTSYD'], XL(' · weekly (Wednesday, out on Thursday)', ' · รายสัปดาห์ (ข้อมูลวันพุธ ออกวันพฤหัส)')), t, 12); }
function bpMacro(d) { const u = d.usd && d.usd.d, r = d.real && d.real.d; if (!u || !r) return ''; const [tu, vu] = bpLast(u), [tr, vr] = bpLast(r), au = bpAgo(u, 60), ar = bpAgo(r, 60);
  return bpSec('bp-macro', XL('Dollar & real rates', 'ดอลลาร์และดอกเบี้ยจริง'), XL('A weaker dollar and lower real yields have usually helped risk assets', 'ดอลลาร์อ่อนและดอกเบี้ยจริงต่ำ มักหนุนสินทรัพย์เสี่ยง'),
    `<div class="bp-kvs">${bpKv(XL('Broad dollar index', 'ดัชนีดอลลาร์'), bpNum(vu, 1), esc(bpP(au ? (vu / au - 1) * 100 : null) + XL(' in 60 days', ' ใน 60 วัน')))}${bpKv(XL('10-year real yield', 'ดอกเบี้ยจริง 10 ปี'), bpNum(vr, 2) + '%', esc(`${bpPt(vr - ar)} ${XL('pt in 60 days', 'จุด ใน 60 วัน')}`))}</div>`
    + `<div class="bp-two">${bpChart([{ d: u, col: '#22c55e', label: XL('Dollar', 'ดอลลาร์'), fmt: (x) => bpNum(x, 1) }], { h: 150, note: XL('Broad dollar index', 'ดัชนีดอลลาร์') })}${bpChart([{ d: r, col: '#f59e0b', label: XL('Real yield', 'ดอกเบี้ยจริง'), fmt: (x) => x.toFixed(2) + '%' }], { h: 150, note: XL('10-year real yield (TIPS)', 'ดอกเบี้ยจริง 10 ปี (TIPS)') })}</div>`,
    bpSrcLine(d, [['DTWEXBGS', tu], ['DFII10', tr]], ''), Math.min(tu, tr), 12); }
function bpStable(d) { const s = d.stable && d.stable.d; if (!s) return ''; const [t, v] = bpLast(s), a = bpAgo(s, 30), b = bpAgo(s, 90);
  return bpSec('bp-stable', XL('Stablecoins', 'สเตเบิลคอยน์'), XL('Cash parked on-chain, ready to buy', 'เงินสดบนเชนที่พร้อมซื้อ'),
    `<div class="bp-kvs">${bpKv(XL('All USD stablecoins', 'สเตเบิลคอยน์ USD ทั้งหมด'), bpUsdB(v), esc(bpD(t)))}${bpKv(XL('30 days', '30 วัน'), `<span class="${cls(v - a)}">${esc(bpP(a ? (v / a - 1) * 100 : null))}</span>`, esc(bpUsdB(v - a)))}${bpKv(XL('90 days', '90 วัน'), `<span class="${cls(v - b)}">${esc(bpP(b ? (v / b - 1) * 100 : null))}</span>`)}</div>`
    + bpChart([{ d: s, col: '#2dd4bf', label: XL('Stablecoins', 'สเตเบิลคอยน์'), fmt: bpUsdB, fill: 1 }], { h: 170 }),
    XL(`Source: ${bpLink('https://defillama.com/stablecoins', 'DefiLlama stablecoins')} · daily`, `ที่มา: ${bpLink('https://defillama.com/stablecoins', 'DefiLlama stablecoins')} · รายวัน`), t, 3); }
function bpCycle(d) { const c = d.cycle; if (!c || !c.d) return ''; const [t, m, p, rp] = c.d[c.d.length - 1], ex = c.ex, [, e] = bpLast(ex), e90 = bpAgo(ex, 90), L = (d.lights || []).find((l) => l.k === 'cycle') || {};
  const d0 = c.d.filter((x) => x[0] >= Date.UTC(2013, 0, 1));
  return bpSec('bp-cycle', XL('BTC valuation', 'มูลค่า BTC'), XL('Price against what holders paid (realized price)', 'ราคาเทียบต้นทุนเฉลี่ยของคนถือ (Realized price)'),
    `<div class="bp-kvs">${bpKv('MVRV', m.toFixed(2), esc(XL(`rank ${L.v2 != null ? Math.round(L.v2) : '–'}/100 since 2011`, `อันดับ ${L.v2 != null ? Math.round(L.v2) : '–'}/100 ตั้งแต่ปี 2011`)))}${bpKv(XL('Realized price', 'ต้นทุนเฉลี่ยทั้งตลาด'), px(rp), esc(XL(`price is ${bpP((p / rp - 1) * 100)} above it`, `ราคาอยู่${p >= rp ? 'เหนือ' : 'ใต้'} ${bpP(Math.abs(p / rp - 1) * 100)}`)))}${ex ? bpKv(XL('BTC on exchanges', 'BTC บนกระดานเทรด'), bpNum(e, 2) + 'M', esc(`${bpP(e90 ? (e / e90 - 1) * 100 : null)} ${XL('in 90 days', 'ใน 90 วัน')}`)) : ''}</div>`
    + bpChart([{ d: d0.map((x) => [x[0], x[2]]), col: '#f7931a', label: XL('BTC price', 'ราคา BTC'), fmt: px, log: 1 }, { d: d0.map((x) => [x[0], x[3]]), col: '#7c9cff', label: XL('Realized price', 'ต้นทุนเฉลี่ย'), fmt: px, log: 1, dash: 1 }], { h: 220, note: XL('orange = price · blue dashed = realized price (log)', 'ส้ม = ราคา · น้ำเงินประ = ต้นทุนเฉลี่ยทั้งตลาด (log)') })
    + bpChart([{ d: d0.map((x) => [x[0], x[1]]), col: '#a78bfa', label: 'MVRV', fmt: (x) => x.toFixed(2) }], { h: 120, bands: [{ v: 1, col: '#22c55e', label: XL('1 = at cost', '1 = เท่าทุน') }, { v: 3.5, col: '#f05252', label: XL('3.5 = past tops', '3.5 = แถวยอดในอดีต') }] }),
    XL(`Source: ${bpLink('https://coinmetrics.io/community-network-data/', 'Coin Metrics Community Data')} (CC BY-NC 4.0) · data to ${bpD(t)}. Low MVRV has meant cheap, not that the price turns soon.`, `ที่มา: ${bpLink('https://coinmetrics.io/community-network-data/', 'Coin Metrics Community Data')} (CC BY-NC 4.0) · ข้อมูลถึง ${bpD(t)} · MVRV ต่ำแปลว่าถูก ไม่ได้แปลว่าราคาจะกลับตัวเร็ว`), t, 4); }
function bpInst(d) { const C = d.cot, T = d.treas; if (!C && !T) return ''; let body = '';
  if (C && C.btc) { const w = C.btc.w, m = C.btc.mult, last = w[w.length - 1], a4 = w.length > 4 ? w[w.length - 5] : null;
    body += `<h3>${esc(XL('CME Bitcoin futures (CFTC, weekly)', 'Bitcoin futures ใน CME (CFTC รายสัปดาห์)'))}</h3><div class="bp-kvs">${bpKv(XL('Asset managers, net', 'ผู้จัดการกองทุน สุทธิ'), `${bpNum(last[2] * m)} BTC`, a4 ? esc(`${last[2] - a4[2] > 0 ? '+' : ''}${bpNum((last[2] - a4[2]) * m)} BTC ${XL('in 4 weeks', 'ใน 4 สัปดาห์')}`) : '')}${bpKv(XL('Leveraged funds, net', 'กองทุนใช้เลเวอเรจ สุทธิ'), `${bpNum(last[3] * m)} BTC`, esc(XL('often short against spot ETF buys (basis trade)', 'มัก short คู่กับซื้อ spot/ETF (basis trade)')))}${bpKv(XL('Open interest', 'Open interest'), `${bpNum(last[1] * m)} BTC`, esc(bpD(last[0])))}</div>`
      + bpChart([{ d: w.map((x) => [x[0], x[2] * m]), col: '#22c55e', label: XL('Asset managers', 'ผู้จัดการกองทุน'), fmt: (x) => bpNum(x) + ' BTC' }, { d: w.map((x) => [x[0], x[3] * m]), col: '#f05252', label: XL('Leveraged funds', 'กองทุนเลเวอเรจ'), fmt: (x) => bpNum(x) + ' BTC' }], { h: 170, bands: [{ v: 0, col: '#888', label: '0' }], note: XL('net long (+) / short (−), in BTC', 'สุทธิ long (+) / short (−) หน่วย BTC') }); }
  if (T) { const k = BP.tre, X = T[k]; if (X) { const h = T.hist || [], i = k === 'btc' ? 1 : 2, h30 = h.length ? h.filter((x) => x[0] <= h[h.length - 1][0] - 30 * 864e5).pop() : null, u = k === 'btc' ? 'BTC' : 'ETH';
    body += `<h3>${esc(XL('Companies holding crypto', 'บริษัทที่ถือคริปโต'))} <span class="seg sm bp-tre">${['btc', 'eth'].map((x) => `<button type="button" data-bptre="${x}" aria-pressed="${k === x}">${x.toUpperCase()}</button>`).join('')}</span></h3>
      <div class="bp-kvs">${bpKv(XL('Held by public companies', 'บริษัทจดทะเบียนถือรวม'), `${bpNum(X.total)} ${u}`, esc(XL(`${X.pct}% of supply · ${X.n} companies`, `${X.pct}% ของซัพพลาย · ${X.n} บริษัท`)))}${bpKv(XL('30 days', '30 วัน'), h30 ? `<span class="${cls(X.total - h30[i])}">${X.total - h30[i] >= 0 ? '+' : '−'}${bpNum(Math.abs(X.total - h30[i]))} ${u}</span>` : `<span class="mut">${esc(XL('history starts this month', 'เริ่มเก็บประวัติเดือนนี้'))}</span>`)}${bpKv(XL('Value', 'มูลค่า'), bpUsdB(X.usd / 1e9))}</div>
      <ol class="bp-tl">${X.top.map((c, i) => `<li><span class="rk num">${i + 1}</span><span class="nm"><b>${esc(c.n)}</b><small>${esc(c.s || '')}${c.cc ? ' · ' + esc(c.cc) : ''}</small></span><span class="v"><b class="num">${bpNum(c.h)} ${esc(u)}</b><small>${c.pct != null ? esc(XL(`${c.pct.toFixed(2)}% of supply`, `${c.pct.toFixed(2)}% ของซัพพลาย`)) + ' · ' : ''}${bpUsdB(c.usd / 1e9)}</small></span></li>`).join('')}</ol>`; } }
  const ia = C && C.btc && C.btc.w.length ? C.btc.w[C.btc.w.length - 1][0] : null;
  return bpSec('bp-inst', XL('Institutions', 'สถาบัน'), XL('What funds and companies are doing', 'กองทุนและบริษัทกำลังทำอะไร'), body,
    XL(`Source: ${bpLink('https://www.cftc.gov/MarketReports/CommitmentsofTraders/index.htm', 'CFTC Traders in Financial Futures')} (as of each Tuesday, out on Friday; 5 BTC a contract) · ${bpLink('https://www.coingecko.com/en/treasuries/bitcoin', 'CoinGecko treasuries')}`, `ที่มา: ${bpLink('https://www.cftc.gov/MarketReports/CommitmentsofTraders/index.htm', 'CFTC Traders in Financial Futures')} (ข้อมูลวันอังคาร ออกวันศุกร์ · 1 สัญญา = 5 BTC) · ${bpLink('https://www.coingecko.com/en/treasuries/bitcoin', 'CoinGecko treasuries')}`), ia, 12); }
function bpSeason(d) { const k = BP.sea, S = d.season && d.season[k]; if (!S) return ''; const M = Array.from({ length: 12 }, (_, m) => new Date(Date.UTC(2020, m, 1)).toLocaleDateString(loc(), { month: 'short', timeZone: 'UTC' }));
  const ys = Object.keys(S.years).map(Number).sort((a, b) => b - a), cur = S.cur, now = new Date(), cm = cur ? cur.m : now.getUTCMonth();
  const col = (v) => { if (v == null) return ''; const a = Math.min(1, Math.abs(v) / 40); return `background:${v >= 0 ? `rgba(34,197,94,${(0.1 + a * 0.36).toFixed(2)})` : `rgba(240,82,82,${(0.1 + a * 0.36).toFixed(2)})`}`; };
  const row = (y) => `<tr><th>${y}</th>${S.years[y].map((v, m) => `<td class="num${cur && cur.y === y && cur.m === m ? ' cur' : ''}" style="${col(v)}">${v == null ? '' : bpR0(v)}</td>`).join('')}</tr>`;
  const st = (key, l, f) => `<tr class="bp-st"><th>${esc(l)}</th>${S.st.map((x, m) => `<td class="num${m === cm ? ' cm' : ''}">${x ? f(x[key]) : ''}</td>`).join('')}</tr>`;
  const c = S.st[cm];
  return bpSec('bp-season', XL('Seasonality', 'ฤดูกาลรายเดือน'), XL('Return of each month in past years, %', 'ผลตอบแทนแต่ละเดือนในปีที่ผ่านมา (%)'),
    `<div class="bp-seah"><div class="seg sm">${['btc', 'eth'].map((x) => `<button type="button" data-bpsea="${x}" aria-pressed="${k === x}">${x.toUpperCase()}</button>`).join('')}</div>${c ? `<p class="bp-seac">${esc(XL(`${M[cm]}: up in ${c.up}% of ${c.n} years · average ${bpP(c.avg)}, median ${bpP(c.med)}${cur && cur.mtd != null ? ` · this month so far ${bpP(cur.mtd)}` : ''}`, `${M[cm]}: ขึ้น ${c.up}% ของ ${c.n} ปี · เฉลี่ย ${bpP(c.avg)} · มัธยฐาน ${bpP(c.med)}${cur && cur.mtd != null ? ` · เดือนนี้ถึงตอนนี้ ${bpP(cur.mtd)}` : ''}`))}</p>` : ''}</div>
    <div class="tbl-wrap bp-sw"><table class="bp-sea"><thead><tr><th></th>${M.map((m, i) => `<th class="${i === cm ? 'cm' : ''}">${esc(m)}</th>`).join('')}</tr></thead><tbody>${st('avg', XL('Average', 'เฉลี่ย'), bpR0)}${st('med', XL('Median', 'มัธยฐาน'), bpR0)}${st('up', XL('% up', '% ขึ้น'), (v) => v + '%')}${ys.map(row).join('')}</tbody></table></div>`,
    XL(`Month-end closes from ${bpLink('https://coinmetrics.io/community-network-data/', 'Coin Metrics')} since ${S.from}. About ${c ? c.n : 10} samples a month: a calendar habit, not a forecast.`, `ราคาปิดสิ้นเดือนจาก ${bpLink('https://coinmetrics.io/community-network-data/', 'Coin Metrics')} ตั้งแต่ปี ${S.from} · มีแค่ราว ${c ? c.n : 10} ตัวอย่างต่อเดือน เป็นนิสัยของปฏิทิน ไม่ใช่การพยากรณ์`)); }
/* ---------- page ---------- */
/* v99 Fed odds from Polymarket, live (odds.js fills the body) */
const bpOdds = () => `<section class="card bp-sec" id="bp-odds"><div class="bp-sh"><h2>${esc(XL('Fed odds', 'โอกาสของการตัดสินใจ Fed'))}</h2><span class="mut">${esc(XL('What the prediction market prices for the next rate decisions', 'ตลาดคาดการณ์ให้โอกาสการตัดสินใจดอกเบี้ยครั้งถัดไปเท่าไหร่'))}</span><span class="bp-asofs" data-pmat>${esc(XL('live', 'สด'))}</span></div>
  <div class="pm-body"><div class="sk" style="height:120px"></div></div>
  <p class="bp-src">${XL('Source: <a href="https://polymarket.com" target="_blank" rel="noopener">Polymarket</a>, live. A price of 78% means the market puts 78% on that outcome: a crowd\'s bet, not a forecast of ours.', 'ที่มา: <a href="https://polymarket.com" target="_blank" rel="noopener">Polymarket</a> แบบสด · ราคา 78% แปลว่าตลาดให้โอกาส 78% เป็นราคาที่คนเดิมพันกัน ไม่ใช่การคาดการณ์ของเรา')}</p></section>`;
function pBigPicture(soft) {
  if (soft && BP.d && $('#bpPg')) return; // the app's price refresh: nothing on this page depends on it, so the page (and the reader's place) stays
  const m = $('#main'), head = pageHead(XL('Big Picture', 'ภาพใหญ่'));
  if (!BP.d) { m.innerHTML = `<div class="page bp">${head}${BP.err ? `<p class="err">${esc(XL('Big Picture data did not load', 'โหลดข้อมูลภาพใหญ่ไม่สำเร็จ'))}: ${esc(BP.err)}</p><button class="btn" data-bpretry>${esc(T('retry'))}</button>` : '<div class="sk" style="height:420px;margin-top:12px"></div>'}</div>`;
    if (!BP.err) bpLoad().then(() => { if (S.route === 'bigpicture') pBigPicture(); }); return; }
  const d = BP.d; BP.ch = {}; bpN = 0;
  m.innerHTML = `<div class="page bp" id="bpPg">${head}<p class="sub bp-asof">${esc(XL(`The slow backdrop for crypto · updated ${lTime(Date.parse(d.updated))} · data as of each source's latest release`, `ภาพใหญ่ที่เปลี่ยนช้า · อัปเดต ${lTime(Date.parse(d.updated))} · ข้อมูลล่าสุดของแต่ละแหล่ง`))} ${fresh(d.updated, 12)}</p>
    ${bpLights(d)}<p class="sub sm bp-disc">${esc(XL('Each light is one published rule on one series, using each value only from the day it was published. The numbers are past BTC moves after weekly dates (overlapping, so not independent) in a market that mostly rose: compare them with "all", and with the ✓ / ⚠ line, which says whether the pattern held in both halves of the history. Not a buy or sell call.', 'แต่ละดวงคือเกณฑ์เดียวบนข้อมูลชุดเดียว และใช้ข้อมูลนับจากวันที่ประกาศจริงเท่านั้น · ตัวเลขคือผล BTC ในอดีต วัดทุกสัปดาห์ (ช่วงซ้อนกัน จึงไม่เป็นอิสระต่อกัน) ในตลาดที่ส่วนใหญ่เป็นขาขึ้น ให้เทียบกับ "ทุกช่วง" และดูบรรทัด ✓ / ⚠ ว่าผลคงที่ทั้งสองช่วงเวลาไหม · ไม่ใช่สัญญาณซื้อขาย'))}</p>
    ${bpLiq(d)}${bpMacro(d)}${bpOdds()}${bpStable(d)}${bpCycle(d)}${bpInst(d)}${bpSeason(d)}</div>`;
  $$('#bpPg [data-bpch]').forEach(bpDraw);
  loadJS('odds').then(() => pmFed()).catch(() => { const b = $('#bp-odds .pm-body'); if (b) b.innerHTML = `<p class="mut">${esc(XL('Could not load', 'โหลดไม่สำเร็จ'))}</p>`; });
  const sw = $('#bpPg .bp-sw'), cm = sw && sw.querySelector('thead th.cm'); if (sw && cm && sw.scrollWidth > sw.clientWidth) sw.scrollLeft = Math.max(0, cm.offsetLeft + cm.offsetWidth - sw.clientWidth + 8); // phones: the current month in view
}
document.addEventListener('click', (e) => { if (S.route !== 'bigpicture') return; let el;
  if ((el = e.target.closest('[data-bpgo]')) && !e.target.closest('.ui-help')) { e.preventDefault(); const s = document.getElementById(el.dataset.bpgo); if (s) s.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  if ((el = e.target.closest('[data-bpsea]'))) { BP.sea = el.dataset.bpsea; return pBigPicture(); }
  if ((el = e.target.closest('[data-bptre]'))) { BP.tre = el.dataset.bptre; return pBigPicture(); }
  if (e.target.closest('[data-bpretry]')) { BP.err = ''; return pBigPicture(); }
});
document.addEventListener('pointermove', (e) => { if (S.route !== 'bigpicture') return; const el = e.target.closest && e.target.closest('[data-bpch]'); if (el) bpHover(el, e.clientX); });
document.addEventListener('pointerdown', (e) => { if (S.route !== 'bigpicture') return; const el = e.target.closest && e.target.closest('[data-bpch]'); if (el) bpHover(el, e.clientX); });
document.addEventListener('pointerout', (e) => { if (S.route !== 'bigpicture' || e.pointerType === 'touch') return; const el = e.target.closest && e.target.closest('[data-bpch]'); if (el && !(e.relatedTarget && el.contains(e.relatedTarget))) { const t = el.querySelector('.bp-tip'), l = el.querySelector('.bp-x'); if (t) t.hidden = true; if (l) { l.setAttribute('x1', -9); l.setAttribute('x2', -9); } } });
let bpRz = 0; addEventListener('resize', () => { if (S.route !== 'bigpicture') return; cancelAnimationFrame(bpRz); bpRz = requestAnimationFrame(() => $$('#bpPg [data-bpch]').forEach(bpDraw)); }, { passive: true });
