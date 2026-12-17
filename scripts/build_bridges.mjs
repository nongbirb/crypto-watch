// Bridge safety on Monad (v104, GitHub Action every 3 hours): who controls each bridged token on Monad, and how its bridge checks
// messages, read straight from Monad's chain with public eth_calls. Nothing is copied from another site.
//   Token list: monad-crypto/token-list (MIT), tokens with extensions.bridgeInfo (protocol + bridge contract).
//   Verifier names: LayerZero's public DVN metadata (metadata.layerzero-api.com), Monad entries only.
//   Prices (for sorting by value only): CoinGecko simple price, by the list's coinGeckoId.
// Per token: supply; proxy implementation (EIP-1967 or the older zeppelinos slots); who can upgrade it (proxy admin, or the owner for
// UUPS tokens) and who owns it, each resolved to a single key, a Safe multisig (threshold of owners) or a timelock (delay); paused.
// Per bridge: owner and paused, plus
//   LayerZero OFT: for every lane with a peer set, the receive library's ULN config on Monad (confirmations, required verifiers,
//     optional verifiers and their threshold); the weakest lane is reported;
//   Chainlink CCIP: the token pool (router -> onRamp -> pool), its lanes and whether each lane's inbound rate limit is on;
//   Wormhole NTT: manager version, rate-limit window, pauser.
// Changes since the previous run (new implementation, new owner or admin, threshold or delay change, pause, verifier change,
// rate limits switched off, supply moved over 25 %) are appended to `changes` (90 days kept). Facts only: not a security rating.
import fs from 'node:fs';
const OUT = 'data/bridges.json';
const LIST = 'https://raw.githubusercontent.com/monad-crypto/token-list/main/tokenlist-mainnet.json';
const DVN_META = 'https://metadata.layerzero-api.com/v1/metadata/dvns';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), iso = (t) => new Date(t).toISOString().replace(/\.\d+Z$/, 'Z');
const ZERO = '0x' + '0'.repeat(40), D = 864e5;
const SEL = { totalSupply: '18160ddd', decimals: '313ce567', owner: '8da5cb5b', paused: '5c975abb', isPaused: 'b187bd26', getThreshold: 'e75235b8', getOwners: 'a0e67e2b',
  getMinDelay: 'f27a0c92', endpoint: '5e280f11', peers: 'bb0b6a53', getReceiveLibrary: '402f8468', getConfig: '2b3197b9', getOnRamp: 'a8d87a3b',
  getPoolBySourceToken: '48a98aa4', getSupportedChains: 'c4bffe2b', inboundLimiter: 'af58d59f', nttVersion: 'c0b07bde', rateLimitDuration: '74aa7bfc', pauser: '9fd0506d' };
const SLOT = { impl: '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc', admin: '0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103',
  beacon: '0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50',
  zImpl: '0x7050c9e0f4ca769c69bd3a8ef740bc37934f8e2c036e5a723fd8ee048ed3f8c3', zAdmin: '0x10d6a54a4754c8869d6886b5f5d7fbfa5b4522237ea5c60d11bc4e7a1ff9390b' };
// LayerZero V2 endpoint ids checked for peers (main EVM chains plus Solana); a lane counts only where the OApp has a peer set
export const LZ_EIDS = { 30101: 'Ethereum', 30102: 'BNB Chain', 30106: 'Avalanche', 30109: 'Polygon', 30110: 'Arbitrum', 30111: 'Optimism', 30181: 'Mantle', 30183: 'Linea',
  30184: 'Base', 30168: 'Solana', 30214: 'Scroll', 30243: 'Blast', 30280: 'Sei', 30320: 'Unichain', 30332: 'Sonic', 30339: 'Ink', 30362: 'Berachain', 30367: 'HyperEVM',
  30383: 'Plasma', 30396: 'Stable', 30145: 'Gnosis', 30324: 'Abstract', 30390: 'Katana', 30151: 'Metis' };
