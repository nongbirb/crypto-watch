// v93 live layer, server side: scripts/build_hl_liq.py picks each coin's largest accounts ("hot") and validate.py checks them. Offline.
// Usage: node tests/hlliq-hot.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok', m); };
const py = (code) => { const r = spawnSync('python3', ['-c', code], { cwd: ROOT, encoding: 'utf8' }); if (r.status) throw new Error(r.stderr); return JSON.parse(r.stdout); };
// 4 accounts on BTC (mark 100): a long $5M liq 95 (bin -10), b short $3M liq 104 (bin 8) + long $1M no liq, c long $1M liq 50 (outside), d long $50k
const r = py(`
import sys, json; sys.path.insert(0, 'scripts'); import build_hl_liq as B
rows = [('BTC','L',5e6,95.0), ('BTC','S',3e6,104.0), ('BTC','L',1e6,None), ('BTC','L',1e6,50.0), ('BTC','L',5e4,97.0)]
own = [0, 1, 1, 2, 3]; mark = {'BTC': 100.0}; coins = B.aggregate(rows, mark, {'BTC': 1e8})
B.HOT_SHARE = 0.8; ad = B.hot_lists(rows, own, ['0xa','0xb','0xc','0xd'], mark, coins)
print(json.dumps({'c': coins['BTC'], 'ad': ad, 'b': [B.binof(95.0, 100), B.binof(104.0, 100), B.binof(50.0, 100), B.binof(None, 100)]}))`);
ok(JSON.stringify(r.b) === '[-10,8,null,null]', `binof uses the same bins as the map (${r.b})`);
ok(r.c.hotN === 2 && JSON.stringify(r.ad) === '["0xa","0xb"]', `largest accounts first, until 80 % of the coin (${r.ad}, ${r.c.hotShare}%)`);
ok(JSON.stringify(r.c.hot) === '[[0,0,5000000,-10],[1,1,3000000,8],[1,0,1000000,null]]', `hot rows carry address index, side, usd and the bin each went into (${JSON.stringify(r.c.hot)})`);
ok(r.c.hotShare === 89.6, `hot share of the coin's tracked amount (${r.c.hotShare})`);
// validator: the real file passes; a hot row pointing at a missing address or a bin outside the range fails
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hlhot-')); fs.mkdirSync(path.join(tmp, 'data'));
const base = { updated: new Date().toISOString().replace(/\.\d+Z$/, 'Z'), started: new Date().toISOString(), source: 't', step: 0.5, range: 30, positions: 5,
  accounts: { ranked: 6000, read: 5000, asked: 5000, minAv: 1e5, avShare: 90 }, coins: { BTC: { ...r.c, mark: 100, oi: 1e8, cov: 5.5 } }, addrs: r.ad };
const { hot, hotN, hotShare, ...plain } = base.coins.BTC; ['ETH', ...Array.from({ length: 19 }, (_, i) => 'C' + i)].forEach((c) => { base.coins[c] = { ...plain }; }); // the validator wants 20+ coins
const val = (d) => { fs.writeFileSync(path.join(tmp, 'data/hlliq.json'), JSON.stringify(d)); return spawnSync('python3', [path.join(ROOT, 'scripts/validate.py'), 'hlliq', '1'], { cwd: tmp, encoding: 'utf8' }); };
const v0 = val(base); ok(v0.status === 0, `a file with hot lists validates (${(v0.stdout + v0.stderr).trim().split('\n').pop()})`);
const bad1 = structuredClone(base); bad1.coins.BTC.hot[0][0] = 9; ok(val(bad1).status !== 0, 'a hot row pointing past the address list fails');
const bad2 = structuredClone(base); bad2.coins.BTC.hot[0][3] = 60; ok(val(bad2).status !== 0, 'a hot row with a bin outside the range fails');
const bad3 = structuredClone(base); bad3.coins.BTC.hot.push([0, 0, 9e9, null]); ok(val(bad3).status !== 0, 'hot positions larger than the coin totals fail');
fs.rmSync(tmp, { recursive: true });
console.log(`PASS hlliq-hot: ${n} checks`);
