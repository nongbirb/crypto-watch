// Daily cross-check (docs/xcheck.md) -> data/xcheck.json.
// Two kinds of check, each against an independent source taken at the same time:
//  1. venue: the site's own exchange readers (leverage.js, run here in a sandbox with fetch) for BTC, ETH and SOL on each venue,
//     against CoinGecko's per-exchange derivatives tickers: open interest (one side), mark price, funding in the venue's own interval.
//  2. file: numbers our Actions store (data/lev/recent.json, funding.json, smart_money.json, data/hlliq.json, screener.json)
//     against CoinGecko now, or against OKX candles at the time the file was built.
// A check fails only on a gap no market move explains (units, sides, decimals). Any failure exits 1, so the scheduled run shows red
// and GitHub emails the repository owner. Binance and Bybit refuse GitHub's US servers, so they are recorded as skipped, not failed.
// Usage: node scripts/build_xcheck.mjs [--dry]
import fs from 'node:fs'; import vm from 'node:vm'; import path from 'node:path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..'), P = (f) => path.join(ROOT, f);
const CG = 'https://api.coingecko.com/api/v3', OKX = 'https://www.okx.com/api/v5', COINS = ['BTC', 'ETH', 'SOL'];
const CGX = { okx: 'okex_swap', hyperliquid: 'hyperliquid', bitget: 'bitget_futures', gate: 'gate_futures', lighter: 'lighter', binance: 'binance_futures', bybit: 'bybit' };
const TOL = { oi: 0.12, oiFile: 0.2, px: 0.005, pxFile: 0.01 }; // relative; files are up to a few hours old, so they get more room
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const getJSON = async (u, o) => { const r = await fetch(u, { ...(o || {}), headers: { 'User-Agent': 'kms-capital-xcheck', ...((o || {}).headers || {}) }, signal: AbortSignal.timeout(25000) });
  if (!r.ok) throw new Error(`${u.split('?')[0]} HTTP ${r.status}`); return r.json(); };
const read = (f) => { try { return JSON.parse(fs.readFileSync(P(f), 'utf8')); } catch (e) { return null; } };
const rel = (a, b) => (b ? Math.abs(a - b) / Math.abs(b) : Infinity);
const R2 = (x, d = 4) => (x == null || !Number.isFinite(x) ? null : +x.toPrecision(d));

/* the browser's venue readers, unchanged: leverage.js from its first line to the listing helpers */
export function loadReaders(src = fs.readFileSync(P('leverage.js'), 'utf8')) {
  const end = src.indexOf('\n', src.indexOf('const has = ')) + 1; if (end <= 0) throw new Error('leverage.js: venue readers not found');
  const store = {}, ctx = vm.createContext({ getJSON, fetch, console, Date, Math, Promise, Map, Set, JSON, Number, String, Object, Array, Boolean, Error, AbortSignal, setTimeout, isFinite, parseFloat,
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } } });
  vm.runInContext(src.slice(0, end) + '\nthis.VF = VF; this.extraVenues = extraVenues; this.perpVenues = perpVenues;', ctx, { filename: 'leverage.js' });
  return ctx;
}
/* CoinGecko's ticker for the same contract: same base, perpetual, USDT/USDC/USD-margined; the exact symbol when it matches, else the largest */
export function pickTicker(tks, sym, pair) {
  const c = (tks || []).filter((x) => x.base === sym && x.contract_type === 'perpetual' && ['USDT', 'USDC', 'USD'].includes(x.target) && +x.open_interest_usd > 0);
  const norm = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return c.find((x) => norm(x.symbol) === norm(pair)) || c.find((x) => norm(x.symbol).startsWith(norm(pair))) || c.sort((a, b) => b.open_interest_usd - a.open_interest_usd)[0] || null;
}
export function judge(kind, ours, ref, tol) {
  if (ours == null || ref == null || !Number.isFinite(ours) || !Number.isFinite(ref)) return { ok: null, diff: null };
  if (kind === 'funding') { const d = Math.abs(ours - ref); return { ok: d <= 0.01 || (Math.sign(ours) === Math.sign(ref) && rel(ours, ref) <= 1), diff: R2(ours - ref, 3) }; } // percentage points
  const d = rel(ours, ref); return { ok: d <= tol, diff: R2(100 * (ours - ref) / ref, 3) };
}

