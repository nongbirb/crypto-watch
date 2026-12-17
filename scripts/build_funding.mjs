// Funding history for the Delta-neutral page (v86, GitHub Action every 3 hours). Hyperliquid only (public API, no key; other venues'
// terms forbid showing their data). Universe: perps with open interest >= $10M, plus every watchlist coin listed there.
// data/funding.json: per coin the daily funding sums (the sum of 24 hourly rates, a fraction of notional) for up to 400 days, its
// maximum leverage (for the liquidation maths), open interest, 24h volume, mark price, whether Hyperliquid has a spot market for it,
// and the table's statistics. Each run only fetches the hours after the last one stored.
import fs from 'node:fs';
import { daily, stats } from './funding-lib.mjs';
const API = 'https://api.hyperliquid.xyz/info', DAY = 864e5, KEEP = 400, MIN_OI = 5e6, /* one side (v108; was 1e7 on HL's two-sided figure, same coins) */ REPAIR = 60; // REPAIR: days back a short day is refetched
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), iso = (t) => new Date(t).toISOString().replace('.000Z', 'Z');
async function post(body) { let e; for (let i = 0; i < 4; i++) { try { const r = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': 'kms-capital-funding' }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
  if (r.ok) return r.json(); throw new Error('HTTP ' + r.status); } catch (x) { e = x; await sleep(/429/.test(x.message) ? 20000 : 1500 * (i + 1)); } } throw e; }
export async function build(now = Date.now(), prev = null) {
  const [meta, ctx] = await post({ type: 'metaAndAssetCtxs' }), spot = await post({ type: 'spotMeta' });
  const spotNames = new Set((spot.tokens || []).map((t) => t.name)), tok = JSON.parse(fs.readFileSync('tokens.json', 'utf8')).tokens.map((t) => t.symbol);
  const all = meta.universe.map((u, i) => ({ s: u.name, maxLev: u.maxLeverage, del: !!u.isDelisted, oi: +ctx[i].openInterest * +ctx[i].markPx / 2 /* v108: HL counts both sides */, vol: +ctx[i].dayNtlVlm, mark: +ctx[i].markPx, rate: +ctx[i].funding })).filter((x) => !x.del);
  const uni = all.filter((x) => x.oi >= MIN_OI || tok.includes(x.s)).sort((a, b) => b.oi - a.oi), coins = {}, errs = {}, end = now;
  for (const c of uni) {
    const old = prev && prev.coins && prev.coins[c.s], today0 = Math.floor(now / DAY) * DAY;
    // v98: a closed day stored with fewer than 24 hours (the v86-v97 merge kept only the hours inside the 48 h window) is fetched again
    // from its start; a coin's first stored day may be partial because it was listed that day, so it is left alone
    const gap = old && old.d ? old.d.slice(1).find((x) => x[2] < 24 && x[0] >= now - REPAIR * DAY && x[0] < today0) : null;
    const hours = old && old.h && !gap ? old.h : []; // the last 48 hourly records are kept to resume from
    let start = gap ? gap[0] : hours.length ? hours[hours.length - 1].time + 1 : now - KEEP * DAY, recs = hours.slice();
    try { for (let k = 0; k < 30 && start < end; k++) { const r = await post({ type: 'fundingHistory', coin: c.s, startTime: start }); if (!r.length) break; recs.push(...r.map((x) => ({ time: +x.time, fundingRate: x.fundingRate }))); start = +r[r.length - 1].time + 1; if (r.length < 500) break; await sleep(350); } }
    catch (e) { errs[c.s] = String(e.message).slice(0, 120); if (!old) continue; }
    const oldDays = (old && old.d) || [];
    // only days whose hours were all fetched replace stored ones: the oldest kept hour usually falls inside a day (48 h before the
    // run), so that day is partial in recs and its stored full version is kept (v98 fix; before, it was overwritten with those few hours)
    const cut = !recs.length ? Infinity : gap || !oldDays.length ? Math.floor(recs[0].time / DAY) * DAY : Math.ceil(recs[0].time / DAY) * DAY;
    const newDays = daily(recs).filter((x) => x[0] >= cut);
    const D = oldDays.filter((x) => x[0] < cut).concat(newDays).filter((x) => x[0] >= now - KEEP * DAY);
    const spotName = spotNames.has(c.s) ? c.s : spotNames.has('U' + c.s) ? 'U' + c.s : null, today = today0;
    coins[c.s] = { maxLev: c.maxLev, oi: Math.round(c.oi), vol: Math.round(c.vol), mark: c.mark, rate: c.rate, spot: spotName, mine: tok.includes(c.s), st: stats(D, today), d: D, h: recs.filter((x) => x.time >= now - 2 * DAY) };
    await sleep(250);
  }
  return { schema: 1, updated: iso(now), source: 'https://api.hyperliquid.xyz/info (fundingHistory, metaAndAssetCtxs, spotMeta)', fees: { spotTaker: 0.0007, perpTaker: 0.00045, spotMaker: 0.0004, perpMaker: 0.00015, url: 'https://hyperliquid.gitbook.io/hyperliquid-docs/trading/fees' }, minOi: MIN_OI, coins, errors: errs };
}
if (process.argv[1] && process.argv[1].endsWith('build_funding.mjs')) {
  let prev = null; try { prev = JSON.parse(fs.readFileSync('data/funding.json', 'utf8')); } catch (e) {}
  build(Date.now(), prev).then((o) => { const n = Object.keys(o.coins).length; if (n < 10) throw new Error('only ' + n + ' coins'); fs.mkdirSync('data', { recursive: true }); fs.writeFileSync('data/funding.json.tmp', JSON.stringify(o) + '\n'); fs.renameSync('data/funding.json.tmp', 'data/funding.json');
    console.log('funding:', n, 'coins;', Object.entries(o.coins).slice(0, 8).map(([s, c]) => `${s} 30d ${c.st.a30}% 1y ${c.st.a365}% neg ${c.st.neg90}%`).join(' · '), 'errors', JSON.stringify(o.errors)); }).catch((e) => { console.error(e.message || e); process.exitCode = 1; });
}
