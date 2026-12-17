/* KMS Capital – Delta-neutral (v86): earn funding without price risk. Hold a coin (spot) and short the same amount on Hyperliquid's perp:
   price moves cancel, and while funding is positive the longs pay the short every hour. Hyperliquid only (public API; other venues'
   terms forbid showing their data). History: data/funding.json (scripts/build_funding.mjs, every 3 hours); the "now" column is read
   live from Hyperliquid in the browser. The maths mirrors scripts/funding-lib.mjs (tests/delta.mjs checks they agree). Not advice. */
const DN = { d: null, err: '', req: null, live: null, liveAt: 0, all: false, sel: null, sort: 'a30', dir: -1, C: 1000, L: 2, H: 30, fee: 't', bt: 90 };
try { Object.assign(DN, JSON.parse(localStorage.getItem('cw-delta') || '{}'), { d: null, req: null, live: null, err: '' }); } catch (e) {}
const dnSave = () => { try { localStorage.setItem('cw-delta', JSON.stringify({ sel: DN.sel, sort: DN.sort, dir: DN.dir, C: DN.C, L: DN.L, H: DN.H, fee: DN.fee, bt: DN.bt })); } catch (e) {} };
const DDAY = 864e5;
function dnLoad() { if (DN.req) return DN.req; return (DN.req = getJSON('data/funding.json?t=' + Math.floor(Date.now() / 6e5)).then((d) => { DN.d = d; DN.err = ''; }).catch((e) => { DN.err = e.message; DN.req = null; })); }
// live funding and mark from Hyperliquid (30 s cache); the file's values when it fails
async function dnLive() { if (DN.live && Date.now() - DN.liveAt < 30e3) return; try { const r = await fetch('https://api.hyperliquid.xyz/info', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'metaAndAssetCtxs' }) }); if (!r.ok) throw new Error(r.status);
  const [m, c] = await r.json(), o = {}; m.universe.forEach((u, i) => { o[u.name] = { rate: +c[i].funding, mark: +c[i].markPx, oi: +c[i].openInterest * +c[i].markPx / 2 /* v108: HL counts both sides */ }; }); DN.live = o; DN.liveAt = Date.now(); } catch (e) { /* keep the file's */ } }