const CCIP_ETH = 5009297550715157269n;
const hex64 = (n) => BigInt(n).toString(16).padStart(64, '0'), pad = (a) => a.replace(/^0x/, '').toLowerCase().padStart(64, '0');
const addrOf = (w) => (w && w.length >= 66 ? '0x' + w.slice(-40).toLowerCase() : null);
const word = (h, i) => h.slice(2 + i * 64, 66 + i * 64);
const big = (h, i = 0) => (h && h.length >= 66 + i * 64 ? BigInt('0x' + word(h, i)) : null);

let rid = 0, nReq = 0, nErr = 0;
// rpc.monad.xyz takes batches of 20; rpc3 refuses batches over about 10 ("Batch size too large"), so it gets 8.
// A call that reverts is an answer (the contract has no such function): null. Any other error (rate limit, batch refused, timeout)
// is retried on the next endpoint, up to 6 rounds.
const EP = [{ url: 'https://rpc.monad.xyz', n: 20 }, { url: 'https://rpc3.monad.xyz', n: 8 }];
const PACE = process.env.BRIDGES_TEST ? 0 : 120, BACKOFF = process.env.BRIDGES_TEST ? 1 : 1500; // ms between batches: GitHub's runners share IPs and get rate-limited when calls go out back to back
async function post(url, body) { nReq++; const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': 'kms-capital-bridges' }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
  if (r.status === 429 || r.status >= 500) throw new Error('HTTP ' + r.status); const j = await r.json(); if (!Array.isArray(j)) throw new Error('not a batch reply'); return j; }
async function rpcBatch(calls) { // [{method, params}] -> results (null = reverted or never answered)
  const out = new Array(calls.length).fill(null); let todo = calls.map((_, i) => i);
  for (let round = 0; round < 8 && todo.length; round++) {
    const ep = EP[round % EP.length], next = [];
    for (let s = 0; s < todo.length; s += ep.n) {
      const idx = todo.slice(s, s + ep.n), body = idx.map((i) => ({ jsonrpc: '2.0', id: ++rid, method: calls[i].method, params: calls[i].params }));
      try { const j = await post(ep.url, body), m = new Map(j.map((x) => [x.id, x]));
        body.forEach((b, k) => { const x = m.get(b.id);
          if (x && x.error == null && x.result != null) out[idx[k]] = x.result;
          else if (x && x.error && (x.error.code === 3 || /revert/i.test(x.error.message || ''))) out[idx[k]] = null;
          else next.push(idx[k]); });
      } catch (e) { next.push(...idx); }
      await sleep(PACE);
    }
    todo = next; if (todo.length) await sleep(BACKOFF * (round + 1));
  }
  nErr += todo.length; out.bad = new Set(todo); return out; // .bad: never answered (not the same as reverted)
}
const ec = (to, sel, args = '') => ({ method: 'eth_call', params: [{ to, data: '0x' + sel + args }, 'latest'] });
const st = (to, slot) => ({ method: 'eth_getStorageAt', params: [to, slot, 'latest'] });
const code = (to) => ({ method: 'eth_getCode', params: [to, 'latest'] });

