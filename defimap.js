/* KMS Capital – DeFi strategy map (v87 Monad; v88 Monad + Ethereum + Hyperliquid + Solana): what your dollars, MON, ETH, BTC, HYPE or
   SOL can actually do, as a map of how the apps connect and a list of paths you can compare and simulate, every chain ranked together.
   Data: data/defimap.json (scripts/build_defimap.mjs from DefiLlama, every 6 hours). A path = at most two steps plus a swap, a capped
   loop, or (dollars) half dollars and half a tokenised stock or gold in one pool; its rate splits into base (fees, interest, staking)
   and incentives (paid in reward tokens, which tend to fall), and it carries a risk level with plain reasons. Rates are shown after
   the cost of moving in and out (= scripts/defimap-lib.mjs cost): gas, swap fees and, for a path on another chain, Circle's bridge for
   dollars, on the amount and time you enter. Simulate = the pools' own daily rates over the last 30 / 90 / 180 days, in the start
   token's units. Nothing here moves money; not a recommendation. */
const DMH0 = { USD: 'Monad', MON: 'Monad', ETH: 'Ethereum', BTC: 'Ethereum', HYPE: 'Hyperliquid', SOL: 'Solana' };
const DM = { d: null, err: '', req: null, fam: 'USD', risk: 'all', sort: 'apy', node: null, cmp: [], sim: null, simD: 90, more: false, ch: 'all', via: 'all', nokyc: false, amt: 1000, days: 90, home: { ...DMH0 }, memo: new Map() };
try { const o = JSON.parse(localStorage.getItem('cw-defimap') || '{}'); Object.assign(DM, o, { d: null, req: null, err: '', node: null, sim: null, more: false, memo: new Map(), home: { ...DMH0, ...(o.home || {}) } }); } catch (e) {}
const dmSave = () => { try { localStorage.setItem('cw-defimap', JSON.stringify({ fam: DM.fam, risk: DM.risk, sort: DM.sort, cmp: DM.cmp, simD: DM.simD, ch: DM.ch, via: DM.via, nokyc: DM.nokyc, amt: DM.amt, days: DM.days, home: DM.home })); } catch (e) {} };
const dmUnpack = (p) => { const [t0, D, xs] = p, out = []; xs.forEach((a, i) => { if (a != null) out.push([t0 + i * D, a]); }); return out; }; // = defimap-lib unpackHist
function dmLoad() { if (DM.req) return DM.req; return (DM.req = getJSON('data/defimap.json?t=' + Math.floor(Date.now() / 6e5)).then((d) => {
  if (!d.chains) { d.chains = ['Monad']; d.tokens = { Monad: d.tokens }; d.paths.forEach((p) => { p.chain = 'Monad'; }); d.actions.forEach((a) => { a.chain = 'Monad'; }); d.start = { Monad: { USD: 'USDC', MON: 'MON', ETH: 'WETH', BTC: 'CBBTC' } }; d.costs = { tx: {} }; d.usd = ['USDC', 'AUSD', 'USDT0', 'USDT']; } // a cached v87 file
  else for (const k of Object.keys(d.hist)) d.hist[k] = dmUnpack(d.hist[k]);
  DM.A = new Map(d.actions.map((a) => [a.id, a])); DM.d = d; DM.err = ''; DM.memo = new Map(); DM.cmp = DM.cmp.filter((id) => d.paths.some((p) => p.id === id)); }).catch((e) => { DM.err = e.message; DM.req = null; })); }
