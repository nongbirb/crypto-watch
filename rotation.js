/* KMS Capital – Rotation (v78): which coins are getting stronger or weaker against BTC (or ETH), as a relative rotation graph.
   Data: data/rotation.json (scripts/build_rotation.mjs, GitHub Action, once per closed UTC day). Nothing is computed from live prices here:
   every number on the page is the one in the file, so the chart, the list and the backtest always agree.
   Ring around a logo: solid green = the USD price is above its 50-day (daily) / 10-week (weekly) average; dashed grey = it is not, so a coin
   "stronger than BTC" there is only falling less than BTC. Backtest: the same groups, measured on the past, never a buy or sell call. */
const RO = { d: null, err: '', req: null, sel: null, list: 'top', hover: null, ...(() => { try { return JSON.parse(localStorage.getItem('cw-rot') || '{}'); } catch (e) { return {}; } })() };
RO.tf = RO.tf === 'w' ? 'w' : 'd'; RO.bench = RO.bench === 'ETH' ? 'ETH' : 'BTC'; RO.cat = RO.cat || 'all'; RO.q = '';
const roSave = () => { try { localStorage.setItem('cw-rot', JSON.stringify({ tf: RO.tf, bench: RO.bench, cat: RO.cat })); } catch (e) {} };
const RQ = { L: ['Leading', 'นำ', '#22c55e'], W: ['Weakening', 'แผ่ว', '#f59e0b'], G: ['Lagging', 'ตาม', '#f05252'], I: ['Improving', 'ฟื้น', '#7c9cff'] };
const roQ = (k) => XL(RQ[k][0], RQ[k][1]);
function roLoad() { if (RO.req) return RO.req; return (RO.req = getJSON('data/rotation.json?t=' + Math.floor(Date.now() / 6e5)).then((d) => { RO.d = d; RO.err = ''; }).catch((e) => { RO.err = e.message; RO.req = null; })); }
const roView = () => (RO.d && RO.d.views[`${RO.bench}.${RO.tf}`]) || { coins: [] };
const roMine = () => new Set(S.cfg.map((t) => t.symbol));
function roVisible() {
  const V = roView().coins, M = RO.d.coins, mine = roMine(), q = RO.q.trim().toUpperCase();
  return V.filter((c) => (RO.cat === 'all' || (RO.cat === 'mine' ? mine.has(c.s) : (M[c.s] || {}).cat === RO.cat)) && (!q || c.s.includes(q) || String((M[c.s] || {}).n || '').toUpperCase().includes(q)));
}
const roHead = (c) => c.tail[c.tail.length - 1];
const roLogo = (s, cls = '') => { const m = (RO.d && RO.d.coins[s]) || {}; return m.img ? `<img class="ro-lg ${cls}" src="${esc(m.img)}" alt="" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'ro-lg lt ${cls}',textContent:'${esc(s.slice(0, 1))}'}))">` : `<span class="ro-lg lt ${cls}">${esc(s.slice(0, 1))}</span>`; };
const roPct = (v, d = 1) => `<b class="num ${cls(v)}">${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}%</b>`;
const roSpan = () => (RO.tf === 'd' ? XL('7 days', '7 วัน') : XL('4 weeks', '4 สัปดาห์'));
// the groups of the list; the first two are the point of the page: really strong vs only falling less than the benchmark
function roGroups(V) {
  const by = (f, k = (c) => -c.sc) => V.filter(f).sort((a, b) => k(a) - k(b));
  return { real: by((c) => c.q === 'L' && c.up), less: by((c) => c.q === 'L' && !c.up), imp: by((c) => c.q === 'I', (c) => -roHead(c)[1]), weak: by(() => true, (c) => c.sc) };
}
/* ---------- chart (SVG) ---------- */
function roChart(V, W) {
  const mob = W < 560, H = Math.round(mob ? W + 30 : Math.min(W * 0.9, 680)), pad = { l: 28, r: 10, t: 24, b: 46 }; // quadrant names sit outside the plot, never on a coin
  const vals = V.flatMap((c) => c.tail.slice(-5)), pc = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))] || 0; };
  const rx = Math.max(1.6, pc(vals.map((p) => Math.abs(p[0] - 100)), 0.96)) * 1.12, ry = Math.max(1.6, pc(vals.map((p) => Math.abs(p[1] - 100)), 0.96)) * 1.12;
  const X = (v) => pad.l + ((Math.max(-rx, Math.min(rx, v - 100)) + rx) / (2 * rx)) * (W - pad.l - pad.r), Y = (v) => pad.t + (1 - (Math.max(-ry, Math.min(ry, v - 100)) + ry) / (2 * ry)) * (H - pad.t - pad.b);
  const out = (p) => Math.abs(p[0] - 100) > rx || Math.abs(p[1] - 100) > ry; // drawn at the edge, marked
  const G = roGroups(V), mine = roMine(), nFocus = mob ? 8 : 14;
  const focus = new Set([...V].sort((a, b) => Math.hypot(...roHead(b).map((v) => v - 100)) - Math.hypot(...roHead(a).map((v) => v - 100))).slice(0, nFocus).map((c) => c.s));
  G.real.slice(0, 3).forEach((c) => focus.add(c.s)); V.forEach((c) => { if (mine.has(c.s)) focus.add(c.s); }); if (RO.sel) focus.add(RO.sel);
  const tails = new Set(RO.sel ? [RO.sel] : G.real.slice(0, 3).concat(G.less.slice(0, 2)).map((c) => c.s));
  const qf = (x1, y1, x2, y2, k) => `<rect x="${Math.min(x1, x2)}" y="${Math.min(y1, y2)}" width="${Math.abs(x2 - x1)}" height="${Math.abs(y2 - y1)}" fill="${RQ[k][2]}" opacity=".05"/>`;
  let s = qf(X(100), Y(100 + ry), X(100 + rx), Y(100), 'L') + qf(X(100), Y(100), X(100 + rx), Y(100 - ry), 'W') + qf(X(100 - rx), Y(100), X(100), Y(100 - ry), 'G') + qf(X(100 - rx), Y(100 + ry), X(100), Y(100), 'I');
  s += `<line class="ro-ax" x1="${X(100)}" x2="${X(100)}" y1="${pad.t}" y2="${H - pad.b}"/><line class="ro-ax" y1="${Y(100)}" y2="${Y(100)}" x1="${pad.l}" x2="${W - pad.r}"/>`;
  const ql = (x, y, a, k) => `<text class="ro-ql" x="${x}" y="${y}" text-anchor="${a}" fill="${RQ[k][2]}">${esc(mob ? roQ(k) : `${XL(RQ[k][0], RQ[k][1])}${LANG === 'th' ? ' · ' + RQ[k][0] : ''}`)}</text>`;
  s += ql(W - pad.r, pad.t - 8, 'end', 'L') + ql(W - pad.r, H - pad.b + 17, 'end', 'W') + ql(pad.l, H - pad.b + 17, 'start', 'G') + ql(pad.l, pad.t - 8, 'start', 'I');
  s += `<text class="ro-axl" x="${(pad.l + W - pad.r) / 2}" y="${H - 9}" text-anchor="middle">${esc(XL(`← weaker than ${RO.bench} · strength · stronger than ${RO.bench} →`, `← อ่อนกว่า ${RO.bench} · ความแข็ง · แข็งกว่า ${RO.bench} →`))}</text>`;
  s += `<text class="ro-axl" transform="translate(11 ${(pad.t + H - pad.b) / 2}) rotate(-90)" text-anchor="middle">${esc(XL('momentum →', 'โมเมนตัม →'))}</text>`;
  // positions, then a few passes pushing overlapping logos apart (a thin line goes back to the true spot when one moved)
  const P = V.map((c) => { const h = roHead(c), f = focus.has(c.s); return { c, f, x: X(h[0]), y: Y(h[1]), x0: X(h[0]), y0: Y(h[1]), r: f ? 13 : mob ? 3.5 : 5, o: out(h) }; });
  const F = P.filter((p) => p.f);
  const clamp = (p) => { p.x = Math.max(pad.l + p.r, Math.min(W - pad.r - p.r, p.x)); p.y = Math.max(pad.t + p.r, Math.min(H - pad.b - p.r, p.y)); };
  F.forEach(clamp); // inside the loop too, so logos pinned against an edge still push each other apart along it
  for (let it = 0; it < 80; it++) { let moved = false; for (let i = 0; i < F.length; i++) for (let j = i + 1; j < F.length; j++) { const a = F[i], b = F[j]; let dx = b.x - a.x, dy = b.y - a.y; const m = a.r + b.r + 2; let d = Math.hypot(dx, dy);
      if (d < 0.01) { dx = (i % 2 ? 1 : -1) * 0.7; dy = 0.7; d = 1; } if (d < m) { const k = (m - d) / 2 + 0.1, ux = dx / d, uy = dy / d; a.x -= ux * k; a.y -= uy * k; b.x += ux * k; b.y += uy * k; clamp(a); clamp(b); moved = true; } }
    if (!moved) break; }
  const dim = RO.sel ? (c) => c.s !== RO.sel : () => false;
  for (const p of P.filter((p) => !p.f)) s += `<circle class="ro-dot" data-ros="${esc(p.c.s)}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${p.r}" fill="${RQ[p.c.q][2]}" opacity="${dim(p.c) ? 0.12 : 0.38}"><title>${esc(p.c.s)}</title></circle>`;
  for (const c of V.filter((c) => tails.has(c.s))) { const tl = c.tail.slice(-5), col = RQ[c.q][2], pts = tl.map((p) => `${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`).join(' ');
    s += `<polyline class="ro-tail" points="${pts}" stroke="${col}"/>` + tl.slice(0, -1).map((p, i) => `<circle cx="${X(p[0]).toFixed(1)}" cy="${Y(p[1]).toFixed(1)}" r="${1.6 + i * 0.45}" fill="${col}" opacity="${0.3 + i * 0.12}"/>`).join(''); }
  const LB = [];
  for (const p of F.sort((a, b) => (a.c.s === RO.sel) - (b.c.s === RO.sel))) { const c = p.c, m = RO.d.coins[c.s] || {}, sel = c.s === RO.sel, op = dim(c) ? 0.25 : 1;
    if (Math.hypot(p.x - p.x0, p.y - p.y0) > 3) s += `<line class="ro-lead" x1="${p.x0.toFixed(1)}" y1="${p.y0.toFixed(1)}" x2="${p.x.toFixed(1)}" y2="${p.y.toFixed(1)}" opacity="${op}"/>`;
    s += `<g class="ro-pt${sel ? ' sel' : ''}" data-ros="${esc(c.s)}" transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})" opacity="${op}" tabindex="0" role="button" aria-label="${esc(c.s)}"><circle r="${sel ? 15.5 : 13}" class="ro-ring ${c.up ? 'up' : 'dn'}"/>`
      + (m.img ? `<clipPath id="roc-${esc(c.s)}"><circle r="11"/></clipPath><image href="${esc(m.img)}" x="-11" y="-11" width="22" height="22" clip-path="url(#roc-${esc(c.s)})"/>` : `<text class="ro-lt" text-anchor="middle" y="4">${esc(c.s.slice(0, 1))}</text>`)
      + (p.o ? `<circle r="16" class="ro-out"/>` : '') + '</g>';
    const w = c.s.length * 7.2 + 4, right = p.x + 17 + w <= W - pad.r, lx = right ? p.x + 17 : p.x - 17 - w, box = [lx, p.y - 9, lx + w, p.y + 7];
    if (sel || !LB.some((b) => b[0] < box[2] && box[0] < b[2] && b[1] < box[3] && box[1] < b[3]) && !F.some((q) => q !== p && Math.hypot(q.x - (lx + w / 2), q.y - p.y) < 11 + w / 2 - 4 && Math.abs(q.y - p.y) < 14)) { LB.push(box); s += `<text class="ro-lb${sel ? ' sel' : ''}" x="${lx.toFixed(1)}" y="${(p.y + 4).toFixed(1)}" opacity="${op}">${esc(c.s)}</text>`; } }
  return `<svg class="ro-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(XL('Relative rotation graph', 'กราฟการหมุนของเหรียญ'))}">${s}</svg>`;
}
/* ---------- list, detail, backtest ---------- */
const roRow = (c, i, tag) => { const m = RO.d.coins[c.s] || {};
  return `<button type="button" class="ro-row${c.s === RO.sel ? ' on' : ''}" data-ros="${esc(c.s)}"><span class="rk num">${i + 1}</span>${roLogo(c.s)}<span class="nm"><b>${esc(c.s)}</b>${tag}<small>${esc(m.n || '')}${m.cat ? ' · ' + esc(m.cat) : ''}</small></span>${roSpark(c)}<span class="v">${roPct(c.chg)}<small>${esc(roSpan())} vs ${RO.bench}</small></span></button>`; };
