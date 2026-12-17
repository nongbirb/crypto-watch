/* KMS Capital – Smart Money tab. (1) Hyperliquid top-trader bias + (3) biggest longs and shorts (ranked separately) from smart_money.json (GitHub Action, scheduled every 30 min but GitHub often runs it hours apart, so the page shows the real snapshot age);
   (2) live whale tape + (5) big buys vs sells from public trade websockets (Hyperliquid, Binance, OKX, Bybit; perps + spot) — only while this tab is open. No keys. Nearby fills are grouped heuristically, not identified wallet orders. */
'use strict';
/* v55 (docs/architect-proof-layer.md §3): 'panel' = weekly frozen skill panel, the default view (new storage key so earlier visitors move to it too).
   'profit' and 'size' stay one more release. Snapshots without a panel fall back to 'profit'. */
const SM = { d: null, err: null, mk: null, mkT: 0, sel: store.get('kms-sm-sel', 'ALL'), coh: store.get('kms-sm-coh2', 'panel'), rec: undefined, mkt: store.get('kms-sm-mkt', 'A'), thr: store.get('kms-sm-thr', 1e5), ws: {}, st: {}, tr: [], okx: null, raf: 0, retry: {}, hb: 0 };
const SM_FLOOR = 5e4, SM_KEEP = 864e5, SM_EX = ['hyperliquid', 'binance', 'okx', 'bybit'];
/* sockets: perps on every venue; spot on Binance/OKX/Bybit (own sockets) and Hyperliquid (same socket, '@n' pair names) */
const SM_SOCK = ['hyperliquid', 'binance', 'okx', 'bybit', 'binance_s', 'okx_s', 'bybit_s'];
/* verified spot listings (checked against each venue's ticker vs perp price, Nov 2026). Binance LITUSDT is Litentry, not Lighter → excluded; Binance has no MON spot. */
const SM_SPOT_X = { binance: ['LIT', 'MON'] };
const SM_HLSPOT = { BTC: '@142', HYPE: '@107', SOL: '@156', MON: '@243' }; /* UBTC, HYPE, USOL, UMON vs USDC on Hyperliquid spot */
const SM_HLREV = Object.fromEntries(Object.entries(SM_HLSPOT).map(([k, v]) => [v, k]));
const smSpotSyms = (ex) => smSyms().filter((s) => !(SM_SPOT_X[ex] || []).includes(s));
const smSockSt = (ex, m) => SM.st[m === 'S' && ex !== 'hyperliquid' ? ex + '_s' : ex];
const smSyms = () => S.cfg.map((t) => t.symbol);
const smK = (v) => v == null || isNaN(v) ? '–' : (v < 0 ? '−' : '') + '$' + (Math.abs(v) >= 1e9 ? (Math.abs(v) / 1e9).toFixed(2) + 'B' : Math.abs(v) >= 1e6 ? (Math.abs(v) / 1e6).toFixed(2) + 'M' : Math.abs(v) >= 1e3 ? Math.round(Math.abs(v) / 1e3) + 'k' : Math.round(Math.abs(v)));
const smKs = (v) => (v > 0 ? '+' : '') + smK(v);
/* persisted large trades + session coverage (this device only) */
function smLoad() { const now = Date.now(); SM.tr = store.get('kms-sm-trades', []).filter((x) => now - x.t < SM_KEEP); SM.cov = store.get('kms-sm-cov', []).filter((c) => now - c[1] < SM_KEEP); }
function smSave() { store.set('kms-sm-trades', SM.tr.slice(0, 4000)); store.set('kms-sm-cov', SM.cov); }
function smCovMs(spot) { const now = Date.now(), lo = now - SM_KEEP; return SM.cov.filter((c) => !spot || c[2]).reduce((s, [a, b]) => s + Math.max(0, b - Math.max(a, lo)), 0); } /* c[2]=1: spot streams were on (older sessions were perps-only) */
async function smLoadSnap() { try { SM.d = await getJSON('smart_money.json?ts=' + Date.now()); SM.err = null; } catch (e) { SM.err = e.message; } }
/* whole-market context: live from Hyperliquid (1 request), snapshot from smart_money.json as fallback */
async function smLoadMk() { if (Date.now() - SM.mkT < 60e3) return; SM.mkT = Date.now();
  try { const r = await fetch('https://api.hyperliquid.xyz/info', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ type: 'metaAndAssetCtxs' }) }); if (!r.ok) throw new Error(r.status);
    const [m, c] = await r.json(); const o = {}; m.universe.forEach((a, i) => { if (smSyms().includes(a.name) && c[i]) { const mk = +c[i].markPx; o[a.name] = { oiUsd: +c[i].openInterest * mk / 2 /* v108: HL counts both sides */, funding: +c[i].funding, mark: mk }; } }); SM.mk = o; SM.mkLive = Date.now(); } catch (e) { SM.mkLive = 0; } }
const smHasPanel = () => !!(SM.d && SM.d.cohorts && SM.d.cohorts.panel);
const smCohK = () => (SM.coh === 'panel' && !smHasPanel() ? 'profit' : SM.coh);
const smCoh = () => (SM.d && SM.d.cohorts && SM.d.cohorts[smCohK()]) || (SM.d && smCohK() === 'profit' ? { universe: SM.d.universe, coins: SM.d.coins } : null);
const smCohO = () => smCohK() === 'panel' ? null : SM.d && SM.d.cohorts && SM.d.cohorts[smCohK() === 'profit' ? 'size' : 'profit'];
const smPanel = () => (smHasPanel() ? SM.d.cohorts.panel : null);
/* data/sm/recent.json: one row per coin per run (panel), for the net-position sparkline. Loaded once per page visit. */
async function smLoadRec() { try { SM.rec = await getJSON('data/sm/recent.json?ts=' + Math.floor(Date.now() / 3e5)); } catch (e) { SM.rec = null; } }
const smMkt = (s) => (SM.mk && SM.mk[s]) || (SM.d && SM.d.market && SM.d.market[s]) || null;
const smFund = (f) => f == null ? '–' : (f * 100).toFixed(4) + '%';
const smApr = (f) => f == null ? '' : (f * 24 * 365 * 100).toFixed(1) + '%';
/* ---------- trades ingest ---------- */
function smAdd(ex, sym, side, px, sz, t, mk = 'F') {
  const v = px * sz; if (!(v > 0)) return; const tk = tokBySym(sym); if (tk && tk.price && Math.abs(px / tk.price - 1) > 0.15) return; // wrong-asset listing guard
  const last = SM.tr[0]; // heuristically group nearby fills; this does NOT identify one order or wallet
  if (last && last.ex === ex && (last.m || 'F') === mk && last.s === sym && last.side === side && Math.abs(last.t - t) <= 50) { last.v += v; last.q += sz; last.p = last.v / last.q; if (!last.big && last.v >= SM_FLOOR) { last.big = 1; smDirty(); } return; }
  SM.pend = SM.pend || []; SM.pend.push({ ex, m: mk, s: sym, side, p: px, q: sz, v, t });
  if (!SM.ft) SM.ft = setTimeout(smFlush, 60);
}
function smFlush() { SM.ft = 0; const p = (SM.pend || []).sort((a, b) => a.t - b.t); SM.pend = [];
  const out = [];
  p.forEach((x) => { const y = out[out.length - 1]; if (y && y.ex === x.ex && y.m === x.m && y.s === x.s && y.side === x.side && Math.abs(y.t - x.t) <= 50) { y.v += x.v; y.q += x.q; y.p = y.v / y.q; } else out.push({ ...x }); });
  const big = out.filter((x) => x.v >= SM_FLOOR).map((x) => ({ ...x, v: Math.round(x.v), big: 1 }));
  if (big.length) { SM.tr = [...big.reverse(), ...SM.tr].filter((x) => Date.now() - x.t < SM_KEEP).slice(0, 4000); smDirty(); }
}
function smDirty() { if (SM.raf) return; SM.raf = setTimeout(() => { SM.raf = 0; smSave(); if (S.route === 'smart') smLive(); }, 700); }
/* ---------- websockets ---------- */
function smOpen(ex) {
  const syms = smSyms(); if (!syms.length) return; let url, subs = [], ping;
  if (ex === 'hyperliquid') { url = 'wss://api.hyperliquid.xyz/ws'; subs = [...syms, ...syms.filter((s) => SM_HLSPOT[s]).map((s) => SM_HLSPOT[s])].map((s) => ({ method: 'subscribe', subscription: { type: 'trades', coin: s } })); ping = () => ({ method: 'ping' }); }
  if (ex === 'binance_s') url = 'wss://data-stream.binance.vision/stream?streams=' + smSpotSyms('binance').map((s) => s.toLowerCase() + 'usdt@aggTrade').join('/');
  if (ex === 'okx_s') { url = 'wss://ws.okx.com/ws/v5/public'; subs = smSpotSyms('okx').map((s) => ({ op: 'subscribe', args: [{ channel: 'trades', instId: s + '-USDT' }] })); ping = () => 'ping'; }
  if (ex === 'bybit_s') { url = 'wss://stream.bybit.com/v5/public/spot'; subs = smSpotSyms('bybit').map((s) => ({ op: 'subscribe', args: ['publicTrade.' + s + 'USDT'] })); ping = () => ({ op: 'ping' }); }
  if (ex === 'binance') url = 'wss://fstream.binance.com/stream?streams=' + syms.map((s) => s.toLowerCase() + 'usdt@aggTrade').join('/');
  if (ex === 'okx') { url = 'wss://ws.okx.com/ws/v5/public'; subs = syms.map((s) => ({ op: 'subscribe', args: [{ channel: 'trades', instId: s + '-USDT-SWAP' }] })); ping = () => 'ping'; }
  if (ex === 'bybit') { url = 'wss://stream.bybit.com/v5/public/linear'; subs = syms.map((s) => ({ op: 'subscribe', args: ['publicTrade.' + s + 'USDT'] })); ping = () => ({ op: 'ping' }); }
  let w; try { w = new WebSocket(url); } catch (e) { SM.st[ex] = 'err'; return smRetry(ex); }
  SM.ws[ex] = w; SM.st[ex] = 'conn';
  w.onopen = () => { SM.st[ex] = 'live'; SM.retry[ex] = 0; subs.forEach((m) => w.send(JSON.stringify(m))); if (ping) w._p = setInterval(() => { if (w.readyState === 1) w.send(typeof ping() === 'string' ? ping() : JSON.stringify(ping())); }, 20e3); smDirty(); };
  w.onmessage = (e) => { if (e.data === 'pong') return; let m; try { m = JSON.parse(e.data); } catch (er) { return; }
    if (ex === 'hyperliquid' && m.channel === 'trades') m.data.forEach((x) => { const sp = SM_HLREV[x.coin]; smAdd(ex, sp || x.coin, x.side === 'B' ? 'B' : 'S', +x.px, +x.sz, x.time, sp ? 'S' : 'F'); });
    else if (ex === 'binance_s' && m.data && m.data.e === 'aggTrade') { const d = m.data; smAdd('binance', d.s.replace(/USDT$/, ''), d.m ? 'S' : 'B', +d.p, +d.q, d.T, 'S'); }
    else if (ex === 'okx_s' && m.arg && m.data) m.data.forEach((x) => smAdd('okx', x.instId.split('-')[0], x.side === 'buy' ? 'B' : 'S', +x.px, +x.sz, +x.ts, 'S'));
    else if (ex === 'bybit_s' && m.topic && m.data) m.data.forEach((x) => smAdd('bybit', x.s.replace(/USDT$/, ''), x.S === 'Buy' ? 'B' : 'S', +x.p, +x.v, x.T, 'S'));
    else if (ex === 'binance' && m.data && m.data.e === 'aggTrade') { const d = m.data; smAdd(ex, d.s.replace(/USDT$/, ''), d.m ? 'S' : 'B', +d.p, +d.q, d.T); }
    else if (ex === 'okx' && m.arg && m.data) m.data.forEach((x) => { const s = x.instId.split('-')[0], cv = SM.okx && SM.okx[x.instId]; if (cv) smAdd(ex, s, x.side === 'buy' ? 'B' : 'S', +x.px, +x.sz * cv, +x.ts); });
    else if (ex === 'bybit' && m.topic && m.data) m.data.forEach((x) => smAdd(ex, x.s.replace(/USDT$/, ''), x.S === 'Buy' ? 'B' : 'S', +x.p, +x.v, x.T)); };
  w.onclose = () => { clearInterval(w._p); if (SM.ws[ex] !== w) return; SM.ws[ex] = null; SM.st[ex] = 'err'; smDirty(); smRetry(ex); };
  w.onerror = () => {};
}
function smRetry(ex) { if (S.route !== 'smart') return; const n = SM.retry[ex] = (SM.retry[ex] || 0) + 1; clearTimeout(SM['rt' + ex]); SM['rt' + ex] = setTimeout(() => { if (S.route === 'smart' && !SM.ws[ex]) smOpen(ex); }, Math.min(60e3, 2e3 * 2 ** Math.min(n, 5))); }
async function smStart() {
  const key = smSyms().join(',');
  if (SM.on && SM.key === key) return; smStop(); SM.on = true; SM.key = key; SM.cov.push([Date.now(), Date.now(), 1]);
  SM.hb = setInterval(() => { const c = SM.cov[SM.cov.length - 1]; if (c) c[1] = Date.now(); smSave(); if (S.route === 'smart') smLive(); }, 15e3);
  if (!SM.okx) { try { const r = await getJSON('https://www.okx.com/api/v5/public/instruments?instType=SWAP'); SM.okx = Object.fromEntries(r.data.map((x) => [x.instId, +x.ctVal])); } catch (e) { SM.okx = null; } }
  if (!SM.on) return; SM_SOCK.forEach((ex) => { if (ex === 'okx' && !SM.okx) { SM.st.okx = 'err'; return; } smOpen(ex); });
}
function smStop() { if (!SM.on) return; SM.on = false; clearInterval(SM.hb); const c = SM.cov[SM.cov.length - 1]; if (c) c[1] = Date.now(); smSave();
  SM_SOCK.forEach((ex) => { clearTimeout(SM['rt' + ex]); const w = SM.ws[ex]; SM.ws[ex] = null; SM.st[ex] = ''; if (w) { clearInterval(w._p); try { w.close(); } catch (e) {} } }); }
