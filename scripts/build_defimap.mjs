// DeFi strategy map data (v87, GitHub Action every 6 hours): what holders of MON, dollars, ETH and BTC can do on Monad, as actions,
// tokens and paths (scripts/defimap-lib.mjs), with each app's details and 180 days of rate history for the simulator.
// Sources (keyless): DefiLlama yields (pools, lendBorrow, per-pool history) and protocols (category, link, logo, audits, listing date).
// data/defimap.json. A run that cannot reach DefiLlama keeps the last good file (the Action's check rejects a broken one).
import fs from 'node:fs';
import { actions, tokens, paths, registry } from './defimap-lib.mjs';
const CHAIN = 'Monad', DAY = 864e5, HIST_DAYS = 180;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), iso = (t) => new Date(t).toISOString().replace('.000Z', 'Z');
async function get(u) { let e; for (let i = 0; i < 4; i++) { try { const r = await fetch(u, { headers: { 'user-agent': 'kms-capital-defimap' }, signal: AbortSignal.timeout(60000) }); if (r.ok) return r.json(); throw new Error('HTTP ' + r.status); } catch (x) { e = x; await sleep(/429/.test(x.message) ? 20000 : 2000 * (i + 1)); } } throw new Error(u.replace(/\?.*/, '') + ': ' + e.message); }
export async function build(now = Date.now()) {
  const [pools, lbRows, protos] = await Promise.all([get('https://yields.llama.fi/pools'), get('https://yields.llama.fi/lendBorrow'), get('https://api.llama.fi/protocols')]);
  const P = pools.data.filter((p) => p.chain === CHAIN), lb = {}, cat = {}, apps = {};
  for (const x of lbRows) lb[x.pool] = x;
  for (const p of protos) { cat[p.slug] = p.category; apps[p.slug] = { name: p.name, cat: p.category, url: p.url || null, logo: p.logo || null, tvl: p.chainTvls && p.chainTvls[CHAIN] != null ? Math.round(p.chainTvls[CHAIN]) : null, listed: p.listedAt || null, audited: +p.audits > 0 || (p.audit_links || []).length > 0, audit: (p.audit_links || [])[0] || null }; }
  const A = actions(P, cat, lb), T = tokens(A), PT = paths(A, T, apps, now);
  // v88: each token's contract address on Monad (from single-token pools whose symbol is that token), for reading a pasted wallet
  const pref = ['aave-v3', 'euler-v2', 'neverland', 'curvance', 'morpho-blue', 'townsquare-lending'];
  const reg = registry(P); // a pool whose underlying is a known token under another name is a vault taking that token: not the share's address
  for (const p of P.slice().sort((a, b) => (pref.indexOf(a.project) + 1 || 99) - (pref.indexOf(b.project) + 1 || 99))) { const u = p.underlyingTokens || [], s = String(p.symbol || '').toUpperCase(); if (u.length !== 1 || !T[s] || T[s].addr || /-/.test(s)) continue; const known = reg[u[0].toLowerCase()]; if (known && known !== s) continue; T[s].addr = u[0].toLowerCase(); }
  if (T.MON) T.MON.native = true; // MON itself has no contract: its balance is the account balance
  const used = new Set(PT.flatMap((p) => p.steps.map((s) => s.id).filter(Boolean))), hist = {}, errs = {};
  for (const id of used) { try { const r = await get(`https://yields.llama.fi/chart/${id}`); hist[id] = (r.data || []).filter((x) => Date.parse(x.timestamp) >= now - HIST_DAYS * DAY && x.apy != null).map((x) => [Math.floor(Date.parse(x.timestamp) / DAY) * DAY, +(+x.apy).toFixed(3)]); } catch (e) { errs[id] = String(e.message).slice(0, 100); } await sleep(200); }
  const usedApps = [...new Set(A.map((a) => a.app))].filter((s) => apps[s]);
  return { schema: 1, chain: CHAIN, updated: iso(now), sources: { yields: 'https://defillama.com/yields?chain=Monad', protocols: 'https://defillama.com/chain/monad' },
    apps: Object.fromEntries(usedApps.map((s) => [s, apps[s]])), tokens: T, actions: A, paths: PT.map((p, i) => ({ id: 'p' + i, ...p })), hist, errors: errs };
}
if (process.argv[1] && process.argv[1].endsWith('build_defimap.mjs')) build().then((o) => {
  if (o.paths.length < 20 || Object.keys(o.apps).length < 8) throw new Error(`too little: ${o.paths.length} paths, ${Object.keys(o.apps).length} apps`);
  fs.mkdirSync('data', { recursive: true }); fs.writeFileSync('data/defimap.json.tmp', JSON.stringify(o) + '\n'); fs.renameSync('data/defimap.json.tmp', 'data/defimap.json');
  console.log(`defimap: ${o.actions.length} actions, ${o.paths.length} paths (${['MON', 'USD', 'ETH', 'BTC'].map((f) => f + ' ' + o.paths.filter((p) => p.fam === f).length).join(', ')}), ${Object.keys(o.hist).length} histories, errors ${Object.keys(o.errors).length}`);
}).catch((e) => { console.error(e.message || e); process.exitCode = 1; });
