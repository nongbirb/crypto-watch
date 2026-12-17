// v104: Big Picture falls back to the agencies FRED copies from (Fed H.4.1 / H.10, NY Fed, US Treasury). Parsers and units, offline.
import assert from 'node:assert/strict';
const M = await import('../scripts/build_bigpicture.mjs');
let n = 0; const t = (name, f) => { f(); n++; };
const fedFile = (id, rows) => ['"Series Description","x"', '"Unit:","Currency"', '"Multiplier:","1000000"', '"Currency:","USD"', `"Unique Identifier: ","H41/H41/${id}"`, `"Time Period","OTHER","${id}"`, ...rows.map(([d, a, b]) => `${d},${a},${b}`)].join('\n');
t('Fed CSV: picks the named column, keeps FRED units ($ millions), drops ND and rows before Dec 2013', () => {
  const csv = fedFile('RESPPMA_N.WW', [['2013-11-27', 1, 4000000], ['2026-12-02', 0, 6740000], ['2026-12-09', 0, 'ND'], ['2026-12-09', 0, 6743107]]);
  assert.deepEqual(M.fedCol(csv, 'RESPPMA_N.WW'), [[Date.UTC(2026, 11, 2), 6740000], [Date.UTC(2026, 11, 9), 6743107]]);
});
t('Fed CSV: a missing series is an error, not an empty series', () => assert.throws(() => M.fedCol(fedFile('A', [['2026-12-09', 1, 2]]), 'RESPPLLDT_XAW_N.WW'), /not in the Fed file/));
t('NY Fed reverse repo: amounts summed per day, in $ billions, other operation types ignored', () => {
  const ops = [{ operationDate: '2026-12-16', operationType: 'Reverse Repo', totalAmtAccepted: 9871000000 }, { operationDate: '2026-12-16', operationType: 'Reverse Repo', totalAmtAccepted: 129000000 },
    { operationDate: '2026-12-15', operationType: 'Reverse Repo', totalAmtAccepted: 5e9 }, { operationDate: '2026-12-15', operationType: 'Repo', totalAmtAccepted: 7e9 }];
  assert.deepEqual(M.rrpDaily(ops), [[Date.UTC(2026, 11, 15), 5], [Date.UTC(2026, 11, 16), 10]]);
});
t('Treasury real yield CSV: 10 YR column, US dates', () => {
  const csv = 'Date,"5 YR","7 YR","10 YR","20 YR","30 YR"\n12/16/2026,2.66,2.72,2.81,3.05,3.19\n12/15/2026,2.63,2.69,2.77,3.01,3.16';
  assert.deepEqual(M.treasReal(csv), [[Date.UTC(2026, 11, 16), 2.81], [Date.UTC(2026, 11, 15), 2.77]]);
});
t('every FRED series has a government fallback and a named source', () => {
  for (const id of ['WALCL', 'WTREGEN', 'RRPONTSYD', 'DTWEXBGS', 'DFII10']) { assert.equal(typeof M.GOV[id], 'function', id); assert.ok(M.GOV_SRC[id], id); }
});
// the fallbacks against the network-shaped fixtures (fetch mocked): the URLs asked for and the parsing end to end
const seen = []; globalThis.fetch = async (u) => { seen.push(String(u)); const s = String(u);
  const body = s.includes('rel=H41') && s.includes('ccfdc0c8') ? fedFile('RESPPMA_N.WW', [['2026-12-09', 0, 6743107]]) + '\n'.padEnd(1200, ' ')
    : s.includes('rel=H41') ? fedFile('RESPPLLDT_XAW_N.WW', [['2026-12-09', 0, 867519]]) + '\n'.padEnd(1200, ' ')
    : s.includes('rel=H10') ? fedFile('JRXWTFB_N.B', [['2026-12-11', 0, 125.1602]]) + '\n'.padEnd(1200, ' ')
    : s.includes('newyorkfed') ? JSON.stringify({ repo: { operations: [{ operationDate: '2026-12-09', operationType: 'Reverse Repo', totalAmtAccepted: 4.25e10 }] } })
    : 'Date,"5 YR","7 YR","10 YR","20 YR","30 YR"\n12/16/2026,2.66,2.72,2.81,3.05,3.19';
  return { ok: true, status: 200, text: async () => body, json: async () => JSON.parse(body) }; };
const now = Date.UTC(2026, 11, 17);
const w = await M.GOV.WALCL(now), g = await M.GOV.WTREGEN(now), q = await M.GOV.RRPONTSYD(now), u = await M.GOV.DTWEXBGS(now), r = await M.GOV.DFII10(now);
t('fallbacks: units line up for net liquidity (balance sheet $M / 1e3 − TGA $M / 1e3 − RRP $B)', () => {
  assert.deepEqual([w[0][1], g[0][1], q[0][1]], [6743107, 867519, 42.5]);
  assert.equal(+(w[0][1] / 1e3 - g[0][1] / 1e3 - q[0][1]).toFixed(1), 5833.1);
});
t('fallbacks: dollar index and real yield parsed', () => { assert.deepEqual(u, [[Date.UTC(2026, 11, 11), 125.1602]]); assert.ok(r.length >= 1 && r.every(([, v]) => v === 2.81)); });
t('fallbacks: H.4.1 asks for 700 weeks (a full download comes back empty), H.10 for everything, Treasury once per year from 2013', () => {
  assert.ok(seen.some((s) => s.includes('rel=H41') && s.includes('lastobs=700'))); assert.ok(seen.some((s) => s.includes('rel=H10') && s.includes('lastobs=&')));
  assert.equal(seen.filter((s) => s.includes('home.treasury.gov')).length, 2026 - 2013 + 1); });
console.log(`${n}/${n} passed`);