const DMF = { USD: ['Dollars', 'ดอลลาร์'], MON: ['MON', 'MON'], ETH: ['ETH', 'ETH'], BTC: ['BTC', 'BTC'], HYPE: ['HYPE', 'HYPE'], SOL: ['SOL', 'SOL'] };
const DMACT = { stake: ['Stake', 'Stake'], lend: ['Lend', 'ปล่อยกู้'], vault: ['Vault', 'ฝาก vault'], fixed: ['Fixed rate (PT)', 'ดอกคงที่ (PT)'], lp: ['Provide liquidity', 'ใส่สภาพคล่อง'], rwa: ['Real-world assets', 'สินทรัพย์โลกจริง'], credit: ['Credit (no collateral)', 'ปล่อยกู้ไม่มีหลักประกัน'], mint: ['Mint', 'Mint'], loop: ['Loop', 'วนกู้'], swap: ['Swap', 'สลับ'], collateral: ['Collateral', 'ค้ำประกัน'] };
const DMR = { low: ['Lower risk', 'เสี่ยงต่ำ'], mid: ['Medium risk', 'เสี่ยงกลาง'], high: ['Higher risk', 'เสี่ยงสูง'] };
const DMVIA = { rwa: ['Treasuries & RWA', 'พันธบัตร & RWA'], stock: ['Stocks', 'หุ้น'], gold: ['Gold', 'ทองคำ'] };
const dmAct = (k) => XL(...(DMACT[k] || [k, k]));
const dmApp = (s) => (DM.d.apps[s] && DM.d.apps[s].name) || s;
const dmTok = (s) => { const x = String(s || ''); return /^PT-/.test(x) ? x : x.replace(/^W(MON|ETH|BTC|HYPE|SOL)$/, '$1'); };
const dmPct = (v, d = 1) => `${v > 0 ? '' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}%`;
const dmUsd = (v) => (v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `$${Math.round(v / 1e3)}K` : `$${v.toFixed(v < 10 ? 2 : 0)}`);
const dmDate = (t) => new Date(t).toLocaleDateString(loc(), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const dmLogo = (s, cls = '') => { const a = DM.d.apps[s]; return a && a.logo ? `<img class="dm-lg ${cls}" src="${esc(a.logo)}" alt="" loading="lazy" onerror="this.style.visibility='hidden'">` : `<span class="dm-lg lt ${cls}">${esc(dmApp(s).slice(0, 1))}</span>`; };
const dmHomes = (f) => DM.d.chains.filter((c) => DM.d.start[c] && DM.d.start[c][f]);
const dmHome = (f) => { const h = dmHomes(f); return h.includes(DM.home[f]) ? DM.home[f] : h[0] || DM.d.chains[0]; };
const dmLevel = (x) => (x <= 1.75 ? 'low' : x <= 2.75 ? 'mid' : 'high');
/* ---------- the cost of moving in and out (= scripts/defimap-lib.mjs cost) ---------- */
const DM_SWAP = { stable: 1e-4, major: 5e-4, mix: 3e-3 };
function dmCost(p, home, amount, days) { const C = DM.d.costs || {}, tx = (c) => (C.tx && C.tx[c]) || 0, isUsd = (s) => DM.d.usd.includes(String(s).toUpperCase());
  let fix = 0, pct = 0; for (const s of p.steps) { fix += tx(p.chain); if (s.act === 'swap') pct += s.half ? 0.5 * DM_SWAP.mix : isUsd(s.from) && isUsd(s.to) ? DM_SWAP.stable : DM_SWAP.major; }
  if (p.loop) fix += 3 * tx(p.chain);
  const away = !!home && home !== p.chain; if (away) { fix += tx(home) + tx(p.chain); if (p.fam !== 'USD') { pct += 2 * DM_SWAP.major; fix += tx(home) + tx(p.chain); } }
  const usd = 2 * (fix + pct * amount), off = amount > 0 && days > 0 ? (usd / amount) * (365 / days) * 100 : 0;
  return { usd, off, net: p.apy - off, away }; }
// a path as it stands for this holder: after costs, and a step riskier when it needs a bridge
function dmEff(p, home = dmHome(p.fam), amt = DM.amt, days = DM.days) { const k = `${p.id}|${home}|${amt}|${days}`; if (DM.memo.has(k)) return DM.memo.get(k);
  const c = dmCost(p, home, amt, days), e = { ...c, home, risk: c.away ? dmLevel(p.score + 0.5) : p.risk, why: c.away ? p.why.concat(p.fam === 'USD' ? 'bridge' : 'bridgeswap') : p.why }; DM.memo.set(k, e); return e; }
function dmWhy(p, w) { const loop = p.loop, mat = p.steps.map((s) => DM.A.get(s.id)).find((a) => a && a.mat), e = dmEff(p), acts = p.steps.map((s) => DM.A.get(s.id)).filter(Boolean), spike = acts.find((a) => a.now != null);
  const kycTok = acts.map((a) => a.out || (a.ins || [])[0]).find((t) => t === 'BUIDL');
  const T = { lstpeg: XL('A liquid-staking token can trade below its coin for a while; unstaking takes time', 'เหรียญ stake อาจซื้อขายต่ำกว่าเหรียญหลักได้ช่วงหนึ่ง · การถอน stake ต้องรอ'),
    incentives: XL('Most of the rate is paid in reward tokens: it tends to fall, and their price can drop', 'ดอกส่วนใหญ่มาจากการแจกเหรียญ มักลดลงเร็ว และราคาเหรียญรางวัลอาจตก'),
    smallpool: XL('Small pool (under $1M): the rate can swing, and leaving may move the price', 'pool เล็ก (ต่ำกว่า $1M) ดอกแกว่งง่าย ถอนก้อนใหญ่อาจกระทบราคา'), smallapp: XL(`Small app (under $5M on ${p.chain})`, `แอปเล็ก (ต่ำกว่า $5M บน ${p.chain})`),
    young: XL('App listed less than 6 months ago', 'แอปเพิ่งเปิดไม่ถึง 6 เดือน'), noaudit: XL('No audit report found', 'ไม่พบรายงาน audit'), il: XL('Impermanent loss: the pool\'s tokens can move apart in price', 'ขาดทุนจากราคาเหรียญในคู่ไม่เท่ากัน (IL)'),
    credit: XL('Uncollateralised credit: a borrower can default', 'ปล่อยกู้ไม่มีหลักประกัน: ผู้กู้ผิดนัดได้'), rwa: XL('Real-world assets: depends on the issuer and its legal setup', 'สินทรัพย์โลกจริง: ขึ้นกับผู้ออกและโครงสร้างทางกฎหมาย'),
    kyc: XL(`Verified investors only: the issuer must approve you (KYC) before you can buy or hold it${kycTok === 'BUIDL' ? '; for professional investors, minimum $5M' : ''}`, `เฉพาะนักลงทุนที่ผ่านการยืนยันตัวตน (KYC) ผู้ออกต้องอนุมัติก่อนซื้อหรือถือ${kycTok === 'BUIDL' ? ' · สำหรับนักลงทุนสถาบัน ขั้นต่ำ $5M' : ''}`),
    kycdex: XL('Buying from the issuer needs identity checks (KYC); it can also be bought on an exchange where there is enough of it', 'ซื้อจากผู้ออกโดยตรงต้องยืนยันตัวตน (KYC) · หรือซื้อบนกระดานเทรดได้ถ้ามีสภาพคล่องพอ'),
    stockmkt: XL('Your dollars are lent to people borrowing against tokenised stocks: stock markets close and gap, so liquidations can come late', 'เงินของคุณถูกปล่อยกู้ให้คนที่เอาหุ้นโทเคนมาค้ำ · ตลาดหุ้นปิดและเปิดกระโดดได้ การล้างหนี้อาจช้า'),
    halfexp: p.mix ? XL(`Half your money is in ${dmTok(p.mix.tok)} (${p.mix.kind === 'gold' ? 'gold' : 'a tokenised stock'}): it moves with that price, and the pool sells the winner as it rises`, `เงินครึ่งหนึ่งอยู่ใน ${dmTok(p.mix.tok)} (${p.mix.kind === 'gold' ? 'ทองคำ' : 'หุ้นโทเคน'}) ขึ้นลงตามราคานั้น และ pool จะขายฝั่งที่ขึ้นออกไปเรื่อยๆ`) : '',
    spike: spike ? XL(`Today's rate (${dmPct(spike.now)}) is a burst well above its 30-day average; the average (${dmPct(spike.apy)}) is used here`, `ดอกวันนี้ (${dmPct(spike.now)}) พุ่งสูงกว่าค่าเฉลี่ย 30 วันมาก · หน้านี้ใช้ค่าเฉลี่ย (${dmPct(spike.apy)}) แทน`) : '',
    bridge: XL(`Moves your dollars from ${e.home} to ${p.chain} with Circle's own bridge (CCTP): burned on one chain, minted on the other, no bridge fee${e.home === 'Ethereum' ? '; about 15–20 minutes from Ethereum' : ''}`, `ย้ายดอลลาร์จาก ${e.home} ไป ${p.chain} ด้วยบริดจ์ของ Circle เอง (CCTP): เผาฝั่งหนึ่ง สร้างใหม่อีกฝั่ง ไม่มีค่าบริดจ์${e.home === 'Ethereum' ? ' · จาก Ethereum ใช้เวลาราว 15–20 นาที' : ''}`),
    bridgeswap: XL(`Your ${p.fam} is on ${e.home}: counted as swap to USDC, Circle's bridge, swap back (a dedicated bridge can be cheaper); the price can move in between`, `${p.fam} ของคุณอยู่บน ${e.home}: คิดเป็นสลับเป็น USDC ส่งผ่านบริดจ์ของ Circle แล้วสลับกลับ (บริดจ์เฉพาะอาจถูกกว่า) · ระหว่างทางราคาอาจขยับ`),
    ptmat: mat ? XL(`Fixed rate only if held to maturity (${dmDate(mat.mat)}, ${Math.round((mat.mat - Date.now()) / 864e5)} days); selling before can lose`, `ได้ดอกคงที่ถ้าถือถึงวันครบกำหนด (${dmDate(mat.mat)} อีก ${Math.round((mat.mat - Date.now()) / 864e5)} วัน) · ขายก่อนอาจขาดทุน`) : XL('Fixed rate only if held to maturity', 'ได้ดอกคงที่ถ้าถือถึงวันครบกำหนด'),
    liq: loop ? XL(`Borrowing: loses money if the borrow rate rises above ${loop.breakEven.toFixed(1)}% (now ${loop.borrow.toFixed(1)}%); liquidated if the collateral falls ${(100 * (1 - loop.ltv / loop.maxLtv)).toFixed(0)}% against the loan`, `มีการกู้: ขาดทุนถ้าดอกกู้ขึ้นเกิน ${loop.breakEven.toFixed(1)}% (ตอนนี้ ${loop.borrow.toFixed(1)}%) · โดนล้างถ้าหลักประกันร่วงเทียบหนี้ ${(100 * (1 - loop.ltv / loop.maxLtv)).toFixed(0)}%`) : '',
    highrate: XL('Unusually high rate: check where it comes from before depositing', 'ดอกสูงผิดปกติ ควรเช็คที่มาก่อนฝาก') };
  return T[w] ?? w; }
/* ---------- filtering ---------- */
function dmBase(fam = DM.fam) { return DM.d.paths.filter((p) => p.fam === fam && (DM.ch === 'all' || p.chain === DM.ch) && (DM.via === 'all' || (DM.via === 'stock' ? p.via === 'stock' || p.via === 'gold' : p.via === DM.via)) && !(DM.nokyc && p.kyc === 'kyc')); }
function dmPaths() { const nd = DM.node; let P = dmBase().filter((p) => DM.risk === 'all' || dmEff(p).risk === DM.risk);
  if (nd) P = P.filter((p) => p.chain === nd.c && p.steps.some((s) => (nd.k === 'app' ? s.app === nd.v && (s.act === nd.a || !nd.a) : nd.k === 'tok' ? s.out === nd.v : false)));
  const rk = { low: 0, mid: 1, high: 2 }; return P.slice().sort((a, b) => (DM.sort === 'risk' ? rk[dmEff(a).risk] - rk[dmEff(b).risk] || dmEff(b).net - dmEff(a).net : dmEff(b).net - dmEff(a).net)); }
/* ---------- the map: start -> first step (apps) -> token you get -> second step (apps); curves sized by the pool's money ---------- */
function dmMapHTML() { const d = DM.d, P = dmBase(), col = [new Map(), new Map(), new Map()], key = (s, c) => `${s.app}|${s.act}|${c}`, edges = new Map(), allCh = DM.ch === 'all';
  const addN = (c, k, o) => { const x = col[c].get(k); if (!x) col[c].set(k, { ...o, n: 1, tvl: o.tvl || 0, best: o.apy || 0 }); else { x.n++; x.tvl = Math.max(x.tvl, o.tvl || 0); x.best = Math.max(x.best, o.apy || 0); } };
  for (const p of P) { const st = p.steps.filter((s) => s.id), a0 = st[0]; if (!a0) continue; const A0 = DM.A.get(a0.id) || {}, k0 = key(a0, p.chain);
    addN(0, k0, { app: a0.app, act: a0.act, apy: a0.apy, tvl: A0.tvl, ch: p.chain }); edges.set('start>' + k0, Math.max(edges.get('start>' + k0) || 0, A0.tvl || 0));
    if (st[1] && a0.out) { const tk = `${p.chain}:${a0.out}`, A1 = DM.A.get(st[1].id) || {}, k1 = key(st[1], p.chain); addN(1, tk, { tok: a0.out, ch: p.chain }); edges.set(k0 + '>' + tk, Math.max(edges.get(k0 + '>' + tk) || 0, A0.tvl || 0)); addN(2, k1, { app: st[1].app, act: st[1].act, apy: st[1].apy, tvl: A1.tvl, ch: p.chain }); edges.set(tk + '>' + k1, Math.max(edges.get(tk + '>' + k1) || 0, A1.tvl || 0)); } }
  // order to keep lines short: apps that make a reusable token first, the tokens in that order, their next steps in that order
  const byTvl = (m) => [...m.entries()].sort((a, b) => b[1].tvl - a[1].tvl), makers = new Map(); for (const [k] of edges) { const [a, b] = k.split('>'); if (a !== 'start' && col[1].has(b)) makers.set(b, makers.get(b) || a); }
  const c1 = byTvl(col[1]).sort((a, b) => [...col[0].keys()].indexOf(makers.get(a[0])) - [...col[0].keys()].indexOf(makers.get(b[0])));
  const c0 = byTvl(col[0]), mk = new Set(makers.values()), c0s = c0.filter((e) => mk.has(e[0])).sort((a, b) => c1.findIndex((t) => makers.get(t[0]) === a[0]) - c1.findIndex((t) => makers.get(t[0]) === b[0])).concat(c0.filter((e) => !mk.has(e[0])));
  const tokIdx = (k) => { let best = 1e9; for (const [e] of edges) { const [a, b] = e.split('>'); if (b === k) { const i = c1.findIndex((t) => t[0] === a); if (i >= 0) best = Math.min(best, i); } } return best; };
  const c2 = byTvl(col[2]).sort((a, b) => tokIdx(a[0]) - tokIdx(b[0]));
  const lim = 9, cols = [c0s, c1, c2], sel = DM.node, chT = (c) => (allCh ? ` · ${esc(c)}` : '');
  const node = (c, [k, x]) => { const on = sel && sel.c === x.ch && ((sel.k === 'app' && x.app === sel.v && x.act === sel.a) || (sel.k === 'tok' && x.tok === sel.v));
    if (x.tok) return `<button type="button" class="dm-n tok${on ? ' on' : ''}" data-dmnode="tok:${esc(x.ch)}:${esc(x.tok)}" data-k="${esc(k)}"><b>${esc(dmTok(x.tok))}</b><small>${esc(XL('token you get', 'เหรียญที่ได้'))}${chT(x.ch)}</small></button>`;
    return `<button type="button" class="dm-n${on ? ' on' : ''}" data-dmnode="app:${esc(x.ch)}:${esc(x.app)}:${esc(x.act)}" data-k="${esc(k)}">${dmLogo(x.app)}<span><b>${esc(dmApp(x.app))}</b><small>${esc(dmAct(x.act))} · ${esc(x.act === 'loop' ? XL(`adds up to +${dmPct(x.best)}`, `เพิ่มสูงสุด +${dmPct(x.best)}`) : XL(`up to ${dmPct(x.best)}`, `สูงสุด ${dmPct(x.best)}`))}${chT(x.ch)}</small></span></button>`; };
  const more = (c) => (cols[c].length > lim ? `<span class="dm-more">${esc(XL(`+${cols[c].length - lim} more in the list below`, `อีก ${cols[c].length - lim} ในรายการด้านล่าง`))}</span>` : '');
  const colH = (t) => `<div class="dm-ch">${esc(t)}</div>`, starts = [...new Set(d.chains.filter((c) => (DM.ch === 'all' || c === DM.ch) && d.start[c][DM.fam]).map((c) => dmTok(d.start[c][DM.fam])))].join(' · ');
  const startN = `<div class="dm-n start" data-k="start"><b>${esc(XL(...DMF[DM.fam]))}</b><small>${esc(starts)}</small></div>`;
  if (!P.length) return `<p class="mut">${esc(XL('Nothing here with these filters.', 'ไม่มีเส้นทางตามตัวกรองนี้'))}</p>`;
  if (innerWidth < 700) { // phones: the same map top to bottom: each first step, and under an app that makes a token, that token and where it goes next
    const next = (tok) => cols[2].filter(([k]) => edges.has(tok + '>' + k));
    return `<div class="dm-vmap">${startN}
      <ul class="dm-vl">${cols[0].slice(0, lim).map((e) => { const toks = cols[1].filter(([t]) => makers.get(t) === e[0]);
        return `<li>${node(0, e)}${toks.map((t) => `<div class="dm-vt"><span class="dm-va">↳</span>${node(1, t)}${next(t[0]).length ? `<div class="dm-vn">${next(t[0]).map((x) => node(2, x)).join('')}</div>` : ''}</div>`).join('')}</li>`; }).join('')}</ul>${more(0)}</div>`; }
  return `<div class="dm-mapw"><div class="dm-map" id="dmMap">
    <div class="dm-col">${colH(XL('You hold', 'คุณถือ'))}${startN}</div>
    <div class="dm-col">${colH(XL('Step 1', 'ขั้นแรก'))}${cols[0].slice(0, lim).map((e) => node(0, e)).join('')}${more(0)}</div>
    <div class="dm-col">${colH(XL('You get', 'ได้กลับมา'))}${cols[1].length ? cols[1].slice(0, lim).map((e) => node(1, e)).join('') : `<p class="mut sm">${esc(XL('Nothing to reuse here', 'ไม่มีเหรียญให้ต่อยอด'))}</p>`}</div>
    <div class="dm-col">${colH(XL('Step 2', 'ต่อยอด'))}${cols[2].length ? cols[2].slice(0, lim).map((e) => node(2, e)).join('') : ''}</div>
    <svg class="dm-edges" aria-hidden="true" data-edges='${esc(JSON.stringify([...edges.entries()]))}'></svg></div></div>`; }
function dmDrawEdges() { const m = $('#dmMap'); if (!m) return; const svg = m.querySelector('.dm-edges'), E = JSON.parse(svg.dataset.edges || '[]'), r0 = m.getBoundingClientRect(), pos = (k, side) => { const el = m.querySelector(`[data-k="${CSS.escape(k)}"]`); if (!el) return null; const r = el.getBoundingClientRect(); return [side === 'r' ? r.right - r0.left : r.left - r0.left, r.top - r0.top + r.height / 2]; };
  const mx = Math.max(1, ...E.map((e) => e[1])), sel = DM.node, path = []; svg.setAttribute('width', m.scrollWidth); svg.setAttribute('height', m.scrollHeight);
  const selK = sel ? (sel.k === 'tok' ? `${sel.c}:${sel.v}` : `${sel.v}|${sel.a}|${sel.c}`) : null;
  for (const [k, tvl] of E) { const [a, b] = k.split('>'), p = pos(a, 'r'), q = pos(b, 'l'); if (!p || !q) continue; const w = 1.2 + 5 * Math.sqrt(tvl / mx), dx = (q[0] - p[0]) / 2, hot = selK && (a === selK || b === selK);
    path.push(`<path d="M${p[0]},${p[1]} C${p[0] + dx},${p[1]} ${q[0] - dx},${q[1]} ${q[0]},${q[1]}" stroke-width="${w.toFixed(1)}" class="${hot ? 'hot' : ''}"/>`); }
  svg.innerHTML = path.join(''); }
/* ---------- path cards ---------- */
function dmMoveHTML(p, e) { const st = DM.d.start, from = st[e.home] && st[e.home][p.fam], to = st[p.chain] && st[p.chain][p.fam], tx = DM.d.costs.tx || {}, g = (tx[e.home] || 0) + (tx[p.chain] || 0);
  const what = p.fam === 'USD' ? XL(`Move USDC from ${e.home} to ${p.chain} with Circle's bridge (CCTP)`, `ย้าย USDC จาก ${e.home} ไป ${p.chain} ผ่านบริดจ์ของ Circle (CCTP)`)
    : XL(`Swap ${dmTok(from || p.fam)} to USDC on ${e.home}, move it to ${p.chain} with Circle's bridge, swap to ${dmTok(to || p.fam)}`, `สลับ ${dmTok(from || p.fam)} เป็น USDC บน ${e.home} ส่งไป ${p.chain} ผ่านบริดจ์ของ Circle แล้วสลับเป็น ${dmTok(to || p.fam)}`);
  return `<li class="dm-s move"><span class="dm-i">↗</span><span class="dm-st">${esc(what)}<small>${esc(XL(`no bridge fee · gas ${g < 0.01 ? '< $0.01' : '≈ ' + dmUsd(g)} each way${p.fam !== 'USD' ? ' + swap fees' : ''}`, `ไม่มีค่าบริดจ์ · ค่า gas ${g < 0.01 ? '< $0.01' : '≈ ' + dmUsd(g)} ต่อเที่ยว${p.fam !== 'USD' ? ' + ค่าสลับ' : ''}`))}</small></span></li>`; }
function dmStepHTML(s, i, p) { if (s.act === 'swap') return `<li class="dm-s swap"><span class="dm-i">⇄</span><span>${esc(s.half ? XL(`Swap half your ${dmTok(s.from)} to ${dmTok(s.to)}`, `สลับ ${dmTok(s.from)} ครึ่งหนึ่งเป็น ${dmTok(s.to)}`) : XL(`Swap ${dmTok(s.from)} to ${dmTok(s.to)}`, `สลับ ${dmTok(s.from)} เป็น ${dmTok(s.to)}`))}</span></li>`;
  const ins = s.in.map(dmTok).join(' + '), a = DM.A.get(s.id) || {};
  const what = s.act === 'loop' ? XL(`Use ${dmTok(s.in[0])} as collateral at ${dmApp(s.app)}, borrow ${dmTok(s.debt)} (${(p.loop.ltv * 100).toFixed(0)}% of its value, half the ${(p.loop.maxLtv * 100).toFixed(0)}% allowed) at ${s.borrow.toFixed(1)}%, buy more: ×${p.loop.lev}`, `ใช้ ${dmTok(s.in[0])} ค้ำที่ ${dmApp(s.app)} ยืม ${dmTok(s.debt)} (${(p.loop.ltv * 100).toFixed(0)}% ของมูลค่า ครึ่งหนึ่งของที่ยืมได้ ${(p.loop.maxLtv * 100).toFixed(0)}%) ดอก ${s.borrow.toFixed(1)}% แล้วซื้อเพิ่ม: ×${p.loop.lev}`)
    : `${esc(s.act === 'rwa' && s.out ? XL('Buy', 'ซื้อ') : dmAct(s.act))} ${esc(s.act === 'rwa' && s.out ? dmTok(s.out) : ins)} ${esc(XL('at', 'ที่'))} ${esc(dmApp(s.app))}${s.out && s.act !== 'rwa' ? esc(XL(` → get ${dmTok(s.out)}`, ` → ได้ ${dmTok(s.out)}`)) : ''}${a.meta && !/^For /.test(a.meta) ? ` <span class="mut">(${esc(a.meta)})</span>` : ''}`;
  const rate = s.held === false ? XL('swapped into the next step', 'นำไปแลกในขั้นถัดไป') : s.act === 'loop' ? XL(`+${s.apy.toFixed(1)}% from the loop`, `+${s.apy.toFixed(1)}% จากการวน`) : `${dmPct(s.apy)}${a.rew > 0 ? ` <span class="mut">(${esc(XL(`${a.rew.toFixed(1)}% incentives`, `แจก ${a.rew.toFixed(1)}%`))})</span>` : ''}${a.now != null ? ` <span class="mut">(${esc(XL(`30-day average; today ${dmPct(a.now)}`, `เฉลี่ย 30 วัน · วันนี้ ${dmPct(a.now)}`))})</span>` : ''}`;
  return `<li class="dm-s"><span class="dm-i">${i}</span>${dmLogo(s.app, 'sm')}<span class="dm-st">${s.act === 'loop' ? esc(what) : what}<small>${rate} · ${esc(XL('pool', 'pool'))} ${dmUsd(a.tvl || 0)}</small></span></li>`; }
const dmTags = (p) => `<div class="dm-tags"><span class="dm-tag ch">${esc(p.chain)}</span>${p.via ? `<span class="dm-tag v-${p.via}">${esc(XL(...DMVIA[p.via]))}</span>` : ''}${p.kyc ? `<span class="dm-tag kyc">${esc(p.kyc === 'kyc' ? XL('KYC · verified investors', 'KYC · ต้องยืนยันตัวตน') : XL('KYC to buy direct', 'KYC ถ้าซื้อตรง'))}</span>` : ''}</div>`;
function dmCard(p) { const n = p.steps.filter((s) => s.id), share = p.apy > 0 ? Math.max(0, Math.min(1, p.base / p.apy)) : 0, on = DM.cmp.includes(p.id), e = dmEff(p);
  let k = 0; return `<article class="dm-card r-${e.risk}" data-dmp="${p.id}"><div class="dm-ct"><div class="dm-rate"><b class="num">${dmPct(e.net)}</b><small>${esc(XL('a year, after costs', 'ต่อปี หลังหักค่าใช้จ่าย'))}</small></div>
    <div class="dm-split" title="${esc(XL(`${dmPct(p.base)} base · ${dmPct(p.rew)} incentives`, `ดอกจริง ${dmPct(p.base)} · แจกเหรียญ ${dmPct(p.rew)}`))}"><i style="width:${(share * 100).toFixed(0)}%"></i></div><span class="dm-sl">${esc(XL(`rate ${dmPct(p.apy)} (base ${dmPct(p.base)} · incentives ${dmPct(p.rew)})`, `ดอก ${dmPct(p.apy)} (ดอกจริง ${dmPct(p.base)} · แจก ${dmPct(p.rew)})`))} · <span class="dm-cost">${esc(XL(`costs −${e.off.toFixed(2)}%`, `ค่าใช้จ่าย −${e.off.toFixed(2)}%`))}</span></span>
    <span class="dm-risk r-${e.risk}">${esc(XL(...DMR[e.risk]))}</span></div>${dmTags(p)}
    <ol class="dm-steps">${e.away ? dmMoveHTML(p, e) : ''}${p.steps.map((s) => dmStepHTML(s, s.act === 'swap' ? '' : ++k, p)).join('')}</ol>
    ${e.why.length ? `<ul class="dm-why">${e.why.map((w) => dmWhy(p, w)).filter(Boolean).map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
    <div class="dm-ca"><span class="mut sm">${esc(XL(`${n.length} app${n.length > 1 ? 's' : ''}`, `${n.length} แอป`))}: ${[...new Set(n.map((s) => s.app))].map((a) => { const A = DM.d.apps[a] || {}; return A.url ? `<a href="${esc(A.url)}" target="_blank" rel="noopener">${esc(dmApp(a))}</a>` : esc(dmApp(a)); }).join(', ')}</span>
      <span class="dm-btns"><button type="button" class="btn sm" data-dmsim="${p.id}">${esc(XL('Simulate', 'จำลองผล'))}</button><button type="button" class="btn sm${on ? ' on' : ''}" data-dmcmp="${p.id}" aria-pressed="${on}">${esc(on ? XL('✓ Comparing', '✓ กำลังเทียบ') : XL('Compare', 'เทียบ'))}</button></span></div>
    ${DM.sim === p.id ? `<div class="dm-simw" id="dmSim">${dmSimHTML(p)}</div>` : ''}</article>`; }
/* ---------- simulate (= scripts/defimap-lib.mjs simulate) ---------- */
function dmSimulate(p, days, amount = 1000, to = Date.now()) { const D = 864e5, H = DM.d.hist, t0 = Math.floor(to / D) * D - days * D, at = (id, t) => { const h = H[id]; if (!h || !h.length) return null; let v = null; for (const [d, a] of h) { if (d > t) break; v = a; } return v == null ? h[0][1] : v; };
  let v = amount; const pts = [[t0, v]]; let miss = 0;
  for (let t = t0; t < t0 + days * D; t += D) { let r = 0; for (const s of p.steps) { if (!s.id) continue; if (s.act === 'loop') { const R = at((p.steps.find((x) => x.out === s.in[0]) || {}).id, t); if (R == null) { miss++; continue; } r += (R - s.borrow) * (p.loop.lev - 1); continue; } if (s.held === false) continue; const a = at(s.id, t); if (a == null) { miss++; continue; } r += a; }
    v *= 1 + r / 100 / 365; pts.push([t + D, v]); }
  return { pts, end: v, gain: v - amount, pct: (v / amount - 1) * 100, miss }; }
const DM_SIMAMT = { USD: 1000, MON: 1000, ETH: 10, BTC: 1, HYPE: 100, SOL: 100 };
function dmSimHTML(p) { const usd = p.fam === 'USD', unit = usd ? '$' : '', u2 = usd ? '' : ' ' + p.fam, amt = DM_SIMAMT[p.fam] || 1000, R = dmSimulate(p, DM.simD, amt), dp = p.fam === 'BTC' ? 5 : p.fam === 'ETH' ? 4 : 2, e = dmEff(p, dmHome(p.fam), DM.amt, DM.simD);
  const f = (v) => `${unit}${v.toLocaleString('en-US', { maximumFractionDigits: dp, minimumFractionDigits: 2 })}${u2}`;
  return `<div class="dm-simh"><b>${esc(XL(`If you had started ${DM.simD} days ago with ${f(amt)}`, `ถ้าเริ่มเมื่อ ${DM.simD} วันก่อนด้วย ${f(amt)}`))}</b><div class="seg sm">${[30, 90, 180].map((x) => `<button type="button" data-dmsimd="${x}" aria-pressed="${DM.simD === x}">${esc(XL(`${x}d`, `${x} วัน`))}</button>`).join('')}</div></div>
    <p class="dm-simr"><b class="num">${f(R.end)}</b> <span class="num up">+${f(R.gain)}</span> <span class="mut">(${R.pct.toFixed(2)}%)</span></p><div class="dm-simc" data-dmsimc='${esc(JSON.stringify(R.pts.map((x) => [x[0], +x[1].toFixed(6)])))}'></div>
    <p class="mut sm">${esc(XL(`Each step at its pool's own daily rate over those days (DefiLlama history), compounded daily${p.loop ? '; the loop at today\'s borrow rate (borrow history is not free)' : ''}. In ${usd ? 'dollars' : p.fam}: the token's price is not in it. Before costs: moving in and out would take about ${dmUsd(e.usd)} on ${dmUsd(DM.amt)}.`, `แต่ละขั้นใช้ดอกรายวันจริงของ pool นั้นในช่วงดังกล่าว (ประวัติจาก DefiLlama) ทบต้นรายวัน${p.loop ? ' · ส่วนที่วนกู้ใช้ดอกกู้ของวันนี้ (ประวัติดอกกู้ไม่ฟรี)' : ''} · นับเป็น${usd ? 'ดอลลาร์' : ' ' + p.fam} ไม่รวมราคาเหรียญที่ขึ้นลง · ยังไม่หักค่าเข้าออก ซึ่งราว ${dmUsd(e.usd)} สำหรับ ${dmUsd(DM.amt)}`))}${R.miss ? esc(XL(` · ${R.miss} step-days had no history and used the nearest value`, ` · มี ${R.miss} วัน-ขั้นที่ไม่มีประวัติ ใช้ค่าที่ใกล้ที่สุดแทน`)) : ''}</p>`; }
function dmDrawSim() { const el = $('.dm-simc'); if (!el) return; const pts = JSON.parse(el.dataset.dmsimc), W = Math.round(el.getBoundingClientRect().width) || 300, H = 110, pad = 6, t0 = pts[0][0], t1 = pts[pts.length - 1][0], lo = pts[0][1], hi = Math.max(...pts.map((x) => x[1]));
  const X = (t) => pad + ((t - t0) / (t1 - t0 || 1)) * (W - 2 * pad), Y = (v) => H - pad - ((v - lo) / (hi - lo || 1)) * (H - 2 * pad), l = pts.map((x) => `${X(x[0]).toFixed(1)},${Y(x[1]).toFixed(1)}`).join(' ');
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><polyline points="${X(t0)},${H - pad} ${l} ${X(t1)},${H - pad}" fill="var(--up)" opacity=".08"/><polyline points="${l}" fill="none" stroke="var(--up)" stroke-width="1.8"/></svg>`; }
/* ---------- compare ---------- */
function dmCmpHTML() { const P = DM.cmp.map((id) => DM.d.paths.find((p) => p.id === id)).filter(Boolean); if (!P.length) return '';
  const row = (l, f) => `<tr><th>${esc(l)}</th>${P.map((p) => `<td>${f(p)}</td>`).join('')}</tr>`, sim = (p) => dmSimulate(p, 90, 1000).pct;
  return `<section class="card dm-cmp" id="dmCmp"><div class="dm-cmph"><h2>${esc(XL(`Comparing ${P.length}`, `เทียบ ${P.length} เส้นทาง`))}</h2><button type="button" class="btn sm" data-dmcmpclear>${esc(XL('Clear', 'ล้าง'))}</button></div>
    <div class="tbl-wrap"><table class="ov dm-ct2"><thead><tr><th></th>${P.map((p, i) => `<th>${esc(XL(`Path ${i + 1}`, `เส้นทาง ${i + 1}`))}</th>`).join('')}</tr></thead><tbody>
    ${row(XL('Steps', 'ขั้นตอน'), (p) => `<span class="mut">${esc(p.chain)}</span><br>` + p.steps.filter((s) => s.id).map((s) => `${dmAct(s.act)} · ${esc(dmApp(s.app))}`).join('<br>'))}
    ${row(XL('After costs', 'หลังหักค่าใช้จ่าย'), (p) => `<b class="num">${dmPct(dmEff(p).net)}</b>`)}${row(XL('Rate now', 'ดอกตอนนี้'), (p) => `<span class="num">${dmPct(p.apy)}</span>`)}${row(XL('of which incentives', 'ในนั้นเป็นแจกเหรียญ'), (p) => `<span class="num">${dmPct(p.rew)}</span>`)}
    ${row(XL('Last 90 days, simulated', 'จำลอง 90 วันที่ผ่านมา'), (p) => `<span class="num up">+${sim(p).toFixed(2)}%</span>`)}${row(XL('Risk', 'ความเสี่ยง'), (p) => `<span class="dm-risk r-${dmEff(p).risk}">${esc(XL(...DMR[dmEff(p).risk]))}</span>`)}
    ${row(XL('Things that can go wrong', 'สิ่งที่ผิดพลาดได้'), (p) => `${dmEff(p).why.length}`)}</tbody></table></div></section>`; }
/* ---------- settings: where your coins are, how much, how long; which chains; what it goes through ---------- */
function dmSetHTML() { const d = DM.d, hs = dmHomes(DM.fam), home = dmHome(DM.fam), chip = (k, v, l, cur) => `<button type="button" class="chip np" data-dm${k}="${esc(v)}" aria-pressed="${cur === v}">${l}</button>`;
  const inFam = d.paths.filter((p) => p.fam === DM.fam), chs = d.chains.filter((c) => inFam.some((p) => p.chain === c));
  return `<div class="dm-set card"><div class="dm-setr">
      <label class="dm-sf"><span>${esc(XL(`Your ${DM.fam === 'USD' ? 'dollars are' : DM.fam + ' is'} on`, `${DM.fam === 'USD' ? 'ดอลลาร์' : DM.fam} ของคุณอยู่บน`))}</span>${hs.length > 1 ? `<div class="seg sm">${hs.map((c) => `<button type="button" data-dmhome="${esc(c)}" aria-pressed="${home === c}">${esc(c)}</button>`).join('')}</div>` : `<b>${esc(home)}</b>`}</label>
      <label class="dm-sf"><span>${esc(XL('Amount', 'จำนวนเงิน'))}</span><span class="dm-in">$<input class="input" type="number" inputmode="decimal" min="10" step="any" data-dmamt value="${DM.amt}" aria-label="${esc(XL('Amount in dollars', 'จำนวนเงินเป็นดอลลาร์'))}"></span></label>
      <label class="dm-sf"><span>${esc(XL('For', 'ถือไว้'))}</span><span class="dm-in"><input class="input" type="number" inputmode="numeric" min="1" max="3650" step="1" data-dmdays value="${DM.days}" aria-label="${esc(XL('Days', 'จำนวนวัน'))}">${esc(XL('days', 'วัน'))}</span></label></div>
    <p class="mut sm dm-setn">${esc(XL(`Rates below are after gas, swap fees and moving between chains (in and out again) for this amount and time. Every chain is ranked together.`, `ดอกด้านล่างหักค่า gas ค่าสลับเหรียญ และค่าย้ายข้ามเชน (ทั้งขาเข้าและขาออก) ตามจำนวนเงินและระยะเวลานี้แล้ว · จัดอันดับทุกเชนรวมกัน`))}</p>
    <div class="dm-filt">${chip('ch', 'all', esc(XL('All chains', 'ทุกเชน')) + ` <span class="mut">${inFam.length}</span>`, DM.ch)}${chs.map((c) => chip('ch', c, `${esc(c)} <span class="mut">${inFam.filter((p) => p.chain === c).length}</span>`, DM.ch)).join('')}</div>
    ${DM.fam === 'USD' ? `<div class="dm-filt">${chip('via', 'all', esc(XL('Everything', 'ทั้งหมด')), DM.via)}${chip('via', 'rwa', esc(XL(...DMVIA.rwa)) + ` <span class="mut">${inFam.filter((p) => p.via === 'rwa').length}</span>`, DM.via)}${chip('via', 'stock', esc(XL('Stocks & gold', 'หุ้น & ทอง')) + ` <span class="mut">${inFam.filter((p) => p.via === 'stock' || p.via === 'gold').length}</span>`, DM.via)}
      <button type="button" class="chip np" data-dmnokyc aria-pressed="${DM.nokyc}">${esc(XL('Hide verified-investor only (KYC)', 'ซ่อนที่ต้องเป็นนักลงทุนผ่าน KYC'))}</button></div>` : ''}</div>`; }
/* ---------- page ---------- */
function pDefiMap(soft) {
  if (soft && DM.d && $('#dmPg')) return; // the app's price refresh: nothing here depends on it, so the page (and a scroll in progress) stays
  const m = $('#main'), head = pageHead(XL('DeFi map', 'แผนที่ DeFi'), DM.d ? `<span class="dm-chain">${esc(XL(`${DM.d.chains.length} chains`, `${DM.d.chains.length} เชน`))}</span>` : '');
  if (!DM.d) { m.innerHTML = `<div class="page dmp">${head}${DM.err ? `<p class="err">${esc(XL('DeFi data did not load', 'โหลดข้อมูล DeFi ไม่สำเร็จ'))}: ${esc(DM.err)}</p><button class="btn" data-dmretry>${esc(T('retry'))}</button>` : '<div class="sk" style="height:420px;margin-top:12px"></div>'}</div>`;
    if (!DM.err) dmLoad().then(() => { if (S.route === 'defimap') pDefiMap(); }); return; }
  const d = DM.d; if (!DMF[DM.fam]) DM.fam = 'USD'; if (DM.ch !== 'all' && !d.paths.some((p) => p.fam === DM.fam && p.chain === DM.ch)) DM.ch = 'all'; if (DM.fam !== 'USD') DM.via = 'all';
  const P = dmPaths(), shown = DM.more ? P : P.slice(0, 8), cnt = (f) => d.paths.filter((p) => p.fam === f).length, names = d.chains.join(', ').replace(/, ([^,]*)$/, XL(' and $1', ' และ $1'));
  const chip = (k, v, l, cur) => `<button type="button" class="chip np" data-dm${k}="${esc(v)}" aria-pressed="${cur === v}">${l}</button>`;
  m.innerHTML = `<div class="page dmp" id="dmPg">${head}
    <p class="sub dm-asof">${esc(XL(`What your assets can do on ${names}, from ${Object.keys(d.apps).length} apps · rates from DefiLlama · updated ${lTime(Date.parse(d.updated))}`, `เหรียญของคุณทำอะไรได้บ้างบน ${names} จาก ${Object.keys(d.apps).length} แอป · ดอกจาก DefiLlama · อัปเดต ${lTime(Date.parse(d.updated))}`))} ${fresh(d.updated, 12)}</p>
    ${dmMeHTML()}
    <div class="dm-fams">${Object.keys(DMF).filter((f) => cnt(f)).map((f) => chip('fam', f, `${esc(XL(...DMF[f]))} <span class="mut">${cnt(f)}</span>`, DM.fam)).join('')}</div>
    ${dmSetHTML()}
    <section class="card dm-mapc"><div class="dm-mh"><h2>${esc(XL('How the apps connect', 'แอปต่อกันยังไง'))}</h2><span class="sub sm">${esc(XL('tap an app or a token to see only the paths through it', 'แตะแอปหรือเหรียญ เพื่อดูเฉพาะเส้นทางที่ผ่านตรงนั้น'))}${DM.node ? ` · <button type="button" class="link" data-dmnode="">${esc(XL('show all', 'ดูทั้งหมด'))}</button>` : ''}</span></div>${dmMapHTML()}</section>
    ${dmCmpHTML()}
    <div class="dm-lh"><h2>${esc(XL(`${P.length} path${P.length === 1 ? '' : 's'}`, `${P.length} เส้นทาง`))}${DM.node ? ` <span class="mut">${esc(XL('through', 'ผ่าน'))} ${esc(DM.node.k === 'tok' ? dmTok(DM.node.v) : dmApp(DM.node.v))}</span>` : ''}</h2>
      <div class="dm-filt">${[['all', XL('All', 'ทั้งหมด')], ['low', XL('Lower risk', 'เสี่ยงต่ำ')], ['mid', XL('Medium', 'กลาง')], ['high', XL('Higher', 'สูง')]].map(([v, l]) => chip('risk', v, esc(l), DM.risk)).join('')}
      <div class="seg sm">${[['apy', XL('Highest rate', 'ดอกสูงสุด')], ['risk', XL('Least risk', 'เสี่ยงน้อยสุด')]].map(([v, l]) => `<button type="button" data-dmsort="${v}" aria-pressed="${DM.sort === v}">${esc(l)}</button>`).join('')}</div></div></div>
    <div class="dm-list">${shown.map(dmCard).join('') || `<p class="mut">${esc(XL('No path matches.', 'ไม่มีเส้นทางที่ตรงเงื่อนไข'))}</p>`}</div>
    ${P.length > shown.length ? `<button type="button" class="btn dm-morebtn" data-dmmore>${esc(XL(`Show all ${P.length}`, `ดูทั้งหมด ${P.length} เส้นทาง`))}</button>` : ''}
    ${dmBuildHTML()}
    <p class="sub sm dm-src">${esc(XL('Rates move every day; incentives most of all. A path is what the data allows, not a recommendation: check each app before depositing. Gas is each chain\'s price at the update. Sources: ', 'ดอกเบี้ยเปลี่ยนทุกวัน โดยเฉพาะส่วนที่แจกเหรียญ · เส้นทางคือสิ่งที่ข้อมูลบอกว่าทำได้ ไม่ใช่คำแนะนำ ควรเช็คแต่ละแอปก่อนฝาก · ค่า gas ใช้ราคาของแต่ละเชนตอนอัปเดต · ที่มา: '))}<a href="${esc(d.sources.yields)}" target="_blank" rel="noopener">DefiLlama yields</a>${d.sources.cctp ? `, <a href="${esc(d.sources.cctp)}" target="_blank" rel="noopener">Circle CCTP</a>` : ''}</p></div>`;
  requestAnimationFrame(() => { dmDrawEdges(); dmDrawSim(); });
  if ((DM.addr || DM.sol) && DM.bal == null && !DM.balErr) { DM.bal = 'loading'; dmReadWallet(DM.addr, DM.sol).then((b) => { DM.bal = b; }).catch((er) => { DM.bal = null; DM.balErr = XL('Could not read the wallet: ', 'อ่านกระเป๋าไม่สำเร็จ: ') + er.message; }).then(() => { if (S.route === 'defimap') dmMeDraw(); }); } // a remembered address is read again on each visit
}
const dmRe = (keep) => { const y = scrollY; pDefiMap(); if (keep) scrollTo(0, y); };
document.addEventListener('click', (e) => { if (S.route !== 'defimap' || !DM.d) return; let el; const re = dmRe;
  if ((el = e.target.closest('[data-dmfam]'))) { DM.fam = el.dataset.dmfam; DM.node = null; DM.more = false; DM.sim = null; if (DM.bld) DM.bld = { fam: DM.fam, s1: null, s2: null }; dmSave(); return re(true); }
  if ((el = e.target.closest('[data-dmhome]'))) { DM.home[DM.fam] = el.dataset.dmhome; dmSave(); return re(true); }
  if ((el = e.target.closest('[data-dmch]'))) { DM.ch = el.dataset.dmch; DM.node = null; DM.more = false; if (DM.bld) DM.bld = { fam: DM.fam, s1: null, s2: null }; dmSave(); return re(true); }
  if ((el = e.target.closest('[data-dmvia]'))) { DM.via = el.dataset.dmvia; DM.node = null; DM.more = false; if (DM.bld) DM.bld = { fam: DM.fam, s1: null, s2: null }; dmSave(); return re(true); }
  if (e.target.closest('[data-dmnokyc]')) { DM.nokyc = !DM.nokyc; DM.more = false; dmSave(); return re(true); }
  if ((el = e.target.closest('[data-dmrisk]'))) { DM.risk = el.dataset.dmrisk; DM.more = false; dmSave(); return re(true); }
  if ((el = e.target.closest('[data-dmsort]'))) { DM.sort = el.dataset.dmsort; dmSave(); return re(true); }
  if ((el = e.target.closest('[data-dmnode]'))) { const v = el.dataset.dmnode; if (!v) DM.node = null; else { const [k, c, a, b] = v.split(':'); const nd = k === 'tok' ? { k, c, v: a } : { k, c, v: a, a: b }; DM.node = DM.node && JSON.stringify(DM.node) === JSON.stringify(nd) ? null : nd; } DM.more = false; re(true); const l = $('.dm-lh'); if (l && DM.node && innerWidth < 900) l.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  if ((el = e.target.closest('[data-dmsim]'))) { DM.sim = DM.sim === el.dataset.dmsim ? null : el.dataset.dmsim; return re(true); }
  if ((el = e.target.closest('[data-dmsimd]'))) { DM.simD = +el.dataset.dmsimd; dmSave(); const w = $('#dmSim'), p = DM.d.paths.find((x) => x.id === DM.sim); if (w && p) { w.innerHTML = dmSimHTML(p); dmDrawSim(); } return; }
  if ((el = e.target.closest('[data-dmcmp]'))) { const id = el.dataset.dmcmp; DM.cmp = DM.cmp.includes(id) ? DM.cmp.filter((x) => x !== id) : DM.cmp.concat(id).slice(-3); dmSave(); return re(true); }
  if (e.target.closest('[data-dmcmpclear]')) { DM.cmp = []; dmSave(); return re(true); }
  if (e.target.closest('[data-dmmore]')) { DM.more = true; return re(true); }
});
document.addEventListener('click', (e) => { if (S.route === 'defimap' && e.target.closest('[data-dmretry]')) { DM.err = ''; pDefiMap(); } });
// amount and days: applied when the field is left or Enter is pressed (not on every key, which would redraw under the cursor)
document.addEventListener('change', (e) => { if (S.route !== 'defimap' || !DM.d) return; const el = e.target; if (!el.matches('[data-dmamt],[data-dmdays]')) return;
  const v = +el.value; if (el.matches('[data-dmamt]')) DM.amt = isFinite(v) && v >= 10 ? Math.min(1e9, v) : 1000; else DM.days = isFinite(v) && v >= 1 ? Math.min(3650, Math.round(v)) : 90; DM.memo = new Map(); dmSave(); dmRe(true); });
let dmRz = 0, dmPh = null; addEventListener('resize', () => { if (S.route !== 'defimap') return; cancelAnimationFrame(dmRz); dmRz = requestAnimationFrame(() => { const ph = innerWidth < 700; if (dmPh !== null && ph !== dmPh) { dmPh = ph; dmRe(true); return; } dmPh = ph; dmDrawEdges(); dmDrawSim(); }); }, { passive: true });

/* ---------- "Yours": paste an EVM address (read on Monad, Ethereum and HyperEVM) and / or a Solana address (watch-only, read in this
   browser from each chain's public RPC; prices from DefiLlama) ----------
   It lists what the addresses hold of the tokens on the map, by chain: idle ones (dollars, MON, ETH, BTC, HYPE, SOL) and ones already
   earning (an LST, a yield-bearing dollar). Three quick questions (risk, how soon you may need it back, and for coins whether to stay
   in that coin) pick the paths that fit; each idle holding gets its three best after the cost of moving from where it is (any chain),
   with what they would pay a year. Nothing leaves the browser but the public lookups; the addresses are kept only on this device.
   Money already deposited inside apps is not seen. Solana: the token accounts a wallet app makes (associated accounts) are read. */
Object.assign(DM, { addr: '', sol: '', bal: null, balErr: '', balWarn: '', balAt: 0, q: { risk: 'mid', when: 'month', keep: 'coin' }, focus: null, bld: { fam: null, s1: null, s2: null }, saved: [] });
try { const o = JSON.parse(localStorage.getItem('cw-defimap-me') || '{}'); if (o.addr) DM.addr = o.addr; if (o.sol) DM.sol = o.sol; if (o.q) Object.assign(DM.q, o.q); if (Array.isArray(o.saved)) DM.saved = o.saved; } catch (e) {}
const dmMeSave = () => { try { localStorage.setItem('cw-defimap-me', JSON.stringify({ addr: DM.addr, sol: DM.sol, q: DM.q, saved: DM.saved })); } catch (e) {} };
const DM_RPC = { Monad: 'https://rpc3.monad.xyz', Ethereum: 'https://ethereum-rpc.publicnode.com', Hyperliquid: 'https://rpc.hyperliquid.xyz/evm', Solana: 'https://solana-rpc.publicnode.com' };
const DM_LL = { Monad: 'monad', Ethereum: 'ethereum', Hyperliquid: 'hyperliquid', Solana: 'solana' }, DM_CG = { Monad: 'monad', Ethereum: 'ethereum', Hyperliquid: 'hyperliquid', Solana: 'solana' };
const dmPost = async (u, body) => { const r = await fetch(u, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); if (!r.ok) throw new Error('RPC ' + r.status); return r.json(); };
async function dmReadEvm(chain, addr) { const T = DM.d.tokens[chain] || {}, list = Object.entries(T).filter(([, t]) => t.addr || t.native), pad = addr.toLowerCase().replace(/^0x/, '').padStart(64, '0');
  const body = list.map(([, t], i) => (t.native ? { jsonrpc: '2.0', id: i, method: 'eth_getBalance', params: [addr, 'latest'] } : { jsonrpc: '2.0', id: i, method: 'eth_call', params: [{ to: t.addr, data: '0x70a08231' + pad }, 'latest'] }));
  const chunks = []; for (let i = 0; i < body.length; i += 10) chunks.push(body.slice(i, i + 10)); // public RPCs refuse big batches (413)
  const res = (await Promise.all(chunks.map((ch) => dmPost(DM_RPC[chain], ch)))).flat(), raw = [];
  for (const x of res) { const [s, t] = list[x.id] || []; if (s && x.result && x.result !== '0x') { const v = BigInt(x.result); if (v > 0n) raw.push({ s, t, v }); } }
  // decimals: DefiLlama's when it has the token, else the contract's own
  const dec = {}, need = raw.filter((x) => !x.t.native); if (need.length) { const r = await dmPost(DM_RPC[chain], need.map((x, i) => ({ jsonrpc: '2.0', id: i, method: 'eth_call', params: [{ to: x.t.addr, data: '0x313ce567' }, 'latest'] }))).catch(() => []); for (const y of Array.isArray(r) ? r : []) if (y.result && y.result !== '0x') dec[need[y.id].s] = Number(BigInt(y.result)); }
  return raw.map((x) => ({ s: x.s, chain, id: x.t.native ? 'coingecko:' + DM_CG[chain] : DM_LL[chain] + ':' + x.t.addr, raw: x.v, dec: x.t.native ? 18 : dec[x.s] })); }
/* Solana: a wallet's token account for a mint is a fixed address (the associated token account, derived from wallet + token program +
   mint), so the holdings are one getMultipleAccounts call; the public RPC does not serve "all accounts of a wallet" searches. */
const DM_B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const dmB58d = (s) => { let n = 0n; for (const c of s) { const i = DM_B58.indexOf(c); if (i < 0) throw new Error('bad address'); n = n * 58n + BigInt(i); } const out = []; while (n > 0n) { out.unshift(Number(n & 255n)); n >>= 8n; } for (const c of s) { if (c !== '1') break; out.unshift(0); } return Uint8Array.from(out); };
const dmB58e = (b) => { let n = 0n; for (const x of b) n = (n << 8n) + BigInt(x); let s = ''; while (n > 0n) { s = DM_B58[Number(n % 58n)] + s; n /= 58n; } for (const x of b) { if (x) break; s = '1' + s; } return s; };
const DM_P = 2n ** 255n - 19n, dmPw = (b, e) => { let r = 1n; b %= DM_P; if (b < 0n) b += DM_P; while (e > 0n) { if (e & 1n) r = (r * b) % DM_P; b = (b * b) % DM_P; e >>= 1n; } return r; }, DM_D = ((-121665n * dmPw(121666n, DM_P - 2n)) % DM_P + DM_P) % DM_P;
// is a 32-byte string a point of the ed25519 curve (a program-derived address must not be)?
const dmOnCurve = (b) => { let y = 0n; for (let i = 31; i >= 0; i--) y = (y << 8n) + BigInt(i === 31 ? b[i] & 127 : b[i]); if (y >= DM_P) return false; const y2 = (y * y) % DM_P, u = (y2 - 1n + DM_P) % DM_P, v = (DM_D * y2 + 1n) % DM_P, x2 = (u * dmPw(v, DM_P - 2n)) % DM_P; return x2 === 0n || dmPw(x2, (DM_P - 1n) / 2n) === 1n; };
async function dmAta(owner, mint, prog) { const seeds = [dmB58d(owner), dmB58d(prog), dmB58d(mint)], pid = dmB58d('ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL'), tail = new TextEncoder().encode('ProgramDerivedAddress');
  for (let bump = 255; bump >= 0; bump--) { const parts = [...seeds, Uint8Array.of(bump), pid, tail], buf = new Uint8Array(parts.reduce((a, x) => a + x.length, 0)); let o = 0; for (const x of parts) { buf.set(x, o); o += x.length; } const h = new Uint8Array(await crypto.subtle.digest('SHA-256', buf)); if (!dmOnCurve(h)) return dmB58e(h); } throw new Error('no address'); }
async function dmReadSol(owner) { const T = DM.d.tokens.Solana || {}, list = Object.entries(T).filter(([, t]) => t.addr && !t.native), progs = ['TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA', 'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb'], keys = [];
  for (const [s, t] of list) for (const pg of progs) keys.push({ s, t, a: await dmAta(owner, t.addr, pg) });
  const out = [], bal = await dmPost(DM_RPC.Solana, { jsonrpc: '2.0', id: 1, method: 'getBalance', params: [owner] }); if (bal.error) throw new Error(bal.error.message);
  if (T.SOL && bal.result && bal.result.value > 0) out.push({ s: 'SOL', chain: 'Solana', id: 'coingecko:solana', amt: bal.result.value / 1e9 });
  for (let i = 0; i < keys.length; i += 100) { const ch = keys.slice(i, i + 100), r = await dmPost(DM_RPC.Solana, { jsonrpc: '2.0', id: 2, method: 'getMultipleAccounts', params: [ch.map((k) => k.a), { encoding: 'jsonParsed' }] }); if (r.error) throw new Error(r.error.message);
    (r.result.value || []).forEach((acc, j) => { const info = acc && acc.data && acc.data.parsed && acc.data.parsed.info, amt = info && info.tokenAmount ? +info.tokenAmount.uiAmountString : 0; if (amt > 0) { const k = ch[j], x = out.find((o) => o.s === k.s); if (x) x.amt += amt; else out.push({ s: k.s, chain: 'Solana', id: 'solana:' + k.t.addr, amt }); } }); }
  return out; }
async function dmReadWallet(addr, sol) { const jobs = [], warn = []; if (addr) for (const c of ['Monad', 'Ethereum', 'Hyperliquid']) if (DM.d.tokens[c]) jobs.push(dmReadEvm(c, addr).catch((e) => { warn.push(c); return []; }));
  if (sol && DM.d.tokens.Solana) jobs.push(dmReadSol(sol).catch((e) => { warn.push('Solana'); return []; }));
  const H = (await Promise.all(jobs)).flat(); DM.balWarn = warn.length ? XL(`Could not read ${warn.join(', ')} right now.`, `ตอนนี้อ่าน ${warn.join(', ')} ไม่ได้`) : '';
  if (warn.length === jobs.length && jobs.length) throw new Error(XL('no chain answered', 'ไม่มีเชนไหนตอบ'));
  if (!H.length) return [];
  const ids = [...new Set(H.map((h) => h.id))], pr = await fetch('https://coins.llama.fi/prices/current/' + ids.join(',')).then((x) => x.json()).catch(() => ({ coins: {} }));
  return H.map((h) => { const c = pr.coins[h.id] || {}, amt = h.amt != null ? h.amt : Number(h.raw) / 10 ** (h.dec ?? c.decimals ?? 18); return { s: h.s, chain: h.chain, amt, px: c.price ?? null, usd: c.price != null ? amt * c.price : null }; }).sort((a, b) => (b.usd || 0) - (a.usd || 0)); }
// which paths fit the three answers
function dmFits(p, e = dmEff(p)) { const q = DM.q, order = { low: 0, mid: 1, high: 2 }; if (order[e.risk] > order[q.risk]) return false;
  const acts = p.steps.map((s) => s.act); if (q.when === 'now' && acts.some((a) => ['stake', 'fixed', 'credit', 'loop'].includes(a))) return false; // unstaking waits, a PT waits for maturity, credit vaults have withdrawal windows, a loop takes unwinding
  if (q.when === 'month' && p.steps.some((s) => { const a = DM.A.get(s.id); return a && a.mat && a.mat - Date.now() > 31 * 864e5; })) return false;
  if (DM.nokyc && p.kyc === 'kyc') return false;
  return true; }
function dmSuggest(h) { const T = (DM.d.tokens[h.chain] || {})[h.s] || {}, fam = T.fam; if (!fam) return { fam: null, P: [] };
  const target = fam !== 'USD' && DM.q.keep === 'usd' ? 'USD' : fam, amt = h.usd != null && h.usd >= 1 ? h.usd : DM.amt, ev = (p) => dmEff(p, h.chain, amt, DM.days);
  const P = DM.d.paths.filter((p) => p.fam === target && dmFits(p, ev(p))).sort((a, b) => ev(b).net - ev(a).net).slice(0, 3).map((p) => ({ p, e: ev(p) }));
  return { fam, target, P }; }
function dmMeHTML() { const q = DM.q, seg = (k, opts) => `<div class="seg sm">${opts.map(([v, l]) => `<button type="button" data-dmq="${k}:${v}" aria-pressed="${q[k] === v}">${esc(l)}</button>`).join('')}</div>`;
  let body = '';
  if (DM.balErr) body = `<p class="err">${esc(DM.balErr)}</p>`;
  else if (DM.bal === 'loading') body = `<div class="sk" style="height:80px"></div>`;
  else if (Array.isArray(DM.bal)) { const H = DM.bal.filter((h) => h.usd == null || h.usd >= 1);
    if (!H.length) body = `<p class="mut">${esc(XL('No token from the map in this wallet (money already inside apps is not seen here).', 'ไม่พบเหรียญที่อยู่บนแผนที่ในกระเป๋านี้ (เงินที่ฝากอยู่ในแอปแล้ว หน้านี้มองไม่เห็น)'))}</p>`;
    else body = `<div class="dm-hold">${H.map((h) => { const t = (DM.d.tokens[h.chain] || {})[h.s] || {}, idle = t.kind === 'base', S = idle ? dmSuggest(h) : null, amt = h.amt.toLocaleString('en-US', { maximumFractionDigits: h.amt >= 100 ? 0 : 4 });
      return `<div class="dm-h"><div class="dm-hh"><b>${esc(amt)} ${esc(h.s)}</b><span class="dm-tag ch">${esc(h.chain)}</span><span class="mut">${h.usd != null ? dmUsd(h.usd) : ''}</span><span class="dm-st2 ${idle ? 'idle' : 'busy'}">${esc(idle ? XL('doing nothing', 'ว่างอยู่') : XL(`already earning${t.rate != null ? ' ' + dmPct(t.rate) : ''}`, `ทำงานอยู่แล้ว${t.rate != null ? ' ' + dmPct(t.rate) : ''}`))}</span></div>
        ${idle ? (S.P.length ? `<ol class="dm-sug">${S.P.map(({ p, e }) => { const yr = h.amt * e.net / 100, unit = S.target === 'USD' && S.fam !== 'USD' ? null : dmTok(h.s);
          return `<li><button type="button" class="dm-sg" data-dmfocus="${p.id}" data-dmhomeat="${esc(h.chain)}"><span class="dm-sgr num">${dmPct(e.net)}</span><span class="dm-sgs">${e.away ? `<span class="dm-tag ch">${esc(XL(`move to ${p.chain}`, `ย้ายไป ${p.chain}`))}</span> ` : ''}${p.steps.filter((s) => s.id).map((s) => `${esc(dmAct(s.act))} · ${esc(dmApp(s.app))}`).join(' → ')}${S.target !== S.fam ? `<small>${esc(XL(`sell ${dmTok(h.s)} for dollars first`, `ขาย ${dmTok(h.s)} เป็นดอลลาร์ก่อน`))}</small>` : ''}</span><span class="dm-sgy">${unit ? `≈ ${yr.toLocaleString('en-US', { maximumFractionDigits: Math.abs(yr) >= 10 ? 0 : 3 })} ${esc(unit)}` : h.usd != null ? `≈ ${dmUsd(h.usd * e.net / 100)}` : ''}<small>${esc(XL('a year after costs', 'ต่อปี หลังหักค่าใช้จ่าย'))}</small></span><span class="dm-risk r-${e.risk}">${esc(XL(...DMR[e.risk]))}</span></button></li>`; }).join('')}</ol>`
          : `<p class="mut sm">${esc(XL('No path fits these answers. Try a higher risk or a longer wait.', 'ไม่มีเส้นทางที่ตรงคำตอบ ลองเลือกเสี่ยงได้มากขึ้น หรือรอได้นานขึ้น'))}</p>`) : ''}</div>`; }).join('')}</div>`; }
  return `<section class="card dm-me" id="dmMe"><div class="dm-mh"><h2>${esc(XL('Yours', 'ของคุณ'))}</h2><span class="sub sm">${esc(XL('watch-only: paste addresses, nothing to connect or sign', 'ดูอย่างเดียว: วางที่อยู่กระเป๋า ไม่ต้องเชื่อมหรือเซ็นอะไร'))}</span></div>
    <form class="dm-addr" data-dmaddr><input class="input" name="a" placeholder="0x… (Monad · Ethereum · HyperEVM)" value="${esc(DM.addr)}" autocomplete="off" spellcheck="false" aria-label="${esc(XL('EVM wallet address', 'ที่อยู่กระเป๋า EVM'))}"><input class="input" name="s" placeholder="${esc(XL('Solana address (optional)', 'ที่อยู่ Solana (ไม่ใส่ก็ได้)'))}" value="${esc(DM.sol)}" autocomplete="off" spellcheck="false" aria-label="${esc(XL('Solana wallet address', 'ที่อยู่กระเป๋า Solana'))}"><span class="dm-ab"><button class="btn" type="submit">${esc(XL('Read', 'ดู'))}</button>${DM.addr || DM.sol ? `<button class="btn ghost" type="button" data-dmforget>${esc(XL('Forget', 'ลบ'))}</button>` : ''}</span></form>
    ${DM.balWarn && Array.isArray(DM.bal) ? `<p class="mut sm">${esc(DM.balWarn)}</p>` : ''}
    <div class="dm-qs"><label><span>${esc(XL('Risk you accept', 'รับความเสี่ยงได้'))}</span>${seg('risk', [['low', XL('Low', 'ต่ำ')], ['mid', XL('Medium', 'กลาง')], ['high', XL('High', 'สูง')]])}</label>
      <label><span>${esc(XL('You may need it back', 'อาจต้องใช้เงินคืน'))}</span>${seg('when', [['now', XL('Any time', 'ได้ทุกเมื่อ')], ['month', XL('Within a month', 'ภายใน 1 เดือน')], ['long', XL('Can wait', 'รอได้นาน')]])}</label>
      <label><span>${esc(XL('Coins: earn in', 'เหรียญ: อยากได้ผลเป็น'))}</span>${seg('keep', [['coin', XL('the same coin', 'เหรียญเดิม')], ['usd', XL('dollars', 'ดอลลาร์')]])}</label></div>${body}</section>`; }
/* ---------- build your own: pick a first step, then what to do with what you get; only real combinations are offered ---------- */
function dmBuildHTML() { const b = DM.bld, fam = b.fam || DM.fam, P = dmBase(fam), first = new Map(), allCh = DM.ch === 'all';
  for (const p of P) { const s = p.steps.find((x) => x.id); if (!first.has(s.id)) first.set(s.id, { s, ch: p.chain, n: 0, single: false }); const f = first.get(s.id); f.n++; if (p.steps.filter((x) => x.id).length === 1) f.single = true; }
  const s1 = b.s1 && first.get(b.s1), seconds = s1 ? P.filter((p) => p.steps.find((x) => x.id).id === b.s1 && p.steps.filter((x) => x.id).length > 1) : [];
  const res = s1 ? P.find((p) => { const ids = p.steps.filter((x) => x.id).map((x) => x.id); return b.s2 ? ids.length === 2 && ids[0] === b.s1 && ids[1] === b.s2 : ids.length === 1 && ids[0] === b.s1; }) : null;
  const opt = (k, id, label, sub, on) => `<button type="button" class="dm-o${on ? ' on' : ''}" data-dmb="${k}:${esc(id)}"><b>${label}</b><small>${sub}</small></button>`;
  return `<section class="card dm-bld" id="dmBld"><div class="dm-mh"><h2>${esc(XL('Build your own', 'ประกอบเอง'))}</h2><span class="sub sm">${esc(XL('only steps that really connect are offered', 'มีให้เลือกเฉพาะขั้นที่ต่อกันได้จริง'))}</span></div>
    <div class="dm-bs"><span class="dm-bn">1</span><div class="dm-opts">${[...first.values()].sort((a, c) => c.s.apy - a.s.apy).slice(0, 14).map((f) => opt('s1', f.s.id, `${esc(dmAct(f.s.act))} · ${esc(dmApp(f.s.app))}`, `${dmPct(f.s.apy)}${f.s.out ? ' → ' + esc(dmTok(f.s.out)) : ''}${allCh ? ' · ' + esc(f.ch) : ''}`, b.s1 === f.s.id)).join('')}</div></div>
    ${s1 ? `<div class="dm-bs"><span class="dm-bn">2</span><div class="dm-opts">${s1.single ? opt('s2', '', esc(XL('Stop here', 'จบแค่นี้')), esc(XL('one step', 'ขั้นเดียว')), !b.s2) : ''}${seconds.map((p) => { const s = p.steps.filter((x) => x.id)[1]; return opt('s2', s.id, `${esc(dmAct(s.act))} · ${esc(dmApp(s.app))}`, `${s.act === 'loop' ? '+' : ''}${dmPct(s.apy)} · ${esc(XL('total', 'รวม'))} ${dmPct(p.apy)}`, b.s2 === s.id); }).join('') || `<span class="mut sm">${esc(XL('Nothing builds on this step.', 'ไม่มีอะไรต่อจากขั้นนี้ได้'))}</span>`}</div></div>` : ''}
    ${res ? `<div class="dm-bres">${dmCard(res)}<button type="button" class="btn sm" data-dmsave="${res.id}">${esc(DM.saved.includes(dmSig(res)) ? XL('✓ Saved', '✓ บันทึกแล้ว') : XL('Save on this device', 'บันทึกไว้ในเครื่องนี้'))}</button></div>` : ''}
    ${DM.saved.length ? `<div class="dm-saved"><h3>${esc(XL('Saved', 'ที่บันทึกไว้'))}</h3>${DM.saved.map((sig) => { const p = DM.d.paths.find((x) => dmSig(x) === sig); return p ? `<div class="dm-sv"><button type="button" class="link" data-dmfocus="${p.id}">${p.steps.filter((s) => s.id).map((s) => esc(dmApp(s.app))).join(' → ')}</button><span class="dm-tag ch">${esc(p.chain)}</span><span class="num">${dmPct(dmEff(p).net)}</span><span class="dm-risk r-${dmEff(p).risk}">${esc(XL(...DMR[dmEff(p).risk]))}</span><button type="button" class="icon-btn" data-dmunsave="${esc(sig)}" aria-label="${esc(XL('Remove', 'ลบ'))}">✕</button></div>` : `<div class="dm-sv mut">${esc(XL('A saved path is no longer available (a pool closed or got too small).', 'เส้นทางที่บันทึกไว้ไม่มีแล้ว (pool ปิดหรือเล็กเกินไป)'))}<button type="button" class="icon-btn" data-dmunsave="${esc(sig)}" aria-label="${esc(XL('Remove', 'ลบ'))}">✕</button></div>`; }).join('')}</div>` : ''}</section>`; }
const dmSig = (p) => p.fam + ':' + p.steps.filter((s) => s.id).map((s) => s.id).join('>');
document.addEventListener('submit', (e) => { if (S.route !== 'defimap' || !e.target.matches('[data-dmaddr]')) return; e.preventDefault(); const a = String(e.target.a.value || '').trim(), s = String(e.target.s.value || '').trim();
  if ((a && !/^0x[0-9a-fA-F]{40}$/.test(a)) || (!a && !s)) { DM.balErr = XL('That is not an address (0x + 40 characters).', 'ไม่ใช่ที่อยู่กระเป๋า (0x ตามด้วย 40 ตัวอักษร)'); DM.bal = null; return dmMeDraw(); }
  if (s && !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s)) { DM.balErr = XL('That is not a Solana address.', 'ไม่ใช่ที่อยู่ Solana'); DM.bal = null; return dmMeDraw(); }
  DM.addr = a; DM.sol = s; DM.balErr = ''; DM.bal = 'loading'; dmMeSave(); dmMeDraw(); dmReadWallet(a, s).then((b) => { DM.bal = b; DM.balAt = Date.now(); }).catch((er) => { DM.bal = null; DM.balErr = XL('Could not read the wallet: ', 'อ่านกระเป๋าไม่สำเร็จ: ') + er.message; }).then(dmMeDraw); });
function dmMeDraw() { const el = $('#dmMe'); if (el) el.outerHTML = dmMeHTML(); }
document.addEventListener('click', (e) => { if (S.route !== 'defimap' || !DM.d) return; let el;
  if ((el = e.target.closest('[data-dmq]'))) { const [k, v] = el.dataset.dmq.split(':'); DM.q[k] = v; dmMeSave(); return dmMeDraw(); }
  if (e.target.closest('[data-dmforget]')) { DM.addr = ''; DM.sol = ''; DM.bal = null; DM.balErr = ''; DM.balWarn = ''; dmMeSave(); return dmMeDraw(); }
  if ((el = e.target.closest('[data-dmfocus]'))) { const p = DM.d.paths.find((x) => x.id === el.dataset.dmfocus); if (!p) return; DM.fam = p.fam; if (el.dataset.dmhomeat && dmHomes(p.fam).includes(el.dataset.dmhomeat)) DM.home[p.fam] = el.dataset.dmhomeat; DM.node = null; DM.risk = 'all'; DM.ch = 'all'; DM.via = 'all'; DM.nokyc = DM.nokyc && p.kyc !== 'kyc'; DM.more = true; DM.focus = p.id; dmSave(); dmRe(true);
    const c = document.querySelector(`.dm-card[data-dmp="${p.id}"]`); if (c) { c.classList.add('focus'); c.scrollIntoView({ behavior: 'smooth', block: 'center' }); setTimeout(() => c.classList.remove('focus'), 2600); } return; }
  if ((el = e.target.closest('[data-dmb]'))) { const [k, v] = el.dataset.dmb.split(':'); if (!DM.bld.fam || DM.bld.fam !== DM.fam) DM.bld = { fam: DM.fam, s1: null, s2: null }; if (k === 's1') { DM.bld.s1 = DM.bld.s1 === v ? null : v; DM.bld.s2 = null; } else DM.bld.s2 = v || null; const b = $('#dmBld'); if (b) { b.outerHTML = dmBuildHTML(); dmDrawSim(); } return; }
  if ((el = e.target.closest('[data-dmsave]'))) { const p = DM.d.paths.find((x) => x.id === el.dataset.dmsave); if (p && !DM.saved.includes(dmSig(p))) { DM.saved.push(dmSig(p)); dmMeSave(); } const b = $('#dmBld'); if (b) b.outerHTML = dmBuildHTML(); return; }
  if ((el = e.target.closest('[data-dmunsave]'))) { DM.saved = DM.saved.filter((s) => s !== el.dataset.dmunsave); dmMeSave(); const b = $('#dmBld'); if (b) b.outerHTML = dmBuildHTML(); return; }
});
