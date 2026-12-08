// DeFi strategy map data (v87 Monad; v88 Monad + Ethereum + Hyperliquid + Solana; GitHub Action every 6 hours): what holders of
// dollars, MON, ETH, BTC, HYPE and SOL can do on each chain, as actions, tokens and paths (scripts/defimap-lib.mjs), with each app's
// details, 180 days of rate history for the simulator, and what a transaction costs on each chain (for the page's moving costs).
// Sources (keyless): DefiLlama yields (pools, lendBorrow, per-pool history), protocols (category, link, logo, audits, listing date) and
// coin prices; each chain's public RPC for its gas price. data/defimap.json. A run that cannot reach DefiLlama keeps the last good
// file (the Action's check rejects a broken one); a gas price that cannot be read keeps the last one.
import fs from 'node:fs';
import { CHAINS, CHAIN_LIST, FAM_BASE, actions, tokens, paths, registry, packHist, unpackHist, SWAP_FEE, stepRisk, assetKind, famOf, addrKey } from './defimap-lib.mjs';
const DAY = 864e5, HIST_DAYS = 180, HIST_BUDGET = 8 * 6e4, GAS_UNITS = 200000, SOL_FEE = 5e-5; // an approve + deposit on an EVM chain; a Solana transaction with a priority fee
const RPC = { Monad: 'https://rpc3.monad.xyz', Ethereum: 'https://ethereum-rpc.publicnode.com', Hyperliquid: 'https://rpc.hyperliquid.xyz/evm' };
const NATIVE_ADDR = { Monad: 'MON', Ethereum: 'ETH', Hyperliquid: 'HYPE', Solana: 'SOL' }; // the chain's own coin: an account balance, not a token contract
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), iso = (t) => new Date(t).toISOString().replace('.000Z', 'Z');
async function get(u, opt = {}) { let e; for (let i = 0; i < 4; i++) { try { const r = await fetch(u, { headers: { 'user-agent': 'kms-capital-defimap', ...(opt.headers || {}) }, method: opt.method || 'GET', body: opt.body, signal: AbortSignal.timeout(60000) }); if (r.ok) return r.json(); throw new Error('HTTP ' + r.status); } catch (x) { e = x; await sleep(/429/.test(x.message) ? 20000 : 2000 * (i + 1)); } } throw new Error(u.replace(/\?.*/, '') + ': ' + e.message); }
async function gas(prev) {
  const px = await get('https://coins.llama.fi/prices/current/' + CHAIN_LIST.map((c) => 'coingecko:' + CHAINS[c].cg).join(',')).catch(() => ({ coins: {} })), out = { tx: {}, gwei: {}, px: {} };
  for (const c of CHAIN_LIST) { const p = (px.coins['coingecko:' + CHAINS[c].cg] || {}).price; let g = null;
    if (RPC[c]) { try { const r = await get(RPC[c], { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_gasPrice', params: [] }) }); g = Number(BigInt(r.result)) / 1e9; } catch (e) { g = null; } }
    const tx = p == null ? null : c === 'Solana' ? SOL_FEE * p : g == null ? null : (g * 1e-9 * GAS_UNITS) * p;
    if (tx == null && prev && prev.tx && prev.tx[c] != null) { out.tx[c] = prev.tx[c]; out.gwei[c] = prev.gwei[c]; out.px[c] = prev.px[c]; out.carried = (out.carried || []).concat(c); continue; }
    out.tx[c] = tx == null ? null : +tx.toFixed(4); out.gwei[c] = g == null ? null : +g.toPrecision(3); out.px[c] = p == null ? null : +p.toPrecision(6); }
  return { ...out, gasUnits: GAS_UNITS, solFee: SOL_FEE, swap: SWAP_FEE };
}
/* 180 days of daily rates per pool. DefiLlama's chart endpoint returns a pool's whole life and is slow (several seconds each), so a
   history from the last file that already has yesterday's point is kept (trimmed to 180 days), and the rest are fetched within a time
   budget: pools with no history first, then the oldest. One that is not reached, or fails, keeps its last history, so with four runs a
   day every pool stays within about a day. */
export async function histories(ids, now, prev, budget = HIST_BUDGET, fetchOne = (id) => get(`https://yields.llama.fi/chart/${id}`)) {
  const old = (prev && prev.schema === 2 && prev.hist) || {}, from = now - HIST_DAYS * DAY, today = Math.floor(now / DAY) * DAY, t0 = Date.now();
  const last = (h) => (h && h[2] && h[2].length ? h[0] + (h[2].length - 1) * h[1] : -Infinity), trim = (h) => packHist(unpackHist(h).filter(([t]) => t >= from));
  const hist = {}, errs = {}, info = { fetched: 0, kept: 0, missing: 0 }, todo = ids.filter((id) => last(old[id]) < today - DAY).sort((a, b) => last(old[a]) - last(old[b]));
  for (const id of ids) if (old[id] && !todo.includes(id)) { hist[id] = trim(old[id]); info.kept++; }
  for (let i = 0; i < todo.length; i += 3) {
    const batch = todo.slice(i, i + 3);
    if (Date.now() - t0 > budget) { for (const id of todo.slice(i)) if (old[id]) { hist[id] = trim(old[id]); info.kept++; } else info.missing++; break; }
    await Promise.all(batch.map(async (id) => { try { const r = await fetchOne(id); hist[id] = packHist((r.data || []).filter((x) => Date.parse(x.timestamp) >= from && x.apy != null).map((x) => [Math.floor(Date.parse(x.timestamp) / DAY) * DAY, +(+x.apy).toFixed(2)])); info.fetched++; }
      catch (e) { errs[id] = String(e.message).slice(0, 100); if (old[id]) { hist[id] = trim(old[id]); info.kept++; } else info.missing++; } await sleep(250); }));
  }
  return { hist, errs, info };
}
/* Each token's dollar price (DefiLlama coins: the contract on its chain, the chain's own coin by its CoinGecko id), for the builder's
   swap estimate. A token with no price stays without one (a dollar coin counts as $1 on the page). */
/* each token's DefiLlama price. v91: a token with no known contract (most coins only seen in a pool's name) is matched by symbol to the
   contracts the apps' own pools list (cand: chain -> address -> how many pools list it): DefiLlama's coin API returns each contract's
   symbol, and the contract most pools use wins. That gives the token its address too (so a pasted wallet can read it). */
export async function prices(T, cand = {}, fetchJSON = get) {
  const up = (x) => String(x || '').toUpperCase().replace('₮', 'T'), ok = (v) => v && v.price > 0 && (v.confidence == null || v.confidence >= 0.8);
  const key = (c, t) => (t.native ? 'coingecko:' + CHAINS[c].cg : t.addr ? CHAINS[c].coins + ':' + t.addr : null), keys = [];
  for (const c of CHAIN_LIST) for (const t of Object.values(T[c] || {})) { const k = key(c, t); if (k && !keys.includes(k)) keys.push(k); }
  const known = new Set(keys); for (const c of CHAIN_LIST) for (const a of Object.keys(cand[c] || {})) { const k = CHAINS[c].coins + ':' + a; if (!known.has(k) && !/^0x0{40}$/.test(a)) { keys.push(k); known.add(k); } }
  const got = {}; for (let i = 0; i < keys.length; i += 60) { try { const r = await fetchJSON('https://coins.llama.fi/prices/current/' + keys.slice(i, i + 60).join(',')); for (const [k, v] of Object.entries(r.coins || {})) if (ok(v)) got[k] = v; } catch (e) {} }
  for (const c of CHAIN_LIST) { const t = T[c] || {}, best = {};
    for (const [a, n] of Object.entries(cand[c] || {})) { const v = got[CHAINS[c].coins + ':' + a], s = v && up(v.symbol); if (!s || !t[s] || t[s].addr || t[s].native) continue; if (!best[s] || n > best[s][1]) best[s] = [a, n]; }
    for (const [s, [a]] of Object.entries(best)) t[s].addr = a;
    for (const x of Object.values(t)) { const v = got[key(c, x)]; if (v) x.px = +v.price.toPrecision(6); } }
}
export async function build(now = Date.now(), prev = null, budget = HIST_BUDGET) {
  const [pools, lbRows, protos, lite] = await Promise.all([get('https://yields.llama.fi/pools'), get('https://yields.llama.fi/lendBorrow'), get('https://api.llama.fi/protocols'), get('https://api.llama.fi/lite/protocols2').catch(() => ({ parentProtocols: [] }))]);
  const lb = {}, cat = {}, apps = {}; for (const x of lbRows) lb[x.pool] = x;
  for (const p of protos) { cat[p.slug] = p.category; apps[p.slug] = { name: p.name, cat: p.category, url: p.url || null, logo: p.logo || null, tvls: Object.fromEntries(CHAIN_LIST.map((c) => [c, p.chainTvls && p.chainTvls[CHAINS[c].llama] != null ? Math.round(p.chainTvls[CHAINS[c].llama]) : null])), listed: p.listedAt || null, audited: +p.audits > 0 || (p.audit_links || []).length > 0, audit: (p.audit_links || [])[0] || null }; }
  // some pools are listed under a parent (Lido, Vesper, Project 0...): its name, link and logo, and its biggest child's category
  for (const pp of lite.parentProtocols || []) { const slug = String(pp.id).replace('parent#', ''), kids = protos.filter((p) => p.parentProtocol === pp.id); if (apps[slug] || !kids.length) continue; const best = kids.slice().sort((a, b) => (b.tvl || 0) - (a.tvl || 0))[0];
    cat[slug] = best.category; apps[slug] = { name: pp.name, cat: best.category, url: pp.url || null, logo: pp.logo || null, tvls: Object.fromEntries(CHAIN_LIST.map((c) => { const v = kids.reduce((s, k) => s + ((k.chainTvls || {})[CHAINS[c].llama] || 0), 0); return [c, v ? Math.round(v) : null]; })),
      listed: Math.min(...kids.map((k) => k.listedAt || Infinity)) || null, audited: kids.some((k) => +k.audits > 0 || (k.audit_links || []).length > 0), audit: kids.flatMap((k) => k.audit_links || [])[0] || null }; if (!isFinite(apps[slug].listed)) apps[slug].listed = null; }
  const A = [], T = {}, PT = [], cand = {};
  for (const c of CHAIN_LIST) { const P = pools.data.filter((p) => p.chain === CHAINS[c].llama), a = actions(P, cat, lb, c), t = tokens(a);
    // an app holds at least what its own pools hold on this chain (DefiLlama's per-chain split can miss a parent's main product)
    const inPools = {}; for (const p of P) inPools[p.project] = (inPools[p.project] || 0) + (p.tvlUsd || 0);
    for (const s of Object.keys(inPools)) if (!apps[s]) apps[s] = { name: s.replace(/-/g, ' ').replace(/\b\w/g, (x) => x.toUpperCase()), cat: null, url: null, logo: null, tvls: {}, listed: null, audited: false, audit: null }; // listed in yields only: no audit we can point to for (const [s, v] of Object.entries(inPools)) if (apps[s]) apps[s].tvls[c] = Math.max(apps[s].tvls[c] || 0, Math.round(v));
    // each token's contract on this chain, for reading a pasted wallet: the chain's well-known tokens, then single-token lending pools
    const reg = registry(P, CHAINS[c].seed); for (const [addr, s] of Object.entries(reg)) if (t[s] && !t[s].addr && !/^0x0{40}$/.test(addr)) t[s].addr = addr;
    for (const [s, x] of Object.entries(CHAINS[c].seed)) if (t[x] && !/^0x0{40}$/.test(s)) t[x].addr = /^0x/i.test(s) ? s.toLowerCase() : s; // the well-known address wins
    if (t[NATIVE_ADDR[c]]) { t[NATIVE_ADDR[c]].native = true; delete t[NATIVE_ADDR[c]].addr; }
    // v90 builder: every coin an app takes in or gives out is a token here (a stock, gold or other coin too), so a block can offer it
    for (const x of a) for (const sym of [...x.ins, x.out].filter(Boolean)) if (!t[sym]) t[sym] = { fam: famOf(sym, t), kind: assetKind(sym) || 'other' };
    for (const [addr, sym] of Object.entries(reg)) if (t[sym] && !t[sym].addr && !t[sym].native && !/^0x0{40}$/.test(addr)) t[sym].addr = addr;
    const ids = new Set(a.map((x) => x.id)); cand[c] = {}; for (const p of P) if (ids.has(p.pool)) for (const u of p.underlyingTokens || []) { const k = addrKey(u); cand[c][k] = (cand[c][k] || 0) + 1; }
    A.push(...a); T[c] = t; PT.push(...paths(a, t, apps, now, c)); }
  for (const a of A) { const k = stepRisk(a, apps[a.app], now); a.rk = [+k.r.toFixed(2), k.why]; } // each app action's own risk, for the builder's blocks
  await prices(T, cand);
  PT.sort((a, b) => b.apy - a.apy);
  // every action is kept (v90: the builder offers each app that takes a coin); histories: the paths' steps first, then the rest
  const used = new Set(PT.flatMap((p) => p.steps.map((s) => s.id).filter(Boolean))), ids = [...used, ...A.map((a) => a.id).filter((id) => !used.has(id))], { hist, errs, info } = await histories(ids, now, prev, budget);
  const usedApps = [...new Set(A.map((a) => a.app))].filter((s) => apps[s]);
  return { schema: 2, chains: CHAIN_LIST, updated: iso(now), sources: { yields: 'https://defillama.com/yields', protocols: 'https://defillama.com/', cctp: 'https://developers.circle.com/cctp' },
    start: Object.fromEntries(CHAIN_LIST.map((c) => [c, CHAINS[c].start])), usd: FAM_BASE.USD, costs: await gas(prev && prev.costs), apps: Object.fromEntries(usedApps.map((s) => [s, apps[s]])), tokens: T, actions: A, paths: PT.map((p, i) => ({ id: 'p' + i, ...p })), hist, errors: errs, histInfo: info };
}
if (process.argv[1] && process.argv[1].endsWith('build_defimap.mjs')) {
  let prev = null; try { prev = JSON.parse(fs.readFileSync('data/defimap.json', 'utf8')); } catch (e) {}
  if (prev && !prev.hist) try { prev.hist = JSON.parse(fs.readFileSync('data/defimap-hist.json', 'utf8')).hist; } catch (e) {} /* v91: histories are a file of their own */
  build(Date.now(), prev).then((o) => {
    const n = (c, f) => o.paths.filter((p) => p.chain === c && (!f || p.fam === f)).length;
    if (n('Monad') < 20 || n('Ethereum') < 50 || n('Solana') < 20 || n('Hyperliquid') < 10 || Object.keys(o.apps).length < 40) throw new Error(`too little: ${CHAIN_LIST.map((c) => c + ' ' + n(c)).join(', ')}, ${Object.keys(o.apps).length} apps`);
    fs.mkdirSync('data', { recursive: true }); const { hist, ...main } = o; /* the page loads the histories only to simulate (most of the bytes) */
    for (const [f, v] of [['data/defimap-hist.json', { schema: 1, updated: o.updated, hist }], ['data/defimap.json', main]]) { fs.writeFileSync(f + '.tmp', JSON.stringify(v) + '\n'); fs.renameSync(f + '.tmp', f); }
    console.log(`defimap: ${o.actions.length} actions, ${o.paths.length} paths (${CHAIN_LIST.map((c) => c + ' ' + n(c)).join(', ')}), ${Object.keys(o.hist).length} histories (fetched ${o.histInfo.fetched}, kept ${o.histInfo.kept}, missing ${o.histInfo.missing}), errors ${Object.keys(o.errors).length}, tx $ ${JSON.stringify(o.costs.tx)}`);
  }).catch((e) => { console.error(e.message || e); process.exitCode = 1; });
}
