// v102: On-chain › Bridges. The LayerZero config decoder, the fact flags and the change list, offline.
import assert from 'node:assert/strict';
import fs from 'node:fs';
const M = await import('../scripts/build_bridges.mjs');
let n = 0; const t = (name, f) => { try { f(); n++; } catch (e) { console.error('FAIL', name); throw e; } };
const hex = fs.readFileSync(new URL('./fixtures/uln-usdt0-eth.hex', import.meta.url), 'utf8').trim();
t('ULN config (USDT0 Monad <- Ethereum, read from chain): 65 confirmations, 3 required verifiers, no optional ones', () => {
  const u = M.ulnDecode(hex); assert.ok(u); assert.equal(u.conf, 65); assert.equal(u.req, 3); assert.equal(u.opt, 0); assert.equal(u.reqDvns.length, 3);
  u.reqDvns.forEach((a) => assert.match(a, /^0x[0-9a-f]{40}$/));
});
t('ULN decoder: truncated, empty or inconsistent data is null, never a guess', () => {
  assert.equal(M.ulnDecode(null), null); assert.equal(M.ulnDecode('0x'), null); assert.equal(M.ulnDecode(hex.slice(0, hex.length - 64)), null);
  const w = (i) => 2 + i * 64; // word 6 after the tuple head = required count; claim 4 while the array holds 3
  const start = (parseInt(hex.slice(w(0), w(1)), 16) + 32 + parseInt(hex.slice(w((parseInt(hex.slice(w(0), w(1)), 16) + 32) / 32), w((parseInt(hex.slice(w(0), w(1)), 16) + 32) / 32 + 1)), 16)) / 32;
  const bad = hex.slice(0, w(start + 1)) + (4).toString(16).padStart(64, '0') + hex.slice(w(start + 2));
  assert.equal(M.ulnDecode(bad), null);
});
const tok = (o = {}) => ({ s: 'X', addr: '0x' + '1'.repeat(40), supply: 100, usd: 1e6, tok: { proxy: null, upg: null, owner: null, paused: null }, br: { a: '0x' + '2'.repeat(40), owner: null, paused: null }, ...o });
const safe = { a: '0x' + '3'.repeat(40), kind: 'safe', thr: 3, n: 5 }, eoa = { a: '0x' + '4'.repeat(40), kind: 'eoa' }, tl = { a: '0x' + '5'.repeat(40), kind: 'timelock', delay: 86400 };
t('flags: single key, no upgrade delay, 1 verifier, paused, no CCIP rate limit', () => {
  assert.deepEqual(M.flagsOf(tok()), []);
  assert.deepEqual(M.flagsOf(tok({ tok: { proxy: '0xi', upg: eoa, owner: null, paused: null } })), ['eoa', 'notimelock']);
  assert.deepEqual(M.flagsOf(tok({ tok: { proxy: '0xi', upg: tl, owner: safe, paused: null } })), []);
  assert.deepEqual(M.flagsOf(tok({ tok: { proxy: '0xi', upg: safe, owner: null, paused: null } })), ['notimelock']);
  assert.deepEqual(M.flagsOf(tok({ tok: { proxy: '0xi', upg: { a: '0x9', kind: 'contract' }, owner: null, paused: null } })), [], 'an unidentified contract may add a delay: no flag');
  assert.deepEqual(M.flagsOf(tok({ br: { a: '0xb', owner: safe, paused: true, lz: { lanes: 2, min: 1 } } })), ['lz1', 'paused']);
  assert.deepEqual(M.flagsOf(tok({ br: { a: '0xb', owner: tl, ccip: { owner: safe, lanes: 4, limited: 0 } } })), ['norl']);
});
t('flags: for CCIP the token pool owner counts, not the shared Router owner', () => {
  assert.deepEqual(M.flagsOf(tok({ br: { a: '0xr', owner: eoa, ccip: { owner: safe, lanes: 2, limited: 2 } } })), []);
  assert.deepEqual(M.flagsOf(tok({ br: { a: '0xr', owner: tl, ccip: { owner: eoa, lanes: 2, limited: 2 } } })), ['eoa']);
});
t('changes: owner, upgrade, verifiers, pause and big supply moves are recorded; unchanged tokens are not', () => {
  const a = tok({ tok: { proxy: '0xaaaa0000', upg: safe, owner: safe, paused: false }, br: { a: '0xb', owner: safe, paused: false, lz: { lanes: 2, min: 3, conf: 15, dvns: ['A', 'B', 'C'] } } });
  const b = JSON.parse(JSON.stringify(a)); b.tok.proxy = '0xbbbb0000'; b.tok.owner = eoa; b.br.lz.min = 2; b.br.lz.dvns = ['A', 'B']; b.br.paused = true; b.supply = 200;
  const ch = M.diff({ tokens: [a] }, { tokens: [b] }, Date.UTC(2026, 11, 17));
  assert.deepEqual(ch.map((c) => c.k).sort(), ['dvnSet', 'impl', 'owner', 'paused', 'supply', 'verifiers']);
  assert.ok(ch.every((c) => c.t === '2026-12-17T00:00:00Z' && c.s === 'X'));
  assert.deepEqual(M.diff({ tokens: [a] }, { tokens: [a] }, 0), []);
  assert.deepEqual(M.diff(null, { tokens: [b] }, 0), []);
});
t('changes: a supply move under 25% or on a token worth under $100k is ignored', () => {
  const a = tok({ supply: 100, usd: 1e6 }), b = { ...a, supply: 120 }, c = { ...tok({ supply: 100, usd: 5e4 }) }, d = { ...c, supply: 300, usd: 9e4 };
  assert.deepEqual(M.diff({ tokens: [a] }, { tokens: [b] }, 0), []); assert.deepEqual(M.diff({ tokens: [c] }, { tokens: [d] }, 0), []);
});
t('LayerZero chains checked: unique endpoint ids, named', () => {
  const ids = Object.keys(M.LZ_EIDS); assert.ok(ids.length >= 20); assert.equal(new Set(Object.values(M.LZ_EIDS)).size, ids.length);
});
console.log(`bridges-core: ${n} groups ok`);
