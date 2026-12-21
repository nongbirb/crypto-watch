#!/usr/bin/env node
/* v114: everything the AI routines need, in one file, so every number they write comes from data and not from memory.
   node scripts/ai_context.mjs --slot am|pm|judgment [--out ai_context.json] [--now ISO]

   am / pm  (News edition, NARRATIVE.md): the window (am: previous 20:00 → 08:00 JST, pm: 08:00 → 20:00 JST), price moves over that
            window for the most traded Hyperliquid perps (winner/loser candidates with the "chg" text ready to paste), Fear & Greed,
            Telegram posts and RSS news inside the window, the next 8 days of the calendar, and the previous edition's story ids.
   judgment (Daily analysis, update_judgment.md): per tracked coin the price, 24h/7d moves, funding, open interest, the Technical
            setup state as the site shows it (from the track-record ledger), recent Telegram posts and RSS news that name it.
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
  /* v117: the wider wire (data/wire.json, built every 3 h): headlines from desks and Google News with duplicate reports already
     merged into one story. Only stories still running inside the window, best first. A Google News link (gn) is a pointer, not a
     source: open it or search the publisher site for the title, and cite the publisher's own article URL. */
  const wire = read('data/wire.json', { clusters: [] });
  out.wire = (wire.clusters || []).filter((c) => inWin(c.last)).slice(0, 60).map((c) => ({ id: c.id, title: c.title, publishers: c.n, cats: c.cats, syms: c.syms,
    first: c.at, last: c.last, reports: c.items.slice(0, 4).map((i) => (i.gn ? { t: i.t, src: i.src, site: i.site || null, at: i.at, gn: i.u } : { t: i.t, src: i.src, u: i.u, at: i.at })) }));
  /* v117: the hack list (data/hacks.json, DefiLlama). Amounts in a hacks story must match this list or the cited article. */
  const hk = read('data/hacks.json', null);
  out.hacks = hk ? { source: hk.source, summary: hk.summary, recent: (hk.incidents || []).filter((i) => Date.parse(i.date + 'T23:59:59Z') >= W.from - 72 * H).slice(0, 12),
    note: 'recent = incidents dated in the last 3 days before the window ends. usd is DefiLlama\'s figure; returned_usd null means unknown, not zero.' } : null;
  const nar = read('narrative.json', { editions: [] }), pe = nar.editions[0];
  out.previous_edition = pe ? { id: pe.id, generated_at: pe.generated_at, top: pe.top && pe.top.en,
    stories: ['narratives', 'macro', 'hacks', 'concerns'].flatMap((sec) => (pe[sec] || []).map((x) => ({ sec, story: x.story || null, title: x.title && x.title.en, dir: x.dir, momentum: x.momentum, syms: x.syms }))) } : null;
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