addEventListener('hashchange', () => { if (S.route !== 'smart') smStop(); });
document.addEventListener('visibilitychange', () => { if (S.route !== 'smart') return; if (document.hidden) smStop(); else smStart(); });
/* ---------- view ---------- */
// Real snapshot time + age (the collector is scheduled every 30 min, but GitHub often runs it hours apart).
function smSnapTxt() { const u = SM.d && SM.d.updated, t = u ? Date.parse(u) : NaN; if (!SM.d && !SM.err) return XL('Loading position snapshot…', 'กำลังโหลดชุดข้อมูลโพซิชัน…'); if (!isFinite(t)) return XL('Position snapshot time: unavailable', 'เวลาของชุดข้อมูลโพซิชัน: ไม่มีข้อมูล');
  const m = Math.max(0, Math.round((Date.now() - t) / 6e4)), age = m < 60 ? XL(`${m} min ago`, `${m} นาทีที่แล้ว`) : XL(`${Math.floor(m / 60)}h ${m % 60}m ago`, `${Math.floor(m / 60)} ชม. ${m % 60} นาทีที่แล้ว`);
  return XL(`Hyperliquid position snapshot taken ${jst(new Date(t))} (${age}). Refreshes are irregular, often hours apart. Names only when the trader set one on the leaderboard.`, `ชุดข้อมูลโพซิชันจาก Hyperliquid เก็บเมื่อ ${jst(new Date(t))} (${age}) รอบอัปเดตไม่แน่นอน บางทีห่างกันหลายชั่วโมง · แสดงชื่อเฉพาะเมื่อเทรดเดอร์ตั้งไว้ในลีดเดอร์บอร์ด`); }
const smName = (s) => s === 'ALL' ? XL('All tracked', 'ทุกเหรียญที่ติดตาม') : s;
function smAggSel() { const c = (smCoh() || {}).coins || {}; const ss = SM.sel === 'ALL' ? smSyms() : [SM.sel];
  const a = ss.map((s) => c[s]).filter(Boolean); if (!a.length) return null;
  const sum = (k) => a.reduce((s, x) => s + (x[k] || 0), 0); const vL = sum('ntlLong'), vS = sum('ntlShort'), n = sum('traders');
  const lw = a.reduce((s, x) => s + (x.avgLev || 0) * (x.ntlLong + x.ntlShort), 0);
  return { traders: n, long: sum('long'), short: sum('short'), longPct: n ? 100 * sum('long') / n : null, longPctNtl: vL + vS ? 100 * vL / (vL + vS) : null, net: vL - vS, avgLev: vL + vS ? lw / (vL + vS) : null, one: SM.sel !== 'ALL' };
}
function smBar(l) { return l == null ? '' : `<span class="smbar" aria-hidden="true"><i class="l" style="width:${l.toFixed(1)}%"></i><i class="s" style="width:${(100 - l).toFixed(1)}%"></i></span>`; }

