/* KMS Capital – DeFi map "Build" (v90): put blocks together like Lego. A plan starts from a well-known asset (dollars, ETH, BTC, SOL,
   HYPE, MON, a yield-bearing coin, a treasury fund, gold or a tokenised stock) on a chain, with an amount; each block takes what the
   block before gives out: swap it, move dollars to another chain (Circle's CCTP), put it in an app that takes that coin (only those are
   offered; others are shown greyed with why), borrow against it, or loop it. Each block has its own amount (a part of what flows in;
   the rest stays where it is), its rate, risk, what comes out, and its result over the last 30 / 90 / 180 / 365 days at the pool's own
   daily rates. The plan's total: a year's earnings, the cost of moving in and out (gas, swap fees, the bridge's gas: entering and
   leaving, the same rule as the suggested paths), the net rate, and the risk (the riskiest block + 0.5 for each app stacked on top).
   Computer: a canvas (drag blocks, pan, zoom, drag from a block's right dot onto another block to join two flows of the same coin).
   Phone: the same blocks stacked. A plan is kept on this device and can be shared as a link; nothing here moves money.
   Values are in dollars at DefiLlama's prices (a dollar coin with no price counts as $1). */
const LGW = 292, LG_DAYS = [30, 90, 180, 365], LG_SAFE = 0.5;
const LG = { nodes: [], days: 90, pick: null, pq: '', view: { x: 24, y: 24, k: 1 }, undo: [], saved: [], seq: 1, msg: '' };
try { const o = JSON.parse(localStorage.getItem('cw-dmlego') || '{}'); if (Array.isArray(o.nodes)) LG.nodes = o.nodes; if (LG_DAYS.includes(o.days)) LG.days = o.days; if (Array.isArray(o.saved)) LG.saved = o.saved; if (o.view && isFinite(o.view.k)) LG.view = o.view; LG.seq = 1 + Math.max(0, ...LG.nodes.map((n) => +String(n.id).slice(1) || 0)); } catch (e) {}
const lgSave = () => { try { localStorage.setItem('cw-dmlego', JSON.stringify({ nodes: LG.nodes, days: LG.days, saved: LG.saved, view: LG.view })); } catch (e) {} };
const lgSnap = () => { LG.undo.push(JSON.stringify(LG.nodes)); if (LG.undo.length > 30) LG.undo.shift(); };
const lgId = () => 'n' + LG.seq++;
const lgDesk = () => innerWidth >= 900;
/* ---------- coins ---------- */
const LG_WRAP = { ETH: 'WETH', WETH: 'ETH', SOL: 'WSOL', WSOL: 'SOL', MON: 'WMON', WMON: 'MON', HYPE: 'WHYPE', WHYPE: 'HYPE' };
const lgSame = (a, b) => a === b || LG_WRAP[a] === b;
const LG_GROUPS = [['usd', ['Dollars', 'ดอลลาร์'], ['USDC', 'USDT', 'USDT0', 'USDE', 'USDS', 'PYUSD', 'USD1', 'AUSD']], ['coin', ['Coins', 'เหรียญหลัก'], ['ETH', 'WBTC', 'CBBTC', 'SOL', 'HYPE', 'MON']],
  ['earn', ['Earning on their own', 'ได้ดอกในตัว'], ['SUSDS', 'SUSDE', 'WSTETH', 'JITOSOL', 'MSOL', 'SHMON']], ['rwa', ['Treasuries & RWA', 'พันธบัตร & RWA'], ['USDY', 'OUSG', 'USTB', 'BUIDL', 'USDTB', 'BENJI']],
  ['gold', ['Gold', 'ทองคำ'], ['XAUT', 'XAUT0', 'PAXG']], ['stock', ['Tokenised stocks', 'หุ้นโทเคน'], null]];
const lgMemo = new Map();
const lgM = (k, f) => { const key = k + '|' + DM.d.updated; if (!lgMemo.has(key)) lgMemo.set(key, f()); return lgMemo.get(key); };
/* the coins that really exist on a chain: in or out of an app there, the chain's start coins, its own coin */
const lgOn = (ch) => lgM('on:' + ch, () => { const s = new Set(Object.values(DM.d.start[ch] || {})); for (const a of DM.d.actions) if (a.chain === ch) { a.ins.forEach((x) => s.add(x)); if (a.out) s.add(a.out); if (a.coll) s.add(a.coll.debt); } for (const [k, t] of Object.entries(DM.d.tokens[ch] || {})) if (t.native || t.addr) s.add(k); return s; });
const lgTok = (sym, ch) => (DM.d.tokens[ch] || {})[sym] || (DM.d.tokens[ch] || {})[LG_WRAP[sym]] || null;
function lgPx(sym, ch) { const T = DM.d.tokens, w = LG_WRAP[sym], own = lgTok(sym, ch); if (own && own.px) return own.px;
  for (const c of DM.d.chains) { const t = T[c][sym] || (w && T[c][w]); if (t && t.px) return t.px; }
  return own && own.fam === 'USD' && own.kind === 'base' ? 1 : DM.d.usd.includes(sym) ? 1 : null; }