async function main(dry) {
  const now = new Date(), checks = [], add = (c) => checks.push({ ...c, ok: c.ok ?? null });
  const cg = {};
  for (const [v, id] of Object.entries(CGX)) { try { cg[v] = (await getJSON(`${CG}/derivatives/exchanges/${id}?include_tickers=unexpired`)).tickers; } catch (e) { cg[v] = { err: e.message }; } await sleep(6500); }
  // 1) the site's readers vs CoinGecko
  const ctx = loadReaders(), tok = (read('tokens.json') || {}).tokens || [];
  for (const sym of COINS) {
    const t = tok.find((x) => x.symbol === sym) || { symbol: sym, sources: [], perps: {} };
    for (const [v, pair] of [...ctx.perpVenues(t), ...ctx.extraVenues(t)]) {
      const base = { group: 'venue', venue: v, sym, pair };
      let x; try { x = await ctx.VF[v](pair); } catch (e) { add({ ...base, what: 'read', ok: /HTTP 4(03|51)/.test(e.message) ? null : false, skip: /HTTP 4(03|51)/.test(e.message) ? 'refused from GitHub servers' : undefined, note: e.message }); continue; }
      const tk = Array.isArray(cg[v]) ? pickTicker(cg[v], sym, pair) : null;
      if (!tk) { add({ ...base, what: 'reference', skip: cg[v] && cg[v].err ? 'CoinGecko: ' + cg[v].err : 'no CoinGecko ticker' }); continue; }
      const ref = { oi: +tk.open_interest_usd, px: +tk.last, f: tk.funding_rate == null ? null : +tk.funding_rate };
      add({ ...base, what: 'open interest', ours: Math.round(x.oiUsd), ref: Math.round(ref.oi), refSrc: `CoinGecko ${tk.symbol}`, ...judge('oi', x.oiUsd, ref.oi, TOL.oi) });
      add({ ...base, what: 'price', ours: R2(x.mark, 7), ref: R2(ref.px, 7), refSrc: `CoinGecko ${tk.symbol} last`, ...judge('px', x.mark, ref.px, TOL.px) });
      if (x.f8 != null && ref.f != null) { const f = x.f8 * 100 * (x.ih || 8) / 8; add({ ...base, what: `funding (% per ${x.ih || 8}h)`, ours: R2(f, 3), ref: R2(ref.f, 3), refSrc: `CoinGecko ${tk.symbol}`, ...judge('funding', f, ref.f) }); }
    }
  }
  // 2) stored numbers
  const hlRef = (s) => { const k = Array.isArray(cg.hyperliquid) && pickTicker(cg.hyperliquid, s, s + '-USD'); return k ? +k.open_interest_usd : null; };
  const okRef = (s) => { const k = Array.isArray(cg.okx) && pickTicker(cg.okx, s, s + '-USDT-SWAP'); return k ? +k.open_interest_usd : null; };
  const file = (f, what, sym, ours, ref, refSrc, tol, at) => add({ group: 'file', file: f, what, sym, ours: ours == null ? null : Math.round(ours), ref: ref == null ? null : Math.round(ref), refSrc, at, ...judge('oi', ours, ref, tol) });
  const lr = read('data/lev/recent.json'); if (lr && lr.hours) { const h = Object.keys(lr.hours).sort().pop(), k = lr.hlOneSide ? 1 : 0.5;
    for (const s of COINS) { const r = lr.hours[h][s]; if (!r) continue; file('data/lev/recent.json', 'OKX open interest', s, r[0] * 1e3, okRef(s), 'CoinGecko OKX now', TOL.oiFile, h + ':00Z');
      file('data/lev/recent.json', 'Hyperliquid open interest', s, r[1] * 1e3 * k, hlRef(s), 'CoinGecko Hyperliquid now', TOL.oiFile, h + ':00Z'); } }
  const fu = read('data/funding.json'); for (const s of COINS) if (fu && fu.coins && fu.coins[s]) file('data/funding.json', 'Hyperliquid open interest', s, fu.coins[s].oi, hlRef(s), 'CoinGecko Hyperliquid now', TOL.oiFile, fu.updated);
  const sm = read('smart_money.json'); for (const s of COINS) if (sm && sm.market && sm.market[s]) file('smart_money.json', 'Hyperliquid open interest', s, sm.market[s].oiUsd, hlRef(s), 'CoinGecko Hyperliquid now', TOL.oiFile, sm.marketAt);
  const hq = read('data/hlliq.json'); for (const s of COINS) { const c = hq && hq.coins && hq.coins[s]; if (!c) continue;
    file('data/hlliq.json', 'Hyperliquid open interest', s, c.oi, hlRef(s), 'CoinGecko Hyperliquid now', TOL.oiFile, hq.updated);
    add({ group: 'file', file: 'data/hlliq.json', what: 'tracked accounts within open interest', sym: s, ours: c.cov, ref: 100, refSrc: 'at most 100 % of one side', at: hq.updated, ok: c.cov != null && c.cov <= 100 && (c.long + c.short) / 2 <= c.oi * 1.05, diff: null }); }
  // screener prices (CoinGecko) vs OKX 1-minute candles at the moment CoinGecko priced each coin (v116: `pt`; CoinGecko's
  // price can be minutes older than the file, which on a fast day showed a false 1% gap), else at the file time
  const sc = read('screener.json'); if (sc && Array.isArray(sc.coins)) {
    for (const c of sc.coins.filter((x) => x.rank && x.rank <= 15 && !/USD|DAI/.test(x.s)).slice(0, 10)) {
      const at = Date.parse(c.pt || sc.updated);
      try { const k = (await getJSON(`${OKX}/market/history-candles?instId=${c.s}-USDT&bar=1m&after=${at + 6e4}&limit=3`)).data; const row = k && k.find((r) => +r[0] <= at) || (k && k[0]);
        if (!row) { add({ group: 'file', file: 'screener.json', what: 'price', sym: c.s, skip: 'no OKX candle' }); continue; }
        add({ group: 'file', file: 'screener.json', what: 'price', sym: c.s, ours: c.p, ref: +row[4], refSrc: c.pt ? 'OKX spot 1m close when CoinGecko priced it' : 'OKX spot 1m close at the file time', at: c.pt || sc.updated, ...judge('px', c.p, +row[4], TOL.pxFile) });
      } catch (e) { add({ group: 'file', file: 'screener.json', what: 'price', sym: c.s, skip: e.message }); }
      await sleep(250); } }
  const n = { ok: checks.filter((c) => c.ok === true).length, fail: checks.filter((c) => c.ok === false).length, skip: checks.filter((c) => c.ok == null).length };
  const out = { schema: 1, updated: now.toISOString(), tolerances: TOL, summary: n, checks };
  if (!dry) fs.writeFileSync(P('data/xcheck.json'), JSON.stringify(out, null, 0) + '\n');
  for (const c of checks.filter((c) => c.ok === false)) console.log('FAIL', c.group, c.venue || c.file, c.sym, c.what, 'ours', c.ours, 'ref', c.ref, c.diff != null ? `(${c.diff})` : '', c.note || '');
  console.log(`cross-check: ${n.ok} ok, ${n.fail} failed, ${n.skip} skipped`);
  return n.fail ? 1 : 0;
}
if (import.meta.url === `file://${process.argv[1]}`) main(process.argv.includes('--dry')).then((c) => process.exit(c), (e) => { console.error(e); process.exit(2); });