const smHelp = (key) => {
  const notes = {
    intro: ['Positions are snapshots of selected Hyperliquid accounts, taken about every 30 minutes (often hours apart in practice). Flows are the changes between two snapshots of the same fixed panel. The trade list at the bottom only collects while this tab is visible. None of this says what whales will do next.', 'โพซิชันเป็นภาพ ณ รอบอัปเดตของบัญชีที่คัดมาบน Hyperliquid ราว 30 นาทีต่อรอบ (จริง ๆ บางทีห่างกันหลายชั่วโมง) เงินไหลคือการเปลี่ยนระหว่าง 2 รอบของfixed panelเดียวกัน ส่วนรายการเทรดด้านล่างเก็บเฉพาะตอนเปิดแท็บนี้ ทั้งหมดนี้ไม่ได้บอกว่า whale จะทำอะไรต่อ'],
    panel: ['Fixed panel rule: account value $100k+; profit above zero in the week, the month and all time on the Hyperliquid leaderboard; 30-day volume no more than 100 times the account value (drops likely market makers and hedgers); no vaults or sub-accounts; ranked by 30-day return on equity capped at its 99th percentile; top 300. Picked once a week at Monday 00:00 UTC and frozen until the next Monday, so a change between snapshots means the members traded. Flows are only measured after the selection time. Past winners are not proven forecasters.', 'กฎfixed panel: มูลค่าบัญชี $100K ขึ้นไป กำไรเป็นบวกทั้งรายสัปดาห์ รายเดือน และตลอดอายุบนลีดเดอร์บอร์ด Hyperliquid วอลุ่ม 30 วันไม่เกิน 100 เท่าของมูลค่าบัญชี (ตัด market maker และพอร์ต hedge) ไม่รวม vault และ sub-account จัดอันดับตามผลตอบแทน 30 วัน (ตัดค่าสุดโต่งที่เปอร์เซ็นไทล์ 99) เอา 300 อันดับแรก คัดสัปดาห์ละครั้งวันจันทร์ 00:00 UTC แล้วล็อกไว้ถึงจันทร์หน้า การเปลี่ยนระหว่างรอบจึงแปลว่าสมาชิกเทรดจริง เงินไหลวัดหลังเวลาคัดเท่านั้น คนที่เคยชนะไม่ได้แปลว่าทายตลาดแม่น'],
    flow: ['Each snapshot is compared with the previous one, wallet by wallet. Size changes are counted in coins and valued at the current mark, so a price move alone is never a flow. Counts are per wallet per snapshot: a wallet that adds in three snapshots counts three times. Changes under $100 are ignored. A wallet that did not answer in both snapshots is left out. If the previous snapshot is missing, that interval has no flow; nothing is estimated.', 'เทียบแต่ละรอบกับรอบก่อนหน้าทีละกระเป๋า นับขนาดเป็นจำนวนเหรียญแล้วคิดมูลค่าที่ราคา Mark ตอนนี้ ราคาขยับอย่างเดียวจึงไม่นับเป็นเงินไหล จำนวนครั้งนับต่อกระเป๋าต่อรอบ กระเป๋าที่เพิ่ม 3 รอบนับ 3 ครั้ง การเปลี่ยนต่ำกว่า $100 ไม่นับ กระเป๋าที่ไม่ตอบในรอบใดรอบหนึ่งจะไม่นับ ถ้าไม่มีรอบก่อนหน้า ช่วงนั้นจะไม่มีตัวเลข ไม่มีการประมาณแทน'],
    flowtbl: ['24h and 7d sum the flows of every interval since then, and never anything from before the panel was selected; right after a reselection the column says since when. Lean vs group compares this token\'s long share with the panel\'s long share across all coins. The line is longs minus shorts at each snapshot of the current panel.', 'ช่อง 24 ชม. และ 7 วันรวมเงินไหลทุกช่วงในเวลานั้น และไม่เอาข้อมูลก่อนคัดกลุ่มมานับ หลังคัดกลุ่มใหม่หัวคอลัมน์จะบอกว่านับตั้งแต่เมื่อไร เอนเทียบกลุ่มคือสัดส่วน Long ของเหรียญนี้เทียบสัดส่วน Long ของกลุ่มทุกเหรียญ เส้นกราฟคือ Long ลบ Short ในแต่ละรอบของกลุ่มปัจจุบัน'],
    uw: ['All panel positions on the token, not only the biggest. Avg entry is weighted by size. In loss = share of position value whose entry is worse than the current mark. Liq. distance = size-weighted median distance from mark to the liquidation price Hyperliquid reports; cross-margin liquidation prices move as other positions change.', 'นับทุกโพซิชันของกลุ่มในเหรียญนี้ ไม่ใช่แค่ตัวใหญ่ ราคาเข้าเฉลี่ยถ่วงตามขนาด ขาดทุน = สัดส่วนมูลค่าโพซิชันที่ราคาเข้าแย่กว่า Mark ตอนนี้ ระยะ liq = มัธยฐานถ่วงขนาดของระยะจาก Mark ถึงราคา liq ที่ Hyperliquid รายงาน บัญชี cross margin ราคา liq จะขยับตามโพซิชันอื่น'],
    liq: ['Real liquidation prices of every panel position on this token, summed in 1% steps from 30% below to 30% above the mark. Longs liquidate below, shorts above. Only the tracked wallets: a sample of Hyperliquid, not the whole market. The Leverage tab shows this beside its model estimate, never added to it.', 'ราคา liq จริงของทุกโพซิชันของกลุ่มในเหรียญนี้ รวมเป็นช่วงละ 1% ตั้งแต่ต่ำกว่า Mark 30% ถึงสูงกว่า 30% Long โดนล้างด้านล่าง Short ด้านบน นับเฉพาะกระเป๋าที่ติดตาม เป็นตัวอย่างของ Hyperliquid ไม่ใช่ทั้งตลาด แท็บเลเวอเรจโชว์ข้อมูลนี้คู่กับค่าประมาณจากแบบจำลอง ไม่เอามารวมกัน'],
    cohort: ['Two separate Hyperliquid samples: highest absolute 30-day profit among accounts worth $100k+, or largest account values. Past winners are selected after the fact; they are not proven forecasters and may hedge elsewhere.', 'เลือกดูแยกกัน 2 กลุ่มบน Hyperliquid: กำไร 30 วันสูงสุดในบัญชีมูลค่า $100K ขึ้นไป หรือบัญชีมูลค่าใหญ่สุด เป็นการคัดจากอดีต ไม่ได้พิสูจน์ว่าทายตลาดแม่น และอาจ hedge อยู่ที่อื่น'],
    count: ['For one token, counts sampled wallets with an open position. In All tracked, counts wallet–token positions; the same wallet can appear in several tokens. Not all crypto traders.', 'รายเหรียญนับกระเป๋าในกลุ่มที่มีโพซิชันเปิด ถ้าเลือกทุกเหรียญ จะนับแยกกระเป๋าต่อเหรียญ กระเป๋าเดียวจึงนับซ้ำได้ ไม่ใช่เทรดเดอร์ทั้งตลาด'],
    size: ['Long notional / (long + short notional) in this sample. 70% means 70% of sampled position value is long, not a 70% chance of a price rise.', 'มูลค่า Long ÷ มูลค่า Long และ Short รวมในกลุ่ม เช่น 70% คือมูลค่าโพซิชันฝั่ง Long 70% ไม่ใช่โอกาสที่ราคาจะขึ้น 70%'],
    group: ['Selected-token long share by notional minus the same cohort’s share across all its coins, in percentage points. Positive means more long than its own baseline, not a buy signal.', 'สัดส่วนมูลค่า Long ของเหรียญที่เลือก ลบด้วยสัดส่วน Long ของกลุ่มเดียวกันในทุกเหรียญ หน่วยเป็นจุดเปอร์เซ็นต์ ค่าบวกแปลว่าเอน Long มากกว่าค่าเฉลี่ยของกลุ่ม ไม่ใช่สัญญาณซื้อ'],
    net: ['Long minus short position notional in USD at the snapshot. This is a stock of positions, not new money entering or leaving.', 'มูลค่าโพซิชัน Long ลบ Short หน่วย USD ณ รอบอัปเดต เป็นสถานะที่ถืออยู่ ไม่ใช่เงินไหลเข้าออกใหม่'],
    leverage: ['Average of the leverage setting Hyperliquid reports on each open position, weighted by position size. Cross-margin accounts can run lower real (account) leverage than the setting; account leverage per wallet is shown in Biggest positions.', 'ค่าเฉลี่ยของเลเวอเรจที่ตั้งไว้ในแต่ละโพซิชันตามที่ Hyperliquid รายงาน ถ่วงตามขนาดโพซิชัน บัญชี cross margin อาจใช้เลเวอเรจจริงทั้งบัญชีต่ำกว่าที่ตั้งไว้ ดูเลเวอเรจบัญชีรายกระเป๋าได้ในส่วนโพซิชันใหญ่สุด'],
    sample: ['Tracked long value ÷ all open longs on Hyperliquid for the same coin (and the same for shorts), both from the same snapshot. Hyperliquid open interest counts one side, so total longs = total shorts = open interest. Small shares mean a small sample of the market.', 'มูลค่า Long ของกลุ่ม ÷ Long ที่เปิดอยู่ทั้งหมดบน Hyperliquid ในเหรียญเดียวกัน (Short คิดแบบเดียวกัน) ใช้ข้อมูลรอบเดียวกัน open interest ของ Hyperliquid นับฝั่งเดียว Long รวมจึงเท่ากับ Short รวมและเท่ากับ open interest ถ้าสัดส่วนน้อยแปลว่ากลุ่มนี้เป็นแค่ส่วนเล็กของตลาด'],
    pos: ['Biggest open positions by USD size in this group, longs and shorts ranked separately. Mark = position value ÷ size at the snapshot. Liq. distance = how far mark must move to reach the liquidation price Hyperliquid reports. ROE = Hyperliquid return on equity (open P&L ÷ margin used). Liquidation prices of cross-margin accounts move as other positions change.', 'โพซิชันที่เปิดอยู่ใหญ่สุดตามมูลค่า USD ในกลุ่มนี้ จัดอันดับ Long และ Short แยกกัน Mark = มูลค่าโพซิชัน ÷ ขนาด ณ รอบอัปเดต ระยะถึง liq = ราคาต้องวิ่งอีกกี่ % ถึงราคา liquidation ที่ Hyperliquid รายงาน ROE = return on equity จาก Hyperliquid (uPnL ÷ margin ที่ใช้) บัญชี cross margin ราคา liq จะขยับตามโพซิชันอื่นในบัญชี'],
    market: ['Hyperliquid only. OI is outstanding perpetual-futures notional, not inflow. Positive funding means longs pay shorts. APR simply annualizes the current hourly rate; it is not a forecast or guaranteed yield.', 'เฉพาะ Hyperliquid เท่านั้น OI คือมูลค่าสัญญา perp ที่ยังเปิด ไม่ใช่เงินไหลเข้า funding บวกคือ Long จ่าย Short ตัวเลขต่อปีแค่คูณอัตรารายชั่วโมง ไม่ใช่ผลตอบแทนที่คาดว่าจะได้'],
    tape: ['Public exchange executions above your USD threshold. Buy/sell is the taker side, not proof of opening a long/short. Nearby same-side fills within 50 ms are grouped heuristically and may be unrelated. Wallet owners are not identified.', 'รายการซื้อขายจากกระดานที่เกินขั้นต่ำ USD ที่เลือก ซื้อหรือขายหมายถึงฝั่งที่ไล่กินคำสั่ง ไม่ได้บอกว่าเปิด Long หรือ Short ระบบรวมรายการฝั่งเดียวกันที่ห่างไม่เกิน 50 มิลลิวินาทีโดยประมาณ อาจเป็นคนละคำสั่ง และระบุเจ้าของกระเป๋าไม่ได้'],
    coverage: ['Only observations received while this tab is visible on this device; gaps are never filled. Retains up to 24 hours and 4,000 large trades. Open-tab time is not guaranteed data coverage; a green dot only means the socket is connected.', 'เก็บเฉพาะข้อมูลที่ได้รับตอนเปิดแท็บนี้บนเครื่องนี้ ไม่เติมช่วงที่ขาด ย้อนหลังได้สูงสุด 24 ชม. และ 4,000 รายการ เวลาเปิดแท็บไม่ได้แปลว่ารับข้อมูลครบ จุดเขียวบอกแค่ว่าเชื่อมต่ออยู่']
  };
  return uiHelp(XL(...notes[key]));
};
function smKpis() { const a = smAggSel(), W = smCoh() ? smCoh().universe.wallets : 500;
  if (!SM.d) return `<div class="smk">${[0, 1, 2, 3].map(() => `<div class="card smc"><div class="eyebrow">&nbsp;</div><div class="smv mut">${esc(SM.err ? T('unavail') : '…')}</div></div>`).join('')}</div>`;
  if (!a) return `<div class="smk">${[XL('Smart-money bias', 'สัดส่วน Long/Short ของกลุ่ม'), XL('Long share by size', 'สัดส่วนมูลค่า Long'), XL('Net position', 'สถานะสุทธิ'), XL('Avg leverage', 'เลเวอเรจเฉลี่ย')].map((h) => `<div class="card smc"><div class="eyebrow">${esc(h)}</div><div class="smv mut">–</div><div class="sub">${esc(XL('No position returned in this sample', 'ไม่พบโพซิชันในกลุ่มตัวอย่าง'))}</div></div>`).join('')}</div>`;
  const lc = a.longPct >= 50 ? 'up' : 'dn', ln = a.longPctNtl >= 50 ? 'up' : 'dn';
  const card = (h, v, c, sub, help) => `<div class="card smc"><div class="eyebrow">${esc(h)} ${smHelp(help || (h === XL('Lean vs group', 'เอนเทียบกลุ่ม') ? 'group' : h === XL('Long share by size', 'สัดส่วนมูลค่า Long') ? 'size' : h === XL('Net position', 'สถานะสุทธิ') ? 'net' : h === XL('Avg leverage', 'เลเวอเรจเฉลี่ย') ? 'leverage' : 'count'))}</div><div class="smv num ${c}">${v}</div><div class="sub">${sub}</div></div>`;
  const g = smCoh() && smCoh().groupLongPctNtl, rb = g != null && a.longPctNtl != null ? a.longPctNtl - g : null;
  return `<div class="smk">${rb != null ? card(XL('Lean vs group', 'เอนเทียบกลุ่ม'), `${rb >= 0 ? '+' : ''}${rb.toFixed(0)} ${esc(XL('pts', 'จุด'))}`, cls(rb), esc(XL(`long value ${a.longPctNtl.toFixed(0)}% vs group ${g.toFixed(0)}% · ${a.long} long · ${a.short} short positions`, `Long ตามมูลค่า ${a.longPctNtl.toFixed(0)}% เทียบทั้งกลุ่ม ${g.toFixed(0)}% · Long ${a.long} · Short ${a.short} โพซิชัน`)) + smBar(a.longPctNtl)) : ''}${rb != null ? '' : card(XL('Smart-money bias', 'สัดส่วน Long/Short ของกลุ่ม'), `${(a.longPct >= 50 ? a.longPct : 100 - a.longPct).toFixed(0)}% ${esc(a.longPct >= 50 ? XL('Long', 'Long') : XL('Short', 'Short'))}`, lc, esc(a.one ? XL(`${a.long} long · ${a.short} short of ${W} wallets`, `Long ${a.long} · Short ${a.short} จาก ${W} กระเป๋า`) : XL(`${a.long} long · ${a.short} short positions (wallet × token)`, `Long ${a.long} · Short ${a.short} โพซิชัน (นับแยกเหรียญ)`)) + smBar(a.longPct))}
    ${card(XL('Long share by size', 'สัดส่วนมูลค่า Long'), a.longPctNtl == null ? '–' : a.longPctNtl.toFixed(0) + '%', ln, esc(XL('of open position value', 'ของมูลค่าโพซิชันที่เปิดอยู่')) + smBar(a.longPctNtl))}
    ${card(XL('Net position', 'สถานะสุทธิ'), smKs(a.net), cls(a.net), esc(XL('longs minus shorts, USD', 'Long ลบ Short (USD)')))}
    ${card(XL('Avg leverage', 'เลเวอเรจเฉลี่ย'), a.avgLev == null ? '–' : a.avgLev.toFixed(1) + '×', '', esc(XL('position setting, size-weighted', 'ที่ตั้งไว้ในโพซิชัน ถ่วงตามขนาด')))}</div>`; }
