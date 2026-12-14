// Big Picture data (v83, GitHub Action, a few times a day): the slow-moving backdrop for crypto, in one file (data/bigpicture.json).
// Keyless sources, each named in the file and on the page:
//   FRED (St. Louis Fed): Fed balance sheet WALCL, Treasury General Account WTREGEN, overnight reverse repo RRPONTSYD, broad dollar
//     index DTWEXBGS, 10-year real yield DFII10. US government data (public domain).
//   DefiLlama stablecoins: total circulating USD stablecoins.
//   Coin Metrics Community API (CC BY-NC 4.0, attribution): BTC price, MVRV, BTC held on exchanges; ETH price. Daily, to yesterday.
//   CoinGecko public treasury: companies holding BTC and ETH (a snapshot; this file keeps its own daily history from v83 on).
//   CFTC Traders in Financial Futures (futures only): CME Bitcoin (5 BTC a contract) and Ether (50 ETH a contract), weekly.
// Five lights, each a published rule on one series, plus how BTC did over the next 90 days in the past whenever that light had that
// colour (weekly samples, overlapping windows, so not independent). v85: each value counts from the day it was published (LAGS in
// bigpicture-lib.mjs); BTC valuation is judged over 365 days; each light says whether its pattern held in both halves of its history.
// v85: a source that fails keeps its last good data (listed in `carried`, its section shows its own date and turns amber when old).
import fs from 'node:fs';
import { lights as LIGHTS, monthly, fwdStats, at } from './bigpicture-lib.mjs';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), iso = (t) => new Date(t).toISOString().replace('.000Z', 'Z'), D = 864e5;
async function get(u, text = false, ms = 40000) { let e; for (let i = 0; i < 3; i++) { try { const r = await fetch(u, { headers: { 'user-agent': 'kms-capital-bigpicture', accept: text ? 'text/csv,*/*' : 'application/json' }, signal: AbortSignal.timeout(ms) }); if (r.ok) return text ? r.text() : r.json(); throw new Error('HTTP ' + r.status); } catch (x) { e = x; await sleep(/429/.test(x.message) ? 30000 : 1500 * (i + 1)); } } throw new Error(u.replace(/\?.*/, '') + ': ' + e.message); }
// v101: FRED timed out on all five series from GitHub's runners on Dec 14 (parallel, 40 s): now one at a time, 60 s, and only from Dec 2013 (the oldest point used)
const fred = async (id) => (await get(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=2013-12-01`, true, 60000)).trim().split('\n').slice(1).map((l) => l.split(',')).filter(([, v]) => v && v !== '.').map(([d, v]) => [Date.parse(d + 'T00:00:00Z'), +v]).filter(([t, v]) => Number.isFinite(t) && Number.isFinite(v));
async function cm(asset, metrics, start) { const out = []; let u = `https://community-api.coinmetrics.io/v4/timeseries/asset-metrics?assets=${asset}&metrics=${metrics}&frequency=1d&page_size=10000&start_time=${start}`;
  for (let i = 0; u && i < 5; i++) { const r = await get(u); out.push(...r.data); u = r.next_page_url || null; } return out; }
const r2 = (v, d = 2) => (v == null || !Number.isFinite(v) ? null : +v.toFixed(d));
export async function build(now = Date.now(), prev = null) {
  const errs = {}, src = {}, safe = async (k, f) => { try { return await f(); } catch (e) { errs[k] = String(e.message).slice(0, 200); return null; } };
  // ---- macro (FRED) ----
  // a series that fails every try with a network error (not an HTTP status) means FRED is unreachable: the rest are not tried; the whole FRED step stops after 5 minutes
  const FR = [], fr0 = Date.now(); let down = null;
  for (const id of ['WALCL', 'WTREGEN', 'RRPONTSYD', 'DTWEXBGS', 'DFII10']) { if (!down && Date.now() - fr0 > 300e3) down = 'skipped, FRED step over 5 minutes';
    if (down) { errs[id] = down; FR.push(null); continue; } const v = await safe(id, () => fred(id)); if (v == null && !/HTTP \d+/.test(errs[id] || '')) down = 'skipped, FRED unreachable: ' + errs[id]; FR.push(v); }
  const [walcl, tga, rrp, usd, real] = FR;
  let liq = null; if (walcl && tga && rrp) { // weekly (Wednesday) net liquidity, $ billions: balance sheet − TGA − reverse repo
    liq = walcl.filter(([t]) => t >= Date.UTC(2014, 0, 1)).map(([t, w]) => { const g = at(tga, t, 8), q = at(rrp, t, 8); return g == null || q == null ? null : [t, r2(w / 1e3 - g / 1e3 - q, 1)]; }).filter(Boolean); }
  // ---- stablecoins (DefiLlama) ----
  const stable = await safe('stablecoins', async () => (await get('https://stablecoins.llama.fi/stablecoincharts/all')).map((x) => [+x.date * 1000, r2(Object.values(x.totalCirculatingUSD || {}).reduce((a, b) => a + (+b || 0), 0) / 1e9, 2)]).filter(([t, v]) => t >= Date.UTC(2019, 0, 1) && v > 0));
  // ---- BTC cycle, ETH price (Coin Metrics Community) ----
  const btcRows = await safe('coinmetrics btc', () => cm('btc', 'PriceUSD,CapMVRVCur,SplyExNtv', '2010-07-18')), ethRows = await safe('coinmetrics eth', () => cm('eth', 'PriceUSD', '2015-08-08'));
  const day = (x) => Date.parse(x.time.slice(0, 10) + 'T00:00:00Z');
  const btcPx = btcRows ? btcRows.filter((x) => +x.PriceUSD > 0).map((x) => [day(x), +x.PriceUSD]) : null, ethPx = ethRows ? ethRows.filter((x) => +x.PriceUSD > 0).map((x) => [day(x), +x.PriceUSD]) : null;
  const mvrv = btcRows ? btcRows.filter((x) => +x.CapMVRVCur > 0 && day(x) >= Date.UTC(2011, 0, 1)).map((x) => [day(x), +x.CapMVRVCur]) : null, exs = btcRows ? btcRows.filter((x) => +x.SplyExNtv > 0).map((x) => [day(x), +x.SplyExNtv]) : null;
  // ---- treasuries (CoinGecko), with our own daily history ----
  const tr = await safe('coingecko treasury', async () => { const o = {}; for (const a of ['bitcoin', 'ethereum']) { const r = await get(`https://api.coingecko.com/api/v3/companies/public_treasury/${a}`); await sleep(6000);
    o[a === 'bitcoin' ? 'btc' : 'eth'] = { at: iso(now), total: r2(r.total_holdings, 0), usd: r2(r.total_value_usd, 0), pct: r2(r.market_cap_dominance, 2), n: (r.companies || []).length, top: (r.companies || []).slice(0, 10).map((c) => ({ n: c.name, s: c.symbol, cc: c.country, h: r2(c.total_holdings, 0), usd: r2(c.total_current_value_usd, 0), pct: r2(c.percentage_of_total_supply, 3) })) }; } return o; });
  const today = Math.floor(now / D) * D, th0 = (prev && prev.treas && prev.treas.hist) || [];
  const thist = tr ? th0.filter((x) => x[0] !== today).concat([[today, tr.btc.total, tr.eth.total]]).slice(-400) : th0;
  // ---- CFTC COT, CME Bitcoin and Ether (Traders in Financial Futures, futures only) ----
  const cot = await safe('cftc', async () => { const o = {}; for (const [k, code, mult] of [['btc', '133741', 5], ['eth', '146021', 50]]) {
    const rows = await get(`https://publicreporting.cftc.gov/resource/gpe5-46if.json?$where=cftc_contract_market_code='${code}'&$order=report_date_as_yyyy_mm_dd&$limit=2000`);
    o[k] = { mult, rows: rows.map((x) => [Date.parse(x.report_date_as_yyyy_mm_dd.slice(0, 10) + 'T00:00:00Z'), +x.open_interest_all, +x.asset_mgr_positions_long - +x.asset_mgr_positions_short, +x.lev_money_positions_long - +x.lev_money_positions_short, +x.dealer_positions_long_all - +x.dealer_positions_short_all]).filter((x) => x.every(Number.isFinite)) }; } return o; });
  // ---- lights and their history ----
  const SRC = { liq: ['WALCL', 'WTREGEN', 'RRPONTSYD'], macro: ['DTWEXBGS', 'DFII10'], stable: ['stablecoins'], cycle: ['coinmetrics btc'], inst: ['cftc'] }, pl = (k) => prev && prev.lights && prev.lights.find((x) => x.k === k);
  const L = LIGHTS({ liq, usd, real, stable, mvrv, cot: cot && cot.btc.rows, btcPx, now }).map((l) => { const p = pl(l.k); if ((SRC[l.k].some((e) => errs[e]) || !l.c) && p) return { ...p, carried: true }; return !l.bt && p && p.bt ? { ...l, bt: p.bt } : l; });
  const out = {
    schema: 2, updated: iso(now), errors: errs,
    sources: { fred: 'https://fred.stlouisfed.org', llama: 'https://defillama.com/stablecoins', coinmetrics: 'https://coinmetrics.io/community-network-data/', coingecko: 'https://www.coingecko.com/en/treasuries/bitcoin', cftc: 'https://publicreporting.cftc.gov' },
    lights: L,
    liq: liq && { w: liq.filter(([t]) => t >= now - 3 * 365 * D) },
    usd: usd && { d: usd.filter(([t]) => t >= now - 3 * 365 * D) }, real: real && { d: real.filter(([t]) => t >= now - 3 * 365 * D) },
    stable: stable && { d: stable.filter(([t]) => t >= now - 3 * 365 * D) },
    cycle: btcPx && mvrv && { d: mvrv.filter((_, i) => i % 7 === 0 || i === mvrv.length - 1).map(([t, m]) => { const p = at(btcPx, t, 3); return [t, r2(m, 3), r2(p, 0), r2(p / m, 0)]; }), ex: exs && exs.filter(([t]) => t >= now - 3 * 365 * D).filter((_, i, a) => i % 3 === 0 || i === a.length - 1).map(([t, v]) => [t, r2(v / 1e6, 4)]) },
    treas: tr && { ...tr, hist: thist },
    cot: cot && Object.fromEntries(Object.entries(cot).map(([k, v]) => [k, { mult: v.mult, w: v.rows.filter(([t]) => t >= now - 3 * 365 * D) }])),
    season: { btc: btcPx && monthly(btcPx, now), eth: ethPx && monthly(ethPx, now) },
  };
  const carried = []; // a part that failed this run keeps the last good one
  for (const k of ['liq', 'usd', 'real', 'stable', 'cycle', 'treas', 'cot']) if (!out[k] && prev && prev[k]) { out[k] = prev[k]; carried.push(k); }
  for (const k of ['btc', 'eth']) if (!out.season[k] && prev && prev.season && prev.season[k]) { out.season[k] = prev.season[k]; carried.push('season.' + k); }
  out.carried = carried.concat(L.filter((l) => l.carried).map((l) => 'light.' + l.k));
  return out;
}
if (process.argv[1] && process.argv[1].endsWith('build_bigpicture.mjs')) {
  let prev = null; try { prev = JSON.parse(fs.readFileSync('data/bigpicture.json', 'utf8')); } catch (e) {}
  build(Date.now(), prev).then((o) => { fs.mkdirSync('data', { recursive: true }); fs.writeFileSync('data/bigpicture.json.tmp', JSON.stringify(o) + '\n'); fs.renameSync('data/bigpicture.json.tmp', 'data/bigpicture.json');
    console.log('bigpicture:', o.lights.map((l) => `${l.k}=${l.c} (${l.v})`).join(' · '), 'errors', JSON.stringify(o.errors)); }).catch((e) => { console.error(e.message || e); process.exitCode = 1; });
}
