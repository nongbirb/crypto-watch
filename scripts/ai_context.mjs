#!/usr/bin/env node
/* v114: everything the AI routines need, in one file, so every number they write comes from data and not from memory.
   node scripts/ai_context.mjs --slot am|pm|judgment [--out ai_context.json] [--now ISO]

   am / pm  (News edition, NARRATIVE.md): the window (am: previous 20:00 → 08:00 JST, pm: 08:00 → 20:00 JST), price moves over that
            window for the most traded Hyperliquid perps (winner/loser candidates with the "chg" text ready to paste), Fear & Greed,
            Telegram posts and RSS news inside the window, the next 8 days of the calendar, and the previous edition's story ids.
            v117: also a mood score (80% Fear & Greed + 20% funding) and on-chain / positioning facts (top traders, liquidation clusters).
   judgment (Daily analysis, update_judgment.md): per tracked coin the price, 24h/7d moves, funding, open interest, the Technical
            setup state as the site shows it (from the track-record ledger), recent Telegram posts and RSS news that name it,
            v117: support/resistance levels from closed daily candles and on-chain / positioning facts.
   Keyless public sources only: Hyperliquid info API, alternative.me, and files in this repo. */
import fs from 'node:fs';

const arg = (n, d) => { const i = process.argv.indexOf(n); return i < 0 ? d : process.argv[i + 1]; };
const SLOT = arg('--slot', 'am'), OUT = arg('--out', 'ai_context.json'), NOW = arg('--now') ? Date.parse(arg('--now')) : Date.now();
if (!['am', 'pm', 'judgment'].includes(SLOT)) { console.error('--slot am|pm|judgment'); process.exit(2); }
const H = 36e5, JST = 9 * H;
const read = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return d; } };
const iso = (t) => new Date(t).toISOString().replace('.000Z', 'Z');
const jst = (t) => new Date(t + JST).toISOString().slice(0, 16).replace('T', ' ') + ' JST';
const r = (x, n = 2) => (Number.isFinite(x) ? +x.toFixed(n) : null);
const pct = (x) => (x >= 0 ? '+' : '−') + Math.abs(x).toFixed(1) + '%';
const HL = async (body) => { for (let i = 0; i < 3; i++) { try { const res = await fetch('https://api.hyperliquid.xyz/info', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); if (res.ok) return res.json(); } catch (e) { /* retry */ } await new Promise((ok) => setTimeout(ok, 1500 * (i + 1))); } throw new Error('Hyperliquid did not answer'); };

/* window: the latest finished 08:00 or 20:00 JST slot boundary at or before now */
function windowFor(slot) {
  const d = new Date(NOW + JST); const day0 = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - JST; // 00:00 JST today, in UTC ms
  if (slot === 'am') { let to = day0 + 8 * H; if (to > NOW + 2 * H) to -= 24 * H; return { from: to - 12 * H, to }; }
  if (slot === 'pm') { let to = day0 + 20 * H; if (to > NOW + 2 * H) to -= 24 * H; return { from: to - 12 * H, to }; }
  return { from: NOW - 24 * H, to: NOW };
}
const W = windowFor(SLOT);
const isoJ = (t) => new Date(t + JST).toISOString().slice(0, 19) + '+09:00';

const tokens = read('tokens.json').tokens.map((t) => t.symbol);
const [meta, ctxs] = await HL({ type: 'metaAndAssetCtxs' });
const MK = meta.universe.map((u, i) => ({ coin: u.name, delisted: !!u.isDelisted, ...ctxs[i] })).filter((x) => !x.delisted && +x.markPx > 0)
  .map((x) => ({ coin: x.coin, sym: x.coin.replace(/^k(?=[A-Z])/, ''), mark: +x.markPx, prevDay: +x.prevDayPx, vol24: +x.dayNtlVlm, oiUsd: +x.openInterest * +x.markPx, fundingHr: +x.funding }));
const byCoin = new Map(MK.map((x) => [x.sym, x]));

async function moveOver(x, from) {
  const c = await HL({ type: 'candleSnapshot', req: { coin: x.coin, interval: '1h', startTime: from - H, endTime: NOW } });
  const first = (c || []).find((k) => k.t >= from - 1) || (c || [])[0];
  if (!first) return null;
  return { open: +first.o, openAt: iso(first.t), chg: r((x.mark / +first.o - 1) * 100, 2) };
}
async function pool(items, n, fn) { const out = []; let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]).catch(() => null); } })); return out; }