function smBiasTable() { const c = (smCoh() || {}).coins || {}, o = (smCohO() || {}).coins;
  const rows = smSyms().map((s) => { const x = c[s], t = tokBySym(s) || { symbol: s };
    return `<tr data-smsel="${esc(s)}" class="${SM.sel === s ? 'sel' : ''}"><td><div class="tok">${logo(t, 'sm')}<b>${esc(s)}</b></div></td>${x ? `<td class="num">${x.traders}</td><td class="smbt">${smBar(x.longPct)}<span class="num ${x.longPct >= 50 ? 'up' : 'dn'}">${x.longPct.toFixed(0)}%</span></td><td class="num ${x.longPctNtl >= 50 ? 'up' : 'dn'}">${x.longPctNtl == null ? '–' : x.longPctNtl.toFixed(0) + '%'}</td><td class="num ${cls(x.bias)}">${x.bias == null ? '–' : (x.bias >= 0 ? '+' : '') + x.bias.toFixed(0)}</td><td class="num ${cls(x.net)}">${smKs(x.net)}</td><td class="num">${x.avgLev == null ? '–' : x.avgLev.toFixed(1) + '×'}</td>${o ? smAgreeTd(x, o[s]) : ''}` : `<td class="mut" colspan="${o ? 7 : 6}">${esc(SM.d ? XL('No top trader holds it (or not listed on Hyperliquid)', 'ไม่มีเทรดเดอร์ท็อปถือ (หรือไม่มีใน Hyperliquid)') : T('unavail'))}</td>`}${smMktTd(s)}</tr>`; }).join('');
  return `<div class="tbl-wrap smtw"><table class="ov smt"><thead><tr><th class="l">${esc(T('token'))}</th><th>${esc(XL('Wallet positions', 'กระเป๋าที่ถือโพซิชัน'))} ${smHelp('count')}</th><th>${esc(XL('Long % (count)', 'Long % (จำนวน)'))} ${smHelp('count')}</th><th>${esc(XL('Long % (size)', 'Long % (มูลค่า)'))} ${smHelp('size')}</th><th title="${esc(XL('Long % (size) minus the group\'s long % across all coins', 'Long % (มูลค่า) ลบ Long % ของทั้งกลุ่มทุกเหรียญ'))}">${esc(XL('vs group', 'เทียบกลุ่ม'))} ${smHelp('group')}</th><th>${esc(XL('Net', 'สุทธิ'))} ${smHelp('net')}</th><th>${esc(XL('Avg lev.', 'เลเวอเรจ'))} ${smHelp('leverage')}</th>${o ? `<th title="${esc(XL('Long % (size) in the other cohort', 'Long % (มูลค่า) ของอีกกลุ่ม'))}">${esc(smCohK() === 'profit' ? XL('Biggest accts', 'บัญชีใหญ่') : XL('Most profitable', 'กำไรสูงสุด'))}</th>` : ''}<th class="smsep">${esc(XL('Hyperliquid OI', 'OI บน Hyperliquid'))}</th><th>${esc(XL('Funding 1h · APR', 'funding 1 ชม. · ต่อปี'))} ${smHelp('market')}</th></tr></thead><tbody>${rows}</tbody></table></div>${smBiasCards()}${smConcList()}`; }
function smBiasCards() { const c = (smCoh() || {}).coins || {}, o = (smCohO() || {}).coins;
  const kv = (k, v, cl = '') => `<span><em>${esc(k)}</em><b class="num ${cl}">${v}</b></span>`;
  return `<div class="smtm">${smSyms().map((s) => { const x = c[s], t = tokBySym(s) || { symbol: s }, k = smMkt(s), y = o && o[s];
    const ag = x && y && x.longPctNtl != null && y.longPctNtl != null ? (x.longPctNtl >= 50) === (y.longPctNtl >= 50) : null;
    return `<div class="smtc${SM.sel === s ? ' sel' : ''}" data-smsel="${esc(s)}"><div class="smtc-h"><div class="tok">${logo(t, 'sm')}<b>${esc(s)}</b></div>${x ? `<span class="num ${x.longPctNtl >= 50 ? 'up' : 'dn'}">${esc(XL('Long (size)', 'Long (มูลค่า)'))} ${x.longPctNtl == null ? '–' : x.longPctNtl.toFixed(0) + '%'}</span>` : ''}</div>
      ${x ? smBar(x.longPctNtl) + `<div class="smkv">${kv(XL('Wallet positions', 'กระเป๋าที่ถือ'), `${x.traders} <small class="mut">(${x.long}L · ${x.short}S)</small>`)}${kv(XL('vs group', 'เทียบกลุ่ม'), x.bias == null ? '–' : (x.bias >= 0 ? '+' : '') + x.bias.toFixed(0) + ' ' + XL('pts', 'จุด'), cls(x.bias))}${kv(XL('Net', 'สุทธิ'), smKs(x.net), cls(x.net))}${kv(XL('Avg lev.', 'เลเวอเรจ'), x.avgLev == null ? '–' : x.avgLev.toFixed(1) + '×')}${o ? kv(smCohK() === 'profit' ? XL('Biggest accts', 'บัญชีใหญ่') : XL('Most profitable', 'กำไรสูงสุด'), y && y.longPctNtl != null ? `${y.longPctNtl.toFixed(0)}% <span class="smag ${ag ? 'ok' : 'no'}">${ag ? XL('agree', 'ตรงกัน') : XL('differ', 'ต่างกัน')}</span>` : '–') : ''}</div>` : `<p class="sub mut">${esc(SM.d ? XL('No top trader holds it (or not listed on Hyperliquid)', 'ไม่มีเทรดเดอร์ท็อปถือ (หรือไม่มีใน Hyperliquid)') : T('unavail'))}</p>`}
      <div class="smkv smkv-m">${kv(XL('Hyperliquid OI', 'OI บน Hyperliquid'), k ? smK(k.oiUsd) : '–')}${kv(XL('Funding 1h · APR', 'funding 1 ชม. · ต่อปี'), k ? `<span class="${k.funding >= 0 ? 'up' : 'dn'}">${smFund(k.funding)}</span> <small class="mut">${smApr(k.funding)}</small>` : '–')}</div></div>`; }).join('')}</div>`; }
function smAgreeTd(x, y) { if (!y || y.longPctNtl == null || x.longPctNtl == null) return `<td class="num mut">–</td>`;
  const ag = (x.longPctNtl >= 50) === (y.longPctNtl >= 50);
  return `<td class="num"><span class="${y.longPctNtl >= 50 ? 'up' : 'dn'}">${y.longPctNtl.toFixed(0)}%</span> <span class="smag ${ag ? 'ok' : 'no'}" title="${esc(ag ? XL('Both cohorts lean the same way', 'ทั้งสองกลุ่มเอียงไปทางเดียวกัน') : XL('Cohorts disagree', 'สองกลุ่มเห็นต่างกัน'))}">${ag ? XL('agree', 'ตรงกัน') : XL('differ', 'ต่างกัน')}</span></td>`; }
function smMktTd(s) { const k = smMkt(s); if (!k) return `<td class="num mut smsep">–</td><td class="num mut">–</td>`;
  return `<td class="num smsep">${smK(k.oiUsd)}</td><td class="num"><span class="${k.funding >= 0 ? 'up' : 'dn'}">${smFund(k.funding)}</span> <span class="mut">· ${smApr(k.funding)}</span></td>`; }
const smShort = (a) => a.slice(0, 6) + '…' + a.slice(-4);
function smDom() { const u = smCoh() || {}, my = new Set(smSyms()), d = (u.dominant || []).map((w) => ({ ...w, coins: w.coins.filter((c) => my.has(c.c)) })).filter((w) => w.coins.length >= (u.domMin || 3)); if (!d.length) return '';
  return d.slice(0, 5).map((w) => `<div><span class="smwi" aria-hidden="true">!</span>${esc(XL(`Same wallet dominates ${w.coins.length} coins:`, `กระเป๋าเดียวคุม ${w.coins.length} เหรียญ:`))} ${esc(w.coins.map((c) => `${c.c} ${c.side === 'L' ? XL('long', 'Long') : XL('short', 'Short')} ${c.pct.toFixed(0)}%`).join(', '))} · <a class="link mono" href="https://app.hyperliquid.xyz/explorer/address/${esc(w.a)}" target="_blank" rel="noopener" title="${esc(w.a)}">${esc(w.n || smShort(w.a))}</a></div>`).join(''); }
function smConcList() { const c = (smCoh() || {}).coins || {}; const ss = SM.sel === 'ALL' ? smSyms() : [SM.sel];
  const it = ss.flatMap((s) => Object.entries((c[s] && c[s].conc) || {}).map(([sd, w]) => ({ s, sd, ...w }))); const dm = smDom(); if (!it.length && !dm) return '';
  return `<div class="smwarn">${dm}${it.map((w) => `<div><span class="smwi" aria-hidden="true">!</span><b>${esc(w.s)}</b> ${esc(XL(`1 wallet = ${w.pct.toFixed(0)}% of ${w.sd === 'L' ? 'longs' : 'shorts'} (by size)`, `1 กระเป๋า = ${w.pct.toFixed(0)}% ของฝั่ง${w.sd === 'L' ? 'Long' : 'Short'} (ตามมูลค่า)`))} · <a class="link mono" href="https://app.hyperliquid.xyz/explorer/address/${esc(w.a)}" target="_blank" rel="noopener" title="${esc(w.a)}">${esc(w.n || smShort(w.a))}</a></div>`).join('')}</div>`; }
