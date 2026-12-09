// v97 On-chain heatmap history. (1) scripts/build_hl_hist.py on fixtures in a temp folder: appends one snapshot per hour per coin
// (a later run in the same hour replaces it, an older or equal time is skipped), rounds to 3 significant figures, drops bins under $1,000,
// keeps 7 days, removes a coin's file once its last snapshot is older than that. (2) liqheat.js LXC.gridSnaps: a column shows the
// latest snapshot of its hour or before (up to CARRY hours), less levels a later candle reached; the live column replaces the last.
// Usage: node tests/hlh-core.mjs
import assert from 'node:assert/strict'; import { createRequire } from 'node:module'; import { execFileSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const L = createRequire(import.meta.url)('../liqheat.js');
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('ok', m); };
const H = 36e5, SCRIPT = path.resolve('scripts/build_hl_hist.py');

// 1) the history file
{ const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hlh-')); fs.mkdirSync(path.join(dir, 'data/hlh'), { recursive: true });
  const now = Date.now(), iso = (t) => new Date(t).toISOString();
  const snap = (t, mark, L_, S_) => fs.writeFileSync(path.join(dir, 'data/hlliq.json'), JSON.stringify({ updated: iso(t), step: 0.5, coins: { BTC: { mark, L: L_, S: S_ } } }));
  const run = () => execFileSync('python3', [SCRIPT], { cwd: dir, encoding: 'utf8' }); const read = (c = 'BTC') => JSON.parse(fs.readFileSync(path.join(dir, 'data/hlh', c + '.json'), 'utf8'));
  // an old coin with nothing in the last 7 days: removed
  fs.writeFileSync(path.join(dir, 'data/hlh/OLD.json'), JSON.stringify({ coin: 'OLD', step: 0.5, t: [now - 9 * 24 * H], m: [1], L: [[]], S: [[]] }));
  const t0 = Math.floor(now / H) * H - 3 * H + 20 * 6e4; // 3 hours ago, at :20
  snap(t0, 100, [[-4, 123456.7], [-3, 999]], [[2, 5e6]]); run();
  let h = read(); ok(h.t.length === 1 && h.L[0].length === 1 && h.L[0][0][1] === 123000 && h.S[0][0][1] === 5000000, `first snapshot: $123,456.7 -> ${h.L[0][0][1]}, the $999 bin dropped`);
  ok(!fs.existsSync(path.join(dir, 'data/hlh/OLD.json')), 'a coin with no snapshot in 7 days is removed');
  snap(t0 + 25 * 6e4, 101, [[-4, 2e5]], []); run(); h = read(); ok(h.t.length === 1 && h.m[0] === 101 && h.L[0][0][1] === 200000, 'a later run in the same hour replaces that hour');
  snap(t0 - 6e4, 99, [], []); run(); h = read(); ok(h.t.length === 1 && h.m[0] === 101, 'an older snapshot is skipped');
  snap(t0 + H, 102, [[-1, 3e4]], [[1, 4e4]]); run(); h = read(); ok(h.t.length === 2 && h.m.join() === '101,102', 'the next hour is appended');
  fs.rmSync(dir, { recursive: true, force: true }); }

// 2) the grid: candles at 100 for 6 hours; candle 3 dips to 96
{ const T0 = 1e12 - (1e12 % H), K = [0, 1, 2, 3, 4, 5].map((i) => ({ t: T0 + i * H, o: 100, h: 100.5, l: i === 3 ? 96 : 99.5, c: 100 }));
  const S = [{ t: T0 + H + 20 * 6e4, L: [[97, 10], [95, 20]], S: [[103, 30]] }]; // taken in candle 1
  const G = L.gridSnaps(S, K, 0, 6, 90, 110, 20, null), col = (g, c) => g.slice(c * 20, c * 20 + 20).reduce((a, b) => a + b, 0);
  ok(col(G.gL, 0) === 0 && G.src[0] === 0, 'before the first snapshot: empty, no source');
  ok(col(G.gL, 1) === 30 && col(G.gL, 2) === 30 && col(G.gS, 2) === 30 && G.src[2] === S[0].t, 'its hour and the next carry it');
  ok(col(G.gL, 3) === 20 && col(G.gL, 5) === 20, 'from candle 3 (low 96) the long at 97 is gone, the one at 95 stays');
  const G2 = L.gridSnaps(S, K, 0, 6, 90, 110, 20, { t: 5, L: [[94, 7]], S: [] }); ok(col(G2.gL, 5) === 7 && G2.src[5] === 5 && col(G2.gS, 5) === 0, 'the live snapshot replaces the last column');
  const far = [{ t: T0 - 20 * H, L: [[95, 1]], S: [] }], K2 = Array.from({ length: 30 }, (_, i) => ({ t: T0 - 20 * H + i * H, o: 100, h: 100, l: 100, c: 100 }));
  const G3 = L.gridSnaps(far, K2, 0, 30, 90, 110, 20, null); ok(G3.src.filter(Boolean).length === L.CARRY + 1, `a snapshot is carried at most ${L.CARRY} hours`);
  const s = L.snapsOf({ step: 0.5, t: [1], m: [200], L: [[[-2, 5]]], S: [[[3, 6]]] }); ok(Math.abs(s[0].L[0][0] - 198.5) < 1e-9 && Math.abs(s[0].S[0][0] - 203.5) < 1e-9, `bins at the middle of their 0.5 % band: bin -2 -> ${s[0].L[0][0]} (-0.75 %), bin 3 -> ${s[0].S[0][0]} (+1.75 %)`);
  ok(L.fname('kPEPE') === 'kPEPE' && L.fname('A/B') === 'A_B', 'file names as the script writes them'); }
console.log(`PASS hlh-core: ${n} checks`);
