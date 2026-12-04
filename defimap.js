/* KMS Capital – DeFi strategy map (v87): what your MON, dollars, ETH or BTC can actually do on Monad, as a map of how the apps connect
   and a list of paths you can compare and simulate. Data: data/defimap.json (scripts/build_defimap.mjs from DefiLlama, every 6 hours).
   A path = at most two steps plus a swap, or a capped loop; its rate splits into base (fees, interest, staking) and incentives (paid
   in reward tokens, which tend to fall), and it carries a risk level with plain reasons. Simulate = the pools' own daily rates over
   the last 30 / 90 / 180 days, in the start token's units. Nothing here moves money; not a recommendation. */
const DM = { d: null, err: '', req: null, fam: 'MON', risk: 'all', sort: 'apy', node: null, cmp: [], sim: null, simD: 90, more: false };
try { Object.assign(DM, JSON.parse(localStorage.getItem('cw-defimap') || '{}'), { d: null, req: null, err: '', node: null, sim: null, more: false }); } catch (e) {}
const dmSave = () => { try { localStorage.setItem('cw-defimap', JSON.stringify({ fam: DM.fam, risk: DM.risk, sort: DM.sort, cmp: DM.cmp, simD: DM.simD })); } catch (e) {} };
function dmLoad() { if (DM.req) return DM.req; return (DM.req = getJSON('data/defimap.json?t=' + Math.floor(Date.now() / 6e5)).then((d) => { DM.d = d; DM.err = ''; DM.cmp = DM.cmp.filter((id) => d.paths.some((p) => p.id === id)); }).catch((e) => { DM.err = e.message; DM.req = null; })); }
const DMF = { MON: ['MON', 'MON'], USD: ['Dollars', 'ดอลลาร์'], ETH: ['ETH', 'ETH'], BTC: ['BTC', 'BTC'] };
const DMACT = { stake: ['Stake', 'Stake'], lend: ['Lend', 'ปล่อยกู้'], vault: ['Vault', 'ฝาก vault'], fixed: ['Fixed rate (PT)', 'ดอกคงที่ (PT)'], lp: ['Provide liquidity', 'ใส่สภาพคล่อง'], rwa: ['Real-world assets', 'สินทรัพย์โลกจริง'], credit: ['Credit (no collateral)', 'ปล่อยกู้ไม่มีหลักประกัน'], mint: ['Mint', 'Mint'], loop: ['Loop', 'วนกู้'], swap: ['Swap', 'สลับ'], collateral: ['Collateral', 'ค้ำประกัน'] };
const DMR = { low: ['Lower risk', 'เสี่ยงต่ำ'], mid: ['Medium risk', 'เสี่ยงกลาง'], high: ['Higher risk', 'เสี่ยงสูง'] };
const dmAct = (k) => XL(...(DMACT[k] || [k, k]));
const dmApp = (s) => (DM.d.apps[s] && DM.d.apps[s].name) || s;
const dmTok = (s) => { const x = String(s || ''); return /^PT-/.test(x) ? x : x.replace(/^W(MON|ETH|BTC)$/, '$1'); };
const dmPct = (v, d = 1) => `${v > 0 ? '' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}%`;
const dmUsd = (v) => (v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `$${Math.round(v / 1e3)}K` : `$${v.toFixed(v < 10 ? 2 : 0)}`);
const dmDate = (t) => new Date(t).toLocaleDateString(loc(), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const dmLogo = (s, cls = '') => { const a = DM.d.apps[s]; return a && a.logo ? `<img class="dm-lg ${cls}" src="${esc(a.logo)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">` : `<span class="dm-lg lt ${cls}">${esc(dmApp(s).slice(0, 1))}</span>`; };
function dmWhy(p, w) { const loop = p.loop, mat = p.steps.map((s) => DM.d.actions.find((a) => a.id === s.id)).find((a) => a && a.mat);
  const T = { lstpeg: XL('A liquid-staking token can trade below MON for a while; unstaking takes time', 'เหรียญ stake อาจซื้อขายต่ำกว่า MON ได้ช่วงหนึ่ง · การถอน stake ต้องรอ'),
    incentives: XL('Most of the rate is paid in reward tokens: it tends to fall, and their price can drop', 'ดอกส่วนใหญ่มาจากการแจกเหรียญ มักลดลงเร็ว และราคาเหรียญรางวัลอาจตก'),
    smallpool: XL('Small pool (under $1M): the rate can swing, and leaving may move the price', 'pool เล็ก (ต่ำกว่า $1M) ดอกแกว่งง่าย ถอนก้อนใหญ่อาจกระทบราคา'), smallapp: XL('Small app (under $5M on Monad)', 'แอปเล็ก (ต่ำกว่า $5M บน Monad)'),
    young: XL('App listed less than 6 months ago', 'แอปเพิ่งเปิดไม่ถึง 6 เดือน'), noaudit: XL('No audit report found', 'ไม่พบรายงาน audit'), il: XL('Impermanent loss: the pool\'s tokens can move apart in price', 'ขาดทุนจากราคาเหรียญในคู่ไม่เท่ากัน (IL)'),
    credit: XL('Uncollateralised credit: a borrower can default', 'ปล่อยกู้ไม่มีหลักประกัน: ผู้กู้ผิดนัดได้'), rwa: XL('Real-world assets: depends on the issuer and its legal setup', 'สินทรัพย์โลกจริง: ขึ้นกับผู้ออกและโครงสร้างทางกฎหมาย'),
    ptmat: mat ? XL(`Fixed rate only if held to maturity (${dmDate(mat.mat)}, ${Math.round((mat.mat - Date.now()) / 864e5)} days); selling before can lose`, `ได้ดอกคงที่ถ้าถือถึงวันครบกำหนด (${dmDate(mat.mat)} อีก ${Math.round((mat.mat - Date.now()) / 864e5)} วัน) · ขายก่อนอาจขาดทุน`) : XL('Fixed rate only if held to maturity', 'ได้ดอกคงที่ถ้าถือถึงวันครบกำหนด'),
    liq: loop ? XL(`Borrowing: loses money if the borrow rate rises above ${loop.breakEven.toFixed(1)}% (now ${loop.borrow.toFixed(1)}%); liquidated if the collateral falls ${(100 * (1 - loop.ltv / loop.maxLtv)).toFixed(0)}% against the loan`, `มีการกู้: ขาดทุนถ้าดอกกู้ขึ้นเกิน ${loop.breakEven.toFixed(1)}% (ตอนนี้ ${loop.borrow.toFixed(1)}%) · โดนล้างถ้าหลักประกันร่วงเทียบหนี้ ${(100 * (1 - loop.ltv / loop.maxLtv)).toFixed(0)}%`) : '',
    highrate: XL('Unusually high rate: check where it comes from before depositing', 'ดอกสูงผิดปกติ ควรเช็คที่มาก่อนฝาก') };
  return T[w] || w; }
/* ---------- filtering ---------- */
function dmPaths() { const d = DM.d, nd = DM.node; let P = d.paths.filter((p) => p.fam === DM.fam && (DM.risk === 'all' || p.risk === DM.risk));
  if (nd) P = P.filter((p) => p.steps.some((s) => (nd.k === 'app' ? s.app === nd.v && (s.act === nd.a || !nd.a) : nd.k === 'tok' ? s.out === nd.v : false)));
  const rk = { low: 0, mid: 1, high: 2 }; return P.slice().sort((a, b) => (DM.sort === 'risk' ? rk[a.risk] - rk[b.risk] || b.apy - a.apy : b.apy - a.apy)); }
/* ---------- the map: start -> first step (apps) -> token you get -> second step (apps); curves sized by the pool's money ---------- */
function dmMapHTML() { const d = DM.d, P = d.paths.filter((p) => p.fam === DM.fam), col = [new Map(), new Map(), new Map()], key = (s, i) => (i === 0 ? `${s.app}|${s.act}` : `${s.app}|${s.act}`), edges = new Map();
  const addN = (c, k, o) => { const x = col[c].get(k); if (!x) col[c].set(k, { ...o, n: 1, tvl: o.tvl || 0, best: o.apy || 0 }); else { x.n++; x.tvl = Math.max(x.tvl, o.tvl || 0); x.best = Math.max(x.best, o.apy || 0); } };
  for (const p of P) { const st = p.steps.filter((s) => s.id), a0 = st[0]; if (!a0) continue; const A0 = d.actions.find((a) => a.id === a0.id) || {};
    addN(0, key(a0, 0), { app: a0.app, act: a0.act, apy: a0.apy, tvl: A0.tvl }); let prev = 's>' + key(a0, 0); edges.set('start>' + key(a0, 0), Math.max(edges.get('start>' + key(a0, 0)) || 0, A0.tvl || 0));
    if (st[1] && a0.out) { addN(1, a0.out, { tok: a0.out }); edges.set(key(a0, 0) + '>' + a0.out, Math.max(edges.get(key(a0, 0) + '>' + a0.out) || 0, A0.tvl || 0)); const A1 = d.actions.find((a) => a.id === st[1].id) || {}; addN(2, key(st[1], 1), { app: st[1].app, act: st[1].act, apy: st[1].apy, tvl: A1.tvl }); edges.set(a0.out + '>' + key(st[1], 1), Math.max(edges.get(a0.out + '>' + key(st[1], 1)) || 0, A1.tvl || 0)); }
    void prev; }
  // order to keep lines short: apps that make a reusable token first, the tokens in that order, their next steps in that order
  const byTvl = (m) => [...m.entries()].sort((a, b) => b[1].tvl - a[1].tvl), makers = new Map(); for (const [k] of edges) { const [a, b] = k.split('>'); if (a !== 'start' && col[1].has(b)) makers.set(b, makers.get(b) || a); }
  const c1 = byTvl(col[1]).sort((a, b) => [...col[0].keys()].indexOf(makers.get(a[0])) - [...col[0].keys()].indexOf(makers.get(b[0])));
  const c0 = byTvl(col[0]), mk = new Set(makers.values()), c0s = c0.filter((e) => mk.has(e[0])).sort((a, b) => c1.findIndex((t) => makers.get(t[0]) === a[0]) - c1.findIndex((t) => makers.get(t[0]) === b[0])).concat(c0.filter((e) => !mk.has(e[0])));
  const tokIdx = (k) => { let best = 1e9; for (const [e] of edges) { const [a, b] = e.split('>'); if (b === k) { const i = c1.findIndex((t) => t[0] === a); if (i >= 0) best = Math.min(best, i); } } return best; };
  const c2 = byTvl(col[2]).sort((a, b) => tokIdx(a[0]) - tokIdx(b[0]));
  const lim = 9, cols = [c0s, c1, c2], sel = DM.node;
  const node = (c, [k, x]) => { const on = sel && ((sel.k === 'app' && x.app === sel.v && x.act === sel.a) || (sel.k === 'tok' && x.tok === sel.v));
    if (x.tok) return `<button type="button" class="dm-n tok${on ? ' on' : ''}" data-dmnode="tok:${esc(x.tok)}" data-k="${esc(k)}"><b>${esc(dmTok(x.tok))}</b><small>${esc(XL('token you get', 'เหรียญที่ได้'))}</small></button>`;
    return `<button type="button" class="dm-n${on ? ' on' : ''}" data-dmnode="app:${esc(x.app)}:${esc(x.act)}" data-k="${esc(k)}">${dmLogo(x.app)}<span><b>${esc(dmApp(x.app))}</b><small>${esc(dmAct(x.act))} · ${esc(x.act === 'loop' ? XL(`adds up to +${dmPct(x.best)}`, `เพิ่มสูงสุด +${dmPct(x.best)}`) : XL(`up to ${dmPct(x.best)}`, `สูงสุด ${dmPct(x.best)}`))}</small></span></button>`; };
  const more = (c) => (cols[c].length > lim ? `<span class="dm-more">${esc(XL(`+${cols[c].length - lim} more in the list below`, `อีก ${cols[c].length - lim} ในรายการด้านล่าง`))}</span>` : '');
  const colH = (t) => `<div class="dm-ch">${esc(t)}</div>`;
  if (innerWidth < 700) { // phones: the same map top to bottom: each first step, and under an app that makes a token, that token and where it goes next
    const next = (tok) => cols[2].filter(([k]) => edges.has(tok + '>' + k));
    return `<div class="dm-vmap"><div class="dm-n start"><b>${esc(XL(...DMF[DM.fam]))}</b><small>${esc(DM.fam === 'USD' ? 'USDC · AUSD · USDT0' : DM.fam === 'MON' ? 'MON · WMON' : DM.fam === 'ETH' ? 'WETH' : 'cbBTC · WBTC · LBTC')}</small></div>
      <ul class="dm-vl">${cols[0].slice(0, lim).map((e) => { const toks = cols[1].filter(([t]) => makers.get(t) === e[0]);
        return `<li>${node(0, e)}${toks.map((t) => `<div class="dm-vt"><span class="dm-va">↳</span>${node(1, t)}${next(t[0]).length ? `<div class="dm-vn">${next(t[0]).map((x) => node(2, x)).join('')}</div>` : ''}</div>`).join('')}</li>`; }).join('')}</ul>${more(0)}</div>`; }
  return `<div class="dm-mapw"><div class="dm-map" id="dmMap">
    <div class="dm-col">${colH(XL('You hold', 'คุณถือ'))}<div class="dm-n start" data-k="start"><b>${esc(XL(...DMF[DM.fam]))}</b><small>${esc(DM.fam === 'USD' ? 'USDC · AUSD · USDT0' : DM.fam === 'MON' ? 'MON · WMON' : DM.fam === 'ETH' ? 'WETH' : 'cbBTC · WBTC · LBTC')}</small></div></div>
    <div class="dm-col">${colH(XL('Step 1', 'ขั้นแรก'))}${cols[0].slice(0, lim).map((e) => node(0, e)).join('')}${more(0)}</div>
    <div class="dm-col">${colH(XL('You get', 'ได้กลับมา'))}${cols[1].length ? cols[1].slice(0, lim).map((e) => node(1, e)).join('') : `<p class="mut sm">${esc(XL('Nothing to reuse here', 'ไม่มีเหรียญให้ต่อยอด'))}</p>`}</div>
    <div class="dm-col">${colH(XL('Step 2', 'ต่อยอด'))}${cols[2].length ? cols[2].slice(0, lim).map((e) => node(2, e)).join('') : ''}</div>
    <svg class="dm-edges" aria-hidden="true" data-edges='${esc(JSON.stringify([...edges.entries()]))}'></svg></div></div>`; }
function dmDrawEdges() { const m = $('#dmMap'); if (!m) return; const svg = m.querySelector('.dm-edges'), E = JSON.parse(svg.dataset.edges || '[]'), r0 = m.getBoundingClientRect(), pos = (k, side) => { const el = m.querySelector(`[data-k="${CSS.escape(k)}"]`); if (!el) return null; const r = el.getBoundingClientRect(); return [side === 'r' ? r.right - r0.left : r.left - r0.left, r.top - r0.top + r.height / 2]; };
  const mx = Math.max(1, ...E.map((e) => e[1])), sel = DM.node, path = []; svg.setAttribute('width', m.scrollWidth); svg.setAttribute('height', m.scrollHeight);
  for (const [k, tvl] of E) { const [a, b] = k.split('>'), p = pos(a, 'r'), q = pos(b, 'l'); if (!p || !q) continue; const w = 1.2 + 5 * Math.sqrt(tvl / mx), dx = (q[0] - p[0]) / 2;
    const hot = sel && (sel.k === 'tok' ? a === sel.v || b === sel.v : a.startsWith(sel.v + '|' + sel.a) || b.startsWith(sel.v + '|' + sel.a));
    path.push(`<path d="M${p[0]},${p[1]} C${p[0] + dx},${p[1]} ${q[0] - dx},${q[1]} ${q[0]},${q[1]}" stroke-width="${w.toFixed(1)}" class="${hot ? 'hot' : ''}"/>`); }
  svg.innerHTML = path.join(''); }
/* ---------- path cards ---------- */
function dmStepHTML(s, i, p) { if (s.act === 'swap') return `<li class="dm-s swap"><span class="dm-i">⇄</span><span>${esc(XL(`Swap ${dmTok(s.from)} to ${dmTok(s.to)}`, `สลับ ${dmTok(s.from)} เป็น ${dmTok(s.to)}`))}</span></li>`;
  const ins = s.in.map(dmTok).join(' + '), a = DM.d.actions.find((x) => x.id === s.id) || {};
  const what = s.act === 'loop' ? XL(`Use ${dmTok(s.in[0])} as collateral at ${dmApp(s.app)}, borrow ${dmTok(s.debt)} (${(p.loop.ltv * 100).toFixed(0)}% of its value, half the ${(p.loop.maxLtv * 100).toFixed(0)}% allowed) at ${s.borrow.toFixed(1)}%, buy more: ×${p.loop.lev}`, `ใช้ ${dmTok(s.in[0])} ค้ำที่ ${dmApp(s.app)} ยืม ${dmTok(s.debt)} (${(p.loop.ltv * 100).toFixed(0)}% ของมูลค่า ครึ่งหนึ่งของที่ยืมได้ ${(p.loop.maxLtv * 100).toFixed(0)}%) ดอก ${s.borrow.toFixed(1)}% แล้วซื้อเพิ่ม: ×${p.loop.lev}`)
    : `${esc(dmAct(s.act))} ${esc(ins)} ${esc(XL('at', 'ที่'))} ${esc(dmApp(s.app))}${s.out ? esc(XL(` → get ${dmTok(s.out)}`, ` → ได้ ${dmTok(s.out)}`)) : ''}${a.meta && !/^For /.test(a.meta) ? ` <span class="mut">(${esc(a.meta)})</span>` : ''}`;
  const rate = s.held === false ? XL('swapped into the next step', 'นำไปแลกในขั้นถัดไป') : s.act === 'loop' ? XL(`+${s.apy.toFixed(1)}% from the loop`, `+${s.apy.toFixed(1)}% จากการวน`) : `${dmPct(s.apy)}${a.rew > 0 ? ` <span class="mut">(${esc(XL(`${a.rew.toFixed(1)}% incentives`, `แจก ${a.rew.toFixed(1)}%`))})</span>` : ''}`;
  return `<li class="dm-s"><span class="dm-i">${i}</span>${dmLogo(s.app, 'sm')}<span class="dm-st">${s.act === 'loop' ? esc(what) : what}<small>${rate} · ${esc(XL('pool', 'pool'))} ${dmUsd(a.tvl || 0)}</small></span></li>`; }
function dmCard(p) { const n = p.steps.filter((s) => s.id), share = p.apy > 0 ? Math.max(0, Math.min(1, p.base / p.apy)) : 0, on = DM.cmp.includes(p.id);
  let k = 0; return `<article class="dm-card r-${p.risk}" data-dmp="${p.id}"><div class="dm-ct"><div class="dm-rate"><b class="num">${dmPct(p.apy)}</b><small>${esc(XL('a year now', 'ต่อปี ตอนนี้'))}</small></div>
    <div class="dm-split" title="${esc(XL(`${dmPct(p.base)} base · ${dmPct(p.rew)} incentives`, `ดอกจริง ${dmPct(p.base)} · แจกเหรียญ ${dmPct(p.rew)}`))}"><i style="width:${(share * 100).toFixed(0)}%"></i></div><span class="dm-sl">${esc(XL(`base ${dmPct(p.base)} · incentives ${dmPct(p.rew)}`, `ดอกจริง ${dmPct(p.base)} · แจก ${dmPct(p.rew)}`))}</span>
    <span class="dm-risk r-${p.risk}">${esc(XL(...DMR[p.risk]))}</span></div>
    <ol class="dm-steps">${p.steps.map((s) => dmStepHTML(s, s.act === 'swap' ? '' : ++k, p)).join('')}</ol>
    ${p.why.length ? `<ul class="dm-why">${p.why.map((w) => dmWhy(p, w)).filter(Boolean).map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
    <div class="dm-ca"><span class="mut sm">${esc(XL(`${n.length} app${n.length > 1 ? 's' : ''}`, `${n.length} แอป`))}: ${[...new Set(n.map((s) => s.app))].map((a) => { const A = DM.d.apps[a] || {}; return A.url ? `<a href="${esc(A.url)}" target="_blank" rel="noopener">${esc(dmApp(a))}</a>` : esc(dmApp(a)); }).join(', ')}</span>
      <span class="dm-btns"><button type="button" class="btn sm" data-dmsim="${p.id}">${esc(XL('Simulate', 'จำลองผล'))}</button><button type="button" class="btn sm${on ? ' on' : ''}" data-dmcmp="${p.id}" aria-pressed="${on}">${esc(on ? XL('✓ Comparing', '✓ กำลังเทียบ') : XL('Compare', 'เทียบ'))}</button></span></div>
    ${DM.sim === p.id ? `<div class="dm-simw" id="dmSim">${dmSimHTML(p)}</div>` : ''}</article>`; }
/* ---------- simulate (= scripts/defimap-lib.mjs simulate) ---------- */
function dmSimulate(p, days, amount = 1000, to = Date.now()) { const D = 864e5, H = DM.d.hist, t0 = Math.floor(to / D) * D - days * D, at = (id, t) => { const h = H[id]; if (!h || !h.length) return null; let v = null; for (const [d, a] of h) { if (d > t) break; v = a; } return v == null ? h[0][1] : v; };
  let v = amount; const pts = [[t0, v]]; let miss = 0;
  for (let t = t0; t < t0 + days * D; t += D) { let r = 0; for (const s of p.steps) { if (!s.id) continue; if (s.act === 'loop') { const R = at((p.steps.find((x) => x.out === s.in[0]) || {}).id, t); if (R == null) { miss++; continue; } r += (R - s.borrow) * (p.loop.lev - 1); continue; } if (s.held === false) continue; const a = at(s.id, t); if (a == null) { miss++; continue; } r += a; }
    v *= 1 + r / 100 / 365; pts.push([t + D, v]); }
  return { pts, end: v, gain: v - amount, pct: (v / amount - 1) * 100, miss }; }
function dmSimHTML(p) { const unit = p.fam === 'USD' ? '$' : '', u2 = p.fam === 'USD' ? '' : ' ' + (p.fam === 'MON' ? 'MON' : p.fam), amt = p.fam === 'BTC' ? 1 : p.fam === 'ETH' ? 10 : 1000, R = dmSimulate(p, DM.simD, amt);
  const f = (v) => `${unit}${v.toLocaleString('en-US', { maximumFractionDigits: p.fam === 'BTC' ? 5 : p.fam === 'ETH' ? 4 : 2, minimumFractionDigits: 2 })}${u2}`;
  return `<div class="dm-simh"><b>${esc(XL(`If you had started ${DM.simD} days ago with ${f(amt)}`, `ถ้าเริ่มเมื่อ ${DM.simD} วันก่อนด้วย ${f(amt)}`))}</b><div class="seg sm">${[30, 90, 180].map((x) => `<button type="button" data-dmsimd="${x}" aria-pressed="${DM.simD === x}">${esc(XL(`${x}d`, `${x} วัน`))}</button>`).join('')}</div></div>
    <p class="dm-simr"><b class="num">${f(R.end)}</b> <span class="num up">+${f(R.gain).replace(unit, unit)}</span> <span class="mut">(${R.pct.toFixed(2)}%)</span></p><div class="dm-simc" data-dmsimc='${esc(JSON.stringify(R.pts.map((x) => [x[0], +x[1].toFixed(6)])))}'></div>
    <p class="mut sm">${esc(XL(`Each step at its pool's own daily rate over those days (DefiLlama history), compounded daily${p.loop ? '; the loop at today\'s borrow rate (borrow history is not free)' : ''}. In ${p.fam === 'USD' ? 'dollars' : p.fam === 'MON' ? 'MON' : p.fam}: the token's price is not in it. No fees or gas.`, `แต่ละขั้นใช้ดอกรายวันจริงของ pool นั้นในช่วงดังกล่าว (ประวัติจาก DefiLlama) ทบต้นรายวัน${p.loop ? ' · ส่วนที่วนกู้ใช้ดอกกู้ของวันนี้ (ประวัติดอกกู้ไม่ฟรี)' : ''} · นับเป็น${p.fam === 'USD' ? 'ดอลลาร์' : ' ' + (p.fam === 'MON' ? 'MON' : p.fam)} ไม่รวมราคาเหรียญที่ขึ้นลง · ไม่หักค่าธรรมเนียมและค่า gas`))}${R.miss ? esc(XL(` · ${R.miss} step-days had no history and used the nearest value`, ` · มี ${R.miss} วัน-ขั้นที่ไม่มีประวัติ ใช้ค่าที่ใกล้ที่สุดแทน`)) : ''}</p>`; }
function dmDrawSim() { const el = $('.dm-simc'); if (!el) return; const pts = JSON.parse(el.dataset.dmsimc), W = Math.round(el.getBoundingClientRect().width) || 300, H = 110, pad = 6, t0 = pts[0][0], t1 = pts[pts.length - 1][0], lo = pts[0][1], hi = Math.max(...pts.map((x) => x[1]));
  const X = (t) => pad + ((t - t0) / (t1 - t0 || 1)) * (W - 2 * pad), Y = (v) => H - pad - ((v - lo) / (hi - lo || 1)) * (H - 2 * pad), l = pts.map((x) => `${X(x[0]).toFixed(1)},${Y(x[1]).toFixed(1)}`).join(' ');
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><polyline points="${X(t0)},${H - pad} ${l} ${X(t1)},${H - pad}" fill="var(--up)" opacity=".08"/><polyline points="${l}" fill="none" stroke="var(--up)" stroke-width="1.8"/></svg>`; }
/* ---------- compare ---------- */
function dmCmpHTML() { const P = DM.cmp.map((id) => DM.d.paths.find((p) => p.id === id)).filter(Boolean); if (!P.length) return '';
  const row = (l, f) => `<tr><th>${esc(l)}</th>${P.map((p) => `<td>${f(p)}</td>`).join('')}</tr>`, sim = (p) => dmSimulate(p, 90, 1000).pct;
  return `<section class="card dm-cmp" id="dmCmp"><div class="dm-cmph"><h2>${esc(XL(`Comparing ${P.length}`, `เทียบ ${P.length} เส้นทาง`))}</h2><button type="button" class="btn sm" data-dmcmpclear>${esc(XL('Clear', 'ล้าง'))}</button></div>
    <div class="tbl-wrap"><table class="ov dm-ct2"><thead><tr><th></th>${P.map((p, i) => `<th>${esc(XL(`Path ${i + 1}`, `เส้นทาง ${i + 1}`))}</th>`).join('')}</tr></thead><tbody>
    ${row(XL('Steps', 'ขั้นตอน'), (p) => p.steps.filter((s) => s.id).map((s) => `${dmAct(s.act)} · ${esc(dmApp(s.app))}`).join('<br>'))}
    ${row(XL('Rate now', 'ดอกตอนนี้'), (p) => `<b class="num">${dmPct(p.apy)}</b>`)}${row(XL('of which incentives', 'ในนั้นเป็นแจกเหรียญ'), (p) => `<span class="num">${dmPct(p.rew)}</span>`)}
    ${row(XL('Last 90 days, simulated', 'จำลอง 90 วันที่ผ่านมา'), (p) => `<span class="num up">+${sim(p).toFixed(2)}%</span>`)}${row(XL('Risk', 'ความเสี่ยง'), (p) => `<span class="dm-risk r-${p.risk}">${esc(XL(...DMR[p.risk]))}</span>`)}
    ${row(XL('Things that can go wrong', 'สิ่งที่ผิดพลาดได้'), (p) => `${p.why.length}`)}</tbody></table></div></section>`; }
/* ---------- page ---------- */
function pDefiMap(soft) {
  if (soft && DM.d && $('#dmPg')) return; // the app's price refresh: nothing here depends on it, so the page (and a scroll in progress) stays
  const m = $('#main'), head = pageHead(XL('DeFi map', 'แผนที่ DeFi'), '<span class="dm-chain">Monad</span>');
  if (!DM.d) { m.innerHTML = `<div class="page dmp">${head}${DM.err ? `<p class="err">${esc(XL('DeFi data did not load', 'โหลดข้อมูล DeFi ไม่สำเร็จ'))}: ${esc(DM.err)}</p><button class="btn" data-dmretry>${esc(T('retry'))}</button>` : '<div class="sk" style="height:420px;margin-top:12px"></div>'}</div>`;
    if (!DM.err) dmLoad().then(() => { if (S.route === 'defimap') pDefiMap(); }); return; }
  const d = DM.d, P = dmPaths(), shown = DM.more ? P : P.slice(0, 8), cnt = (f) => d.paths.filter((p) => p.fam === f).length;
  const chip = (k, v, l, cur) => `<button type="button" class="chip np" data-dm${k}="${esc(v)}" aria-pressed="${cur === v}">${l}</button>`;
  m.innerHTML = `<div class="page dmp" id="dmPg">${head}
    <p class="sub dm-asof">${esc(XL(`What your assets can do on Monad, from ${Object.keys(d.apps).length} apps · rates from DefiLlama · updated ${lTime(Date.parse(d.updated))}`, `เหรียญของคุณทำอะไรได้บ้างบน Monad จาก ${Object.keys(d.apps).length} แอป · ดอกจาก DefiLlama · อัปเดต ${lTime(Date.parse(d.updated))}`))} ${fresh(d.updated, 12)}</p>
    ${dmMeHTML()}
    <div class="dm-fams">${Object.keys(DMF).map((f) => chip('fam', f, `${esc(XL(...DMF[f]))} <span class="mut">${cnt(f)}</span>`, DM.fam)).join('')}</div>
    <section class="card dm-mapc"><div class="dm-mh"><h2>${esc(XL('How the apps connect', 'แอปต่อกันยังไง'))}</h2><span class="sub sm">${esc(XL('tap an app or a token to see only the paths through it', 'แตะแอปหรือเหรียญ เพื่อดูเฉพาะเส้นทางที่ผ่านตรงนั้น'))}${DM.node ? ` · <button type="button" class="link" data-dmnode="">${esc(XL('show all', 'ดูทั้งหมด'))}</button>` : ''}</span></div>${dmMapHTML()}</section>
    ${dmCmpHTML()}
    <div class="dm-lh"><h2>${esc(XL(`${P.length} path${P.length === 1 ? '' : 's'}`, `${P.length} เส้นทาง`))}${DM.node ? ` <span class="mut">${esc(XL('through', 'ผ่าน'))} ${esc(DM.node.k === 'tok' ? dmTok(DM.node.v) : dmApp(DM.node.v))}</span>` : ''}</h2>
      <div class="dm-filt">${[['all', XL('All', 'ทั้งหมด')], ['low', XL('Lower risk', 'เสี่ยงต่ำ')], ['mid', XL('Medium', 'กลาง')], ['high', XL('Higher', 'สูง')]].map(([v, l]) => chip('risk', v, esc(l), DM.risk)).join('')}
      <div class="seg sm">${[['apy', XL('Highest rate', 'ดอกสูงสุด')], ['risk', XL('Least risk', 'เสี่ยงน้อยสุด')]].map(([v, l]) => `<button type="button" data-dmsort="${v}" aria-pressed="${DM.sort === v}">${esc(l)}</button>`).join('')}</div></div></div>
    <div class="dm-list">${shown.map(dmCard).join('') || `<p class="mut">${esc(XL('No path matches.', 'ไม่มีเส้นทางที่ตรงเงื่อนไข'))}</p>`}</div>
    ${P.length > shown.length ? `<button type="button" class="btn dm-morebtn" data-dmmore>${esc(XL(`Show all ${P.length}`, `ดูทั้งหมด ${P.length} เส้นทาง`))}</button>` : ''}
    ${dmBuildHTML()}
    <p class="sub sm dm-src">${esc(XL('Rates move every day; incentives most of all. A path is what the data allows, not a recommendation: check each app before depositing. Sources: ', 'ดอกเบี้ยเปลี่ยนทุกวัน โดยเฉพาะส่วนที่แจกเหรียญ · เส้นทางคือสิ่งที่ข้อมูลบอกว่าทำได้ ไม่ใช่คำแนะนำ ควรเช็คแต่ละแอปก่อนฝาก · ที่มา: '))}<a href="${esc(d.sources.yields)}" target="_blank" rel="noopener">DefiLlama yields</a>, <a href="${esc(d.sources.protocols)}" target="_blank" rel="noopener">DefiLlama Monad</a></p></div>`;
  requestAnimationFrame(() => { dmDrawEdges(); dmDrawSim(); });
  if (DM.addr && DM.bal == null && !DM.balErr) { DM.bal = 'loading'; dmReadWallet(DM.addr).then((b) => { DM.bal = b; }).catch((er) => { DM.bal = null; DM.balErr = XL('Could not read the wallet: ', 'อ่านกระเป๋าไม่สำเร็จ: ') + er.message; }).then(() => { if (S.route === 'defimap') dmMeDraw(); }); } // a remembered address is read again on each visit
}
document.addEventListener('click', (e) => { if (S.route !== 'defimap') return; let el; const re = (keep) => { const y = scrollY; pDefiMap(); if (keep) scrollTo(0, y); };
  if ((el = e.target.closest('[data-dmfam]'))) { DM.fam = el.dataset.dmfam; DM.node = null; DM.more = false; DM.sim = null; if (DM.bld) DM.bld = { fam: DM.fam, s1: null, s2: null }; dmSave(); return re(true); }
  if ((el = e.target.closest('[data-dmrisk]'))) { DM.risk = el.dataset.dmrisk; DM.more = false; dmSave(); return re(true); }
  if ((el = e.target.closest('[data-dmsort]'))) { DM.sort = el.dataset.dmsort; dmSave(); return re(true); }
  if ((el = e.target.closest('[data-dmnode]'))) { const v = el.dataset.dmnode; if (!v) DM.node = null; else { const [k, a, b] = v.split(':'); const nd = k === 'tok' ? { k, v: a } : { k, v: a, a: b }; DM.node = DM.node && JSON.stringify(DM.node) === JSON.stringify(nd) ? null : nd; } DM.more = false; re(true); const l = $('.dm-lh'); if (l && DM.node && innerWidth < 900) l.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  if ((el = e.target.closest('[data-dmsim]'))) { DM.sim = DM.sim === el.dataset.dmsim ? null : el.dataset.dmsim; return re(true); }
  if ((el = e.target.closest('[data-dmsimd]'))) { DM.simD = +el.dataset.dmsimd; dmSave(); const w = $('#dmSim'), p = DM.d.paths.find((x) => x.id === DM.sim); if (w && p) { w.innerHTML = dmSimHTML(p); dmDrawSim(); } return; }
  if ((el = e.target.closest('[data-dmcmp]'))) { const id = el.dataset.dmcmp; DM.cmp = DM.cmp.includes(id) ? DM.cmp.filter((x) => x !== id) : DM.cmp.concat(id).slice(-3); dmSave(); return re(true); }
  if (e.target.closest('[data-dmcmpclear]')) { DM.cmp = []; dmSave(); return re(true); }
  if (e.target.closest('[data-dmmore]')) { DM.more = true; return re(true); }
  if (e.target.closest('[data-dmretry]')) { DM.err = ''; return pDefiMap(); }
});
let dmRz = 0, dmPh = null; addEventListener('resize', () => { if (S.route !== 'defimap') return; cancelAnimationFrame(dmRz); dmRz = requestAnimationFrame(() => { const ph = innerWidth < 700; if (dmPh !== null && ph !== dmPh) { dmPh = ph; const y = scrollY; pDefiMap(); scrollTo(0, y); return; } dmPh = ph; dmDrawEdges(); dmDrawSim(); }); }, { passive: true });

/* ---------- v88 "Yours": paste a Monad address (watch-only, read in this browser from Monad's public RPC; prices from DefiLlama) ----------
   It lists what the address holds of the tokens on the map: idle ones (MON, dollars, ETH, BTC) and ones already earning (an LST, a
   yield-bearing dollar). Three quick questions (risk, how soon you may need it back, and for MON / ETH / BTC whether to stay in that coin)
   pick the paths that fit; each idle holding gets its three best, with what they would pay a year at today's rates. Nothing leaves the
   browser but the public lookups; the address is kept only on this device. Money already deposited inside apps is not seen. */
const DMQ = { risk: ['low', 'mid', 'high'], when: ['now', 'month', 'long'], keep: ['coin', 'usd'] };
Object.assign(DM, { addr: '', bal: null, balErr: '', balAt: 0, q: { risk: 'mid', when: 'month', keep: 'coin' }, focus: null, bld: { fam: null, s1: null, s2: null }, saved: [] });
try { const o = JSON.parse(localStorage.getItem('cw-defimap-me') || '{}'); if (o.addr) DM.addr = o.addr; if (o.q) Object.assign(DM.q, o.q); if (Array.isArray(o.saved)) DM.saved = o.saved; } catch (e) {}
const dmMeSave = () => { try { localStorage.setItem('cw-defimap-me', JSON.stringify({ addr: DM.addr, q: DM.q, saved: DM.saved })); } catch (e) {} };
const DM_RPC = 'https://rpc3.monad.xyz';
async function dmReadWallet(addr) {
  const T = DM.d.tokens, list = Object.entries(T).filter(([, t]) => t.addr || t.native), pad = addr.toLowerCase().replace(/^0x/, '').padStart(64, '0');
  const body = list.map(([s, t], i) => (t.native ? { jsonrpc: '2.0', id: i, method: 'eth_getBalance', params: [addr, 'latest'] } : { jsonrpc: '2.0', id: i, method: 'eth_call', params: [{ to: t.addr, data: '0x70a08231' + pad }, 'latest'] }));
  const chunks = []; for (let i = 0; i < body.length; i += 10) chunks.push(body.slice(i, i + 10)); // the public RPC refuses big batches (413)
  const res = (await Promise.all(chunks.map(async (ch) => { const r = await fetch(DM_RPC, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(ch) }); if (!r.ok) throw new Error('RPC ' + r.status); return r.json(); }))).flat(), raw = {}; for (const x of Array.isArray(res) ? res : [res]) { const [s] = list[x.id] || []; if (s && x.result && x.result !== '0x') { const v = BigInt(x.result); if (v > 0n) raw[s] = v; } }
  const keys = Object.keys(raw); if (!keys.length) return [];
  const ids = keys.map((s) => (T[s].native ? 'coingecko:monad' : 'monad:' + T[s].addr)), pr = await fetch('https://coins.llama.fi/prices/current/' + ids.join(',')).then((x) => x.json()).catch(() => ({ coins: {} }));
  return keys.map((s, i) => { const c = pr.coins[ids[i]] || {}, dec = T[s].native ? 18 : c.decimals ?? 18, amt = Number(raw[s]) / 10 ** dec; return { s, amt, px: c.price ?? null, usd: c.price != null ? amt * c.price : null }; }).sort((a, b) => (b.usd || 0) - (a.usd || 0));
}
// which paths fit the three answers, for a holding of family `fam`
function dmFits(p) { const q = DM.q, order = { low: 0, mid: 1, high: 2 }; if (order[p.risk] > order[q.risk]) return false;
  const acts = p.steps.map((s) => s.act); if (q.when === 'now' && acts.some((a) => ['stake', 'fixed', 'credit', 'loop'].includes(a))) return false; // unstaking waits, a PT waits for maturity, credit vaults have withdrawal windows, a loop takes unwinding
  if (q.when === 'month' && p.steps.some((s) => { const a = DM.d.actions.find((x) => x.id === s.id); return a && a.mat && a.mat - Date.now() > 31 * 864e5; })) return false;
  return true; }
function dmSuggest(h) { const T = DM.d.tokens[h.s] || {}, fam = T.fam; if (!fam) return { fam: null, P: [] };
  const target = fam !== 'USD' && DM.q.keep === 'usd' ? 'USD' : fam, P = DM.d.paths.filter((p) => p.fam === target && dmFits(p)).slice(0, 3);
  return { fam, target, P }; }
function dmMeHTML() { const T = DM.d.tokens, q = DM.q, seg = (k, opts) => `<div class="seg sm">${opts.map(([v, l]) => `<button type="button" data-dmq="${k}:${v}" aria-pressed="${q[k] === v}">${esc(l)}</button>`).join('')}</div>`;
  let body = '';
  if (DM.balErr) body = `<p class="err">${esc(DM.balErr)}</p>`;
  else if (DM.bal === 'loading') body = `<div class="sk" style="height:80px"></div>`;
  else if (Array.isArray(DM.bal)) { const H = DM.bal.filter((h) => h.usd == null || h.usd >= 1);
    if (!H.length) body = `<p class="mut">${esc(XL('No token from the map in this wallet (money already inside apps is not seen here).', 'ไม่พบเหรียญที่อยู่บนแผนที่ในกระเป๋านี้ (เงินที่ฝากอยู่ในแอปแล้ว หน้านี้มองไม่เห็น)'))}</p>`;
    else body = `<div class="dm-hold">${H.map((h) => { const t = T[h.s] || {}, idle = t.kind === 'base', S = idle ? dmSuggest(h) : null, amt = h.amt.toLocaleString('en-US', { maximumFractionDigits: h.amt >= 100 ? 0 : 4 });
      return `<div class="dm-h"><div class="dm-hh"><b>${esc(amt)} ${esc(h.s)}</b><span class="mut">${h.usd != null ? dmUsd(h.usd) : ''}</span><span class="dm-st2 ${idle ? 'idle' : 'busy'}">${esc(idle ? XL('doing nothing', 'ว่างอยู่') : XL(`already earning${t.rate != null ? ' ' + dmPct(t.rate) : ''}`, `ทำงานอยู่แล้ว${t.rate != null ? ' ' + dmPct(t.rate) : ''}`))}</span></div>
        ${idle ? (S.P.length ? `<ol class="dm-sug">${S.P.map((p) => { const yr = h.amt * p.apy / 100, unit = S.target === 'USD' && S.fam !== 'USD' ? null : dmTok(h.s);
          return `<li><button type="button" class="dm-sg" data-dmfocus="${p.id}"><span class="dm-sgr num">${dmPct(p.apy)}</span><span class="dm-sgs">${p.steps.filter((s) => s.id).map((s) => `${esc(dmAct(s.act))} · ${esc(dmApp(s.app))}`).join(' → ')}${S.target !== S.fam ? `<small>${esc(XL(`sell ${dmTok(h.s)} for dollars first`, `ขาย ${dmTok(h.s)} เป็นดอลลาร์ก่อน`))}</small>` : ''}</span><span class="dm-sgy">${unit ? `≈ ${yr.toLocaleString('en-US', { maximumFractionDigits: yr >= 10 ? 0 : 3 })} ${esc(unit)}` : h.usd != null ? `≈ ${dmUsd(h.usd * p.apy / 100)}` : ''}<small>${esc(XL('a year at today\'s rate', 'ต่อปีที่ดอกวันนี้'))}</small></span><span class="dm-risk r-${p.risk}">${esc(XL(...DMR[p.risk]))}</span></button></li>`; }).join('')}</ol>`
          : `<p class="mut sm">${esc(XL('No path fits these answers. Try a higher risk or a longer wait.', 'ไม่มีเส้นทางที่ตรงคำตอบ ลองเลือกเสี่ยงได้มากขึ้น หรือรอได้นานขึ้น'))}</p>`) : ''}</div>`; }).join('')}</div>`; }
  return `<section class="card dm-me" id="dmMe"><div class="dm-mh"><h2>${esc(XL('Yours', 'ของคุณ'))}</h2><span class="sub sm">${esc(XL('watch-only: paste an address, nothing to connect or sign', 'ดูอย่างเดียว: วางที่อยู่กระเป๋า ไม่ต้องเชื่อมหรือเซ็นอะไร'))}</span></div>
    <form class="dm-addr" data-dmaddr><input class="input" name="a" placeholder="0x… (Monad)" value="${esc(DM.addr)}" autocomplete="off" spellcheck="false" aria-label="${esc(XL('Wallet address', 'ที่อยู่กระเป๋า'))}"><button class="btn" type="submit">${esc(XL('Read', 'ดู'))}</button>${DM.addr ? `<button class="btn ghost" type="button" data-dmforget>${esc(XL('Forget', 'ลบ'))}</button>` : ''}</form>
    <div class="dm-qs"><label><span>${esc(XL('Risk you accept', 'รับความเสี่ยงได้'))}</span>${seg('risk', [['low', XL('Low', 'ต่ำ')], ['mid', XL('Medium', 'กลาง')], ['high', XL('High', 'สูง')]])}</label>
      <label><span>${esc(XL('You may need it back', 'อาจต้องใช้เงินคืน'))}</span>${seg('when', [['now', XL('Any time', 'ได้ทุกเมื่อ')], ['month', XL('Within a month', 'ภายใน 1 เดือน')], ['long', XL('Can wait', 'รอได้นาน')]])}</label>
      <label><span>${esc(XL('MON / ETH / BTC: earn in', 'MON / ETH / BTC: อยากได้ผลเป็น'))}</span>${seg('keep', [['coin', XL('the same coin', 'เหรียญเดิม')], ['usd', XL('dollars', 'ดอลลาร์')]])}</label></div>${body}</section>`; }
/* ---------- v88 build your own: pick a start, a first step, then what to do with what you get; only real combinations are offered ---------- */
function dmBuildHTML() { const b = DM.bld, fam = b.fam || DM.fam, P = DM.d.paths.filter((p) => p.fam === fam), first = new Map();
  for (const p of P) { const s = p.steps.find((x) => x.id); if (!first.has(s.id)) first.set(s.id, { s, n: 0, single: false }); const f = first.get(s.id); f.n++; if (p.steps.filter((x) => x.id).length === 1) f.single = true; }
  const s1 = b.s1 && first.get(b.s1), seconds = s1 ? P.filter((p) => p.steps.find((x) => x.id).id === b.s1 && p.steps.filter((x) => x.id).length > 1) : [];
  const res = s1 ? P.find((p) => { const ids = p.steps.filter((x) => x.id).map((x) => x.id); return b.s2 ? ids.length === 2 && ids[0] === b.s1 && ids[1] === b.s2 : ids.length === 1 && ids[0] === b.s1; }) : null;
  const opt = (k, id, label, sub, on) => `<button type="button" class="dm-o${on ? ' on' : ''}" data-dmb="${k}:${esc(id)}"><b>${label}</b><small>${sub}</small></button>`;
  return `<section class="card dm-bld" id="dmBld"><div class="dm-mh"><h2>${esc(XL('Build your own', 'ประกอบเอง'))}</h2><span class="sub sm">${esc(XL('only steps that really connect are offered', 'มีให้เลือกเฉพาะขั้นที่ต่อกันได้จริง'))}</span></div>
    <div class="dm-bs"><span class="dm-bn">1</span><div class="dm-opts">${[...first.values()].sort((a, c) => c.s.apy - a.s.apy).slice(0, 14).map((f) => opt('s1', f.s.id, `${esc(dmAct(f.s.act))} · ${esc(dmApp(f.s.app))}`, `${dmPct(f.s.apy)}${f.s.out ? ' → ' + esc(dmTok(f.s.out)) : ''}`, b.s1 === f.s.id)).join('')}</div></div>
    ${s1 ? `<div class="dm-bs"><span class="dm-bn">2</span><div class="dm-opts">${s1.single ? opt('s2', '', esc(XL('Stop here', 'จบแค่นี้')), esc(XL('one step', 'ขั้นเดียว')), !b.s2) : ''}${seconds.map((p) => { const s = p.steps.filter((x) => x.id)[1]; return opt('s2', s.id, `${esc(dmAct(s.act))} · ${esc(dmApp(s.app))}`, `${s.act === 'loop' ? '+' : ''}${dmPct(s.apy)} · ${esc(XL('total', 'รวม'))} ${dmPct(p.apy)}`, b.s2 === s.id); }).join('') || `<span class="mut sm">${esc(XL('Nothing builds on this step.', 'ไม่มีอะไรต่อจากขั้นนี้ได้'))}</span>`}</div></div>` : ''}
    ${res ? `<div class="dm-bres">${dmCard(res)}<button type="button" class="btn sm" data-dmsave="${res.id}">${esc(DM.saved.includes(dmSig(res)) ? XL('✓ Saved', '✓ บันทึกแล้ว') : XL('Save on this device', 'บันทึกไว้ในเครื่องนี้'))}</button></div>` : ''}
    ${DM.saved.length ? `<div class="dm-saved"><h3>${esc(XL('Saved', 'ที่บันทึกไว้'))}</h3>${DM.saved.map((sig) => { const p = DM.d.paths.find((x) => dmSig(x) === sig); return p ? `<div class="dm-sv"><button type="button" class="link" data-dmfocus="${p.id}">${p.steps.filter((s) => s.id).map((s) => esc(dmApp(s.app))).join(' → ')}</button><span class="num">${dmPct(p.apy)}</span><span class="dm-risk r-${p.risk}">${esc(XL(...DMR[p.risk]))}</span><button type="button" class="icon-btn" data-dmunsave="${esc(sig)}" aria-label="${esc(XL('Remove', 'ลบ'))}">✕</button></div>` : `<div class="dm-sv mut">${esc(XL('A saved path is no longer available (a pool closed or got too small).', 'เส้นทางที่บันทึกไว้ไม่มีแล้ว (pool ปิดหรือเล็กเกินไป)'))}<button type="button" class="icon-btn" data-dmunsave="${esc(sig)}" aria-label="${esc(XL('Remove', 'ลบ'))}">✕</button></div>`; }).join('')}</div>` : ''}</section>`; }
const dmSig = (p) => p.fam + ':' + p.steps.filter((s) => s.id).map((s) => s.id).join('>');
document.addEventListener('submit', (e) => { if (S.route !== 'defimap' || !e.target.matches('[data-dmaddr]')) return; e.preventDefault(); const a = String(e.target.a.value || '').trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(a)) { DM.balErr = XL('That is not an address (0x + 40 characters).', 'ไม่ใช่ที่อยู่กระเป๋า (0x ตามด้วย 40 ตัวอักษร)'); DM.bal = null; return dmMeDraw(); }
  DM.addr = a; DM.balErr = ''; DM.bal = 'loading'; dmMeSave(); dmMeDraw(); dmReadWallet(a).then((b) => { DM.bal = b; DM.balAt = Date.now(); }).catch((er) => { DM.bal = null; DM.balErr = XL('Could not read the wallet: ', 'อ่านกระเป๋าไม่สำเร็จ: ') + er.message; }).then(dmMeDraw); });
function dmMeDraw() { const el = $('#dmMe'); if (el) el.outerHTML = dmMeHTML(); }
document.addEventListener('click', (e) => { if (S.route !== 'defimap') return; let el;
  if ((el = e.target.closest('[data-dmq]'))) { const [k, v] = el.dataset.dmq.split(':'); DM.q[k] = v; dmMeSave(); return dmMeDraw(); }
  if (e.target.closest('[data-dmforget]')) { DM.addr = ''; DM.bal = null; DM.balErr = ''; dmMeSave(); return dmMeDraw(); }
  if ((el = e.target.closest('[data-dmfocus]'))) { const p = DM.d.paths.find((x) => x.id === el.dataset.dmfocus); if (!p) return; DM.fam = p.fam; DM.node = null; DM.risk = 'all'; DM.more = true; DM.focus = p.id; dmSave(); const y = scrollY; pDefiMap(); scrollTo(0, y);
    const c = document.querySelector(`.dm-card[data-dmp="${p.id}"]`); if (c) { c.classList.add('focus'); c.scrollIntoView({ behavior: 'smooth', block: 'center' }); setTimeout(() => c.classList.remove('focus'), 2600); } return; }
  if ((el = e.target.closest('[data-dmb]'))) { const [k, v] = el.dataset.dmb.split(':'); if (!DM.bld.fam || DM.bld.fam !== DM.fam) DM.bld = { fam: DM.fam, s1: null, s2: null }; if (k === 's1') { DM.bld.s1 = DM.bld.s1 === v ? null : v; DM.bld.s2 = null; } else DM.bld.s2 = v || null; const b = $('#dmBld'); if (b) { b.outerHTML = dmBuildHTML(); dmDrawSim(); } return; }
  if ((el = e.target.closest('[data-dmsave]'))) { const p = DM.d.paths.find((x) => x.id === el.dataset.dmsave); if (p && !DM.saved.includes(dmSig(p))) { DM.saved.push(dmSig(p)); dmMeSave(); } const b = $('#dmBld'); if (b) b.outerHTML = dmBuildHTML(); return; }
  if ((el = e.target.closest('[data-dmunsave]'))) { DM.saved = DM.saved.filter((s) => s !== el.dataset.dmunsave); dmMeSave(); const b = $('#dmBld'); if (b) b.outerHTML = dmBuildHTML(); return; }
});