function smCohDesc() { const u = smCoh(); const n = u ? u.universe.wallets : 500, k = smCohK();
  if (k === 'panel') { const U = u.universe, sm = U.wallets < U.members ? XL(` · sample of ${U.wallets} of ${U.members} wallets`, ` · ตัวอย่าง ${U.wallets} จาก ${U.members} กระเป๋า`) : '';
    return XL(`Hyperliquid · fixed panel of ${U.members} wallets, selected ${jst(new Date(U.selected))}, reselected every Monday 00:00 UTC${sm}`, `Hyperliquid · fixed panel ${U.members} กระเป๋า คัดเมื่อ ${jst(new Date(U.selected))} คัดใหม่ทุกวันจันทร์ 00:00 UTC${sm}`); }
  return k === 'size' ? XL(`Hyperliquid · ${n} largest accounts by account value (any profit)`, `Hyperliquid · ${n} บัญชีที่มีมูลค่าบัญชีสูงสุด (ไม่ดูกำไร)`) : XL(`Hyperliquid · top ${n} by 30-day profit, accounts $100k+`, `Hyperliquid · ${n} อันดับแรกตามกำไร 30 วัน บัญชี ≥ $100k`); }
function smMktStrip() { const ss = SM.sel === 'ALL' ? smSyms() : [SM.sel]; const ks = ss.map(smMkt).filter(Boolean); if (!ks.length) return '';
  const oi = ks.reduce((a, k) => a + k.oiUsd, 0), one = ss.length === 1 ? ks[0] : null, a = smAggSel();
  const live = SM.mkLive ? XL('live', 'สด') : XL('as of snapshot', 'ณ รอบอัปเดต');
  return `<div class="smmk card"><div><span class="eyebrow">${esc(XL('Hyperliquid market context', 'ภาพรวมบน Hyperliquid'))}</span><span class="sub">Hyperliquid · ${esc(live)}</span></div>
    <div><span class="sub">${esc(XL('Open interest', 'Open interest'))}</span><b class="num">${smK(oi)}</b></div>
    <div><span class="sub">${esc(XL('Funding 1h · APR', 'ฟันดิง 1 ชม. · ต่อปี'))}</span><b class="num">${one ? `<span class="${one.funding >= 0 ? 'up' : 'dn'}">${smFund(one.funding)}</span> <span class="mut">· ${smApr(one.funding)}</span>` : `<span class="mut">${esc(XL('per token below', 'ดูรายเหรียญด้านล่าง'))}</span>`}</b></div>
    <div><span class="sub">${esc(XL('Sample gross positions', 'มูลค่า Long + Short ของกลุ่ม'))} ${smHelp('size')}</span><b class="num">${a ? smK(smAggN(ss)) : '–'}</b></div></div>`; }
function smAggN(ss) { const c = (smCoh() || {}).coins || {}; return ss.reduce((t, s) => t + (c[s] ? c[s].ntlLong + c[s].ntlShort : 0), 0); }
const SM_TOPN = 10, SM_SHOWN = 5;
const smSide = (x, sd) => !x ? [] : (x[sd === 'L' ? 'topL' : 'topS'] || (x.top || []).filter((p) => p.side === sd)); /* topL/topS from v51 builder; older snapshots only had a mixed top 12 */
const smSplitOld = () => { const c = (smCoh() || {}).coins || {}; return Object.values(c).some((x) => x.top && !x.topL); };
const smPct = (v, d = 1) => v == null || !isFinite(v) ? '–' : v.toFixed(d) + '%';
/* share of all Hyperliquid longs / shorts held by this group (same snapshot; HL open interest is one side) */
function smCover(ss) { const c = (smCoh() || {}).coins || {}, mk = (SM.d && SM.d.market) || {}; let L = 0, S = 0, O = 0, n = 0;
  ss.forEach((s) => { const x = c[s], k = mk[s]; if (x && k && k.oiUsd > 0) { L += x.ntlLong; S += x.ntlShort; O += k.oiUsd; n++; } });
  return O > 0 ? { l: 100 * L / O, s: 100 * S / O, oi: O, n, all: n === ss.filter((s) => c[s]).length } : null; }
/* whale warning: one wallet > 50% of this group's notional on one coin/side (from the builder's per-side 'conc', same snapshot) */
const SM_WHALE = 50;
const smWhale = (s, sd) => { const x = ((smCoh() || {}).coins || {})[s], w = x && x.conc && x.conc[sd]; return w && w.pct > SM_WHALE ? w : null; };
const smWhaleB = (w, s, sd) => `<span class="smwhale" title="${esc(XL('One wallet holds more than half of this side in this group, so the side mostly reflects one trader', 'กระเป๋าเดียวถือเกินครึ่งของฝั่งนี้ในกลุ่ม ฝั่งนี้จึงสะท้อนเทรดเดอร์คนเดียวเป็นหลัก'))}">${esc(XL(`1 wallet = ${w.pct.toFixed(0)}% of ${s} ${sd === 'L' ? 'longs' : 'shorts'}`, `กระเป๋าเดียวถือ ${w.pct.toFixed(0)}% ของ ${sd === 'L' ? 'Long' : 'Short'} ${s}`))}</span>`;
const smBothB = (p) => p.b ? `<span class="smbadge" title="${esc(XL('This wallet is in both Most profitable and Biggest accounts', 'กระเป๋านี้อยู่ทั้งกลุ่มกำไรสูงสุดและบัญชีใหญ่สุด'))}">${esc(XL('in both groups', 'อยู่ทั้ง 2 กลุ่ม'))}</span>` : '';
function smPosCard(p, all) { const mk = p.sz > 0 ? p.ntl / p.sz : null, L = p.side === 'L';
  const dist = p.liq && mk ? 100 * (L ? mk - p.liq : p.liq - mk) / mk : null, roe = p.roe == null ? null : 100 * p.roe;
  const kv = (k, v, cl = '') => `<span><em>${esc(k)}</em><b class="num ${cl}">${v}</b></span>`;
  return `<li class="smpos ${L ? 'l' : 's'}"><div class="smpos-h"><a class="link mono" href="https://app.hyperliquid.xyz/explorer/address/${esc(p.a)}" target="_blank" rel="noopener" title="${esc(p.a)}">${esc(p.n || smShort(p.a))}</a>${smBothB(p)}${(() => { const w = smWhale(p.s, p.side); return w && w.a === p.a ? smWhaleB(w, p.s, p.side) : ''; })()}${all ? `<span class="smpos-t">${esc(p.s)}</span>` : ''}<b class="num smpos-v">${smK(p.ntl)}</b></div>
    <div class="smkv">${kv(XL('Leverage', 'เลเวอเรจ'), `${p.lev ? p.lev + '×' : '–'} <small class="mut">${esc(XL('acct', 'บัญชี'))} ${p.alev != null ? (+p.alev).toFixed(1) + '×' : '–'}</small>`)}${kv(XL('Entry → mark', 'Entry → Mark'), `${px(p.entry)} → ${px(mk)}`)}${kv(XL('Liq. price · distance', 'ราคา liq · ระยะ'), p.liq ? `${px(p.liq)} <small class="${dist != null && dist < 10 ? 'dn' : 'mut'}">${dist == null ? '' : esc(XL(`${smPct(dist)} away`, `ห่าง ${smPct(dist)}`))}</small>` : `<span class="mut">${esc(XL('none reported', 'ไม่มีรายงาน'))}</span>`)}${kv('ROE', roe == null ? `<span class="mut">${esc(T('unavail'))}</span>` : (roe > 0 ? '+' : '') + roe.toFixed(1) + '%', cls(roe))}${kv(XL('Open P&L', 'PnL ค้าง (uPnL)'), smKs(p.upnl), cls(p.upnl))}${kv(XL('30d P&L', 'กำไร 30 วัน'), smKs(p.pnl30), cls(p.pnl30))}</div>${smCohK() === 'panel' ? smDrill(p.a) : ''}</li>`; }
function smLSum(ss) { const a = smAggSel(), u = (smCoh() || {}).universe || {}, cv = smCover(ss), at = SM.d.marketAt || SM.d.updated; if (!a) return '';
  const row = (sd) => { const L = sd === 'L', n = L ? a.long : a.short, v = L ? a.net + (smAggN(ss) - a.net) / 2 : (smAggN(ss) - a.net) / 2, sh = cv ? (L ? cv.l : cv.s) : null;
    return `<div class="smls-r ${L ? 'up' : 'dn'}"><b>${esc(L ? XL('Longs', 'Long') : XL('Shorts', 'Short'))}</b><span class="num">${n} ${esc(a.one ? XL('wallets', 'กระเป๋า') : XL('positions', 'โพซิชัน'))}</span><b class="num">${smK(v)}</b><span class="sub">${sh == null ? esc(XL('share of Hyperliquid: unavailable', 'สัดส่วนบน Hyperliquid: ไม่มีข้อมูล')) : esc(XL(`= ${smPct(sh)} of all Hyperliquid ${L ? 'longs' : 'shorts'}`, `= ${smPct(sh)} ของ ${L ? 'Long' : 'Short'} ทั้งหมดบน Hyperliquid`))}</span>${(() => { const ws = ss.map((s) => [s, smWhale(s, sd)]).filter((x) => x[1]); return ws.length ? `<div class="smls-w">${ws.map(([s, w]) => smWhaleB(w, s, sd)).join('')}</div>` : ''; })()}</div>`; };
  return `<div class="smls">${row('L')}${row('S')}${smBar(a.longPctNtl)}<div class="sub smnote">${smHelp('sample')}</div></div>`; }
function smPositions() { const c = (smCoh() || {}).coins || {}; if (!SM.d) return `<div class="empty">${esc(SM.err ? T('unavail') : '…')}</div>`;
  const ss = SM.sel === 'ALL' ? smSyms() : [SM.sel], all = SM.sel === 'ALL';
  const side = (sd) => ss.flatMap((s) => smSide(c[s], sd).map((p) => ({ ...p, s }))).sort((a, b) => b.ntl - a.ntl).slice(0, SM_TOPN);
  const L = side('L'), S = side('S'); if (!L.length && !S.length) return `<div class="empty">${esc(XL('No open positions from the top traders for this token.', 'ไม่มีโพซิชันเปิดของเทรดเดอร์ท็อปในเหรียญนี้'))}</div>`;
  const col = (sd, arr) => `<div class="smpc"><h3 class="${sd === 'L' ? 'up' : 'dn'}">${esc(sd === 'L' ? XL('Biggest longs', 'Long ใหญ่สุด') : XL('Biggest shorts', 'Short ใหญ่สุด'))} <span class="sub">${esc(XL(`top ${arr.length}`, `${arr.length} อันดับแรก`))}</span></h3>${arr.length ? `<ol class="smpl">${arr.slice(0, SM_SHOWN).map((p) => smPosCard(p, all)).join('')}</ol>${arr.length > SM_SHOWN ? `<details class="smmore"><summary>${esc(XL(`Show ${arr.length - SM_SHOWN} more`, `ดูเพิ่มอีก ${arr.length - SM_SHOWN} รายการ`))}</summary><ol class="smpl" start="${SM_SHOWN + 1}">${arr.slice(SM_SHOWN).map((p) => smPosCard(p, all)).join('')}</ol></details>` : ''}` : `<div class="empty">${esc(XL('No open positions on this side in this group.', 'ไม่มีโพซิชันฝั่งนี้ในกลุ่มนี้'))}</div>`}</div>`;
  return `${smLSum(ss)}${smSplitOld() ? `<p class="sub smnote smwarn">${esc(XL('This snapshot was taken before Long and Short were stored separately, so a side may show fewer than 10. The next refresh fills both.', 'รอบนี้เก็บก่อนแยก Long กับ Short ฝั่งหนึ่งจึงอาจมีไม่ถึง 10 รอบอัปเดตถัดไปจะครบทั้งสองฝั่ง'))}</p>` : ''}<div class="smpcols">${col('L', L)}${col('S', S)}</div>`; }