const fng = await fetch('https://api.alternative.me/fng/?limit=8').then((x) => x.json()).then((j) => j.data.map((d) => ({ value: +d.value, label: d.value_classification, date: iso(+d.timestamp * 1000) }))).catch(() => null);
const tg = read('data/telegram.json', { posts: [], channels: [] });
const news = read('news.json', { tokens: {} });
const inWin = (t, slack = 2 * H) => { const x = Date.parse(t); return x >= W.from - slack && x <= NOW; };
const post = (p) => ({ u: p.u, ch: p.ch, tier: p.tier, at: p.at, t: p.t.length > 420 ? p.t.slice(0, 420) + '…' : p.t, links: p.links });


/* v117: on-chain and positioning data the routines may quote (no X needed). Built by Actions into files in this repo.
   smart_money.json: Hyperliquid top traders (top 500 by 30-day PnL) and the 24 h change of the frozen top-300 panel;
   data/hlliq.json: where open Hyperliquid positions would be liquidated; positioning.json: OKX spot taker buy/sell,
   token holder concentration and exchange net flows (Coin Metrics Community). Every figure carries the page to cite. */
const SITE = 'https://nongbirb.github.io/crypto-watch/';
const SM = read('smart_money.json', {}), LQ = read('data/hlliq.json', {}), POS = read('positioning.json', {});
const usd = (x) => (x == null || !Number.isFinite(+x) ? null : Math.abs(x) >= 1e9 ? `$${(x / 1e9).toFixed(2)}B` : Math.abs(x) >= 1e6 ? `$${(x / 1e6).toFixed(1)}M` : Math.abs(x) >= 1e3 ? `$${(x / 1e3).toFixed(0)}K` : `$${Math.round(x)}`);
const pxFmt = (x) => (x >= 1000 ? Math.round(x) : x >= 1 ? +x.toFixed(x >= 100 ? 1 : x >= 10 ? 2 : 3) : +x.toPrecision(4));
const signed = (x) => `${x >= 0 ? '+' : '−'}${usd(Math.abs(x))}`;
function onchainFor(s) {
  const o = {}, c = (SM.coins || {})[s], f = (((SM.flows || {}).h24 || {}).coins || {})[s], l = (LQ.coins || {})[s];
  if (c) o.top_traders = { traders: c.traders, long: c.long, short: c.short, long_pct_of_size: c.longPctNtl, net_usd: c.net, avg_leverage: c.avgLev,
    text: `${c.traders} of Hyperliquid's top-500 traders by 30-day PnL hold ${s}: ${c.long} long, ${c.short} short. Longs are ${c.longPctNtl}% of their position size (net ${signed(c.net)})`,
    at: SM.snapshotAt || SM.updated, src: { n: 'Hyperliquid top traders (crypto-watch Smart money)', u: SITE + '#/smart', tier: 'T2' } };
  if (f && Number.isFinite(f.net)) o.top_trader_flow_24h = { net_usd: f.net, longs_change_usd: f.dL, shorts_change_usd: f.dS,
    text: `Over 24 h the panel of 300 profitable Hyperliquid traders changed ${s} longs by ${signed(f.dL)} and shorts by ${signed(f.dS)} (net ${signed(f.net)}, ${f.net >= 0 ? 'toward long' : 'toward short'})`,
    from: SM.flows.h24.from, to: SM.flows.h24.to, src: { n: 'Hyperliquid top-trader panel (crypto-watch Smart money)', u: SITE + '#/smart', tier: 'T2' } };
  if (l && l.mark) {
    const big = (a) => (a || []).filter((z) => Math.abs(z[0]) <= 25 && z[1] >= 1e6).sort((p, q) => q[1] - p[1]).slice(0, 2)
      .map((z) => { const px = pxFmt(l.mark * (1 + z[0] / 100)); return { px, pct: z[0], usd: z[1], text: `${usd(z[1])} of positions would be liquidated near $${px.toLocaleString("en-US")} (${z[0] > 0 ? '+' : ''}${z[0]}%)` }; });
    o.liquidation_clusters = { longs_below: big(l.L), shorts_above: big(l.S), coverage_pct: l.cov, at: LQ.updated,
      note: 'Positions of the largest Hyperliquid accounts only (coverage_pct of open interest). A cluster is where those positions would be force-closed, not a prediction.',
      src: { n: 'Hyperliquid positions (crypto-watch liquidation map)', u: SITE + '#/smart', tier: 'T2' } };
  }
  const sp = ((POS.spot || {})[s] || {}).okx;
  if (sp && sp.buy + sp.sell > 0) o.spot_taker_24h = { buy_usd: sp.buy, sell_usd: sp.sell, buy_pct: r((sp.buy / (sp.buy + sp.sell)) * 100, 1),
    text: `OKX spot ${sp.pair}: taker buys ${usd(sp.buy)} vs sells ${usd(sp.sell)} over 24 h`, src: { n: 'OKX spot trades (crypto-watch)', u: SITE + '#/onchain', tier: 'T2' } };
  const n = (POS.native || {})[s] || {};
  if (n.exflow && Number.isFinite(n.exflow.netUsd)) o.exchange_netflow = { day: n.exflow.day, net_usd: n.exflow.netUsd, prelim: !!n.exflow.prelim,
    text: `Exchange net flow on ${n.exflow.day}: ${signed(n.exflow.netUsd)} (${n.exflow.netUsd >= 0 ? 'more sent to' : 'more withdrawn from'} exchanges${n.exflow.prelim ? ', preliminary' : ''}, per ${n.exflow.src})`,
    src: { n: n.exflow.src, u: n.exflow.url, tier: 'T2' } };
  if (n.stake) o.staking = { staked_pct: n.stake.pct, src: { n: n.stake.src, u: n.stake.url, tier: 'T2' } };
  const h = (POS.onchain || {})[s];
  if (h) o.holders = { chain: h.chain, holders: h.holders, top10_pct: h.top10, src: { n: h.source, u: SITE + '#/onchain', tier: 'T2' } };
  return Object.keys(o).length ? o : null;
}
/* support / resistance from closed daily candles: the last closed day's low and high, swing lows/highs (lowest/highest of 3 days
   either side) over the last 120 days, and the 120-day low/high, nearest first. The routine quotes them in watch and verdict_note. */