function roSpark(c) { const T = c.tail.slice(-5), xs = T.map((p) => p[0]), ys = T.map((p) => p[1]), a = Math.min(...xs), b = Math.max(...xs), e = Math.min(...ys), f = Math.max(...ys), col = RQ[c.q][2];
  const P = T.map((p) => [3 + ((p[0] - a) / (b - a || 1)) * 44, 21 - ((p[1] - e) / (f - e || 1)) * 18]); return `<svg class="ro-sp" width="50" height="24" aria-hidden="true"><polyline points="${P.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ')}" fill="none" stroke="${col}" stroke-width="1.5" stroke-linejoin="round"/><circle cx="${P[P.length - 1][0].toFixed(1)}" cy="${P[P.length - 1][1].toFixed(1)}" r="2.6" fill="${col}"/></svg>`; }
const roTag = (c) => (c.q === 'L' && !c.up ? `<span class="ro-q less">${esc(XL('falling less', 'ลงน้อยกว่า'))}</span>` : `<span class="ro-q ${c.q}">${esc(roQ(c.q))}</span>`);
function roList(V) {
  const G = roGroups(V), sec = (t, n) => `<div class="ro-sec">${esc(t)} <span class="mut">· ${n}</span></div>`, none = (t) => `<p class="mut sm ro-none">${esc(t)}</p>`;
  const tabs = `<div class="seg sm ro-tabs" role="tablist">${[['top', XL('Strongest', 'แข็งสุด')], ['imp', XL('Turning up', 'กำลังฟื้น')], ['weak', XL('Weakest', 'อ่อนสุด')]].map(([k, l]) => `<button type="button" data-rolist="${k}" aria-pressed="${RO.list === k}">${esc(l)}</button>`).join('')}</div>`;
  let body;
  if (RO.list === 'imp') body = sec(XL(`Improving: weaker than ${RO.bench}, gaining momentum`, `ฟื้น: ยังอ่อนกว่า ${RO.bench} แต่เริ่มเร่งขึ้น`), G.imp.length) + (G.imp.slice(0, 10).map((c, i) => roRow(c, i, roTag(c))).join('') || none(XL('None right now.', 'ตอนนี้ไม่มี')));
  else if (RO.list === 'weak') body = sec(XL('Lowest strength + momentum', 'ความแข็ง + โมเมนตัม ต่ำสุด'), V.length) + G.weak.slice(0, 10).map((c, i) => roRow(c, i, roTag(c))).join('');
  else body = sec(XL(`Stronger than ${RO.bench} and rising in USD`, `แข็งกว่า ${RO.bench} และราคาขึ้นจริง`), G.real.length) + (G.real.slice(0, 6).map((c, i) => roRow(c, i, roTag(c))).join('') || none(XL(`No coin is both stronger than ${RO.bench} and in a USD uptrend right now.`, `ตอนนี้ไม่มีเหรียญที่ทั้งแข็งกว่า ${RO.bench} และราคาเป็นขาขึ้น`)))
    + sec(XL(`Stronger than ${RO.bench}, but the USD price is still falling`, `แข็งกว่า ${RO.bench} แต่ราคายังลง`), G.less.length) + (G.less.slice(0, 6).map((c, i) => roRow(c, i, roTag(c))).join('') || none(XL('None.', 'ไม่มี')));
  return `<div class="ro-lh"><h2>${esc(XL(`Against ${RO.bench}`, `เทียบ ${RO.bench}`))}</h2>${tabs}</div>${body}`;
}
function roDetail(c) {
  const m = RO.d.coins[c.s] || {}, mine = roMine().has(c.s), h = roHead(c), prev = c.tail[c.tail.length - 2], dir = prev ? Math.atan2(h[1] - prev[1], h[0] - prev[0]) * 180 / Math.PI : null;
  const says = c.q === 'L' ? (c.up ? XL(`Stronger than ${RO.bench} and the USD price is rising.`, `แข็งกว่า ${RO.bench} และราคา USD ขึ้นจริง`) : XL(`Stronger than ${RO.bench}, but the USD price is still falling: it is falling less.`, `แข็งกว่า ${RO.bench} แต่ราคา USD ยังลง คือแค่ลงน้อยกว่า`))
    : c.q === 'W' ? XL(`Still stronger than ${RO.bench}, but losing momentum.`, `ยังแข็งกว่า ${RO.bench} แต่แรงเริ่มแผ่ว`) : c.q === 'G' ? XL(`Weaker than ${RO.bench} and still losing ground.`, `อ่อนกว่า ${RO.bench} และยังแย่ลง`) : XL(`Weaker than ${RO.bench}, but gaining momentum.`, `ยังอ่อนกว่า ${RO.bench} แต่เริ่มเร่งขึ้น`);
  const kv = (l, v) => `<div class="ro-kv"><span>${esc(l)}</span>${v}</div>`;
  return `<div class="ro-det" data-rodet="${esc(c.s)}"><div class="ro-dh">${roLogo(c.s, 'lg')}<div><b>${esc(c.s)}</b> <span class="mut">${esc(m.n || '')}</span><div>${roTag(c)} ${m.cat ? `<span class="ro-cat">${esc(m.cat)}</span>` : ''}</div></div><button type="button" class="icon-btn ro-x" data-rox aria-label="${esc(XL('Close', 'ปิด'))}">✕</button></div>
    <p class="ro-says ${c.q === 'L' && c.up ? 'up' : ''}">${esc(says)}</p>
    ${kv(XL(`${roSpan()} vs ${RO.bench}`, `${roSpan()} เทียบ ${RO.bench}`), roPct(c.chg))}${kv(XL(`${roSpan()} in USD`, `${roSpan()} ราคา USD`), roPct(c.usd))}
    ${kv(XL('USD trend', 'แนวโน้มราคา USD'), `<b class="${c.up ? 'up' : 'mut'}">${esc(c.up ? XL('above its average', 'เหนือค่าเฉลี่ย') : XL('below its average', 'ใต้ค่าเฉลี่ย'))}</b>`)}
    ${kv(XL('Strength · momentum', 'ความแข็ง · โมเมนตัม'), `<b class="num">${h[0].toFixed(1)} · ${h[1].toFixed(1)}</b>`)}${dir != null ? kv(XL('Heading', 'กำลังมุ่งไป'), `<b>${esc(roDir(dir))}</b>`) : ''}
    ${mine ? `<a class="btn sm ro-go" href="#/markets" data-rogo="${esc(c.s)}">${esc(XL(`Open ${c.s} chart`, `เปิดกราฟ ${c.s}`))} →</a>` : ''}</div>`;
}
function roDir(a) { const k = (a + 360) % 360; return k < 22.5 || k >= 337.5 ? XL('stronger', 'แข็งขึ้น') : k < 67.5 ? XL('stronger, faster', 'แข็งขึ้นและเร่งขึ้น') : k < 112.5 ? XL('faster', 'เร่งขึ้น') : k < 157.5 ? XL('faster, weaker', 'เร่งขึ้นแต่อ่อนลง') : k < 202.5 ? XL('weaker', 'อ่อนลง') : k < 247.5 ? XL('weaker, slower', 'อ่อนลงและช้าลง') : k < 292.5 ? XL('slower', 'ช้าลง') : XL('stronger, slower', 'แข็งขึ้นแต่ช้าลง'); }
function roBt() {
  const B = RO.d.bt && RO.d.bt[RO.tf]; if (!B) return '';
  const per = RO.tf === 'd' ? XL('per week', 'ต่อสัปดาห์') : XL('next week', 'สัปดาห์ถัดไป');
  const tile = (k, l) => { const x = B[k]; if (!x) return ''; const clear = Math.abs(x.t) >= 2;
    return `<div class="ro-st"><span class="l">${esc(l)}</span><b class="num ${cls(x.ex)}">${x.ex > 0 ? '+' : x.ex < 0 ? '−' : ''}${Math.abs(x.ex).toFixed(2)}%</b><small>${esc(XL(`vs the average coin, ${per}`, `เทียบเหรียญเฉลี่ย ${per}`))}</small><span class="ro-sig ${clear ? 'ok' : ''}">${esc(clear ? XL('statistically clear', 'ชัดเจนทางสถิติ') : XL('not clear yet', 'ยังไม่ชัดทางสถิติ'))} · t ${x.t.toFixed(1)}</span></div>`; };
  const from = B.from ? new Date(B.from).toLocaleDateString(loc(), { month: 'short', year: 'numeric' }) : '';
  return `<section class="card ro-bt" data-robt><div class="ro-bth"><h2>${esc(XL('How it worked before', 'ที่ผ่านมาใช้ได้แค่ไหน'))}</h2><span class="ro-pill">${esc(XL(`vs BTC · since ${from} · ${B.top20 ? B.top20.n : 0} ${RO.tf === 'd' ? 'weeks' : 'weeks'}`, `เทียบ BTC · ตั้งแต่ ${from} · ${B.top20 ? B.top20.n : 0} สัปดาห์`))}</span></div>
    <div class="ro-sts">${tile('lead_up', XL('Leading + USD uptrend', 'นำ + ราคาขาขึ้น'))}${tile('lead_down', XL('Leading, USD downtrend', 'นำ แต่ราคาขาลง'))}${tile('top20', XL('Top 20% score', 'คะแนนสูงสุด 20%'))}${tile('bot20', XL('Bottom 20% score', 'คะแนนต่ำสุด 20%'))}</div>
    <p class="sub sm">${esc(XL('Small edges that fade after about a week. Coins that are in today\'s top 100 only (survivors), no fees. Not a buy or sell call.', 'ข้อได้เปรียบเล็ก และหายไปหลังราว 1 สัปดาห์ · ทดสอบกับเหรียญที่อยู่ใน Top 100 วันนี้ (ตัวที่รอดมา) · ยังไม่หักค่าธรรมเนียม · ไม่ใช่สัญญาณซื้อขาย'))}</p></section>`;
}
/* ---------- page ---------- */
function pRotation() {
  const m = $('#main'), head = pageHead(XL('Rotation', 'Rotation'));
  if (!RO.d) { m.innerHTML = `<div class="page ro">${head}${RO.err ? `<p class="err">${esc(XL('Rotation data did not load', 'โหลดข้อมูล Rotation ไม่สำเร็จ'))}: ${esc(RO.err)}</p><button class="btn" data-roretry>${esc(T('retry'))}</button>` : '<div class="sk" style="height:420px;margin-top:12px"></div>'}</div>`;
    if (!RO.err) roLoad().then(() => { if (S.route === 'rotation') pRotation(); }); return; }
  const d = RO.d, V = roVisible(), all = roView().coins, cats = Object.entries(all.reduce((a, c) => { const k = (d.coins[c.s] || {}).cat; if (k && k !== 'Other') a[k] = (a[k] || 0) + 1; return a; }, {})).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  if (RO.sel && !V.some((c) => c.s === RO.sel)) RO.sel = null;
  const asof = new Date(roView().asof || Date.parse(d.asof)).toLocaleDateString(loc(), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  const help = uiHelp(XL(`Each logo is one coin. Left-right: its strength against ${RO.bench} compared with its own recent normal (above 100 = stronger). Up-down: whether that strength is growing (above 100) or fading. Coins usually turn clockwise: Improving → Leading → Weakening → Lagging. The tail shows the last 5 ${RO.tf === 'd' ? 'days' : 'weeks'}. A solid green ring means the USD price is above its ${RO.tf === 'd' ? '50-day' : '10-week'} average; a dashed grey ring means it is not, so "stronger than ${RO.bench}" only means it is falling less. Strength = 100 + z-score of the price ratio against its ${d.params[RO.tf].n}-bar average; momentum = the same for its ${d.params[RO.tf].sm}-bar change. Coins with under $${(d.liq / 1e6).toFixed(0)}M daily volume are left out, except yours.`,
    `แต่ละโลโก้คือ 1 เหรียญ แกนนอน = แข็งกว่า ${RO.bench} แค่ไหนเมื่อเทียบกับปกติของตัวเอง (เกิน 100 = แข็งกว่า) แกนตั้ง = ความแข็งนั้นกำลังเพิ่ม (เกิน 100) หรือแผ่วลง เหรียญมักหมุนตามเข็มนาฬิกา: ฟื้น → นำ → แผ่ว → ตาม หางคือ ${RO.tf === 'd' ? '5 วัน' : '5 สัปดาห์'}ล่าสุด วงสีเขียวทึบ = ราคา USD อยู่เหนือค่าเฉลี่ย ${RO.tf === 'd' ? '50 วัน' : '10 สัปดาห์'} วงเทาเส้นประ = ไม่ใช่ ดังนั้น "แข็งกว่า ${RO.bench}" แปลว่าแค่ลงน้อยกว่า · ความแข็ง = 100 + z-score ของอัตราส่วนราคาเทียบค่าเฉลี่ย ${d.params[RO.tf].n} แท่ง · โมเมนตัม = แบบเดียวกันกับการเปลี่ยนแปลง ${d.params[RO.tf].sm} แท่ง · ไม่แสดงเหรียญที่วอลุ่มต่อวันต่ำกว่า $${(d.liq / 1e6).toFixed(0)}M ยกเว้นเหรียญของคุณ`), XL('How to read Rotation', 'อ่าน Rotation ยังไง'));
  const seg = (k, opts) => `<div class="seg sm">${opts.map(([v, l]) => `<button type="button" data-ro${k}="${v}" aria-pressed="${RO[k] === v}">${esc(l)}</button>`).join('')}</div>`;
  const chips = [['all', XL('All', 'ทั้งหมด')], ['mine', XL('My coins', 'เหรียญของฉัน')], ...cats.map((k) => [k, k])].map(([k, l]) => `<button type="button" class="ro-chip" data-rocat="${esc(k)}" aria-pressed="${RO.cat === k}">${esc(l)}</button>`).join('');
  const sel = RO.sel && V.find((c) => c.s === RO.sel);
  m.innerHTML = `<div class="page ro" id="roPg">${head}
    <div class="ro-top"><p class="sub ro-asof">${esc(XL(`${RO.tf === 'd' ? 'Daily' : 'Weekly'} · data to ${asof} · ${all.length} coins · updated once a day`, `${RO.tf === 'd' ? 'รายวัน' : 'รายสัปดาห์'} · ข้อมูลถึง ${asof} · ${all.length} เหรียญ · อัปเดตวันละครั้ง`))} ${help}</p>
      <div class="ro-ctl">${seg('tf', [['d', XL('Daily', 'รายวัน')], ['w', XL('Weekly', 'รายสัปดาห์')]])}${seg('bench', [['BTC', XL('vs BTC', 'เทียบ BTC')], ['ETH', XL('vs ETH', 'เทียบ ETH')]])}</div></div>
    <div class="ro-bar"><div class="ro-chips">${chips}</div><input class="input ro-search" type="search" placeholder="${esc(XL('Find a coin', 'ค้นหาเหรียญ'))}" value="${esc(RO.q)}" data-roq aria-label="${esc(XL('Find a coin', 'ค้นหาเหรียญ'))}"></div>
    <div class="ro-grid"><section class="card ro-ch"><div id="roCh"></div>${V.length ? '' : `<p class="mut ro-empty">${esc(XL('No coin matches.', 'ไม่มีเหรียญที่ตรงกับตัวกรอง'))}</p>`}
      <div class="ro-leg"><span><i class="ring up"></i>${esc(XL('USD price in an uptrend', 'ราคา USD ขาขึ้น'))}</span><span><i class="ring dn"></i>${esc(XL(`USD price falling (only falling less than ${RO.bench})`, `ราคา USD ขาลง (แค่ลงน้อยกว่า ${RO.bench})`))}</span><span><i class="ring out"></i>${esc(XL('beyond the edge', 'เกินขอบกราฟ'))}</span><span class="mut">${esc(XL(`tail = last 5 ${RO.tf === 'd' ? 'days' : 'weeks'} · tap a coin`, `หาง = ${RO.tf === 'd' ? '5 วัน' : '5 สัปดาห์'}ล่าสุด · แตะเหรียญเพื่อดู`))}</span></div></section>
      <aside class="ro-side">${sel ? `<section class="card ro-dcard">${roDetail(sel)}</section>` : ''}<section class="card ro-list">${roList(V)}</section></aside></div>
    ${roBt()}
    <div class="ro-sheet" id="roSheet"${sel && innerWidth < 900 ? '' : ' hidden'}>${sel ? roDetail(sel) : ''}</div></div>`;
  roDraw(V);
}
function roDraw(V) { const box = $('#roCh'); if (!box) return; const W = Math.round(box.getBoundingClientRect().width); if (!W) return; box.innerHTML = roChart(V || roVisible(), W); }
const roPick = (s) => { RO.sel = RO.sel === s ? null : s; pRotation(); if (RO.sel && innerWidth >= 900) { const c = $('.ro-dcard'); if (c && c.getBoundingClientRect().top < 0) c.scrollIntoView({ block: 'nearest' }); } };
document.addEventListener('click', (e) => {
  if (S.route !== 'rotation') return; let el;
  if ((el = e.target.closest('[data-ros]'))) return roPick(el.dataset.ros);
  if (e.target.closest('[data-rox]')) { RO.sel = null; return pRotation(); }
  if ((el = e.target.closest('[data-rotf]'))) { RO.tf = el.dataset.rotf; roSave(); return pRotation(); }
  if ((el = e.target.closest('[data-robench]'))) { RO.bench = el.dataset.robench; roSave(); return pRotation(); }
  if ((el = e.target.closest('[data-rocat]'))) { RO.cat = el.dataset.rocat; RO.sel = null; roSave(); return pRotation(); }
  if ((el = e.target.closest('[data-rolist]'))) { RO.list = el.dataset.rolist; return pRotation(); }
  if ((el = e.target.closest('[data-rogo]'))) { S.sel = el.dataset.rogo; try { localStorage.setItem('cw-sel', S.sel); } catch (er) {} return; }
  if (e.target.closest('[data-roretry]')) { RO.err = ''; return pRotation(); }
  if (RO.sel && innerWidth < 900 && !e.target.closest('#roSheet, .ro-svg')) { RO.sel = null; pRotation(); } // tap outside closes the phone sheet
});
document.addEventListener('keydown', (e) => { if (S.route !== 'rotation') return; const el = e.target.closest && e.target.closest('g[data-ros]'); if (el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); roPick(el.dataset.ros); } if (e.key === 'Escape' && RO.sel) { RO.sel = null; pRotation(); } });
document.addEventListener('input', (e) => { if (S.route !== 'rotation' || !e.target.matches('[data-roq]')) return; RO.q = e.target.value; const V = roVisible(), l = $('.ro-list'); roDraw(V); if (l) l.innerHTML = roList(V); });
let roRz = 0; addEventListener('resize', () => { if (S.route !== 'rotation') return; cancelAnimationFrame(roRz); roRz = requestAnimationFrame(() => roDraw()); }, { passive: true });