const smInSel = (x) => (SM.sel === 'ALL' ? smSyms().includes(x.s) : x.s === SM.sel) && (SM.mkt === 'A' || (x.m || 'F') === SM.mkt);
function smTape() { const rows = SM.tr.filter((x) => x.v >= SM.thr && smInSel(x)).slice(0, 40);
  const stL = (st) => st === 'live' ? XL('connected', 'เชื่อมต่ออยู่') : st === 'conn' ? T('connecting') : st === 'err' ? XL('reconnecting', 'กำลังเชื่อมต่อใหม่') : T('offline');
  const ms = SM.mkt === 'A' ? ['F', 'S'] : [SM.mkt];
  const dot = SM_EX.map((ex) => `<span class="smex" title="${esc(ms.map((k) => EXNAME[ex] + ' ' + (k === 'S' ? XL('spot', 'สปอต') : XL('futures', 'ฟิวเจอร์ส')) + ': ' + stL(smSockSt(ex, k))).join(' · '))}">${ms.map((k) => `<i class="${smSockSt(ex, k) || ''}"></i>`).join('')}${esc(EXNAME[ex])}</span>`).join('');
  return `<div class="smexs">${dot}</div>${rows.length ? `<div class="smtape">${rows.map((x) => `<div class="smtr"><span class="mut num">${esc(lTime(x.t).replace(/ \S+$/, ''))}</span><span class="smven">${esc(EXNAME[x.ex])}<em class="smtag ${(x.m || 'F') === 'S' ? 's' : 'f'}">${(x.m || 'F') === 'S' ? 'S' : 'F'}</em></span><b>${esc(x.s)}</b><span class="${x.side === 'B' ? 'up' : 'dn'}">${esc(x.side === 'B' ? XL('Buy', 'ซื้อ') : XL('Sell', 'ขาย'))}</span><span class="num r">${smK(x.v)}</span><span class="num r mut">${px(x.p)}</span></div>`).join('')}</div>` : `<div class="empty">${esc(XL(`Waiting for trades of ${smK(SM.thr)} or more…`, `รอเทรดตั้งแต่ ${smK(SM.thr)} ขึ้นไป…`))}</div>`}
  <p class="sub smnote">${smHelp('tape')}</p>`; }
function smFlow() { const now = Date.now(), tr = SM.tr.filter((x) => x.v >= SM.thr && smInSel(x) && now - x.t < SM_KEEP);
  const by = Object.fromEntries(SM_EX.map((e) => [e, { b: 0, s: 0 }])); tr.forEach((x) => { by[x.ex][x.side === 'B' ? 'b' : 's'] += x.v; });
  const mx = Math.max(1, ...SM_EX.map((e) => Math.max(by[e].b, by[e].s))); const tb = tr.reduce((s, x) => s + (x.side === 'B' ? x.v : 0), 0), tsl = tr.reduce((s, x) => s + (x.side === 'S' ? x.v : 0), 0);
  const cov = smCovMs(SM.mkt !== 'F'), h = Math.floor(cov / 36e5), m = Math.round((cov % 36e5) / 6e4);
  return `<div class="smfl">${SM_EX.map((e) => `<div class="smfr"><span>${esc(EXNAME[e])}</span><div class="smfb"><div class="b"><i style="width:${(100 * by[e].b / mx).toFixed(1)}%"></i></div><div class="s"><i style="width:${(100 * by[e].s / mx).toFixed(1)}%"></i></div></div><span class="num r"><span class="up">${smK(by[e].b)}</span> / <span class="dn">${smK(by[e].s)}</span></span><span class="num r ${cls(by[e].b - by[e].s)}">${smKs(by[e].b - by[e].s)}</span></div>`).join('')}
    <div class="smfr tot"><span>${esc(XL('Total', 'รวม'))}</span><div></div><span class="num r"><span class="up">${smK(tb)}</span> / <span class="dn">${smK(tsl)}</span></span><span class="num r ${cls(tb - tsl)}">${smKs(tb - tsl)}</span></div></div>
    <p class="sub smnote">${smHelp('coverage')}</p>`; }
function smLive() { const a = $('#smTape'), b = $('#smFlow'); if (a) a.innerHTML = smTape(); if (b) b.innerHTML = smFlow(); }
/* ---------- v55 Smart Money v2 (docs/architect-proof-layer.md §3): flows, who is underwater, real liquidation clusters, wallet drill-down ----------
   Everything here is the fixed panel only, measured after its selection time, from smart_money.json (flows, liq, uw, wallets)
   and data/sm/recent.json (net-position sparkline). Missing data shows as unavailable; nothing is estimated. */
const smFl = (h) => (smHasPanel() && SM.d.flows && SM.d.flows[h]) || null;
const smPSel = () => smPanel().universe.selected;
const SM_PARTS = [['L', ['open', 'inc'], 'adds to longs', 'เพิ่ม Long'], ['L', ['close', 'red', 'flip'], 'long cuts or closes', 'ลดหรือปิด Long'], ['S', ['open', 'inc'], 'adds to shorts', 'เพิ่ม Short'], ['S', ['close', 'red', 'flip'], 'short cuts or closes', 'ลดหรือปิด Short']];
function smParts(f) { return SM_PARTS.map(([sd, ks, en, th]) => ({ n: ks.reduce((a, k) => a + f[sd][k][0], 0), v: ks.reduce((a, k) => a + f[sd][k][1], 0), en, th })).filter((p) => p.n > 0).sort((a, b) => b.v - a.v).slice(0, 2); }
function smWhy(l) { const r = (l && l.reason) || '';
  return /cache miss/.test(r) ? XL('The previous snapshot was not available (data cache miss), so no flow was written for the last interval. Nothing is estimated.', 'ไม่มีรอบก่อนหน้าให้เทียบ (แคชข้อมูลหาย) ช่วงล่าสุดจึงไม่มีตัวเลขเงินไหล ไม่มีการประมาณแทน')
    : /reselected|older than the panel/.test(r) ? XL('The panel was just reselected; flows start from the next snapshot.', 'เพิ่งคัดกลุ่มใหม่ ตัวเลขเงินไหลจะเริ่มจากรอบถัดไป')
    : XL('Flows need two snapshots of the same panel.', 'ต้องมีข้อมูล 2 รอบของกลุ่มเดียวกันก่อนถึงจะคำนวณเงินไหลได้'); }
const smSampleTxt = () => { const U = smPanel().universe; return U.wallets < U.members ? XL(`sample of ${U.wallets} of ${U.members} wallets`, `ตัวอย่าง ${U.wallets} จาก ${U.members} กระเป๋า`) : XL(`all ${U.members} panel wallets answered`, `ครบทั้ง ${U.members} กระเป๋า`); };
/* audit M1: intervals missing from a total (no flow written, or a run whose snapshot was never committed) are named, never hidden */
const smGapTxt = (h) => h && h.gaps > 0 ? XL(` · ${h.gaps} interval${h.gaps > 1 ? 's' : ''} missing`, ` · ขาดไป ${h.gaps} ช่วง`) : '';
const smFlowLbl = (h, short) => h && h.sinceSelection ? XL(`since ${jst(new Date(smPSel()))}`, `ตั้งแต่ ${jst(new Date(smPSel()))}`) : short;
function smHeadline() {
  if (!SM.d || !smHasPanel()) return '';
  const h = smFl('h24'), last = SM.d.flows && SM.d.flows.last;
  if (!h) return `<div class="smhl card" data-smhl="none"><b>${esc(XL('Fixed panel: no flow measured yet.', 'กลุ่มคงที่: ยังไม่มีตัวเลขเงินไหล'))}</b> <span class="sub">${esc(smWhy(last))}</span></div>`;
  const pre = h.sinceSelection ? XL(`Fixed panel, since ${jst(new Date(smPSel()))}`, `กลุ่มคงที่ ตั้งแต่ ${jst(new Date(smPSel()))}`) : XL('Fixed panel, last 24h', 'กลุ่มคงที่ 24 ชม.ล่าสุด');
  const ss = (SM.sel === 'ALL' ? smSyms() : [SM.sel]).filter((s) => h.coins[s]).sort((a, b) => Math.abs(h.coins[b].net) - Math.abs(h.coins[a].net)).slice(0, SM.sel === 'ALL' ? 4 : 1);
  const li = ss.map((s) => { const f = h.coins[s], ps = smParts(f);
    const why = ps.length ? ` (${ps.map((p) => XL(`${p.n} ${p.en}`, `${p.th} ${p.n} ครั้ง`)).join(', ')})` : XL(' (no change of $100 or more)', ' (ไม่มีการเปลี่ยนตั้งแต่ $100)');
    return `<li data-smhls="${esc(s)}"><b>${esc(s)}</b> ${esc(XL('net', 'สุทธิ'))} <b class="num ${cls(f.net)}">${smKs(f.net)}</b><span class="sub">${esc(why)}</span></li>`; }).join('');
  const miss = last && !last.ok ? `<p class="sub smnote smwarn">${esc(smWhy(last))}</p>` : '';
  return `<div class="smhl card">${li ? `<p class="smhl-t">${esc(pre)}</p><ul>${li}</ul>` : `<p class="sub">${esc(XL('No tracked token has a measured flow yet.', 'ยังไม่มีเหรียญที่ติดตามมีตัวเลขเงินไหล'))}</p>`}
    <p class="sub smnote">${smHelp('flow')}${(() => { const U = smPanel().universe, part = U.wallets < U.members, w = [h.gaps ? XL(`${h.runs} intervals${smGapTxt(h)}`, `${h.runs} ช่วง${smGapTxt(h)}`) : '', part ? smSampleTxt() : ''].filter(Boolean); return w.length ? ` <span class="smwarn">(${esc(w.join(' · '))})</span>` : ''; })()}</p>${miss}</div>`; } // v68: only the missing-interval warning stays