/* ---------- maths (= scripts/funding-lib.mjs) ---------- */
const dnRolling = (D, w, n, to) => { const xs = D.filter((x) => x[0] >= to - n * DDAY && x[0] < to && x[2] >= 24), out = []; for (let i = w - 1; i < xs.length; i++) { if (xs[i][0] - xs[i - w + 1][0] !== (w - 1) * DDAY) continue; let s = 0; for (let j = i - w + 1; j <= i; j++) s += xs[j][1]; out.push(s); } return out; };
const dnPctl = (a, p) => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), k = (s.length - 1) * p, lo = Math.floor(k), hi = Math.ceil(k); return s[lo] + (s[hi] - s[lo]) * (k - lo); };
function dnPos(C, L, maxLev, fee) { const S = (C * L) / (L + 1), M = S / L, mmr = 1 / (2 * maxLev), liq = (1 + 1 / L) / (1 + mmr) - 1, f = DN.d.fees, sf = fee === 'm' ? f.spotMaker : f.spotTaker, pf = fee === 'm' ? f.perpMaker : f.perpTaker; return { S, N: S, M, mmr, liq, fees: 2 * S * (sf + pf) }; }
function dnBack(D, N, days, to, fees) { const xs = D.filter((x) => x[0] >= to - days * DDAY && x[0] < to); let v = -fees, low = -fees; const pts = [[xs.length ? xs[0][0] : to, v]]; for (const x of xs) { v += N * x[1]; low = Math.min(low, v); pts.push([x[0] + DDAY, v]); } return { pts, end: v, low, days: xs.length }; }
const dnToday = () => Math.floor(Date.now() / DDAY) * DDAY;
const dnApr = (rate) => (rate == null ? null : rate * 24 * 365 * 100); // hourly rate -> % a year
const dnPct = (v, d = 1) => (v == null ? '<span class="mut">–</span>' : `<span class="num ${v > 0 ? 'up' : v < 0 ? 'dn' : ''}">${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}%</span>`);
const dnUsd = (v, d = 2) => (v == null ? '–' : `${v < 0 ? '−' : ''}$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d })}`);
const dnBig = (v) => (v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(0)}M` : `$${Math.round(v / 1e3)}K`);
function dnRows() { const C = DN.d.coins, L = DN.live || {};
  return Object.entries(C).map(([s, c]) => ({ s, ...c.st, now: dnApr(L[s] ? L[s].rate : c.rate), oi: L[s] ? L[s].oi : c.oi, spot: c.spot, mine: c.mine, maxLev: c.maxLev }))
    .sort((a, b) => ((a[DN.sort] ?? -1e9) - (b[DN.sort] ?? -1e9)) * DN.dir || b.oi - a.oi); }
/* ---------- page ---------- */
function pDelta(soft) {
  if (soft && DN.d && $('#dnPg')) return; // the app's price refresh: this page reads its own live rates
  const m = $('#main'), head = pageHead('Delta-neutral');
  if (!DN.d) { m.innerHTML = `<div class="page dnp">${head}${DN.err ? `<p class="err">${esc(XL('Funding data did not load', 'โหลดข้อมูล funding ไม่สำเร็จ'))}: ${esc(DN.err)}</p><button class="btn" data-dnretry>${esc(T('retry'))}</button>` : '<div class="sk" style="height:420px;margin-top:12px"></div>'}</div>`;
    if (!DN.err) dnLoad().then(() => { if (S.route === 'delta') pDelta(); }); return; }
  const rows = dnRows(); if (!DN.sel || !DN.d.coins[DN.sel]) DN.sel = (rows.find((r) => r.s === 'HYPE') || rows[0] || {}).s;
  const th = (k, l, tip = '') => `<th class="${k === 's' ? 'l' : ''}" data-dnsort="${k}"${tip ? ` title="${esc(tip)}"` : ''}>${esc(l)}${DN.sort === k ? `<span class="arr">${DN.dir > 0 ? '↑' : '↓'}</span>` : ''}</th>`;
  const shown = DN.all ? rows : rows.slice(0, 12); if (!shown.some((r) => r.s === DN.sel)) { const x = rows.find((r) => r.s === DN.sel); if (x) shown.push(x); } // the coin being calculated stays in view
  const body = shown.map((r) => `<tr class="${r.s === DN.sel ? 'sel' : ''}" data-dnsel="${esc(r.s)}"><td class="l"><b>${esc(r.s)}</b>${r.mine ? ' <span class="mut">★</span>' : ''}<small>${esc(r.spot ? XL('spot on HL', 'มี spot บน HL') : XL('spot elsewhere', 'ซื้อ spot ที่อื่น'))}</small></td>
    <td class="num">${r.now != null && Math.abs(r.now - 10.95) < 0.06 ? `<span class="mut" title="${esc(XL('Hyperliquid baseline rate: nothing unusual on this coin right now', 'อัตราพื้นฐานของ Hyperliquid: เหรียญนี้ไม่มีอะไรผิดปกติตอนนี้'))}">+${r.now.toFixed(1)}%</span>` : dnPct(r.now)}</td><td class="num">${dnPct(r.now7)}</td><td class="num b">${dnPct(r.a30)}</td><td class="num">${dnPct(r.a90)}</td><td class="num">${dnPct(r.a365)}</td>
    <td class="num ${r.neg90 >= 30 ? 'dn' : ''}">${r.neg90 == null ? '–' : r.neg90 + '%'}</td><td class="num">${r.worst7 == null ? '–' : dnPct(r.worst7, 2)}</td><td class="num">${dnBig(r.oi)}</td></tr>`).join('');
  m.innerHTML = `<div class="page dnp" id="dnPg">${head}
    <p class="sub dn-asof">${esc(XL(`Hyperliquid funding · history to ${lTime(Date.parse(DN.d.updated))} · "now" is live`, `funding บน Hyperliquid · ประวัติถึง ${lTime(Date.parse(DN.d.updated))} · ช่อง "ตอนนี้" เป็นค่าสด`))} ${fresh(DN.d.updated, 6)}</p>
    <section class="card dn-how"><div class="dn-steps">
      <div><b>1</b><span>${esc(XL('Buy the coin (spot)', 'ซื้อเหรียญแบบ spot'))}</span></div><i>+</i>
      <div><b>2</b><span>${esc(XL('Short the same amount (perp)', 'short perp ในจำนวนเท่ากัน'))}</span></div><i>=</i>
      <div><b>3</b><span>${esc(XL('Price moves cancel; collect funding every hour', 'ราคาขึ้นลงหักล้างกัน · รับ funding ทุกชั่วโมง'))}</span></div></div>
      <p class="sub sm">${esc(XL('When funding is positive, longs pay shorts. About 11% a year is what Hyperliquid pays when the perp trades at the spot price (0.01% interest per 8 hours); more means longs are crowded, less means shorts are. When it turns negative, you pay.', 'เมื่อ funding เป็นบวก ฝั่ง long จ่ายให้ฝั่ง short · ราว 11% ต่อปีคือค่าที่ Hyperliquid จ่ายเมื่อราคา perp เท่ากับ spot (ดอกเบี้ย 0.01% ต่อ 8 ชม.) · สูงกว่านี้แปลว่าคน long แน่น ต่ำกว่าแปลว่าคน short แน่น · ถ้าติดลบ เราเป็นฝ่ายจ่าย'))}</p></section>
    <div class="dn-grid"><section class="card dn-tbl"><div class="dn-th"><h2>${esc(XL('Funding by coin, % a year', 'funding รายเหรียญ (% ต่อปี)'))}</h2><span class="sub sm">${esc(XL('tap a row to calculate it · grey "now" = the ~11% baseline, nothing unusual', 'แตะแถวเพื่อคำนวณเหรียญนั้น · "ตอนนี้" สีเทา = อัตราพื้นฐาน ~11% ไม่มีอะไรผิดปกติ'))}</span></div>
      <div class="tbl-wrap"><table class="ov dn-t"><thead><tr>${th('s', XL('Coin', 'เหรียญ'))}${th('now', XL('Now', 'ตอนนี้'), XL('This hour\'s rate, annualised', 'อัตราชั่วโมงนี้ คิดเป็นต่อปี'))}${th('now7', XL('7d', '7 วัน'))}${th('a30', XL('30d', '30 วัน'))}${th('a90', XL('90d', '90 วัน'))}${th('a365', XL('1y', '1 ปี'))}${th('neg90', XL('Days < 0', 'วันติดลบ'), XL('Share of the last 90 days when the short paid', 'สัดส่วนวันใน 90 วันที่ฝั่ง short ต้องจ่าย'))}${th('worst7', XL('Worst week', 'สัปดาห์แย่สุด'), XL('Lowest 7-day funding in the last year, % of the position', 'funding 7 วันที่แย่ที่สุดในปีที่ผ่านมา เป็น % ของขนาดสถานะ'))}${th('oi', 'OI')}</tr></thead><tbody>${body}</tbody></table></div>${rows.length > shown.length || DN.all ? `<button type="button" class="btn sm dn-all" data-dnall>${esc(DN.all ? XL('Show fewer', 'ย่อ') : XL(`Show all ${rows.length}`, `ดูทั้งหมด ${rows.length} เหรียญ`))}</button>` : ''}</section>
      <section class="card dn-calc" id="dnCalc">${dnCalcHTML()}</section></div>
    <section class="card dn-risk"><h2>${esc(XL('What can go wrong', 'อะไรที่ผิดพลาดได้'))}</h2>${dnRiskHTML()}</section>
    <p class="sub sm dn-src">${esc(XL('Source: Hyperliquid public API (funding history, live rates, maximum leverage, spot markets). Fees: Hyperliquid base tier ', 'ที่มา: Hyperliquid public API (funding ย้อนหลัง อัตราสด เลเวอเรจสูงสุด ตลาด spot) · ค่าธรรมเนียม: ระดับพื้นฐานของ Hyperliquid '))}<a href="${esc(DN.d.fees.url)}" target="_blank" rel="noopener">${esc(XL('fee schedule', 'ตารางค่าธรรมเนียม'))}</a>${esc(XL('. Past funding does not promise future funding. Not a buy or sell call.', ' · funding ในอดีตไม่การันตีอนาคต · ไม่ใช่คำแนะนำการลงทุน'))}</p></div>`;
  dnDrawChart(); const w = $('#dnPg .tbl-wrap'); if (w) w.addEventListener('scroll', () => w.classList.toggle('scrolled', w.scrollLeft > 2), { passive: true });
  if (!DN.live || Date.now() - DN.liveAt > 30e3) dnLive().then(() => { if (S.route === 'delta' && DN.live) { const y = scrollY; pDelta(); scrollTo(0, y); } });
}
function dnCalcHTML() {
  const c = DN.d.coins[DN.sel], st = c.st, live = DN.live && DN.live[DN.sel], mark = live ? live.mark : c.mark, to = dnToday();
  const Ls = [1, 1.5, 2, 3, 5].filter((x) => x <= c.maxLev); if (!Ls.includes(DN.L)) DN.L = Ls.includes(2) ? 2 : Ls[Ls.length - 1];
  const P = dnPos(DN.C, DN.L, c.maxLev, DN.fee), a30 = st.a30, daily30 = a30 == null ? null : (a30 / 100 / 365) * P.N, be = daily30 > 0 ? P.fees / daily30 : null;
  const win = dnRolling(c.d, DN.H, 365, to), rng = DN.H < 365 && win.length >= 20 ? [dnPctl(win, 0.1), dnPctl(win, 0.5), dnPctl(win, 0.9)].map((x) => x * P.N - P.fees) : null, last = dnBack(c.d, P.N, DN.H, to, P.fees);
  const onCap = (a) => (a == null ? null : (a * P.N) / DN.C); // funding APR on the position -> on all the money put in
  const seg = (k, opts, cur) => `<div class="seg sm">${opts.map(([v, l]) => `<button type="button" data-dn${k}="${v}" aria-pressed="${cur === v}">${esc(l)}</button>`).join('')}</div>`;
  const kv = (l, v, sub = '', cls2 = '') => `<div class="dn-kv ${cls2}"><span>${esc(l)}</span><b class="num">${v}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
  const hz = DN.H === 365 ? XL('a year', '1 ปี') : XL(`${DN.H} days`, `${DN.H} วัน`);
  return `<div class="dn-ch"><h2>${esc(DN.sel)} <span class="mut">${esc(XL('calculator', 'เครื่องคิดเลข'))}</span></h2><span class="sub sm">${esc(XL(`mark ${px(mark)} · max ${c.maxLev}x`, `ราคา ${px(mark)} · เลเวอเรจสูงสุด ${c.maxLev}x`))}</span></div>
    <div class="dn-in"><label><span>${esc(XL('Money in', 'เงินที่ใช้'))}</span><input class="input" type="number" inputmode="decimal" min="10" step="100" value="${DN.C}" data-dnc></label>
      <label><span>${esc(XL('Short leverage', 'เลเวอเรจฝั่ง short'))}</span>${seg('l', Ls.map((x) => [x, x + 'x']), DN.L)}</label>
      <label><span>${esc(XL('Holding', 'ถือนาน'))}</span>${seg('h', [[7, XL('7d', '7 วัน')], [30, XL('30d', '30 วัน')], [90, XL('90d', '90 วัน')], [365, XL('1y', '1 ปี')]], DN.H)}</label>
      <label><span>${esc(XL('Orders', 'วิธีส่งคำสั่ง'))}</span>${seg('f', [['t', XL('market (taker)', 'ตลาด (taker)')], ['m', XL('limit (maker)', 'ตั้งรอ (maker)')]], DN.fee)}</label></div>
    <div class="dn-kvs">
      ${kv(XL('Buy spot', 'ซื้อ spot'), dnUsd(P.S), esc(XL(`≈ ${(P.S / mark).toLocaleString('en-US', { maximumFractionDigits: 4 })} ${DN.sel}${c.spot ? '' : ' · buy it on another exchange'}`, `≈ ${(P.S / mark).toLocaleString('en-US', { maximumFractionDigits: 4 })} ${DN.sel}${c.spot ? '' : ' · ต้องซื้อที่กระดานอื่น'}`)))}
      ${kv(XL('Short perp', 'short perp'), dnUsd(P.N), esc(XL(`margin ${dnUsd(P.M)} at ${DN.L}x`, `วาง margin ${dnUsd(P.M)} ที่ ${DN.L}x`)))}
      ${kv(XL('Short is liquidated at', 'short โดนล้างที่ราคา'), px(mark * (1 + P.liq)), esc(XL(`+${(P.liq * 100).toFixed(0)}% from now · rebalance by about +${(P.liq * 50).toFixed(0)}%`, `+${(P.liq * 100).toFixed(0)}% จากตอนนี้ · ควรปรับสมดุลเมื่อขึ้นราว +${(P.liq * 50).toFixed(0)}%`)), 'warn')}
      ${kv(XL('Fees in + out', 'ค่าธรรมเนียมเข้า + ออก'), dnUsd(P.fees), be == null ? esc(XL('funding below zero lately: never pays back', 'funding ช่วงนี้ติดลบ: ไม่คืนทุน')) : esc(XL(`paid back in ${be < 1 ? '<1' : be.toFixed(0)} day${be >= 1.5 ? 's' : ''} at the 30-day rate`, `คืนทุนใน ${be < 1 ? '<1' : be.toFixed(0)} วัน ที่อัตรา 30 วัน`)))}
      ${kv(XL('Yield on all your money', 'ผลตอบแทนต่อเงินทั้งหมด'), dnPct(onCap(a30)), esc(XL(`a year at the 30-day rate (funding ${a30 == null ? '–' : a30.toFixed(1) + '%'} × ${(P.N / DN.C * 100).toFixed(0)}% of the money working)`, `ต่อปีที่อัตรา 30 วัน (funding ${a30 == null ? '–' : a30.toFixed(1) + '%'} × เงินที่ทำงาน ${(P.N / DN.C * 100).toFixed(0)}%)`)), 'big')}
      ${rng ? kv(XL(`Likely over ${hz}`, `น่าจะได้ใน ${hz}`), `${dnUsd(rng[0])} … ${dnUsd(rng[2])}`, esc(XL(`middle ${dnUsd(rng[1])} · after fees · from every ${DN.H}-day stretch of the last year (10th–90th percentile)`, `กลาง ${dnUsd(rng[1])} · หักค่าธรรมเนียมแล้ว · จากทุกช่วง ${DN.H} วันของปีที่ผ่านมา (เปอร์เซ็นไทล์ 10–90)`)))
        : kv(XL('Last year, done for real', 'ถ้าทำจริงในปีที่ผ่านมา'), dnUsd(last.end), esc(XL(`after fees, on ${dnUsd(DN.C, 0)}`, `หักค่าธรรมเนียมแล้ว จากเงิน ${dnUsd(DN.C, 0)}`)))}
    </div>
    <div class="dn-bth"><b>${esc(XL(`If you had done it`, 'ถ้าทำมาแล้ว'))}</b>${seg('bt', [[30, XL('30d', '30 วัน')], [90, XL('90d', '90 วัน')], [365, XL('1y', '1 ปี')]], DN.bt)}</div>
    <div class="dn-chart" id="dnChart"></div><p class="sub sm" id="dnBtTxt"></p>`;
}
function dnDrawChart() { const el = $('#dnChart'); if (!el) return; const c = DN.d.coins[DN.sel], P = dnPos(DN.C, DN.L, c.maxLev, DN.fee), B = dnBack(c.d, P.N, DN.bt, dnToday(), P.fees), W = Math.round(el.getBoundingClientRect().width) || 320, H = 150, pad = { l: 4, r: 4, t: 10, b: 18 };
  if (B.pts.length < 3) { el.innerHTML = `<p class="mut">${esc(XL('Not enough history yet', 'ประวัติยังไม่พอ'))}</p>`; return; }
  const t0 = B.pts[0][0], t1 = B.pts[B.pts.length - 1][0], ys = B.pts.map((p) => p[1]), lo = Math.min(0, ...ys), hi = Math.max(0, ...ys), X = (t) => pad.l + ((t - t0) / (t1 - t0 || 1)) * (W - pad.l - pad.r), Y = (v) => pad.t + (1 - (v - lo) / (hi - lo || 1)) * (H - pad.t - pad.b);
  const line = B.pts.map((p) => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' '), up = B.end >= 0, col = up ? 'var(--up)' : 'var(--dn)';
  // red where a day lost money (funding below zero)
  const bad = []; for (let i = 1; i < B.pts.length; i++) if (B.pts[i][1] < B.pts[i - 1][1] - 1e-9) bad.push(`<rect x="${X(B.pts[i - 1][0]).toFixed(1)}" y="${pad.t}" width="${Math.max(1, X(B.pts[i][0]) - X(B.pts[i - 1][0])).toFixed(1)}" height="${H - pad.t - pad.b}" fill="var(--dn)" opacity=".1"/>`);
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(XL('Funding earned over time', 'funding ที่ได้ตามเวลา'))}">${bad.join('')}<line x1="${pad.l}" x2="${W - pad.r}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--line)" stroke-dasharray="3 3"/><polyline points="${X(t0)},${Y(0)} ${line} ${X(t1)},${Y(0)}" fill="${col}" opacity=".08" stroke="none"/><polyline points="${line}" fill="none" stroke="${col}" stroke-width="1.8" stroke-linejoin="round"/>
    <text x="${pad.l}" y="${H - 4}" class="dn-ax">${esc(bpDn(t0))}</text><text x="${W - pad.r}" y="${H - 4}" text-anchor="end" class="dn-ax">${esc(bpDn(t1))}</text></svg>`;
  const t = $('#dnBtTxt'); if (t) t.innerHTML = esc(XL(`${dnUsd(DN.C, 0)} for the last ${B.days} days: ${B.end >= 0 ? '+' : '−'}${dnUsd(Math.abs(B.end)).replace('−', '')} after fees (${((B.end / DN.C) * 100).toFixed(2)}%), lowest point ${dnUsd(B.low)}. Red = days the short paid funding.`, `เงิน ${dnUsd(DN.C, 0)} ช่วง ${B.days} วันที่ผ่านมา: ${B.end >= 0 ? '+' : '−'}${dnUsd(Math.abs(B.end)).replace('−', '')} หลังหักค่าธรรมเนียม (${((B.end / DN.C) * 100).toFixed(2)}%) · จุดต่ำสุด ${dnUsd(B.low)} · สีแดง = วันที่ฝั่ง short ต้องจ่าย funding`)); }
const bpDn = (t) => new Date(t).toLocaleDateString(loc(), { day: 'numeric', month: 'short', year: '2-digit', timeZone: 'UTC' });
function dnRiskHTML() { const c = DN.d.coins[DN.sel], st = c.st, P = dnPos(DN.C, DN.L, c.maxLev, DN.fee);
  const li = [
    [XL('Funding turns negative', 'funding ติดลบ'), XL(`${DN.sel}: the short paid on ${st.neg90 ?? '–'}% of the last 90 days; the worst week cost ${st.worst7 == null ? '–' : Math.abs(st.worst7).toFixed(2) + '%'} of the position. Close or wait it out.`, `${DN.sel}: ฝั่ง short ต้องจ่ายใน ${st.neg90 ?? '–'}% ของ 90 วันที่ผ่านมา · สัปดาห์ที่แย่สุดเสีย ${st.worst7 == null ? '–' : Math.abs(st.worst7).toFixed(2) + '%'} ของขนาดสถานะ · ปิดสถานะหรือรอให้ผ่านไป`)],
    [XL('A spike liquidates the short', 'ราคาพุ่งจน short โดนล้าง'), XL(`At ${DN.L}x the short is liquidated about +${(P.liq * 100).toFixed(0)}% from the entry; the spot gain is real but sits in another place. Add margin or rebalance well before (Hyperliquid keeps ${(P.mmr * 100).toFixed(1)}% maintenance; large positions use higher tiers).`, `ที่ ${DN.L}x ฝั่ง short โดนล้างเมื่อราคาขึ้นราว +${(P.liq * 100).toFixed(0)}% จากจุดเข้า · กำไรฝั่ง spot มีจริงแต่อยู่อีกที่ · เติม margin หรือปรับสมดุลก่อนถึงจุดนั้นนานๆ (Hyperliquid ใช้ maintenance ${(P.mmr * 100).toFixed(1)}% · สถานะใหญ่ใช้ขั้นสูงกว่า)`)],
    [XL('The two legs drift apart', 'สองขาไม่เท่ากันเมื่อราคาเปลี่ยน'), XL('After a big move the spot and the short are no longer the same size. Resize them back to equal now and then.', 'หลังราคาขยับแรง spot กับ short จะมีขนาดไม่เท่ากันแล้ว ควรปรับให้เท่ากันเป็นระยะ')],
    [XL('Platform risk', 'ความเสี่ยงของแพลตฟอร์ม'), XL('Both legs sit on Hyperliquid (or the spot on another exchange): an outage, a bug or a depeg of the spot token (e.g. a bridged U-token) hits the hedge.', 'ทั้งสองขาอยู่บน Hyperliquid (หรือ spot อยู่กระดานอื่น) · ระบบล่ม บั๊ก หรือเหรียญ spot ที่เป็นเหรียญ bridge (เช่น U-token) หลุดราคา จะกระทบสถานะ')],
  ];
  return `<ul class="dn-rl">${li.map(([h, t]) => `<li><b>${esc(h)}</b><span>${esc(t)}</span></li>`).join('')}</ul>`; }
document.addEventListener('click', (e) => { if (S.route !== 'delta') return; let el;
  if ((el = e.target.closest('[data-dnsel]'))) { DN.sel = el.dataset.dnsel; dnSave(); const y = scrollY; pDelta(); scrollTo(0, y); if (innerWidth < 900) { const c = $('#dnCalc'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); } return; }
  if ((el = e.target.closest('[data-dnsort]'))) { const k = el.dataset.dnsort; if (DN.sort === k) DN.dir *= -1; else { DN.sort = k; DN.dir = k === 's' || k === 'neg90' ? 1 : -1; } dnSave(); const y = scrollY; pDelta(); scrollTo(0, y); return; }
  for (const [k, f] of [['l', 'L'], ['h', 'H'], ['f', 'fee'], ['bt', 'bt']]) if ((el = e.target.closest(`[data-dn${k}]`))) { const v = el.dataset['dn' + k]; DN[f] = f === 'fee' ? v : +v; dnSave(); const c = $('#dnCalc'); if (c) { c.innerHTML = dnCalcHTML(); dnDrawChart(); } const r = $('.dn-risk'); if (r) r.innerHTML = `<h2>${esc(XL('What can go wrong', 'อะไรที่ผิดพลาดได้'))}</h2>${dnRiskHTML()}`; return; }
  if (e.target.closest('[data-dnall]')) { DN.all = !DN.all; const y = scrollY; pDelta(); scrollTo(0, y); return; }
  if (e.target.closest('[data-dnretry]')) { DN.err = ''; return pDelta(); }
});
document.addEventListener('change', (e) => { if (S.route !== 'delta' || !e.target.matches('[data-dnc]')) return; const v = +e.target.value; if (v > 0) { DN.C = Math.min(1e9, v); dnSave(); const c = $('#dnCalc'); if (c) { c.innerHTML = dnCalcHTML(); dnDrawChart(); } } });
let dnRz = 0; addEventListener('resize', () => { if (S.route !== 'delta') return; cancelAnimationFrame(dnRz); dnRz = requestAnimationFrame(dnDrawChart); }, { passive: true });