// who is behind an address: a single key, a Safe (threshold of owners), a timelock (delay), or another contract
export async function controllers(addrs) {
  const u = [...new Set(addrs.filter((a) => a && a !== ZERO))], res = {};
  const r = await rpcBatch(u.flatMap((a) => [code(a), ec(a, SEL.getThreshold), ec(a, SEL.getOwners), ec(a, SEL.getMinDelay)]));
  u.forEach((a, i) => { const [c, thr, own, dl] = r.slice(i * 4, i * 4 + 4);
    if (r.bad.has(i * 4)) { res[a] = { a, kind: 'unknown' }; return; } // code not read: never guess "single wallet"
    if (!c || c === '0x') { res[a] = { a, kind: 'eoa' }; return; }
    if (c.startsWith('0xef0100')) { res[a] = { a, kind: 'eoa', note: '7702' }; return; } // EIP-7702 delegated key: still one key
    const t = big(thr), n = own && own.length >= 130 ? Number(big(own, 1)) : null;
    if (t != null && n != null && t > 0n && t <= BigInt(n) && n < 100) { res[a] = { a, kind: 'safe', thr: Number(t), n }; return; }
    const d = big(dl); if (d != null && d < 10n ** 9n && dl.length === 66) { res[a] = { a, kind: 'timelock', delay: Number(d) }; return; }
    res[a] = [1, 2, 3].some((k) => r.bad.has(i * 4 + k)) ? { a, kind: 'unknown' } : { a, kind: 'contract' }; });
  return res;
}
export function ulnDecode(h) { // getConfig returns bytes(abi.encode(UlnConfig)); UlnConfig = (uint64 confirmations, uint8 req, uint8 opt, uint8 optThr, address[] req, address[] opt)
  // anything that does not decode cleanly (wrong shape, counts that disagree with the arrays) is null, never a guess
  try {
    if (!h || h.length < 2 + 64 * 8 || h.length > 2 + 64 * 200) return null;
    const b = h.slice(2), bytes = b.length / 2, at = (off) => { if (off < 0 || off + 32 > bytes) throw new Error('out of range'); return b.slice(off * 2, off * 2 + 64); };
    const n0 = (off) => { const v = BigInt('0x' + at(off)); if (v > 10n ** 6n) throw new Error('too big'); return Number(v); };
    // layout: [offset of bytes][length of bytes][offset of the UlnConfig tuple (it has dynamic arrays)][tuple head ...]; array offsets are from the tuple head
    const data = n0(0) + 32, start = data + n0(data);
    const f = (i) => n0(start + i * 32);
    const conf = f(0), req = f(1), opt = f(2), optThr = f(3);
    const arr = (offWord, want) => { const off = start + f(offWord), n = n0(off); if (n > 32 || (want != null && n !== want)) throw new Error('bad array'); return Array.from({ length: n }, (_, i) => '0x' + at(off + 32 + i * 32).slice(24)); };
    if (req > 32 || opt > 32 || optThr > opt) return null;
    return { conf, req, opt, optThr, reqDvns: arr(4, req === 255 ? 0 : req), optDvns: arr(5, opt) };
  } catch (e) { return null; }
}
export function flagsOf(t) {
  const f = [], keys = [t.tok.owner, t.tok.upg, t.br && (t.br.ccip ? t.br.ccip.owner : t.br.owner)].filter(Boolean); // CCIP: the shared Router's owner is Chainlink's, the token pool's owner is the one that matters
  if (keys.some((c) => c.kind === 'eoa')) f.push('eoa');
  if (t.tok.proxy && t.tok.upg && (t.tok.upg.kind === 'eoa' || t.tok.upg.kind === 'safe')) f.push('notimelock'); // only when we know there is no delay: another contract may add one
  if (t.br && t.br.lz && t.br.lz.lanes && t.br.lz.min != null && t.br.lz.min <= 1) f.push('lz1');
  if (t.tok.paused || (t.br && t.br.paused)) f.push('paused');
  if (t.br && t.br.ccip && t.br.ccip.lanes > 0 && t.br.ccip.limited === 0) f.push('norl');
  return f;
}
const ctlKey = (c) => (c ? `${c.a}|${c.kind}|${c.thr ?? ''}/${c.n ?? ''}|${c.delay ?? ''}` : '');
const ctlTxt = (c) => (!c ? 'none' : c.kind === 'safe' ? `${c.thr}-of-${c.n} Safe ${c.a.slice(0, 8)}` : c.kind === 'timelock' ? `timelock ${Math.round(c.delay / 3600)}h ${c.a.slice(0, 8)}` : `${c.kind} ${c.a.slice(0, 8)}`);
export function diff(prev, cur, now) { // facts that changed since the last run
  const P = new Map((prev && prev.tokens || []).map((t) => [t.addr, t])), out = [];
  const push = (t, k, from, to) => out.push({ t: iso(now), s: t.s, addr: t.addr, k, from, to });
  for (const t of cur.tokens) { const p = P.get(t.addr); if (!p || p.miss || t.miss || t.carried) continue; // incomplete or carried facts: no change is claimed
    if ((p.tok.proxy || '') !== (t.tok.proxy || '') && p.tok.proxy && t.tok.proxy) push(t, 'impl', p.tok.proxy, t.tok.proxy);
    for (const [k, a, b] of [['upgrader', p.tok.upg, t.tok.upg], ['owner', p.tok.owner, t.tok.owner], ['bridgeOwner', p.br && p.br.owner, t.br && t.br.owner]])
      if (a && b && ctlKey(a) !== ctlKey(b)) push(t, k, ctlTxt(a), ctlTxt(b));
    const pp = !!(p.tok.paused || (p.br && p.br.paused)), cp = !!(t.tok.paused || (t.br && t.br.paused)); if (pp !== cp) push(t, cp ? 'paused' : 'unpaused', String(pp), String(cp));
    const pl = p.br && p.br.lz, cl = t.br && t.br.lz;
    if (pl && cl && pl.lanes && cl.lanes) { if (pl.min !== cl.min) push(t, 'verifiers', `${pl.min}`, `${cl.min}`); if (pl.conf !== cl.conf) push(t, 'confirmations', `${pl.conf}`, `${cl.conf}`);
      if ((pl.dvns || []).join() !== (cl.dvns || []).join()) push(t, 'dvnSet', (pl.dvns || []).join(', '), (cl.dvns || []).join(', ')); }
    const pc = p.br && p.br.ccip, cc = t.br && t.br.ccip; if (pc && cc && pc.limited !== cc.limited) push(t, 'rateLimits', `${pc.limited}/${pc.lanes}`, `${cc.limited}/${cc.lanes}`);
    if (p.supply > 0 && t.supply >= 0 && Math.abs(t.supply / p.supply - 1) > 0.25 && Math.max(p.usd || 0, t.usd || 0) > 1e5) push(t, 'supply', String(p.supply), String(t.supply));
  }
  return out;
}