function smSpark(s) {
  const R = SM.rec, sel = smPSel(); if (!R || !Array.isArray(R.runs)) return `<span class="mut">–</span>`;
  const pts = R.runs.filter((r) => r.panel === sel && r.c && r.c[s]).map((r) => (r.c[s][2] - r.c[s][3]) * 1e3); if (pts.length < 2) return `<span class="mut">–</span>`;
  const lo = Math.min(...pts), hi = Math.max(...pts), y = (v) => (hi === lo ? 10 : 18 - 16 * (v - lo) / (hi - lo));
  return `<svg class="smspk" viewBox="0 0 64 20" preserveAspectRatio="none" aria-label="${esc(XL(`net position ${smKs(pts[0])} → ${smKs(pts[pts.length - 1])}`, `สถานะสุทธิ ${smKs(pts[0])} → ${smKs(pts[pts.length - 1])}`))}"><polyline vector-effect="non-scaling-stroke" class="${cls(pts[pts.length - 1] - pts[0])}" points="${pts.map((v, i) => `${(i / (pts.length - 1) * 64).toFixed(1)},${y(v).toFixed(1)}`).join(' ')}"/></svg>`; }
function smFlowTable() {
  const P = smPanel(); if (!P) return '';
  const h = smFl('h24'), w = smFl('d7'), c = P.coins, sv = (f) => f ? `<span class="num ${cls(f.net)}">${smKs(f.net)}</span>` : `<span class="num mut">–</span>`;
  const hd = [XL('24h net', 'สุทธิ 24 ชม.'), smFlowLbl(w, XL('7d net', 'สุทธิ 7 วัน')), XL('Lean vs group', 'เอนเทียบกลุ่ม'), XL('Net position', 'สถานะสุทธิ')];
  const rows = smSyms().map((s) => { const x = c[s], t = tokBySym(s) || { symbol: s };
    return `<div class="smft-r${SM.sel === s ? ' sel' : ''}" data-smsel="${esc(s)}" role="button" tabindex="0"><span class="tok">${logo(t, 'sm')}<b>${esc(s)}</b></span>${sv(h && h.coins[s])}${sv(w && w.coins[s])}<span class="num ${x ? cls(x.bias) : 'mut'}">${x && x.bias != null ? (x.bias >= 0 ? '+' : '') + x.bias.toFixed(0) + ' ' + esc(XL('pts', 'จุด')) : '–'}</span><span>${smSpark(s)}</span></div>`; }).join('');
  const span = w ? XL(`7-day column: ${jst(new Date(w.from))} → ${jst(new Date(w.to))}, ${w.runs} intervals${smGapTxt(w)}.`, `คอลัมน์ 7 วัน: ${jst(new Date(w.from))} → ${jst(new Date(w.to))} รวม ${w.runs} ช่วง${smGapTxt(w)}`) : '';
  return `<div class="smft" role="table"><div class="smft-r smft-h" role="row">${['', ...hd].map((x) => `<span>${esc(x)}</span>`).join('')}</div>${rows}</div>
    <p class="sub smnote">${smHelp('flowtbl')}</p>`; }
function smSideUw(u, sd) {
  const L = sd === 'L', head = `<h3 class="${L ? 'up' : 'dn'}">${esc(L ? XL('Longs', 'Long') : XL('Shorts', 'Short'))}</h3>`;
  if (!u) return `<div class="smuw-s">${head}<p class="sub">${esc(XL('No open positions on this side.', 'ไม่มีโพซิชันฝั่งนี้'))}</p></div>`;
  const kv = (k, v, cl = '') => `<span><em>${esc(k)}</em><b class="num ${cl}">${v}</b></span>`;
  return `<div class="smuw-s">${head}<div class="smkv">${kv(XL('Positions', 'โพซิชัน'), `${u.n} · ${smK(u.ntl)}`)}${kv(XL('Avg entry', 'ราคาเข้าเฉลี่ย'), u.avgEntry ? px(u.avgEntry) : '–')}${kv(XL('In loss at mark', 'ขาดทุน ณ Mark'), u.lossPct == null ? '–' : u.lossPct.toFixed(0) + '%', u.lossPct > 50 ? 'dn' : '')}${kv(XL('Median liq. distance', 'ระยะถึง liq (มัธยฐาน)'), u.medLiqDist == null ? `<span class="mut">${esc(XL('none reported', 'ไม่มีรายงาน'))}</span>` : u.medLiqDist.toFixed(1) + '%')}${kv(XL('Open P&L', 'PnL ค้าง (uPnL)'), smKs(u.upnl), cls(u.upnl))}${kv(XL('With a liq. price', 'มีราคา liq'), `${u.withLiq}/${u.n}`)}</div></div>`; }
/* real clusters ladder: non-empty 1% bins, high price first, current mark between. Used here and on the Leverage tab. */
function smLadder(q) {
  if (!q || !q.bins) return `<p class="sub">${esc(T('unavail'))}</p>`;
  const mx = Math.max(1, ...q.bins.map((b) => b.long + b.short)), up = q.bins.filter((b) => b.lo >= q.mark).reverse(), dn = q.bins.filter((b) => b.lo < q.mark).reverse();
  const row = (b) => { const S_ = b.short >= b.long, v = S_ ? b.short : b.long; return `<div class="smlq-r ${S_ ? 's' : 'l'}"><span class="num">${px(b.lo)}–${px(b.hi)}</span><span class="smlq-b"><i style="width:${Math.max(2, 100 * v / mx).toFixed(1)}%"></i></span><span class="num">${smK(v)}</span></div>`; };
  const none = !q.bins.length ? `<p class="sub">${esc(XL(`No liquidation price within ±${q.range}% of mark.`, `ไม่มีราคา liq ในช่วง ±${q.range}% จาก Mark`))}</p>` : '';
  // audit L1: panel wallets use low leverage, so most value often liquidates beyond the range; when it does, say that first
  const inR = q.bins.reduce((s_, b) => s_ + b.long + b.short, 0), far = q.outside.long + q.outside.short + q.noLiq.long + q.noLiq.short, tot = inR + far;
  const lead = tot > 0 && far > inR ? `<p class="sub smlq-lead" data-smlqlead>${esc(XL(`${(100 * far / tot).toFixed(0)}% of this position value has its liquidation price more than ${q.range}% from the mark, or none reported. The clusters below cover only ${(100 * inR / tot).toFixed(0)}%.`, `มูลค่าโพซิชัน ${(100 * far / tot).toFixed(0)}% มีราคา liq ห่างจาก Mark เกิน ${q.range}% หรือไม่มีรายงาน กลุ่มด้านล่างครอบคลุมแค่ ${(100 * inR / tot).toFixed(0)}%`))}</p>` : '';
  return `${lead}<div class="smlq">${up.map(row).join('')}<div class="smlq-now"><span class="num">${px(q.mark)}</span> ${esc(XL('mark', 'Mark'))}</div>${dn.map(row).join('')}</div>${none}
    `; }
const smRealLbl = (x) => XL(`Real · Hyperliquid tracked wallets (sample of ${smPanel().universe.wallets}, ${smK(x.ntlLong + x.ntlShort)})`, `ของจริง · กระเป๋าที่ติดตามบน Hyperliquid (ตัวอย่าง ${smPanel().universe.wallets} กระเป๋า ${smK(x.ntlLong + x.ntlShort)})`);
function smUwSec() {
  const P = smPanel(); if (!P) return '';
  if (SM.sel === 'ALL') {
    const one = (u) => !u ? XL('none', 'ไม่มี') : XL(`${u.n} · ${u.lossPct == null ? '–' : u.lossPct.toFixed(0) + '%'} in loss · liq ${u.medLiqDist == null ? '–' : u.medLiqDist.toFixed(0) + '%'} away`, `${u.n} · ขาดทุน ${u.lossPct == null ? '–' : u.lossPct.toFixed(0) + '%'} · liq ห่าง ${u.medLiqDist == null ? '–' : u.medLiqDist.toFixed(0) + '%'}`);
    return `<div class="smuw-all">${smSyms().map((s) => { const x = P.coins[s], t = tokBySym(s) || { symbol: s };
      return `<div class="smuw-a" data-smsel="${esc(s)}" role="button" tabindex="0"><span class="tok">${logo(t, 'sm')}<b>${esc(s)}</b></span>${x && x.uw ? `<span class="up">${esc(XL('L', 'L'))} ${esc(one(x.uw.L))}</span><span class="dn">${esc(XL('S', 'S'))} ${esc(one(x.uw.S))}</span>` : `<span class="mut">${esc(T('unavail'))}</span>`}</div>`; }).join('')}</div>
      <p class="sub smnote">${smHelp('uw')}</p>`; }
  const x = P.coins[SM.sel]; if (!x || !x.uw) return `<p class="sub">${esc(XL('No panel position on this token in this snapshot.', 'รอบนี้ไม่มีโพซิชันของกลุ่มในเหรียญนี้'))}</p>`;
  return `<div class="smuw">${smSideUw(x.uw.L, 'L')}${smSideUw(x.uw.S, 'S')}</div>
    <div class="smlq-h"><b>${esc(XL('Liquidation clusters', 'กลุ่มจุด liq'))}</b> <span class="smreal">${esc(smRealLbl(x))}</span> ${smHelp('liq')}</div>${smLadder(x.liq)}`; }
function smDrill(a) {
  const W = smPanel() && smPanel().wallets && smPanel().wallets[a]; if (!W) return '';
  const last = SM.d.flows && SM.d.flows.last, K = { open: XL('opened', 'เปิด'), close: XL('closed', 'ปิด'), inc: XL('increased', 'เพิ่ม'), red: XL('reduced', 'ลด'), flip: XL('closed to flip', 'ปิดเพื่อกลับฝั่ง') };
  const side = (sd) => sd === 'L' ? XL('long', 'Long') : XL('short', 'Short');
  const pos = W.pos.map(([c, sd, sz, usd, en, lq, lev, up]) => `<div class="smdr-r"><b>${esc(c)}</b><span class="${sd === 'L' ? 'up' : 'dn'}">${esc(side(sd))}${lev ? ' ' + lev + '×' : ''}</span><span class="num">${smK(usd)}</span><span class="num mut">${px(en)} → ${lq ? px(lq) : '–'}</span><span class="num ${cls(up)}">${smKs(up)}</span></div>`).join('');
  const ch = W.chg == null ? XL('No previous snapshot to compare with yet.', 'ยังไม่มีรอบก่อนหน้าให้เทียบ')
    : !W.chg.length ? XL(`No change since the last snapshot (${jst(new Date(last.t0))}).`, `ไม่มีการเปลี่ยนตั้งแต่รอบก่อน (${jst(new Date(last.t0))})`) : '';
  const chl = W.chg && W.chg.length ? `<ul class="smdr-c">${W.chg.map(([c, k, sd, sz, usd]) => `<li><b>${esc(c)}</b> ${esc(side(sd))} ${esc(K[k] || k)} ${sz} ${usd != null ? `<span class="mut">≈ ${smK(usd)} ${esc(XL('at mark', 'ที่ Mark'))}</span>` : ''}</li>`).join('')}</ul>` : '';
  return `<details class="smdrill" data-smw="${esc(a)}"><summary>${esc(XL('All positions of this wallet and changes since the last snapshot', 'โพซิชันทั้งหมดของกระเป๋านี้ และการเปลี่ยนตั้งแต่รอบก่อน'))}</summary>
    <div class="smdr"><div class="smdr-r smdr-h"><span>${esc(XL('Coin', 'เหรียญ'))}</span><span>${esc(XL('Side', 'ฝั่ง'))}</span><span>${esc(XL('Value', 'มูลค่า'))}</span><span>${esc(XL('Entry → liq.', 'ราคาเข้า → liq'))}</span><span>${esc(XL('Open P&L', 'PnL ค้าง'))}</span></div>${pos}${W.more ? `<p class="sub">${esc(XL(`+${W.more} smaller positions`, `+ อีก ${W.more} โพซิชันเล็ก`))}</p>` : ''}<p class="sub smdr-t">${esc(XL(`Changes since ${last && last.t0 ? jst(new Date(last.t0)) : 'the last snapshot'}`, `เปลี่ยนตั้งแต่ ${last && last.t0 ? jst(new Date(last.t0)) : 'รอบก่อน'}`))}</p>${chl}${ch ? `<p class="sub">${esc(ch)}</p>` : ''}</div></details>`; }