function levelsFrom(d, mark) {
  const k = (d || []).filter((x) => x.T < NOW).map((x) => ({ t: x.t, h: +x.h, l: +x.l, c: +x.c })).slice(-120);
  if (k.length < 10 || !mark) return null;
  const lbl = (t) => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const last = k[k.length - 1], sup = [], res = [];
  const add = (px, label) => (px < mark ? sup : res).push({ px, label });
  add(last.l, `${lbl(last.t)} low (last closed day)`); add(last.h, `${lbl(last.t)} high (last closed day)`);
  for (let i = 3; i < k.length - 1; i++) {
    const w = k.slice(i - 3, Math.min(k.length, i + 4));
    if (k[i].l <= Math.min(...w.map((x) => x.l))) add(k[i].l, `${lbl(k[i].t)} low`);
    if (k[i].h >= Math.max(...w.map((x) => x.h))) add(k[i].h, `${lbl(k[i].t)} high`);
  }
  const lo = k.reduce((a, x) => (x.l < a.l ? x : a)), hi = k.reduce((a, x) => (x.h > a.h ? x : a));
  add(lo.l, `${k.length}-day low (${lbl(lo.t)})`); add(hi.h, `${k.length}-day high (${lbl(hi.t)})`);
  const pick = (a, below) => { const out = []; for (const x of a.sort((p, q) => (below ? q.px - p.px : p.px - q.px))) if (!out.some((y) => Math.abs(y.px / x.px - 1) < 0.012)) out.push(x);
    return out.slice(0, 4).map((x) => ({ px: pxFmt(x.px), label: x.label, dist_pct: r((x.px / mark - 1) * 100, 1) })); };
  return { mark: pxFmt(mark), support: pick(sup, true), resistance: pick(res, false),
    basis: 'Hyperliquid perp, closed UTC daily candles, last 120 days. Quote as "~$1,351 (Dec 17 low)". The 50/200-day averages are in daily.' };
}
/* a market mood score for the News edition without X: 80% Fear & Greed + 20% funding tilt of BTC/ETH/SOL (24 h settled average vs the 0.00125%/hr default) */
async function moodScore(fngNow, fngPrev) {
  if (!Number.isFinite(fngNow)) return null;
  const tilts = [];
  for (const c of ['BTC', 'ETH', 'SOL']) {
    try { const h = await HL({ type: 'fundingHistory', coin: c, startTime: NOW - 24 * H }); const v = h.map((e) => +e.fundingRate).filter(Number.isFinite); if (v.length >= 6) tilts.push(v.reduce((a, b) => a + b, 0) / v.length); } catch (e) { /* skip */ }
  }
  if (!tilts.length) return null;
  const avg = tilts.reduce((a, b) => a + b, 0) / tilts.length, fsc = Math.max(0, Math.min(100, 50 + ((avg - 0.0000125) / 0.0000125) * 50));
  const fr = r(avg * 100, 4);
  return { score: Math.round(0.8 * fngNow + 0.2 * fsc), prev: Number.isFinite(fngPrev) ? Math.round(0.8 * fngPrev + 0.2 * fsc) : null, fear_greed: fngNow, funding_avg_hr_pct: fr, funding_score: Math.round(fsc),
    basis: { en: `80% Crypto Fear & Greed (${fngNow}) and 20% the 24 h average funding of BTC, ETH and SOL on Hyperliquid (${fr}%/hr, 0.00125%/hr is neutral)`,
      th: `คิดจาก Fear & Greed ${fngNow} (น้ำหนัก 80%) และ funding เฉลี่ย 24 ชม. ของ BTC ETH SOL บน Hyperliquid ${fr}%/ชม. (น้ำหนัก 20% โดย 0.00125%/ชม. คือระดับกลาง)` },
    how: 'Copy score, prev and basis into the edition\'s "sentiment" exactly, and write sentiment.note (en/th) from them (NARRATIVE.md section 3).' };
}