export async function build(now = Date.now(), prev = null) {
  const prevTok = new Map((prev && prev.tokens || []).map((t) => [t.addr, t]));
  const getJ = async (u, ms = 30000) => { for (let i = 0; i < 3; i++) { try { const r = await fetch(u, { headers: { 'user-agent': 'kms-capital-bridges' }, signal: AbortSignal.timeout(ms) }); if (r.ok) return r.json(); } catch (e) {} await sleep(2000 * (i + 1)); } return null; };
  const list = await getJ(LIST); if (!list || !Array.isArray(list.tokens)) throw new Error('token list unavailable');
  const toks = list.tokens.filter((x) => x.chainId === 143 && x.extensions && x.extensions.bridgeInfo && /^0x[0-9a-fA-F]{40}$/.test(x.address))
    .map((x) => ({ s: x.symbol, name: x.name, addr: x.address.toLowerCase(), dec: x.decimals, cg: x.extensions.coinGeckoId || null, proto: x.extensions.bridgeInfo.protocol,
      bridge: /^0x[0-9a-fA-F]{40}$/.test(x.extensions.bridgeInfo.bridgeAddress || '') ? x.extensions.bridgeInfo.bridgeAddress.toLowerCase() : null }));
  const meta = await getJ(DVN_META, 40000), dvnName = (a) => { const m = meta && meta.monad && meta.monad.dvns && meta.monad.dvns[a.toLowerCase()]; return m ? m.canonicalName : a.slice(0, 10); };
  // 1) token facts
  const r1 = await rpcBatch(toks.flatMap((t) => [ec(t.addr, SEL.totalSupply), st(t.addr, SLOT.impl), st(t.addr, SLOT.admin), st(t.addr, SLOT.beacon), st(t.addr, SLOT.zImpl), st(t.addr, SLOT.zAdmin), ec(t.addr, SEL.owner), ec(t.addr, SEL.paused)]));
  const ownerOf = {}, adminOwnerAsk = [];
  const miss = (r, per, owner) => r.bad.forEach((j) => { const t = owner(Math.floor(j / per), j); if (t) t._miss = (t._miss || 0) + 1; });
  miss(r1, 8, (i) => toks[i]);
  toks.forEach((t, i) => { const [sup, im, ad, be, zi, za, ow, pa] = r1.slice(i * 8, i * 8 + 8);
    const s = big(sup); t.supply = s == null ? null : Number(s) / 10 ** t.dec;
    const impl = [im, zi, be].map(addrOf).find((a) => a && a !== ZERO) || null, admin = [ad, za].map(addrOf).find((a) => a && a !== ZERO) || null;
    t._impl = impl; t._admin = admin; t._owner = addrOf(ow); t._paused = pa && pa.length === 66 ? big(pa) === 1n : null;
    if (admin) adminOwnerAsk.push(admin); });
  // a proxy admin that is a ProxyAdmin contract is controlled by its owner
  const au = [...new Set(adminOwnerAsk)], ra = await rpcBatch(au.flatMap((a) => [code(a), ec(a, SEL.owner)]));
  au.forEach((a, i) => { const c = ra[i * 2], o = addrOf(ra[i * 2 + 1]); ownerOf[a] = c && c !== '0x' && o && o !== ZERO ? o : a; });
  ra.bad.forEach((j) => toks.filter((t) => t._admin === au[Math.floor(j / 2)]).forEach((t) => { t._miss = (t._miss || 0) + 1; }));
  // 2) bridge facts (owner, paused) + protocol specifics
  const brs = toks.filter((t) => t.bridge && t.bridge !== t.addr ? true : !!t.bridge);
  const r2 = await rpcBatch(brs.flatMap((t) => [ec(t.bridge, SEL.owner), ec(t.bridge, SEL.paused), ec(t.bridge, SEL.isPaused)]));
  miss(r2, 3, (i) => brs[i]);
  brs.forEach((t, i) => { const [ow, pa, ip] = r2.slice(i * 3, i * 3 + 3); t._bOwner = addrOf(ow); const p = [pa, ip].find((x) => x && x.length === 66); t._bPaused = p ? big(p) === 1n : null; });
  // LayerZero: endpoint, peers on each eid, receive library + ULN config on lanes with a peer
  const lz = toks.filter((t) => /layerzero/i.test(t.proto) && t.bridge), eids = Object.keys(LZ_EIDS).map(Number);
  const rep = await rpcBatch(lz.map((t) => ec(t.bridge, SEL.endpoint)));
  miss(rep, 1, (i) => lz[i]); lz.forEach((t, i) => { t._ep = addrOf(rep[i]); });
  const peerAsk = lz.filter((t) => t._ep).flatMap((t) => eids.map((e) => ({ t, e })));
  const rpe = await rpcBatch(peerAsk.map(({ t, e }) => ec(t.bridge, SEL.peers, hex64(e))));
  miss(rpe, 1, (i) => peerAsk[i].t);
  const lanes = peerAsk.filter((_, i) => rpe[i] && rpe[i].length === 66 && big(rpe[i]) !== 0n);
  const rlib = await rpcBatch(lanes.map(({ t, e }) => ec(t._ep, SEL.getReceiveLibrary, pad(t.bridge) + hex64(e))));
  const rcfg = await rpcBatch(lanes.map(({ t, e }, i) => { const lib = addrOf(rlib[i] && rlib[i].slice(0, 66)); return lib ? ec(t._ep, SEL.getConfig, pad(t.bridge) + pad(lib) + hex64(e) + hex64(2)) : ec(t._ep, '00000000'); }));
  miss(rlib, 1, (i) => lanes[i].t); miss(rcfg, 1, (i) => lanes[i].t);
  lanes.forEach(({ t, e }, i) => { const c = ulnDecode(rcfg[i]); (t._lanes = t._lanes || []).push({ eid: e, chain: LZ_EIDS[e], ...(c || { err: true }) }); });
  // Chainlink CCIP: router -> onRamp (Ethereum lane) -> token pool; its lanes and inbound rate limits
  const cc = toks.filter((t) => /ccip/i.test(t.proto) && t.bridge);
  const ron = await rpcBatch(cc.map((t) => ec(t.bridge, SEL.getOnRamp, hex64(CCIP_ETH))));
  const rpool = await rpcBatch(cc.map((t, i) => { const o = addrOf(ron[i]); return o && o !== ZERO ? ec(o, SEL.getPoolBySourceToken, hex64(CCIP_ETH) + pad(t.addr)) : ec(t.addr, '00000000'); }));
  miss(ron, 1, (i) => cc[i]); miss(rpool, 1, (i) => cc[i]);
  cc.forEach((t, i) => { const p = addrOf(rpool[i]); t._pool = p && p !== ZERO ? p : null; });
  const pools = cc.filter((t) => t._pool), rch = await rpcBatch(pools.flatMap((t) => [ec(t._pool, SEL.getSupportedChains), ec(t._pool, SEL.owner)]));
  miss(rch, 2, (i) => pools[i]); const limAsk = [];
  pools.forEach((t, i) => { const h = rch[i * 2]; t._pOwner = addrOf(rch[i * 2 + 1]); t._chains = [];
    if (h && h.length >= 130) { const n = Number(big(h, 1)); for (let k = 0; k < n && k < 60; k++) t._chains.push(big(h, 2 + k)); }
    t._chains.forEach((c) => limAsk.push({ t, c })); });
  const rlim = await rpcBatch(limAsk.map(({ t, c }) => ec(t._pool, SEL.inboundLimiter, hex64(c))));
  miss(rlim, 1, (i) => limAsk[i].t);
  limAsk.forEach(({ t }, i) => { const h = rlim[i]; t._lim = t._lim || { lanes: 0, limited: 0 }; t._lim.lanes++; if (h && h.length >= 2 + 64 * 5 && big(h, 2) === 1n && big(h, 3) > 0n) t._lim.limited++; });
  // Wormhole NTT: version, rate-limit window, pauser
  const nt = toks.filter((t) => /ntt/i.test(t.proto) && t.bridge), rnt = await rpcBatch(nt.flatMap((t) => [ec(t.bridge, SEL.nttVersion), ec(t.bridge, SEL.rateLimitDuration), ec(t.bridge, SEL.pauser)]));
  miss(rnt, 3, (i) => nt[i]);
  nt.forEach((t, i) => { const [v, rl, pz] = rnt.slice(i * 3, i * 3 + 3); let ver = null; try { if (v && v.length >= 194) { const n = Number(big(v, 1)); ver = Buffer.from(word(v, 2), 'hex').subarray(0, n).toString(); } } catch (e) {}
    t._ntt = { version: ver, rateLimit: big(rl) != null ? Number(big(rl)) : null, pauser: addrOf(pz) }; });
  // 3) resolve every controller once
  const ctl = await controllers(toks.flatMap((t) => [t._owner, t._admin && ownerOf[t._admin], t._bOwner, t._pOwner, t._ntt && t._ntt.pauser]));
  const C = (a) => (a && a !== ZERO ? ctl[a] || { a, kind: 'unknown' } : null);
  // 4) prices for sorting (optional)
  const ids = [...new Set(toks.map((t) => t.cg).filter(Boolean))]; let px = {};
  for (let i = 0; i < ids.length; i += 100) { const j = await getJ(`https://api.coingecko.com/api/v3/simple/price?vs_currencies=usd&ids=${ids.slice(i, i + 100).join(',')}`); if (j) Object.assign(px, j); }
  const tokens = toks.map((t) => {
    const upg = t._impl ? (t._admin ? C(ownerOf[t._admin]) : C(t._owner)) : null;
    const lzL = (t._lanes || []).filter((l) => !l.err), mins = lzL.map((l) => l.req + (l.optThr || 0));
    const minIdx = mins.length ? mins.indexOf(Math.min(...mins)) : -1;
    const br = t.bridge ? { a: t.bridge, owner: C(t._bOwner), paused: t._bPaused ?? null,
      ...(/layerzero/i.test(t.proto) ? { lz: { lanes: lzL.length, err: (t._lanes || []).length - lzL.length, min: minIdx >= 0 ? mins[minIdx] : null, weakest: minIdx >= 0 ? lzL[minIdx].chain : null,
        conf: minIdx >= 0 ? lzL[minIdx].conf : null, dvns: [...new Set(lzL.flatMap((l) => l.reqDvns.concat(l.optDvns)).map(dvnName))].sort(),
        perLane: lzL.map((l) => [l.chain, l.req, l.opt, l.optThr, l.conf]) } } : {}),
      ...(/ccip/i.test(t.proto) ? { ccip: { pool: t._pool, owner: C(t._pOwner), lanes: t._lim ? t._lim.lanes : 0, limited: t._lim ? t._lim.limited : 0 } } : {}),
      ...(t._ntt ? { ntt: { version: t._ntt.version, rateLimit: t._ntt.rateLimit, pauser: C(t._ntt.pauser) } } : {}) } : null;
    const price = t.cg && px[t.cg] ? px[t.cg].usd : null;
    const o = { s: t.s, name: t.name, addr: t.addr, proto: t.proto, cg: t.cg, supply: t.supply == null ? null : +t.supply.toPrecision(8), usd: price && t.supply != null ? Math.round(price * t.supply) : null,
      tok: { proxy: t._impl, upg, owner: C(t._owner), paused: t._paused }, br };
    o.flags = flagsOf(o);
    const unk = [upg, o.tok.owner, br && br.owner, br && br.ccip && br.ccip.owner, br && br.ntt && br.ntt.pauser].filter((c) => c && c.kind === 'unknown').length;
    if (t._miss || unk) { // some facts were not read this run: keep the last complete record (its facts are at most a few hours old), marked as carried
      const p = prevTok.get(t.addr);
      if (p && !p.miss) return { ...p, usd: o.usd ?? p.usd, carried: p.carried || (prev && prev.updated) || null };
      o.miss = (t._miss || 0) + unk; }
    return o; }).sort((a, b) => (b.usd || 0) - (a.usd || 0) || a.s.localeCompare(b.s));
  const out = { updated: iso(now), chain: 'Monad', chainId: 143,
    source: { list: 'https://github.com/monad-crypto/token-list (MIT)', chain: EP.map((e) => e.url).join(', '), dvnNames: DVN_META, prices: 'https://www.coingecko.com', more: 'https://www.bridgescan.io' },
    stats: { tokens: tokens.length, requests: nReq, failedCalls: nErr, lzLanes: tokens.reduce((s, t) => s + (t.br && t.br.lz ? t.br.lz.lanes : 0), 0), carried: tokens.filter((t) => t.carried).length, incomplete: tokens.filter((t) => t.miss).length }, tokens };
  const ch = diff(prev, out, now), keep = ((prev && prev.changes) || []).filter((c) => Date.parse(c.t) > now - 90 * D);
  out.changes = keep.concat(ch).slice(-400);
  return out;
}
if (process.argv[1] && process.argv[1].endsWith('build_bridges.mjs')) {
  let prev = null; try { prev = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch (e) {}
  build(Date.now(), prev).then((o) => {
    if (prev && prev.tokens && o.tokens.length < prev.tokens.length * 0.8) throw new Error(`only ${o.tokens.length} tokens (was ${prev.tokens.length}): keeping the previous file`);
    if (o.stats.failedCalls > 200) throw new Error(`${o.stats.failedCalls} calls failed: keeping the previous file`);
    fs.mkdirSync('data', { recursive: true }); fs.writeFileSync(OUT + '.tmp', JSON.stringify(o) + '\n'); fs.renameSync(OUT + '.tmp', OUT);
    console.log('bridges:', o.tokens.length, 'tokens,', o.stats.lzLanes, 'LayerZero lanes,', o.stats.requests, 'requests,', o.stats.failedCalls, 'failed calls,', (o.changes || []).length, 'changes kept,', o.stats.carried, 'carried,', o.stats.incomplete, 'incomplete');
  }).catch((e) => { console.error(e.message || e); process.exitCode = 1; });
}