async function pSmart(soft) {
  const m = $('#main'); if (!SM.cov) smLoad();
  if (SM.sel !== 'ALL' && !smSyms().includes(SM.sel)) SM.sel = 'ALL';
  const draw = () => {
    const u = SM.d && SM.d.updated; const thrs = [5e4, 1e5, 25e4, 5e5, 1e6];
    m.innerHTML = `<div class="page smp-pg">${pageHead(XL('Smart Money', 'สมาร์ทมันนี่'), `<span class="sub">${u ? esc(XL('Position snapshot as of ', 'โพซิชัน ณ รอบอัปเดต ') + jst(new Date(u))) + ' ' + fresh(u, 0.5) : ''}</span>`)}
      <p class="sub sm-intro">${esc(XL('What a fixed panel of Hyperliquid wallets changed, where it is underwater, and what it holds.', 'กลุ่มกระเป๋าคงที่บน Hyperliquid เปลี่ยนโพซิชันอะไร ติดลบตรงไหน และถืออะไรอยู่'))} ${smHelp('intro')}</p>
      <div class="filters smf">${['ALL', ...smSyms()].map((s) => `<button class="chip np" data-smsel="${esc(s)}" aria-pressed="${SM.sel === s}">${esc(smName(s))}</button>`).join('')}</div>
      ${SM.err && !SM.d ? `<div class="empty empty-cat"><img class="cat-quiet" src="icons/favicon.png" alt="" width="40" height="40" decoding="async"><p class="err">${esc(XL('Position snapshot unavailable', 'โหลดข้อมูลโพซิชันไม่ได้'))} (${esc(SM.err)}) <button class="link" data-smretry>${esc(T('retry'))}</button></p></div>` : ''}
      <p class="sub smsnap" data-smsnap>${esc(smSnapTxt())}</p>
      <div class="smcoh"><div class="seg" role="group" aria-label="${esc(XL('Cohort', 'กลุ่ม'))}">${[...(smHasPanel() ? [['panel', XL('Fixed panel', 'กลุ่มคงที่')]] : []), ['profit', XL('Most profitable', 'กำไรสูงสุด')], ['size', XL('Biggest accounts', 'บัญชีใหญ่สุด')]].map(([k, l]) => `<button data-smcoh="${k}" aria-pressed="${smCohK() === k}">${esc(l)}</button>`).join('')}</div><span class="sub">${esc(smCohDesc())} ${smHelp(smCohK() === 'panel' ? 'panel' : 'cohort')}</span>${smCohK() === 'panel' ? `` : ''}</div>
      ${SM.d && !smHasPanel() ? `<p class="sub smnote">${esc(XL('The fixed panel is not in this snapshot yet; the next data run builds it. Showing Most profitable.', 'รอบนี้ยังไม่มีfixed panel รอบข้อมูลถัดไปจะสร้างให้ ตอนนี้แสดงกลุ่มกำไรสูงสุดแทน'))}</p>` : ''}
      ${u && Date.now() - Date.parse(u) > 60 * 60e3 ? `<p class="smwarn sub">${esc(XL('Position snapshot is over an hour old. It may not reflect current holdings; live trades below do not refresh these positions.', 'โพซิชันเก่าเกิน 1 ชม. อาจไม่ตรงกับที่ถืออยู่ตอนนี้ รายการเทรดสดด้านล่างไม่ได้อัปเดตโพซิชันส่วนนี้'))}</p>` : ''}
      ${smCohK() === 'panel' ? `${smHeadline()}
      <div class="sec smflow-sec"><div class="sec-h"><h2>${esc(XL('Flows by token', 'เงินไหลรายเหรียญ'))}</h2><span class="sub">${esc(XL('fixed panel · changes between snapshots', 'fixed panel · การเปลี่ยนระหว่างรอบ'))}</span></div>${smFlowTable()}</div>
      <div class="sec card smbox smuw-sec"><div class="sec-h"><h2>${esc(XL('Who is underwater · liquidation clusters', 'ใครติดลบ · กลุ่มจุด liq'))}</h2><span class="sub">${esc(smName(SM.sel))} · ${esc(smSampleTxt())}</span></div>${smUwSec()}</div>`
        : smHasPanel() ? `` : ''}
      <div class="sec smlev-sec"><div class="sec-h"><h2>${esc(XL('Positions now', 'โพซิชันตอนนี้'))}</h2><span class="sub">${esc(XL('levels at the snapshot · sampled accounts · Hyperliquid only', 'ระดับ ณ รอบอัปเดต · เฉพาะบัญชีในกลุ่มบน Hyperliquid'))}</span></div>
      ${smKpis()}
      ${smMktStrip()}
      ${smBiasTable()}</div>
      <details class="sec card smbox smpos-sec smcol"${store.get('kms-sm-posopen', false) ? ' open' : ''} data-smcol="kms-sm-posopen"><summary class="sec-h"><h2>${esc(XL('Biggest positions · Long vs Short', 'โพซิชันใหญ่สุด · Long / Short'))}</h2><span class="sub">${esc(smName(SM.sel))} · ${esc(smCohK() === 'panel' ? XL('Fixed panel', 'กลุ่มคงที่') : smCohK() === 'size' ? XL('Biggest accounts', 'บัญชีใหญ่สุด') : XL('Most profitable', 'กำไรสูงสุด'))}</span></summary><p class="sub smnote">${smHelp('pos')}</p>${smPositions()}<p class="sub smnote">${esc(smSnapTxt())}</p></details>
      <details class="sec smtape-sec smcol"${store.get('kms-sm-tapeopen', false) ? ' open' : ''} data-smcol="kms-sm-tapeopen"><summary class="smmkt"><h2>${esc(XL('Exchange trades · separate from account snapshots', 'รายการเทรดบนกระดาน แยกจากโพซิชันบัญชี'))}</h2><span class="sub">${esc(XL('Large exchange trades (live) · observed large buys vs sells', 'รายการเทรดใหญ่ (สด) · ยอดซื้อขายขนาดใหญ่ที่เก็บได้'))}</span></summary>
      <div class="seg smmkt-seg" role="group">${[['A', XL('All', 'ทั้งหมด')], ['F', XL('Futures', 'Futures')], ['S', XL('Spot', 'Spot')]].map(([k, l]) => `<button data-smmkt="${k}" aria-pressed="${SM.mkt === k}">${esc(l)}</button>`).join('')}</div>
      <div class="smg">
        <div class="sec card smbox"><div class="sec-h"><h2>${esc(XL('Large exchange trades (live)', 'รายการเทรดใหญ่ (สด)'))} ${smHelp('tape')}</h2><label class="smthr"><span class="sub">${esc(XL('Min', 'ขั้นต่ำ'))}</span><select class="input sm" data-smthr>${thrs.map((v) => `<option value="${v}" ${SM.thr === v ? 'selected' : ''}>${smK(v)}</option>`).join('')}</select></label></div><div id="smTape">${smTape()}</div></div>
        <div class="sec card smbox"><div class="sec-h"><h2>${esc(XL('Observed large buys vs sells', 'ยอดซื้อขายขนาดใหญ่ที่เก็บได้'))} ${smHelp('coverage')}</h2><span class="sub">${esc(XL('buy / sell · net', 'ซื้อ / ขาย · สุทธิ'))}</span></div><div id="smFlow">${smFlow()}</div></div>
      </div></details>
      </div>`;
    $$('details[data-smcol]', m).forEach((d) => d.addEventListener('toggle', () => store.set(d.dataset.smcol, d.open)));
    const w = $('.smt', m); if (w) { const tw = w.closest('.tbl-wrap'); tw.addEventListener('scroll', () => tw.classList.toggle('scrolled', tw.scrollLeft > 2), { passive: true }); }
  };
  if (!SM.d && !SM.err) { draw(); await smLoadSnap(); } else if (!soft || !SM.d || Date.now() - Date.parse(SM.d.updated) > 20 * 60e3) await smLoadSnap();
  if (!soft || !SM.mk) await smLoadMk();
  if (smHasPanel() && (SM.rec === undefined || !soft)) await smLoadRec();
  if (S.route !== 'smart') return; draw(); smStart();
}
document.addEventListener('click', (e) => { if (e.target.closest('.ui-help')) return; const el = e.target.closest('[data-smsel],[data-smretry],[data-smcoh],[data-smmkt]'); if (!el) return;
  if (el.dataset.smcoh) { SM.coh = el.dataset.smcoh; store.set('kms-sm-coh2', SM.coh); return pSmart(true); }
  if (el.dataset.smmkt) { SM.mkt = el.dataset.smmkt; store.set('kms-sm-mkt', SM.mkt); $$('[data-smmkt]').forEach((b) => b.setAttribute('aria-pressed', b === el)); return smLive(); }
  if (el.dataset.smretry != null) { SM.err = null; SM.d = null; return pSmart(); }
  SM.sel = el.dataset.smsel; store.set('kms-sm-sel', SM.sel); pSmart(true); });
document.addEventListener('keydown', (e) => { if (e.key !== 'Enter' && e.key !== ' ') return; const el = e.target.closest('.smft-r[data-smsel], .smuw-a[data-smsel]'); if (!el) return; e.preventDefault(); el.click(); });
document.addEventListener('change', (e) => { const el = e.target.closest('[data-smthr]'); if (!el) return; SM.thr = +el.value; store.set('kms-sm-thr', SM.thr); smLive(); });
if (typeof I18N !== 'undefined') { I18N.en.smart = 'Smart Money'; I18N.th.smart = 'สมาร์ทมันนี่'; }