const out = { slot: SLOT, generated: isoJ(NOW), now_jst: jst(NOW),
  rules: 'Every number you write must come from this file or from a page you opened. Funding: quote fundingHrPct/fundingApr (the 24 h settled average) and use funding.read for what it means; never call one hour "crowded". Cite Telegram posts by their u (and copy at into the source). T3 posts need a T1/T2 source or an article for the same claim. Never invent a link.',
  fear_greed: fng, telegram_channels: tg.channels.map((c) => ({ h: c.h, tier: c.tier, ok: c.ok, last: c.last })) };

if (SLOT !== 'judgment') {
  out.window = { from: isoJ(W.from), to: isoJ(W.to), label_jst: `${jst(W.from).slice(11, 16)} → ${jst(W.to).slice(11, 16)} JST` };
  const top = MK.filter((x) => x.vol24 >= 20e6).sort((a, b) => b.vol24 - a.vol24).slice(0, 45);
  for (const s of tokens) if (byCoin.has(s) && !top.includes(byCoin.get(s))) top.push(byCoin.get(s));
  const mv = await pool(top, 6, (x) => moveOver(x, W.from));
  const rows = top.map((x, i) => mv[i] && { sym: x.sym, mark: x.mark, chg: mv[i].chg, vol24: Math.round(x.vol24), text: `${pct(mv[i].chg)} ${out.window.label_jst} (Hyperliquid)` }).filter(Boolean);
  const liquid = rows.filter((x) => byCoin.get(x.sym).vol24 >= 20e6).sort((a, b) => b.chg - a.chg);
  out.moves = { note: 'chg = Hyperliquid mark now ÷ open of the 1h candle at window start − 1. Paste "text" into winners/losers chg.', tracked: rows.filter((x) => tokens.includes(x.sym) || ['BTC', 'ETH'].includes(x.sym)), winners: liquid.filter((x) => x.chg > 0).slice(0, 6), losers: liquid.filter((x) => x.chg < 0).slice(-6).reverse() };
  out.telegram = tg.posts.filter((p) => inWin(p.at)).map(post);
  const seen = new Set();
  out.news = Object.entries(news.tokens || {}).flatMap(([s, a]) => (Array.isArray(a) ? a : []).filter((n) => n.date && inWin(n.date)).map((n) => ({ sym: s, title: n.title, source: n.source, url: n.url, date: n.date })))
    .filter((n) => !seen.has(n.url) && seen.add(n.url)).sort((a, b) => b.date.localeCompare(a.date));
  out.sentiment = await moodScore(fng && fng[0] ? fng[0].value : null, fng && fng[1] ? fng[1].value : null);
  const big = [...new Set(['BTC', 'ETH', 'SOL', 'HYPE', ...tokens])];
  out.onchain = { note: 'On-chain and positioning facts for the "On-chain & positioning" narrative (NARRATIVE.md). Quote a text as written and cite its src.',
    coins: Object.fromEntries(big.map((s) => [s, onchainFor(s)]).filter((x) => x[1])),
    top_trader_flows_24h: Object.entries(((SM.flows || {}).h24 || {}).coins || {}).filter(([, v]) => Number.isFinite(v.net)).sort((a, b) => Math.abs(b[1].net) - Math.abs(a[1].net)).slice(0, 8)
      .map(([c, v]) => ({ sym: c, net_usd: v.net, text: `${c}: net ${signed(v.net)} ${v.net >= 0 ? 'toward long' : 'toward short'} (panel of 300 profitable Hyperliquid traders, 24 h)` })),
    src_top_traders: { n: 'Hyperliquid top traders (crypto-watch Smart money)', u: SITE + '#/smart', tier: 'T2' } };
  const nar = read('narrative.json', { editions: [] }), pe = nar.editions[0];
  out.previous_edition = pe ? { id: pe.id, generated_at: pe.generated_at, top: pe.top && pe.top.en,
    stories: ['narratives', 'macro', 'concerns'].flatMap((sec) => (pe[sec] || []).map((x) => ({ sec, story: x.story || null, title: x.title && x.title.en, dir: x.dir, momentum: x.momentum, syms: x.syms }))) } : null;
} else {
  const led = fs.readdirSync('data/ledger').filter((f) => /^\d{4}-\d\d\.json$/.test(f)).sort().flatMap((f) => read('data/ledger/' + f).entries || []);
  const LBL = { Long: 'Uptrend setup', Wait: 'Mixed', Avoid: 'Downtrend', Insufficient: 'Insufficient data' };
  const LBL_TH = { Long: 'เซ็ตอัปขาขึ้น', Wait: 'ยังไม่ชัด', Avoid: 'ขาลง', Insufficient: 'ข้อมูลไม่พอ' };
  const daily = await pool(tokens, 4, async (s) => { const x = byCoin.get(s); if (!x) return null; return HL({ type: 'candleSnapshot', req: { coin: x.coin, interval: '1d', startTime: NOW - 230 * 24 * H, endTime: NOW } }); });
  /* funding: the average of the hourly rates Hyperliquid actually settled over the last 24 h, not the live predicted rate
     (that one jumps with every tick: on 2026-12-17 it showed NEAR at +0.0002%/hr while every settled hour paid +0.00125%) */
  const fhist = await pool(tokens, 4, async (s) => { const x = byCoin.get(s); if (!x) return null; return HL({ type: 'fundingHistory', coin: x.coin, startTime: NOW - 24 * H }); });
  const BASE_HR = 0.0000125; // Hyperliquid's interest part: 0.00125%/hr ≈ 11% APR. A coin at this rate has no premium either way
  const fundingOf = (h, x) => {
    const v = (h || []).map((e) => +e.fundingRate).filter(Number.isFinite);
    if (v.length < 6) return { hrPct: x ? r(x.fundingHr * 100, 4) : null, apr: x ? r(x.fundingHr * 24 * 365 * 100, 1) : null, hours: v.length, basis: 'live predicted rate (too few settled hours)' };
    const avg = v.reduce((a, b) => a + b, 0) / v.length, neg = v.filter((y) => y < 0).length;
    const read_ = Math.abs(avg - BASE_HR) <= 0.000004 ? 'at the 0.00125%/hr default: no premium, neither side paying extra (neutral)'
      : avg > BASE_HR ? 'above the default: longs pay a premium' : avg >= 0 ? 'below the default but positive: a small discount' : 'negative: shorts pay longs';
    return { hrPct: r(avg * 100, 4), apr: r(avg * 24 * 365 * 100, 1), hours: v.length, negHours: neg, minHrPct: r(Math.min(...v) * 100, 4), maxHrPct: r(Math.max(...v) * 100, 4),
      nowHrPct: x ? r(x.fundingHr * 100, 4) : null, read: read_, basis: `average of ${v.length} settled hourly rates (last 24 h)` };
  };
  const ledUpd = (read('data/ledger/summary.json') || {}).updated || null;
  const sma = (a, n) => (a.length >= n ? a.slice(-n).reduce((s, v) => s + v, 0) / n : null);
  const rsi = (a, n = 14) => { if (a.length <= n) return null; let g = 0, l = 0; for (let i = 1; i <= n; i++) { const d = a[i] - a[i - 1]; d > 0 ? (g += d) : (l -= d); } g /= n; l /= n;
    for (let i = n + 1; i < a.length; i++) { const d = a[i] - a[i - 1]; g = (g * (n - 1) + Math.max(d, 0)) / n; l = (l * (n - 1) + Math.max(-d, 0)) / n; } return l === 0 ? 100 : 100 - 100 / (1 + g / l); };
  out.tokens = Object.fromEntries(tokens.map((s, i) => {
    const x = byCoin.get(s), v = led.filter((e) => e.sym === s && e.kind === 'verdict').pop(), d = daily[i] || [], f = fundingOf(fhist[i], x);
    const c7 = d.length >= 8 ? +d[d.length - 8].c : null;
    const closed = d.filter((k) => k.T < NOW).map((k) => +k.c); // closed daily candles only, like the site's Technical setup
    const mine = tg.posts.filter((p) => inWin(p.at, 24 * H) && new RegExp(`(?<![A-Za-z0-9])\\$?${s}(?![A-Za-z0-9])`).test(p.t)).slice(0, 8).map(post);
    return [s, {
      price: x ? { mark: x.mark, chg24: r((x.mark / x.prevDay - 1) * 100), chg7d: c7 ? r((x.mark / c7 - 1) * 100) : null, fundingHrPct: f.hrPct, fundingApr: f.apr, funding: f, oiUsd: Math.round(x.oiUsd), vol24: Math.round(x.vol24), src: 'Hyperliquid perp' } : null,
      setup: v ? { code: v.to, label: LBL[v.to], th: LBL_TH[v.to], since: v.t, ledger_checked: ledUpd, note: 'The site\'s Technical setup state after the last daily close (data/ledger records each change). Write verdict_note from it with the label, never the code.' } : null,
      daily: closed.length ? { last_close: closed[closed.length - 1], ma50: r(sma(closed, 50), 6), ma200: r(sma(closed, 200), 6), rsi14: r(rsi(closed), 1), closes: closed.length, src: 'Hyperliquid perp, closed UTC daily candles (the site may use another exchange; levels can differ slightly)' } : null,
      levels: x ? levelsFrom(d, x.mark) : null,
      onchain: onchainFor(s),
      news: ((news.tokens || {})[s] || []).filter((n) => n.date && Date.parse(n.date) >= NOW - 48 * H).slice(0, 10),
      telegram: mine,
    }];
  }));
  out.calendar_next_8d = null;
}
const cal = [...(read('calendar.json', { events: [] }).events || []), ...(read('calendar_auto.json', { events: [] }).events || [])];
const today = new Date(NOW + JST).toISOString().slice(0, 10), end = new Date(NOW + JST + 8 * 24 * H).toISOString().slice(0, 10);
out.calendar_next_8d = cal.filter((e) => e.date >= today && e.date <= end).sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')))
  .map((e) => ({ date: e.date, time: e.time || null, type: e.type, impact: e.impact, tokens: e.tokens, title: e.title, url: e.url }));
fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
const n = (a) => (Array.isArray(a) ? a.length : 0);
console.log(`ai_context ${SLOT} → ${OUT}: ${SLOT === 'judgment' ? Object.keys(out.tokens).length + ' coins' : `window ${out.window.label_jst}, ${n(out.moves.winners)} up / ${n(out.moves.losers)} down candidates, ${n(out.telegram)} Telegram posts, ${n(out.news)} news`}, ${n(out.calendar_next_8d)} calendar events, F&G ${fng ? fng[0].value : 'n/a'}`);