const lgUsdTok = (s) => DM.d.usd.includes(String(s).toUpperCase());
/* the apps on a chain that take a coin in (a deposit), and the lending markets where it is collateral */
const lgActs = (tok, ch) => DM.d.actions.filter((a) => a.chain === ch && a.act !== 'collateral' && a.ins.some((s) => lgSame(s, tok)));
const lgColl = (tok, ch) => DM.d.actions.filter((a) => a.chain === ch && a.act === 'collateral' && a.coll && lgSame(a.coll.tok, tok));
/* a loop needs a coin that earns on its own and a loan in its own family (as the suggested paths) */
function lgLoopOk(a, tok, ch) { const t = lgTok(tok, ch), d = lgTok(a.coll.debt, ch); return !!(t && t.rate != null && t.kind !== 'base' && t.fam && d && d.fam === t.fam); }
const lgLev = (a) => 1 / (1 - a.coll.ltv * LG_SAFE);
const lgRate = (a) => a.apy;
const lgLvl = (r) => dmLevel(r);
/* what a well-known coin can start on: chains where it exists and something takes it or it can be swapped */
function lgStarts() { return lgM('starts', () => { const out = [];
  for (const [g, lab, list0] of LG_GROUPS) { let list = list0;
    if (!list) { const cnt = new Map(); for (const a of DM.d.actions) for (const s of a.ins) { const t = lgTok(s, a.chain); if (t && t.kind === 'stock') cnt.set(s, (cnt.get(s) || 0) + 1); } list = [...cnt.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map((x) => x[0]); }
    const items = []; for (const s of list) { const chs = DM.d.chains.filter((c) => lgOn(c).has(s) && (lgActs(s, c).length || lgColl(s, c).length || (lgPx(s, c) && lgSwapTo(s, c).length))); if (chs.length) items.push({ s, chs: chs.sort((a, b) => lgActs(s, b).length - lgActs(s, a).length) }); }
    if (items.length) out.push({ g, lab, items }); }
  return out; }); }
/* what a coin can be swapped to on a chain: coins there with a price (the estimate needs one) */
const lgSwapTo = (tok, ch) => lgM('sw:' + tok + ':' + ch, () => [...lgOn(ch)].filter((s) => !lgSame(s, tok) && lgPx(s, ch) != null).sort((a, b) => lgRank(a) - lgRank(b) || a.localeCompare(b)));
const LG_FAME = LG_GROUPS.flatMap((g) => g[2] || []);
const lgRank = (s) => { const i = LG_FAME.indexOf(s); return i < 0 ? 999 : i; };
/* ---------- the plan ---------- */
const lgNode = (id) => LG.nodes.find((n) => n.id === id);
const lgKids = (id) => LG.nodes.filter((n) => (n.from || []).includes(id));
function lgOrder() { const seen = new Set(), out = [], visit = (n) => { if (seen.has(n.id)) return; seen.add(n.id); for (const p of n.from || []) { const q = lgNode(p); if (q) visit(q); } out.push(n); }; LG.nodes.forEach(visit); return out; }
/* the reading order (and the numbers on the blocks): each start, then what follows it, depth first */
function lgDfs() { const out = [], seen = new Set(), go = (n) => { if (seen.has(n.id)) return; if ((n.from || []).some((p) => !seen.has(p) && lgNode(p))) return; seen.add(n.id); out.push(n); lgKids(n.id).forEach(go); };
  LG.nodes.filter((n) => n.k === 'start').forEach(go); LG.nodes.forEach((n) => { if (!seen.has(n.id)) { seen.add(n.id); out.push(n); } }); return out; }
const lgTx = (c) => ((DM.d.costs && DM.d.costs.tx) || {})[c] || 0;
/* each daily rate of a pool over the last `days` days (DefiLlama history), averaged; today's rate when there is none */
function lgHistAvg(id, days, fb) { const h = DM.d.hist[id]; if (!h || !h.length) return { r: fb, hist: false }; const D = 864e5, t1 = Math.floor(Date.now() / D) * D, t0 = t1 - days * D; let s = 0, n = 0, v = null, i = 0;
  for (let t = t0; t < t1; t += D) { while (i < h.length && h[i][0] <= t) { v = h[i][1]; i++; } const x = v == null ? h[0][1] : v; s += x; n++; } return { r: n ? s / n : fb, hist: true }; }
/* v91: how far prices can move before a loan is liquidated. Debt / collateral = used; liquidation at the market's max LTV (DefiLlama gives
   no liquidation line; the real one is a little higher, so this is on the safe side). Same family (wstETH / ETH, sUSDe / USDC): what
   matters is one against the other. Dollar debt: the collateral's price can fall `drop`, to `at`. Dollar collateral: the debt can rise. */
function lgLiq(used, max, coll, debt, ch) { if (!(max > 0) || !(used > 0)) return null; const fc = (lgTok(coll, ch) || {}).fam, fd = (lgTok(debt, ch) || {}).fam, pc = lgPx(coll, ch);
  const drop = Math.max(0, 1 - used / max), rise = max / used - 1, mode = fc && fc === fd ? 'rel' : lgUsdTok(coll) || fc === 'USD' ? 'rise' : 'drop';
  return { drop, rise, mode, at: mode === 'drop' && (lgUsdTok(debt) || fd === 'USD') && pc ? pc * (1 - drop) : null, coll, debt }; }
/* v91: a swap's size against the biggest pool listed on that chain with both coins (else with the coin bought). Impact on a plain
   pool of that size is about 2 x amount / pool; concentrated pools and aggregators do better, so it is a rough upper bound. */
function lgDepth(from, to, ch, usd) { let pair = 0, any = 0; for (const x of DM.d.actions) { if (x.chain !== ch || x.act !== 'lp' || !x.ins.some((s) => lgSame(s, to))) continue; any = Math.max(any, x.tvl || 0); if (x.ins.some((s) => lgSame(s, from))) pair = Math.max(pair, x.tvl || 0); }
  const depth = pair || any; return { depth, pair: !!pair, impact: depth ? (2 * usd) / depth : null }; }
const LG_IMPACT = 0.005;
function lgCalc() { const R = new Map(), remain = new Map(), away = new Map(), days = LG.days;
  for (const n of lgOrder()) { const r = { n, err: '', in: null, out: null, usd: 0, rate: 0, cost: 0, rk: 0, why: [], simR: null, hist: true, idle: 0, a: null };
    if (n.k === 'start') { const px = lgPx(n.sym, n.ch), u = Math.max(0, +n.amt || 0); r.in = { tok: n.sym, ch: n.ch, units: u, usd: px != null ? u * px : 0 }; r.usd = r.in.usd; if (px == null) r.err = 'nopx';
      const t = lgTok(n.sym, n.ch); if (t && t.rate != null && t.kind !== 'base') { r.rate = t.rate; r.own = true; const h = t.from ? lgHistAvg(t.from, days, t.rate) : { r: t.rate, hist: false }; r.simR = h.r; r.hist = h.hist; }
      r.out = { tok: n.sym, ch: n.ch, usd: r.usd }; }
    else { const ps = (n.from || []).map((id) => R.get(id)).filter((p) => p && p.out), first = ps[0];
      if (!first) { r.err = 'noin'; R.set(n.id, r); continue; }
      const tok = first.out.tok, ch = first.out.ch, same = ps.filter((p) => lgSame(p.out.tok, tok) && p.out.ch === ch); let avail = 0; for (const p of same) avail += remain.get(p.n.id) || 0;
      const want = n.amt == null ? avail : Math.max(0, Math.min(+n.amt || 0, avail)); let left = want;
      for (const p of same) { const rm = remain.get(p.n.id) || 0, take = Math.min(rm, left); remain.set(p.n.id, rm - take); left -= take; if (n.k === 'swap' || n.k === 'bridge') away.set(p.n.id, (away.get(p.n.id) || 0) + take); }
      const px = lgPx(tok, ch); r.in = { tok, ch, usd: want, avail, units: px ? want / px : null }; r.usd = want;
      if (same.length < ps.length) r.err = 'mixed';
      if (n.k === 'swap') { const to = n.to; if (!to || !lgOn(ch).has(to) || lgPx(to, ch) == null) r.err = r.err || 'noto'; const fee = lgUsdTok(tok) && lgUsdTok(to) ? DM_SWAP.stable : DM_SWAP.major;
        r.fee = fee; r.out = { tok: to, ch, usd: want * (1 - fee) }; r.cost = 2 * (lgTx(ch) + fee * want); Object.assign(r, lgDepth(tok, to, ch, want)); }
      else if (n.k === 'bridge') { if (!lgSame(tok, 'USDC') || !n.to || n.to === ch || !lgOn(n.to).has('USDC')) r.err = r.err || 'nobridge'; r.out = { tok: 'USDC', ch: n.to, usd: want }; r.cost = 2 * (lgTx(ch) + lgTx(n.to)); r.rk = 1; r.why = ['cctp']; }
      else { const a = DM.A.get(n.aid); r.a = a;
        if (!a) r.err = 'gone';
        else if (a.chain !== ch) r.err = 'chain';
        else if (n.k === 'act') { if (!a.ins.some((s) => lgSame(s, tok))) r.err = r.err || 'takes'; const half = a.ins.length > 1; r.half = half; r.rate = lgRate(a); const h = lgHistAvg(a.id, days, a.apy); r.simR = h.r; r.hist = h.hist;
          const kinds = a.ins.map((x) => (lgTok(x, ch) || {}).kind), hf = a.ins.every(lgUsdTok) ? DM_SWAP.stable : kinds.some((k) => k === 'stock' || k === 'gold') ? DM_SWAP.mix : DM_SWAP.major;
          r.cost = 2 * (lgTx(ch) * (half ? 2 : 1) + (half ? 0.5 * hf * want : 0)); /* a pair pool: half is swapped, one more transaction */ r.out = a.out ? { tok: a.out, ch, usd: want } : null; const k = a.rk || [2, []]; r.rk = k[0]; r.why = k[1].slice(); }
        else if (n.k === 'borrow') { if (!a.coll || !lgSame(a.coll.tok, tok)) r.err = r.err || 'takes'; const max = a.coll ? a.coll.ltv : 0, lt = Math.max(0.01, Math.min(max * 0.95, n.lt == null ? max * LG_SAFE : +n.lt)); r.lt = lt; r.max = max;
          const debt = want * lt; r.debt = debt; r.rate = -(a.coll ? a.coll.borrow : 0) * lt; r.simR = r.rate; r.cost = 2 * lgTx(ch); r.out = a.coll ? { tok: a.coll.debt, ch, usd: debt } : null; const k = a.rk || [1, []]; r.rk = k[0] + 1; r.why = ['liq'].concat(k[1]); if (a.coll) r.liq = lgLiq(lt, max, tok, a.coll.debt, ch); }
        else if (n.k === 'loop') { if (!a.coll || !lgSame(a.coll.tok, tok) || !lgLoopOk(a, tok, ch)) r.err = r.err || 'noloop'; const t = lgTok(tok, ch) || {}, lev = a.coll ? lgLev(a) : 1, R0 = t.rate || 0; r.lev = lev;
          r.rate = (R0 - (a.coll ? a.coll.borrow : 0)) * (lev - 1); const h = t.from ? lgHistAvg(t.from, days, R0) : { r: R0, hist: false }; r.simR = (h.r - (a.coll ? a.coll.borrow : 0)) * (lev - 1); r.hist = h.hist; r.cost = 2 * 4 * lgTx(ch); r.out = null; const k = a.rk || [1, []]; r.rk = Math.max(3, k[0]); r.why = ['liq'].concat(k[1]); if (a.coll) r.liq = lgLiq(a.coll.ltv * LG_SAFE, a.coll.ltv, tok, a.coll.debt, ch); }
      } }
    if (r.out) remain.set(n.id, r.out.usd);
    R.set(n.id, r); }
  /* what is left over in a block earns only that block's own rate (or nothing); a coin swapped or moved away stops earning its maker's rate */
  for (const r of R.values()) { r.idle = remain.get(r.n.id) || 0; const base = Math.max(0, r.usd - (away.get(r.n.id) || 0)); r.base = r.n.k === 'borrow' ? r.usd : base;
    r.yr = r.n.k === 'borrow' ? -(r.a && r.a.coll ? r.a.coll.borrow : 0) / 100 * (r.debt || 0) : (r.rate / 100) * base;
    r.sim = r.simR == null ? 0 : r.n.k === 'borrow' ? r.yr * days / 365 : (r.simR / 100) * base * days / 365; }
  /* risk along each line of blocks: the riskiest so far, + 0.5 for each app stacked on another */
  for (const n of lgOrder()) { const r = R.get(n.id), ps = (n.from || []).map((id) => R.get(id)).filter(Boolean), app = ['act', 'borrow', 'loop'].includes(n.k);
    r.apps = Math.max(0, ...ps.map((p) => p.apps || 0)) + (app ? 1 : 0); r.top = Math.max(r.rk || 0, ...ps.map((p) => p.top || 0)); r.score = r.top + 0.5 * Math.max(0, r.apps - 1); }
  const all = [...R.values()], v0 = all.filter((r) => r.n.k === 'start').reduce((s, r) => s + r.usd, 0), yr = all.reduce((s, r) => s + (r.err ? 0 : r.yr), 0), cost = all.reduce((s, r) => s + (r.err ? 0 : r.cost), 0), sim = all.reduce((s, r) => s + (r.err ? 0 : r.sim), 0);
  const gross = v0 > 0 ? (yr / v0) * 100 : 0, off = v0 > 0 ? (cost / v0) * (365 / days) * 100 : 0, score = Math.max(0, ...all.filter((r) => !r.err).map((r) => r.score || 0));
  return { R, v0, yr, cost, gross, off, net: gross - off, sim, simNet: sim - cost, score, risk: all.some((r) => ['act', 'borrow', 'loop'].includes(r.n.k)) ? lgLvl(score) : null, bad: all.filter((r) => r.err).length, nohist: all.some((r) => !r.err && r.simR != null && !r.hist) }; }
/* ---------- what can follow a block ---------- */
function lgOpts(tok, ch) { const acts = lgActs(tok, ch).map((a) => ({ k: 'act', a, rate: lgRate(a), lv: lgLvl((a.rk || [2])[0]) })).sort((x, y) => y.rate - x.rate);
  const coll = lgColl(tok, ch), borrow = coll.map((a) => ({ k: 'borrow', a, lv: lgLvl(((a.rk || [1])[0]) + 1) })).sort((x, y) => (y.a.coll.ltv - x.a.coll.ltv) || (x.a.coll.borrow - y.a.coll.borrow));
  const loop = coll.filter((a) => lgLoopOk(a, tok, ch)).map((a) => { const t = lgTok(tok, ch), lev = lgLev(a); return { k: 'loop', a, rate: (t.rate - a.coll.borrow) * (lev - 1), lv: 'high' }; }).filter((o) => o.rate > 0).sort((x, y) => y.rate - x.rate);
  const pool = acts.filter((o) => o.lv !== 'high'), best = (pool[0] || acts[0]) || null;
  const here = new Set(acts.map((o) => o.a.app)), not = [...new Set(DM.d.actions.filter((a) => a.chain === ch && !here.has(a.app)).sort((x, y) => (DM.d.apps[y.app]?.tvls?.[ch] || 0) - (DM.d.apps[x.app]?.tvls?.[ch] || 0)).map((a) => a.app))].slice(0, 6);
  const else_ = DM.d.chains.filter((c) => c !== ch).map((c) => ({ c, n: lgActs(tok, c).length })).filter((x) => x.n);
  return { acts, borrow, loop, best, not, else: else_, swap: lgSwapTo(tok, ch).length > 0, bridge: lgSame(tok, 'USDC') && DM.d.chains.some((c) => c !== ch && lgOn(c).has('USDC')) }; }
function lgAdd(parentId, o, val) { const p = lgNode(parentId), C = lgCalc(), pr = C.R.get(parentId); if (!p || !pr || !pr.out) return null; lgSnap();
  const n = { id: lgId(), k: o, from: [parentId], amt: null }; if (o === 'swap') n.to = val || (lgSwapTo(pr.out.tok, pr.out.ch).find((s) => lgUsdTok(s) !== lgUsdTok(pr.out.tok)) || lgSwapTo(pr.out.tok, pr.out.ch)[0]);
  else if (o === 'bridge') n.to = val || DM.d.chains.find((c) => c !== pr.out.ch && lgOn(c).has('USDC')); else n.aid = val;
  const pos = lgPlace(p); n.x = pos.x; n.y = pos.y; LG.nodes.push(n); LG.pick = null; return n; }
/* a new block goes right of its parent, below anything already there */
function lgPlace(p) { const x = (p.x || 0) + LGW + 64, h = (n) => { const el = document.querySelector(`.lgo-n[data-lgn="${n.id}"]`); return el ? el.offsetHeight : 240; };
  let y = p.y || 0; const col = LG.nodes.filter((n) => n !== p && Math.abs((n.x || 0) - x) < LGW); let moved = true; while (moved) { moved = false; for (const n of col) if (y < (n.y || 0) + h(n) + 24 && y + 200 > (n.y || 0)) { y = (n.y || 0) + h(n) + 24; moved = true; } } return { x, y }; }
function lgBest(id) { const C = lgCalc(), r = C.R.get(id); if (!r || !r.out) return null; const O = lgOpts(r.out.tok, r.out.ch); return O.best ? lgAdd(id, 'act', O.best.a.id) : null; }
/* fill in: the best next app (lower or medium risk first), again while a coin comes out, at most three, never a coin twice */
function lgFill(id) { let cur = id, k = 0; const seen = new Set(); lgSnap(); const u = LG.undo.length;
  while (cur && k < 3) { const C = lgCalc(), r = C.R.get(cur); if (!r || !r.out || seen.has(r.out.tok)) break; seen.add(r.out.tok); const O = lgOpts(r.out.tok, r.out.ch), b = O.best; if (!b) break; const n = lgAdd(cur, 'act', b.a.id); if (!n) break; cur = n.id; k++; }
  LG.undo.length = u; if (!k) LG.undo.pop(); return k; }
const lgLeaf = () => { const D = lgDfs(), C = lgCalc(); for (let i = D.length - 1; i >= 0; i--) { const r = C.R.get(D[i].id); if (r && r.out && !lgKids(D[i].id).length) return D[i].id; } return null; };
/* a suggested path as blocks (dollars from another chain: the start there and Circle's bridge) */
function lgFromPath(p, extra) { const home = dmHome(p.fam), st = DM.d.start, usdAway = p.fam === 'USD' && home !== p.chain && st[home] && st[home].USD, sCh = usdAway ? home : p.chain, sym = (st[sCh] || {})[p.fam] || 'USDC', px = lgPx(sym, sCh) || 1;
  lgSnap(); const N = [], x0 = 0, y0 = 0; let prev = { id: lgId(), k: 'start', sym, ch: sCh, amt: +(DM.amt / px).toPrecision(6), from: [], x: x0, y: y0 }; N.push(prev);
  const push = (o) => { const n = { id: lgId(), from: [prev.id], amt: null, x: prev.x + LGW + 64, y: y0, ...o }; N.push(n); prev = n; };
  if (usdAway) push({ k: 'bridge', to: p.chain });
  /* the coin in hand at each step: an app that does not take it (a dollar pool reached from USDC) gets the swap in front */
  let cur = sym, cCh = p.chain; const into = (a) => { if (!a || a.ins.some((t) => lgSame(t, cur))) return; const to = a.ins.find((t) => lgPx(t, cCh) != null); if (to) { push({ k: 'swap', to }); cur = to; } };
  for (const s of p.steps) { if (s.act === 'swap') { if (!s.half) { push({ k: 'swap', to: s.to }); cur = s.to; } } else if (s.act === 'loop') push({ k: 'loop', aid: s.id }); else if (s.id) { const a = DM.A.get(s.id); into(a); push({ k: 'act', aid: s.id }); if (a && a.out) cur = a.out; } }
  if (extra) { const a = DM.A.get(extra); into(a); push({ k: 'act', aid: extra }); }
  LG.nodes = N; LG.pick = null; LG.view = { x: 24, y: 24, k: 1 }; LG.fit = true; lgSave(); }
/* ---------- words ---------- */
const lgUsd = (v) => `${v < 0 ? '−' : ''}$${Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: Math.abs(v) < 100 ? 2 : 0, minimumFractionDigits: Math.abs(v) < 100 ? 2 : 0 })}`;
const lgU = (v) => (v == null ? '' : v >= 1000 ? v.toLocaleString('en-US', { maximumFractionDigits: 2 }) : v >= 1 ? v.toLocaleString('en-US', { maximumFractionDigits: 4 }) : v.toPrecision(4));
const lgSign = (v, d = 2) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}%`;
const LG_ERR = { noin: ['Nothing flows in: join it to a block', 'ไม่มีอะไรไหลเข้า: ลากเส้นจากบล็อกอื่นมาต่อ'], mixed: ['Two different coins flow in; only the first is used', 'มีสองเหรียญไหลเข้า ใช้ได้แค่เหรียญแรก'], noto: ['Pick a coin to swap to', 'เลือกเหรียญที่จะสลับไป'],
  nobridge: ['Circle\'s bridge moves only USDC: swap to USDC first', 'บริดจ์ของ Circle ย้ายได้แค่ USDC: สลับเป็น USDC ก่อน'], gone: ['This pool is no longer listed (closed or too small)', 'pool นี้ไม่อยู่ในรายการแล้ว (ปิดหรือเล็กเกินไป)'],
  chain: ['This app is on another chain than the coin flowing in', 'แอปนี้อยู่คนละเชนกับเหรียญที่ไหลเข้า'], takes: ['This app does not take the coin flowing in', 'แอปนี้ไม่รับเหรียญที่ไหลเข้ามา'], noloop: ['This coin cannot be looped here', 'วนกู้เหรียญนี้ที่นี่ไม่ได้'], nopx: ['No price for this coin', 'ไม่มีราคาของเหรียญนี้'] };
function lgWhy(a, w, r) { if (w === 'cctp') return XL('Circle\'s own bridge (CCTP): burned on one chain, minted on the other; no bridge fee, gas on both sides', 'บริดจ์ของ Circle เอง (CCTP): เผาบนเชนหนึ่ง สร้างใหม่อีกเชน · ไม่มีค่าบริดจ์ เสียแค่ค่า gas สองฝั่ง');
  if (w === 'liq') return r && r.n.k === 'borrow' ? XL(`Borrowing ${(r.lt * 100).toFixed(0)}% of its value (up to ${(r.max * 100).toFixed(0)}% allowed): liquidated if ${dmTok(r.in.tok)} falls about ${(100 * (1 - r.lt / r.max)).toFixed(0)}% against ${dmTok(a.coll.debt)}`, `กู้ ${(r.lt * 100).toFixed(0)}% ของมูลค่า (กู้ได้สูงสุด ${(r.max * 100).toFixed(0)}%) ถูกบังคับขายถ้า ${dmTok(r.in.tok)} ลงราว ${(100 * (1 - r.lt / r.max)).toFixed(0)}% เทียบกับ ${dmTok(a.coll.debt)}`)
    : XL(`Borrowing in a loop (×${(r ? r.lev : 1).toFixed(2)}): loses money if the borrow rate (${a.coll.borrow.toFixed(1)}%) rises above what the coin earns; liquidated if it falls ${(100 * (1 - LG_SAFE)).toFixed(0)}% against the loan`, `วนกู้ (×${(r ? r.lev : 1).toFixed(2)}): ขาดทุนถ้าดอกกู้ (${a.coll.borrow.toFixed(1)}%) สูงกว่าดอกของเหรียญ · ถูกบังคับขายถ้าราคาลง ${(100 * (1 - LG_SAFE)).toFixed(0)}% เทียบกับหนี้`);
  const t = lgTok((a.ins || [])[0], a.chain) || {}, p = { id: 'lg:' + a.id, fam: t.fam || 'USD', chain: a.chain, apy: a.apy, base: a.base, rew: a.rew, steps: [{ id: a.id, app: a.app, act: a.act, in: a.ins, out: a.out }], risk: 'mid', score: 2, why: [] };
  try { return dmWhy(p, w); } catch (e) { return w; } }
const lgIcon = (k) => ({ start: '◎', swap: '⇄', bridge: '↗', borrow: '⤓', loop: '↻' }[k] || '▣');
/* ---------- drawing ---------- */
function lgTitle(n, r) { if (n.k === 'start') return XL('Start', 'เริ่ม'); if (n.k === 'swap') return XL('Swap', 'สลับเหรียญ'); if (n.k === 'bridge') return XL('Move chain (CCTP)', 'ย้ายเชน (CCTP)');
  const a = r.a; if (!a) return XL('App', 'แอป'); return `${dmApp(a.app)}`; }
const lgSel = (f, opts, cur) => `<select data-lgf="${f}">${opts.map(([v, l, dis]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}${dis ? ' disabled' : ''}>${esc(l)}</option>`).join('')}</select>`;
function lgAmtHTML(n, r) { const avail = r.in ? r.in.avail || 0 : 0, v = r.usd;
  return `<label class="lgo-l">${esc(XL('Amount (value)', 'มูลค่าที่ลง'))}<span class="mut">${esc(XL(`of ${lgUsd(avail)}`, `จาก ${lgUsd(avail)}`))}</span></label>
    <div class="lgo-amt"><span class="lgo-cur">$</span><input data-lgf="amt" inputmode="decimal" value="${v ? +v.toFixed(2) : 0}" aria-label="${esc(XL('Amount in dollars', 'มูลค่าเป็นดอลลาร์'))}"><span class="lgo-pc">${[25, 50, 100].map((p) => `<button type="button" data-lgpct="${p}"${n.amt == null && p === 100 ? ' aria-pressed="true"' : ''}>${p === 100 ? esc(XL('All', 'ทั้งหมด')) : p + '%'}</button>`).join('')}</span></div>
    ${r.in && r.in.units != null ? `<small class="mut">≈ ${lgU(r.in.units)} ${esc(dmTok(r.in.tok))}</small>` : ''}`; }
function lgBodyHTML(n, r) { const d = DM.d;
  if (n.k === 'start') { const S = lgStarts(), cur = S.flatMap((g) => g.items).find((x) => x.s === n.sym), chs = cur ? cur.chs : [n.ch];
    return `<label class="lgo-l">${esc(XL('Asset', 'สินทรัพย์'))}</label><select data-lgf="sym">${S.map((g) => `<optgroup label="${esc(XL(...g.lab))}">${g.items.map((x) => `<option value="${esc(x.s)}"${x.s === n.sym ? ' selected' : ''}>${esc(dmTok(x.s))}</option>`).join('')}</optgroup>`).join('')}</select>
      <label class="lgo-l">${esc(XL('On', 'อยู่บน'))}</label>${lgSel('ch', chs.map((c) => [c, c]), n.ch)}
      <label class="lgo-l">${esc(XL('Amount', 'จำนวน'))}</label><div class="lgo-amt"><input data-lgf="amt" inputmode="decimal" value="${+n.amt || 0}"><span class="lgo-cur">${esc(dmTok(n.sym))}</span></div>
      <small class="mut">${r.err === 'nopx' ? esc(XL(...LG_ERR.nopx)) : '≈ ' + lgUsd(r.usd)}${r.own ? ` · ${esc(XL(`earns ${dmPct(r.rate)} on its own`, `ได้ดอกในตัว ${dmPct(r.rate)}`))}` : ''}</small>`; }
  if (!r.in) return '';
  const from = `<p class="lgo-from">${esc(XL('In', 'เข้า'))}: <b>${esc(dmTok(r.in.tok))}</b> ${esc(XL('on', 'บน'))} ${esc(r.in.ch)}</p>`;
  if (n.k === 'swap') { const to = lgSwapTo(r.in.tok, r.in.ch), pt = n.to && lgPx(n.to, r.in.ch), pf = lgPx(r.in.tok, r.in.ch);
    return `${from}${lgAmtHTML(n, r)}<label class="lgo-l">${esc(XL('To', 'เป็น'))}</label>${lgSel('to', to.map((s) => [s, dmTok(s)]), n.to)}
      ${pt ? `<div class="lgo-est"><span>${esc(XL('You get about', 'จะได้ประมาณ'))}</span><b>${lgU(r.out.usd / pt)} ${esc(dmTok(n.to))}</b><small>${esc(XL(`swap fee ${(r.fee * 100).toFixed(2)}%`, `ค่าสลับ ${(r.fee * 100).toFixed(2)}%`))}${pf ? ` · 1 ${esc(dmTok(r.in.tok))} ≈ ${lgU(pf / pt)} ${esc(dmTok(n.to))}` : ''}</small></div>` : ''}${pt ? lgDepthHTML(r, n.to) : ''}`; }
  if (n.k === 'bridge') { const to = d.chains.filter((c) => c !== r.in.ch && lgOn(c).has('USDC'));
    return `${from}${lgAmtHTML(n, r)}<label class="lgo-l">${esc(XL('To chain', 'ไปเชน'))}</label>${lgSel('to', to.map((c) => [c, c]), n.to)}
      <div class="lgo-est"><span>${esc(XL('Arrives', 'ถึงปลายทาง'))}</span><b>${lgU(r.usd)} USDC</b><small>${esc(XL(`no bridge fee · gas ≈ ${lgUsd(lgTx(r.in.ch) + lgTx(n.to))}${r.in.ch === 'Ethereum' ? ' · about 15–20 minutes from Ethereum' : ' · minutes'}`, `ไม่มีค่าบริดจ์ · ค่า gas ≈ ${lgUsd(lgTx(r.in.ch) + lgTx(n.to))}${r.in.ch === 'Ethereum' ? ' · จาก Ethereum ใช้ราว 15–20 นาที' : ' · ไม่กี่นาที'}`))}</small></div>`; }
  const a = r.a; if (!a) return from;
  if (n.k === 'act') { const O = lgActs(r.in.tok, r.in.ch).sort((x, y) => y.apy - x.apy);
    return `${from}<label class="lgo-l">${esc(XL('App', 'แอป'))}</label>${lgSel('aid', O.map((x) => [x.id, `${dmApp(x.app)} · ${dmAct(x.act)} · ${dmPct(x.apy)}${x.out ? ' → ' + dmTok(x.out) : ''}`]), n.aid)}
      ${lgAmtHTML(n, r)}
      <div class="lgo-est"><span>${esc(XL('Rate', 'ดอก'))}</span><b class="up">${dmPct(a.apy)}</b><small>${esc(XL(`base ${dmPct(a.base)} · incentives ${dmPct(a.rew)} · pool ${dmUsd(a.tvl)}`, `ดอกจริง ${dmPct(a.base)} · แจก ${dmPct(a.rew)} · pool ${dmUsd(a.tvl)}`))}${a.now != null ? ` · ${esc(XL(`30-day average; today ${dmPct(a.now)}`, `เฉลี่ย 30 วัน · วันนี้ ${dmPct(a.now)}`))}` : ''}${r.half ? ` · ${esc(XL(`takes ${a.ins.map(dmTok).join(' + ')}: half is swapped`, `รับ ${a.ins.map(dmTok).join(' + ')}: สลับครึ่งหนึ่ง`))}` : ''}${a.meta && !/^For /.test(a.meta) ? ` · ${esc(a.meta)}` : ''}</small></div>`; }
  if (n.k === 'borrow') { const O = lgColl(r.in.tok, r.in.ch);
    return `${from}<label class="lgo-l">${esc(XL('Market', 'ตลาดกู้'))}</label>${lgSel('aid', O.map((x) => [x.id, `${dmApp(x.app)} · ${XL('borrow', 'กู้')} ${dmTok(x.coll.debt)} · ${x.coll.borrow.toFixed(1)}% · ${XL('max', 'สูงสุด')} ${(x.coll.ltv * 100).toFixed(0)}%`]), n.aid)}
      ${lgAmtHTML(n, r)}<label class="lgo-l">${esc(XL('Borrow, % of the collateral', 'กู้ กี่ % ของหลักประกัน'))}<span class="mut">${esc(XL(`max ${(r.max * 100).toFixed(0)}%`, `สูงสุด ${(r.max * 100).toFixed(0)}%`))}</span></label>
      <div class="lgo-amt"><input data-lgf="lt" inputmode="decimal" value="${(r.lt * 100).toFixed(0)}"><span class="lgo-cur">%</span></div>
      <div class="lgo-est"><span>${esc(XL('You borrow', 'ได้เงินกู้'))}</span><b>${lgUsd(r.debt)} ${esc(dmTok(a.coll.debt))}</b><small>${esc(XL(`at ${a.coll.borrow.toFixed(1)}% a year`, `ดอกกู้ ${a.coll.borrow.toFixed(1)}% ต่อปี`))}</small></div>${lgLiqHTML(r.liq)}`; }
  if (n.k === 'loop') { const O = lgColl(r.in.tok, r.in.ch).filter((x) => lgLoopOk(x, r.in.tok, r.in.ch));
    return `${from}<label class="lgo-l">${esc(XL('Market', 'ตลาดกู้'))}</label>${lgSel('aid', O.map((x) => [x.id, `${dmApp(x.app)} · ${XL('borrow', 'กู้')} ${dmTok(x.coll.debt)} · ${x.coll.borrow.toFixed(1)}%`]), n.aid)}
      ${lgAmtHTML(n, r)}<div class="lgo-est"><span>${esc(XL('Extra from the loop', 'ได้เพิ่มจากการวน'))}</span><b class="${r.rate >= 0 ? 'up' : 'dn'}">${lgSign(r.rate)}</b><small>${esc(XL(`×${r.lev.toFixed(2)} at half the ${(a.coll.ltv * 100).toFixed(0)}% allowed · borrow ${a.coll.borrow.toFixed(1)}%`, `×${r.lev.toFixed(2)} ที่ครึ่งหนึ่งของ ${(a.coll.ltv * 100).toFixed(0)}% ที่กู้ได้ · ดอกกู้ ${a.coll.borrow.toFixed(1)}%`))}</small></div>${lgLiqHTML(r.liq)}`; }
  return from; }
function lgLiqHTML(L) { if (!L) return ''; const p = (x) => (x * 100).toFixed(0) + '%', c = dmTok(L.coll), d = dmTok(L.debt);
  const t = L.mode === 'rel' ? XL(`Liquidated if ${c} falls ${p(L.drop)} against ${d}`, `โดนชำระบัญชีถ้า ${c} ลดลง ${p(L.drop)} เทียบกับ ${d}`)
    : L.mode === 'rise' ? XL(`Liquidated if ${d} rises ${p(L.rise)} against ${c}`, `โดนชำระบัญชีถ้า ${d} ขึ้น ${p(L.rise)} เทียบกับ ${c}`)
    : XL(`Liquidated if ${c} falls ${p(L.drop)}${L.at ? ` (to about ${lgUsd(L.at)})` : ''} with ${d} steady`, `โดนชำระบัญชีถ้า ${c} ลดลง ${p(L.drop)}${L.at ? ` (เหลือราว ${lgUsd(L.at)})` : ''} โดย ${d} ราคาเท่าเดิม`);
  return `<p class="lgo-liq${L.drop < 0.25 ? ' near' : ''}">⚠ ${esc(t)}<small>${esc(XL("at the market's max LTV; the real line is a little further", 'คิดที่ LTV สูงสุดของตลาด เส้นจริงไกลกว่านี้เล็กน้อย'))}</small></p>`; }
function lgDepthHTML(r, to) { if (r.impact != null && r.impact < LG_IMPACT) return ''; const t = dmTok(to);
  const msg = r.impact == null ? XL(`No pool for ${t} on ${r.in.ch} in the data: check the quote before swapping`, `ไม่เห็นพูลของ ${t} บน ${r.in.ch} ในข้อมูล ดูราคาที่ได้จริงก่อนสลับ`)
    : XL(`${lgUsd(r.usd)} against the biggest ${r.pair ? 'pool for this pair' : `pool with ${t}`} seen (${dmUsd(r.depth)}): the price may move up to about ${(r.impact * 100).toFixed(1)}%. Use an aggregator and check the quote`,
      `${lgUsd(r.usd)} เทียบกับ${r.pair ? 'พูลคู่นี้' : `พูลที่มี ${t}`}ที่ใหญ่สุดที่เห็น (${dmUsd(r.depth)}) ราคาอาจขยับได้ถึงราว ${(r.impact * 100).toFixed(1)}% ใช้ aggregator และดูราคาที่ได้จริงก่อน`);
  return `<p class="lgo-liq${r.impact != null && r.impact >= 0.02 ? ' near' : ''}">⚠ ${esc(msg)}</p>`; }
function lgNodeHTML(n, r, i, C) { const desk = lgDesk(), lv = ['act', 'borrow', 'loop'].includes(n.k) && r.a ? lgLvl(r.rk) : null, a = r.a, url = a && DM.d.apps[a.app] && DM.d.apps[a.app].url;
  const why = !r.err && r.why && r.why.length ? r.why.filter((w) => !(w === 'liq' && r.liq)).slice(0, 3).map((w) => lgWhy(a || {}, w, r)).filter((t) => t && t !== 'cctp') : [];
  const days = LG.days, gain = r.sim, out = r.out && !r.err ? r.out : null;
  return `<div class="lgo-n k-${n.k}${r.err ? ' bad' : ''}${lv ? ' r-' + lv : ''}" data-lgn="${n.id}"${desk ? ` style="left:${n.x || 0}px;top:${n.y || 0}px"` : ''}>
    ${desk && n.k !== 'start' ? '<i class="lgo-pi"></i>' : ''}${desk && out ? `<i class="lgo-po" data-lgport="${n.id}" title="${esc(XL('Drag onto another block to join', 'ลากไปวางบนบล็อกอื่นเพื่อต่อ'))}"></i>` : ''}
    <div class="lgo-h"${desk ? ` data-lgdrag="${n.id}"` : ''}><span class="lgo-no">${i}</span>${a ? dmLogo(a.app, 'sm') : `<span class="lgo-ic">${lgIcon(n.k)}</span>`}<span class="lgo-tt"><b>${esc(lgTitle(n, r))}</b>${a || lv ? `<span class="lgo-sub">${a ? `<span class="lgo-k">${esc(n.k === 'borrow' ? XL('Borrow', 'กู้') : n.k === 'loop' ? dmAct('loop') : dmAct(a.act))}</span>` : ''}${lv ? `<span class="dm-risk r-${lv}">${esc(XL(...DMR[lv]))}</span>` : ''}</span>` : ''}</span>
      <button type="button" class="icon-btn lgo-x" data-lgdel="${n.id}" aria-label="${esc(XL('Remove block', 'ลบบล็อก'))}">✕</button></div>
    <div class="lgo-b">${lgBodyHTML(n, r)}
      ${r.err && r.err !== 'nopx' ? `<p class="lgo-err">${esc(XL(...LG_ERR[r.err]))}</p>` : ''}
      ${why.length ? `<ul class="lgo-why">${why.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
      ${!r.err && (r.rate || r.cost) ? `<p class="lgo-res"><span>${esc(XL('A year', 'ต่อปี'))} <b class="num ${r.yr >= 0 ? 'up' : 'dn'}">${r.yr >= 0 ? '+' : ''}${lgUsd(r.yr)}</b></span>${r.simR != null ? `<span>${esc(XL(`last ${days}d`, `${days} วันที่ผ่านมา`))} <b class="num ${gain >= 0 ? 'up' : 'dn'}">${gain >= 0 ? '+' : ''}${lgUsd(gain)}</b>${r.hist ? '' : '<sup title="no history: today\'s rate">*</sup>'}</span>` : ''}${r.cost ? `<span class="mut">${esc(XL('in + out', 'ค่าเข้า-ออก'))} ${lgUsd(r.cost)}</span>` : ''}</p>` : ''}
      ${url ? `<a class="lgo-open" href="${esc(url)}" target="_blank" rel="noopener">${esc(XL('Open app ↗', 'เปิดแอป ↗'))}</a>` : ''}</div>
    ${out ? `<div class="lgo-out"><span>${esc(XL('Out', 'ออก'))}</span><b>${esc(dmTok(out.tok))}</b><span class="num">${lgUsd(out.usd)}</span>${out.ch !== (r.in || {}).ch && r.in ? `<span class="dm-tag ch">${esc(out.ch)}</span>` : ''}${r.idle > 0.005 && lgKids(n.id).length ? `<span class="mut">· ${esc(XL(`${lgUsd(r.idle)} left here`, `เหลือไว้ ${lgUsd(r.idle)}`))}</span>` : ''}</div>`
      : !r.err && n.k !== 'start' ? `<div class="lgo-out end"><span>${esc(XL('Stays in the app, earning', 'ฝากอยู่ในแอป รับดอก'))}</span></div>` : ''}
    ${out ? `<div class="lgo-f"><button type="button" class="btn sm" data-lgadd="${n.id}" aria-expanded="${LG.pick === n.id}">${esc(XL('+ Add block', '+ ต่อบล็อก'))}</button><button type="button" class="btn sm ghost" data-lgbest="${n.id}">${esc(XL('★ Best next', '★ แนะนำถัดไป'))}</button></div>` : ''}
    ${LG.pick === n.id && out ? lgPickHTML(n, r) : ''}</div>`; }
function lgPickHTML(n, r) { const O = lgOpts(r.out.tok, r.out.ch), q = LG.pq.trim().toLowerCase(), hit = (s) => !q || s.toLowerCase().includes(q), tok = dmTok(r.out.tok), ch = r.out.ch;
  const row = (k, v, main, sub, lv, star) => `<button type="button" class="lgo-o${star ? ' best' : ''}" data-lgopt="${k}|${esc(v)}">${star ? `<span class="lgo-star">★ ${esc(XL('Best', 'แนะนำ'))}</span>` : ''}<b>${main}</b><small>${sub}</small>${lv ? `<span class="dm-risk r-${lv}">${esc(XL(...DMR[lv]))}</span>` : ''}</button>`;
  const acts = O.acts.filter((o) => hit(dmApp(o.a.app) + ' ' + dmAct(o.a.act) + ' ' + (o.a.out || '')));
  return `<div class="lgo-pk" role="dialog" aria-label="${esc(XL('Add a block', 'ต่อบล็อก'))}"><div class="lgo-pkh"><b>${esc(XL(`What ${tok} on ${ch} can do`, `${tok} บน ${ch} ทำอะไรต่อได้`))}</b><input data-lgpq placeholder="${esc(XL('Search apps', 'ค้นหาแอป'))}" value="${esc(LG.pq)}"></div>
    <div class="lgo-pkl">${acts.length ? `<p class="lgo-pg">${esc(XL(`Apps that take ${tok} (${O.acts.length})`, `แอปที่รับ ${tok} (${O.acts.length})`))}</p>${acts.slice(0, 40).map((o) => row('act', o.a.id, `${dmLogo(o.a.app, 'sm')}${esc(dmApp(o.a.app))} · ${esc(dmAct(o.a.act))}`, `${dmPct(o.rate)}${o.a.out ? ' → ' + esc(dmTok(o.a.out)) : ''}${o.a.ins.length > 1 ? ' · ' + esc(o.a.ins.map(dmTok).join(' + ')) : ''} · ${dmUsd(o.a.tvl)}${o.a.kyc ? ' · KYC' : ''}`, o.lv, O.best && o.a.id === O.best.a.id)).join('')}` : ''}
      ${O.loop.length && hit('loop วนกู้') ? `<p class="lgo-pg">${esc(XL('Loop', 'วนกู้'))}</p>${O.loop.slice(0, 6).map((o) => row('loop', o.a.id, `${dmLogo(o.a.app, 'sm')}${esc(dmApp(o.a.app))} · ${esc(XL('loop', 'วนกู้'))}`, `${lgSign(o.rate)} · ${esc(XL('borrow', 'กู้'))} ${esc(dmTok(o.a.coll.debt))} ${o.a.coll.borrow.toFixed(1)}%`, 'high')).join('')}` : ''}
      ${O.borrow.length && hit('borrow กู้') ? `<p class="lgo-pg">${esc(XL(`Borrow against ${tok}`, `ค้ำ ${tok} แล้วกู้`))}</p>${O.borrow.slice(0, 8).map((o) => row('borrow', o.a.id, `${dmLogo(o.a.app, 'sm')}${esc(dmApp(o.a.app))} · ${esc(XL('borrow', 'กู้'))} ${esc(dmTok(o.a.coll.debt))}`, `${o.a.coll.borrow.toFixed(1)}% · ${esc(XL('max', 'สูงสุด'))} ${(o.a.coll.ltv * 100).toFixed(0)}%`, o.lv)).join('')}` : ''}
      <p class="lgo-pg">${esc(XL('Swap or move', 'สลับหรือย้าย'))}</p>
      ${O.swap ? row('swap', '', `⇄ ${esc(XL('Swap', 'สลับเหรียญ'))}`, esc(XL(`${tok} to another coin on ${ch}`, `${tok} เป็นเหรียญอื่นบน ${ch}`))) : ''}
      ${O.bridge ? row('bridge', '', `↗ ${esc(XL('Move to another chain', 'ย้ายไปเชนอื่น'))}`, esc(XL('Circle\'s bridge (CCTP), no bridge fee', 'บริดจ์ของ Circle (CCTP) ไม่มีค่าบริดจ์'))) : `<div class="lgo-o off"><b>↗ ${esc(XL('Move to another chain', 'ย้ายไปเชนอื่น'))}</b><small>${esc(XL('only USDC moves on Circle\'s bridge: swap to USDC first', 'ย้ายได้แค่ USDC ผ่านบริดจ์ของ Circle: สลับเป็น USDC ก่อน'))}</small></div>`}
      ${O.else.length || O.not.length ? `<p class="lgo-pg">${esc(XL('Not possible from here', 'ต่อจากตรงนี้ไม่ได้'))}</p>` : ''}
      ${O.else.map((x) => `<div class="lgo-o off"><b>${esc(XL(`${x.n} app${x.n > 1 ? 's' : ''} on ${x.c}`, `${x.n} แอปบน ${x.c}`))}</b><small>${esc(XL(`take ${tok} there: move it first`, `รับ ${tok} ที่นั่น: ต้องย้ายเชนก่อน`))}</small></div>`).join('')}
      ${O.not.map((s) => `<div class="lgo-o off">${dmLogo(s, 'sm')}<b>${esc(dmApp(s))}</b><small>${esc(XL(`does not take ${tok}`, `ไม่รับ ${tok}`))}</small></div>`).join('')}</div></div>`; }
function lgStartHTML() { const S = lgStarts();
  return `<div class="lgo-empty"><h3>${esc(XL('Start with what you hold', 'เริ่มจากสินทรัพย์ที่มี'))}</h3><p class="mut sm">${esc(XL('Pick an asset; then add blocks one by one. Only apps that really take the coin are offered.', 'เลือกสินทรัพย์ตั้งต้น แล้วต่อบล็อกทีละขั้น · มีให้เลือกเฉพาะแอปที่รับเหรียญนั้นจริง'))}</p>
    ${S.map((g) => `<div class="lgo-sg"><span class="lgo-sgl">${esc(XL(...g.lab))}</span><div class="lgo-sgi">${g.items.map((x) => `<button type="button" class="chip np" data-lgstart="${esc(x.s)}|${esc(x.chs[0])}">${esc(dmTok(x.s))}${x.chs.length > 1 ? ` <span class="mut">${x.chs.length}</span>` : ` <span class="mut">${esc(x.chs[0])}</span>`}</button>`).join('')}</div></div>`).join('')}
    <p class="mut sm">${esc(XL('Or open a suggested path as blocks from the Suggested tab.', 'หรือเปิดเส้นทางที่แนะนำเป็นบล็อกได้จากแท็บ แนะนำ'))}</p></div>`; }
function lgSumHTML(C) { const days = LG.days;
  return `<div class="lgo-sum"><div><span>${esc(XL('Put in', 'ลงทุน'))}</span><b class="num">${lgUsd(C.v0)}</b></div>
    <div><span>${esc(XL('A year (before costs)', 'ต่อปี (ก่อนหักค่าใช้จ่าย)'))}</span><b class="num ${C.yr >= 0 ? 'up' : 'dn'}">${C.yr >= 0 ? '+' : ''}${lgUsd(C.yr)}</b><small>${lgSign(C.gross)}</small></div>
    <div><span>${esc(XL(`Costs (in + out, held ${days}d)`, `ค่าใช้จ่าย (เข้า-ออก ถือ ${days} วัน)`))}</span><b class="num">${lgUsd(C.cost)}</b><small>−${C.off.toFixed(2)}%</small></div>
    <div class="lgo-net"><span>${esc(XL('Net, a year', 'สุทธิต่อปี'))}</span><b class="num ${C.net >= 0 ? 'up' : 'dn'}">${lgSign(C.net)}</b></div>
    <div><span>${esc(XL(`Last ${days} days, after costs`, `${days} วันที่ผ่านมา หลังหักค่าใช้จ่าย`))}</span><b class="num ${C.simNet >= 0 ? 'up' : 'dn'}">${C.simNet >= 0 ? '+' : ''}${lgUsd(C.simNet)}</b>${C.nohist ? `<small>* ${esc(XL('some at today\'s rate', 'บางบล็อกใช้ดอกวันนี้'))}</small>` : ''}</div>
    ${C.risk ? `<div><span>${esc(XL('Risk', 'ความเสี่ยง'))}</span><span class="dm-risk r-${C.risk}">${esc(XL(...DMR[C.risk]))}</span></div>` : ''}
    ${C.bad ? `<p class="lgo-err">${esc(XL(`${C.bad} block${C.bad > 1 ? 's' : ''} not counted: fix or remove ${C.bad > 1 ? 'them' : 'it'}`, `${C.bad} บล็อกยังไม่ถูกนับ: แก้หรือลบออก`))}</p>` : ''}</div>`; }
function lgHTML() { const C = lgCalc(), D = lgDfs(), desk = lgDesk(), idx = new Map(D.map((n, i) => [n.id, i + 1]));
  const tools = `<div class="lgo-tools"><div class="seg sm">${LG_DAYS.map((x) => `<button type="button" data-lgdays="${x}" aria-pressed="${LG.days === x}">${esc(XL(`${x}d`, `${x} วัน`))}</button>`).join('')}</div>
    ${LG.nodes.length ? `<button type="button" class="btn sm" data-lgfill>${esc(XL('★ Fill in the best route', '★ เติมเส้นทางที่ดีที่สุด'))}</button>` : ''}
    ${LG.nodes.length ? `<button type="button" class="btn sm ghost" data-lgnewstart>${esc(XL('+ Another asset', '+ สินทรัพย์ตั้งต้นอีกตัว'))}</button>` : ''}
    <button type="button" class="btn sm ghost" data-lgundo${LG.undo.length ? '' : ' disabled'}>${esc(XL('Undo', 'ย้อนกลับ'))}</button>
    ${LG.nodes.length ? `<button type="button" class="btn sm ghost" data-lgsave>${esc(XL('Save', 'บันทึก'))}</button><button type="button" class="btn sm ghost" data-lgshare>${esc(XL('Copy link', 'คัดลอกลิงก์'))}</button><button type="button" class="btn sm ghost" data-lgclear>${esc(XL('Clear', 'ล้าง'))}</button>` : ''}
    ${desk && LG.nodes.length ? `<span class="lgo-zoom"><button type="button" class="icon-btn" data-lgzoom="out" aria-label="${esc(XL('Zoom out', 'ย่อ'))}">−</button><button type="button" class="icon-btn" data-lgzoom="in" aria-label="${esc(XL('Zoom in', 'ขยาย'))}">+</button><button type="button" class="icon-btn" data-lgzoom="fit" aria-label="${esc(XL('Fit', 'พอดีจอ'))}">⤢</button></span>` : ''}
    ${LG.msg ? `<span class="lgo-msg">${esc(LG.msg)}</span>` : ''}</div>`;
  let body;
  if (!LG.nodes.length) body = lgStartHTML();
  else if (desk) body = `<div class="lgo-cv" id="lgCv"><div class="lgo-w" id="lgW" style="transform:translate(${LG.view.x}px,${LG.view.y}px) scale(${LG.view.k})"><svg class="lgo-e" id="lgE" width="1" height="1"></svg>${D.map((n) => lgNodeHTML(n, C.R.get(n.id), idx.get(n.id), C)).join('')}</div>
    <p class="lgo-hint mut sm">${esc(XL('Drag a block by its top · drag the background to move · scroll to zoom · drag a right-hand dot onto a block to join', 'ลากหัวบล็อกเพื่อย้าย · ลากพื้นหลังเพื่อเลื่อน · เลื่อนลูกกลิ้งเพื่อซูม · ลากจุดด้านขวาไปวางบนบล็อกอื่นเพื่อต่อ'))}</p></div>`;
  else body = `<div class="lgo-st">${D.map((n, i) => { const r = C.R.get(n.id), p = (n.from || [])[0], prev = D[i - 1], joined = p && prev && prev.id === p, pr = p && C.R.get(p);
    return `${p ? `<div class="lgo-arr${joined ? '' : ' far'}">${joined ? '↓' : esc(XL(`from block ${idx.get(p)}`, `ต่อจากบล็อก ${idx.get(p)}`))} <span>${r && r.in ? `${lgUsd(r.usd)} ${esc(dmTok(r.in.tok))}` : ''}</span>${pr && (n.from || []).length > 1 ? ` <span class="mut">+ ${esc(XL('more', 'อื่น ๆ'))}</span>` : ''}</div>` : ''}${lgNodeHTML(n, r, i + 1, C)}`; }).join('')}</div>`;
  return `<section class="lgo${desk ? ' desk' : ''}" id="lg"><div class="lgo-top"><div><h2>${esc(XL('Build your own', 'ต่อเอง'))}</h2><p class="sub sm">${esc(XL('Blocks like Lego: each takes what the one before gives out. Values at DefiLlama prices; nothing here moves money.', 'ต่อบล็อกเหมือนเลโก้ บล็อกถัดไปรับสิ่งที่บล็อกก่อนหน้าให้ออกมา · มูลค่าตามราคา DefiLlama · หน้านี้ไม่ได้ทำธุรกรรมจริง'))}</p></div>${tools}</div>
    ${LG.nodes.length ? lgSumHTML(C) : ''}${body}
    ${LG.saved.length ? `<div class="lgo-saved"><h3>${esc(XL('Saved plans', 'แผนที่บันทึกไว้'))}</h3>${LG.saved.map((s, i) => `<div class="lgo-sv"><button type="button" class="link" data-lgload="${i}">${esc(s.name)}</button><span class="mut sm">${esc(lTime(s.t))}</span><button type="button" class="icon-btn" data-lgunsave="${i}" aria-label="${esc(XL('Remove', 'ลบ'))}">✕</button></div>`).join('')}</div>` : ''}</section>`; }
/* after a whole plan arrives (a suggested path, a link, a saved plan): zoom so it all shows */
function lgAfter() { lgEdges(); if (LG.fit && lgDesk()) { LG.fit = false; lgFit(); } }
function lgEdges() { const svg = $('#lgE'), w = $('#lgW'); if (!svg || !w) return; let W = 0, H = 0, s = '';
  const box = new Map([...w.querySelectorAll('.lgo-n')].map((el) => [el.dataset.lgn, { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight }]));
  for (const b of box.values()) { W = Math.max(W, b.x + b.w + 400); H = Math.max(H, b.y + b.h + 400); }
  for (const n of LG.nodes) for (const p of n.from || []) { const a = box.get(p), b = box.get(n.id); if (!a || !b) continue; const x1 = a.x + a.w, y1 = a.y + 26, x2 = b.x, y2 = b.y + 26, dx = Math.max(40, (x2 - x1) / 2);
    s += `<path d="M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}" class="lgo-ed"/>`; }
  if (LG.link) { const a = box.get(LG.link.from); if (a) s += `<path d="M${a.x + a.w},${a.y + 26} L${LG.link.x},${LG.link.y}" class="lgo-ed tmp"/>`; }
  svg.setAttribute('width', W); svg.setAttribute('height', H); svg.innerHTML = s; }
function lgView() { const w = $('#lgW'); if (w) w.style.transform = `translate(${LG.view.x}px,${LG.view.y}px) scale(${LG.view.k})`; }
function lgFit() { const cv = $('#lgCv'), w = $('#lgW'); if (!cv || !w) return; const els = [...w.querySelectorAll('.lgo-n')]; if (!els.length) return;
  const x0 = Math.min(...els.map((e) => e.offsetLeft)), y0 = Math.min(...els.map((e) => e.offsetTop)), x1 = Math.max(...els.map((e) => e.offsetLeft + e.offsetWidth)), y1 = Math.max(...els.map((e) => e.offsetTop + e.offsetHeight)), r = cv.getBoundingClientRect();
  const k = Math.max(0.35, Math.min(1, (r.width - 48) / (x1 - x0 || 1), (r.height - 48) / (y1 - y0 || 1))); LG.view = { k, x: 24 - x0 * k + Math.max(0, (r.width - 48 - (x1 - x0) * k) / 2), y: 24 - y0 * k }; lgView(); lgSave(); }
function lgDraw(keep) { const el = $('#lg'); if (!el) return; const y = scrollY, pk = LG.pick; el.outerHTML = lgHTML(); if (keep !== false) scrollTo(0, y); requestAnimationFrame(() => { lgAfter(); if (pk) { const q = document.querySelector('[data-lgpq]'); if (q && lgDesk()) q.focus({ preventScroll: true }); } }); lgSave(); }
const lgFlash = (m) => { LG.msg = m; clearTimeout(lgFlash.t); lgFlash.t = setTimeout(() => { LG.msg = ''; const e = $('.lgo-msg'); if (e) e.remove(); }, 2600); };
/* ---------- sharing: the plan in the link (#/defimap?lego=...) ---------- */
const lgB64 = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const lgUnB64 = (s) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));
const lgPack = () => lgB64(JSON.stringify({ v: 1, d: LG.days, n: LG.nodes.map((n) => [n.id, n.k, n.from || [], n.k === 'start' ? [n.sym, n.ch, n.amt] : [n.to || n.aid || null, n.amt, n.lt == null ? null : n.lt], Math.round(n.x || 0), Math.round(n.y || 0)]) }));
function lgUnpack(s) { const o = JSON.parse(lgUnB64(s)); if (!o || !Array.isArray(o.n)) throw new Error('bad plan');
  return { days: LG_DAYS.includes(o.d) ? o.d : 90, nodes: o.n.map(([id, k, from, f, x, y]) => { const n = { id: String(id), k: String(k), from: (from || []).map(String), x: +x || 0, y: +y || 0 };
    if (k === 'start') Object.assign(n, { sym: String(f[0]), ch: String(f[1]), amt: +f[2] || 0 }); else { if (k === 'swap' || k === 'bridge') n.to = f[0]; else n.aid = f[0]; n.amt = f[1] == null ? null : +f[1]; if (f[2] != null) n.lt = +f[2]; } return n; }).filter((n) => ['start', 'swap', 'bridge', 'act', 'borrow', 'loop'].includes(n.k)) }; }
function lgImport() { const m = location.hash.match(/[?&]lego=([\w-]+)/); if (!m) return false; try { const o = lgUnpack(m[1]); if (LG.nodes.length) lgSnap(); LG.nodes = o.nodes; LG.days = o.days; LG.seq = 1 + Math.max(0, ...LG.nodes.map((n) => +String(n.id).slice(1) || 0)); LG.view = { x: 24, y: 24, k: 1 }; LG.fit = true; DM.tab = 'lego'; lgSave(); lgFlash(XL('Plan opened from the link', 'เปิดแผนจากลิงก์แล้ว')); } catch (e) { lgFlash(XL('That link does not hold a plan', 'ลิงก์นี้ไม่มีแผน')); }
  history.replaceState(null, '', location.pathname + location.search + '#/defimap'); return true; }
/* ---------- events ---------- */
const lgOk = () => S.route === 'defimap' && DM.d && $('#lg');
document.addEventListener('click', (e) => { if (!lgOk()) return; let el;
  if ((el = e.target.closest('[data-lgstart]'))) { const [s, c] = el.dataset.lgstart.split('|'), px = lgPx(s, c) || 1; lgSnap(); LG.nodes = [{ id: lgId(), k: 'start', sym: s, ch: c, amt: +(1000 / px).toPrecision(4), from: [], x: 0, y: 0 }]; LG.pick = LG.nodes[0].id; LG.pq = ''; return lgDraw(); }
  if (e.target.closest('[data-lgnewstart]')) { lgSnap(); const y = Math.max(0, ...LG.nodes.map((n) => { const b = document.querySelector(`.lgo-n[data-lgn="${n.id}"]`); return (n.y || 0) + (b ? b.offsetHeight : 300); })) + 32;
    LG.nodes.push({ id: lgId(), k: 'start', sym: 'USDT', ch: 'Ethereum', amt: 1000, from: [], x: 0, y }); return lgDraw(); }
  if ((el = e.target.closest('[data-lgadd]'))) { const id = el.dataset.lgadd; LG.pick = LG.pick === id ? null : id; LG.pq = ''; return lgDraw(); }
  if ((el = e.target.closest('[data-lgopt]'))) { const host = el.closest('[data-lgn]'), [k, v] = el.dataset.lgopt.split('|'); if (!host) return; const n = lgAdd(host.dataset.lgn, k, v || undefined); lgDraw(); if (n && !lgDesk()) { const b = document.querySelector(`.lgo-n[data-lgn="${n.id}"]`); if (b) b.scrollIntoView({ behavior: 'smooth', block: 'center' }); } return; }
  if ((el = e.target.closest('[data-lgbest]'))) { const n = lgBest(el.dataset.lgbest); if (!n) lgFlash(XL('Nothing takes this coin here', 'ไม่มีแอปที่รับเหรียญนี้ตรงนี้')); return lgDraw(); }
  if (e.target.closest('[data-lgfill]')) { const from = LG.pick || lgLeaf(); const k = from ? lgFill(from) : 0; lgFlash(k ? XL(`Added ${k} block${k > 1 ? 's' : ''}`, `เติม ${k} บล็อก`) : XL('Nothing more to add from the last block', 'ต่อจากบล็อกสุดท้ายไม่ได้แล้ว')); return lgDraw(); }
  if ((el = e.target.closest('[data-lgdel]'))) { const id = el.dataset.lgdel; lgSnap(); const gone = new Set([id]); let more = true; while (more) { more = false; for (const n of LG.nodes) if (!gone.has(n.id) && (n.from || []).length && (n.from || []).every((p) => gone.has(p))) { gone.add(n.id); more = true; } }
    LG.nodes = LG.nodes.filter((n) => !gone.has(n.id)).map((n) => ({ ...n, from: (n.from || []).filter((p) => !gone.has(p)) })); if (gone.has(LG.pick)) LG.pick = null; if (gone.size > 1) lgFlash(XL(`Removed ${gone.size} blocks (and what followed)`, `ลบ ${gone.size} บล็อก (รวมที่ต่อจากมัน)`)); return lgDraw(); }
  if (e.target.closest('[data-lgundo]')) { const s = LG.undo.pop(); if (s) { LG.nodes = JSON.parse(s); LG.pick = null; } return lgDraw(); }
  if (e.target.closest('[data-lgclear]')) { lgSnap(); LG.nodes = []; LG.pick = null; return lgDraw(); }
  if ((el = e.target.closest('[data-lgdays]'))) { LG.days = +el.dataset.lgdays; return lgDraw(); }
  if ((el = e.target.closest('[data-lgpct]'))) { const host = el.closest('[data-lgn]'), n = host && lgNode(host.dataset.lgn); if (!n) return; const p = +el.dataset.lgpct, r = lgCalc().R.get(n.id); n.amt = p === 100 ? null : +(((r && r.in && r.in.avail) || 0) * p / 100).toFixed(2); return lgDraw(); }
  if (e.target.closest('[data-lgsave]')) { const C = lgCalc(), D = lgDfs(), name = `${D.filter((n) => n.k === 'start').map((n) => dmTok(n.sym)).join(' + ')} → ${D.filter((n) => C.R.get(n.id).a).map((n) => dmApp(C.R.get(n.id).a.app)).join(' → ') || '…'} · ${lgSign(C.net)}`;
    LG.saved.unshift({ name, t: Date.now(), p: lgPack() }); LG.saved = LG.saved.slice(0, 12); lgFlash(XL('Saved on this device', 'บันทึกไว้ในเครื่องนี้แล้ว')); return lgDraw(); }
  if ((el = e.target.closest('[data-lgload]'))) { const s = LG.saved[+el.dataset.lgload]; if (!s) return; try { const o = lgUnpack(s.p); lgSnap(); LG.nodes = o.nodes; LG.days = o.days; LG.seq = 1 + Math.max(0, ...LG.nodes.map((n) => +String(n.id).slice(1) || 0)); LG.pick = null; LG.fit = true; } catch (er) {} const y = $('#lg'); lgDraw(); if (y) $('#lg').scrollIntoView({ behavior: 'smooth' }); return; }
  if ((el = e.target.closest('[data-lgunsave]'))) { LG.saved.splice(+el.dataset.lgunsave, 1); return lgDraw(); }
  if (e.target.closest('[data-lgshare]')) { const u = location.href.split('#')[0] + '#/defimap?lego=' + lgPack(); const done = () => { lgFlash(XL('Link copied', 'คัดลอกลิงก์แล้ว')); lgDraw(); };
    if (navigator.clipboard) navigator.clipboard.writeText(u).then(done, () => { prompt(XL('Copy this link', 'คัดลอกลิงก์นี้'), u); }); else prompt(XL('Copy this link', 'คัดลอกลิงก์นี้'), u); return; }
  if ((el = e.target.closest('[data-lgzoom]'))) { const z = el.dataset.lgzoom; if (z === 'fit') return lgFit(); const cv = $('#lgCv'), r = cv.getBoundingClientRect(); lgZoom(z === 'in' ? 1.2 : 1 / 1.2, r.width / 2, r.height / 2); return; }
  if (LG.pick && !e.target.closest('.lgo-pk') && !e.target.closest('[data-lgadd]')) { LG.pick = null; return lgDraw(); }
});
document.addEventListener('change', (e) => { if (!lgOk()) return; const el = e.target, host = el.closest && el.closest('[data-lgn]'); if (!el.matches('[data-lgf]') || !host) return; const n = lgNode(host.dataset.lgn); if (!n) return; lgSnap(); const f = el.dataset.lgf, v = el.value;
  if (f === 'amt') { const x = parseFloat(String(v).replace(/,/g, '')); if (n.k === 'start') n.amt = isFinite(x) && x > 0 ? Math.min(1e12, x) : 0; else { const r = lgCalc().R.get(n.id), av = (r && r.in && r.in.avail) || 0; n.amt = !isFinite(x) || x < 0 ? null : x >= av - 0.005 ? null : x; } }
  else if (f === 'lt') { const r = lgCalc().R.get(n.id), x = parseFloat(v) / 100; n.lt = isFinite(x) && r && r.max ? Math.max(0.01, Math.min(r.max * 0.95, x)) : null; }
  else if (f === 'sym') { n.sym = v; const it = lgStarts().flatMap((g) => g.items).find((x) => x.s === v); if (it && !it.chs.includes(n.ch)) n.ch = it.chs[0]; }
  else n[f] = v;
  lgDraw(); });
document.addEventListener('input', (e) => { if (!lgOk() || !e.target.matches('[data-lgpq]')) return; LG.pq = e.target.value; const host = e.target.closest('[data-lgn]'), n = host && lgNode(host.dataset.lgn), r = n && lgCalc().R.get(n.id); if (!r) return; const pk = host.querySelector('.lgo-pk'), pos = e.target.selectionStart;
  pk.outerHTML = lgPickHTML(n, r); const q = host.querySelector('[data-lgpq]'); if (q) { q.focus(); q.setSelectionRange(pos, pos); } });
document.addEventListener('keydown', (e) => { if (!lgOk()) return; if (e.key === 'Escape' && LG.pick) { LG.pick = null; lgDraw(); } if (e.key === 'Enter' && e.target.matches && e.target.matches('[data-lgf]')) e.target.blur(); });
/* the canvas: drag a block, pan the background, zoom, join */
function lgZoom(f, cx, cy) { const v = LG.view, k = Math.max(0.35, Math.min(1.6, v.k * f)); v.x = cx - (cx - v.x) * (k / v.k); v.y = cy - (cy - v.y) * (k / v.k); v.k = k; lgView(); lgSave(); }
let lgDrag = null;
document.addEventListener('pointerdown', (e) => { if (!lgOk() || !lgDesk() || e.button !== 0) return; const cv = e.target.closest && e.target.closest('#lgCv'); if (!cv) return; const r = cv.getBoundingClientRect(), wx = (e.clientX - r.left - LG.view.x) / LG.view.k, wy = (e.clientY - r.top - LG.view.y) / LG.view.k;
  const port = e.target.closest('[data-lgport]'); if (port) { LG.link = { from: port.dataset.lgport, x: wx, y: wy }; lgDrag = { k: 'link' }; e.preventDefault(); return; }
  const h = e.target.closest('[data-lgdrag]'); if (h && !e.target.closest('button,select,input,a')) { const n = lgNode(h.dataset.lgdrag); if (!n) return; lgDrag = { k: 'node', n, x: e.clientX, y: e.clientY, nx: n.x || 0, ny: n.y || 0, el: h.closest('.lgo-n') }; e.preventDefault(); return; }
  if (!e.target.closest('.lgo-n') && !e.target.closest('.lgo-hint')) { lgDrag = { k: 'pan', x: e.clientX, y: e.clientY, vx: LG.view.x, vy: LG.view.y }; cv.classList.add('grab'); } });
document.addEventListener('pointermove', (e) => { if (!lgDrag) return; const dx = e.clientX - lgDrag.x, dy = e.clientY - lgDrag.y;
  if (lgDrag.k === 'node') { lgDrag.n.x = Math.round(lgDrag.nx + dx / LG.view.k); lgDrag.n.y = Math.round(lgDrag.ny + dy / LG.view.k); lgDrag.el.style.left = lgDrag.n.x + 'px'; lgDrag.el.style.top = lgDrag.n.y + 'px'; lgDrag.moved = true; lgEdges(); }
  else if (lgDrag.k === 'pan') { LG.view.x = lgDrag.vx + dx; LG.view.y = lgDrag.vy + dy; lgView(); }
  else if (lgDrag.k === 'link') { const cv = $('#lgCv'), r = cv.getBoundingClientRect(); LG.link.x = (e.clientX - r.left - LG.view.x) / LG.view.k; LG.link.y = (e.clientY - r.top - LG.view.y) / LG.view.k; lgEdges(); } });
document.addEventListener('pointerup', (e) => { if (!lgDrag) return; const D = lgDrag; lgDrag = null; const cv = $('#lgCv'); if (cv) cv.classList.remove('grab');
  if (D.k === 'node' && D.moved) lgSave(); if (D.k === 'pan') lgSave();
  if (D.k === 'link') { const from = LG.link && LG.link.from; LG.link = null; const t = document.elementFromPoint(e.clientX, e.clientY), host = t && t.closest && t.closest('[data-lgn]'), to = host && lgNode(host.dataset.lgn);
    if (to && from && to.id !== from && to.k !== 'start') { const desc = new Set([to.id]); let more = true; while (more) { more = false; for (const n of LG.nodes) if (!desc.has(n.id) && (n.from || []).some((p) => desc.has(p))) { desc.add(n.id); more = true; } }
      const C = lgCalc(), a = C.R.get(from), b = C.R.get(to.id);
      if (desc.has(from)) lgFlash(XL('That would make a circle', 'ต่อแบบนั้นจะวนเป็นวงกลม'));
      else if ((to.from || []).includes(from)) lgFlash(XL('Already joined', 'ต่อกันอยู่แล้ว'));
      else if (a && a.out && b && b.in && (!lgSame(a.out.tok, b.in.tok) || a.out.ch !== b.in.ch)) lgFlash(XL(`Only the same coin can join: ${dmTok(a.out.tok)} on ${a.out.ch} → ${dmTok(b.in.tok)} on ${b.in.ch}`, `ต่อได้เฉพาะเหรียญเดียวกัน: ${dmTok(a.out.tok)} บน ${a.out.ch} → ${dmTok(b.in.tok)} บน ${b.in.ch}`));
      else { lgSnap(); to.from = (to.from || []).concat(from); lgFlash(XL('Joined: both flows go into this block', 'ต่อแล้ว: สองทางไหลเข้าบล็อกนี้')); }
      return lgDraw(); }
    lgEdges(); } });
addEventListener('pointercancel', () => { lgDrag = null; LG.link = null; });
document.addEventListener('wheel', (e) => { if (!lgOk() || !lgDesk()) return; const cv = e.target.closest && e.target.closest('#lgCv'); if (!cv || e.target.closest('.lgo-pk')) return; e.preventDefault(); const r = cv.getBoundingClientRect(); lgZoom(e.deltaY < 0 ? 1.1 : 1 / 1.1, e.clientX - r.left, e.clientY - r.top); }, { passive: false });
let lgRz = 0, lgWasDesk = null; addEventListener('resize', () => { if (!lgOk()) return; cancelAnimationFrame(lgRz); lgRz = requestAnimationFrame(() => { const d = lgDesk(); if (lgWasDesk !== null && d !== lgWasDesk) lgDraw(); lgWasDesk = d; }); }, { passive: true });
