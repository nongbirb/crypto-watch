/* KMS Capital – News (X Narrative) tracking, v92. UMD: browser `NXC`, node `require` (tests, scripts/build_narr_archive.mjs).
   - when a story's news came out: the earliest X post among its sources (an X status id holds its time);
   - which coins a story is about: the bot's optional `syms`, else tickers and names found in its text;
   - story threads across editions: the bot's optional `story` id, else the same title, else a near-identical title (see docs/news-tracking.md). */
(function (root) {
  const XEPOCH = 1288834974657, H = 36e5;
  const KINDS = { narratives: 'n', macro: 'm', hacks: 'h', concerns: 'c' };
  // Words and acronyms that are also Hyperliquid tickers, or would be read as one.
  const STOP = new Set('GMT UTC JST EST EDT PST ET US UK EU USD USDT USDC CEO CFO CTO ETF ETFS SEC CFTC OCC CPI PCE PPI FED FOMC GDP NFP IPO ATH ATL TVL OI DCA LTH STH AI ZK ME IO CC OM NYT DOJ BOJ ECB RBA PBOC MSCI NISA RSA OTC KYC AML API DEX CEX NFT DAO EVM L1 L2 TBA TBD AM PM Q1 Q2 Q3 Q4 YTD MTD YOY QOQ S1 ID OK'.split(' '));
  // Names written in words. Venue names (Hyperliquid, Binance) are left out: they are usually the place, not the coin.
  const NAMES = [['Bitcoin', 'BTC', 'i'], ['Ethereum', 'ETH', 'i'], ['Ether', 'ETH', 'i'], ['Solana', 'SOL'], ['Dogecoin', 'DOGE'], ['Cardano', 'ADA'], ['Chainlink', 'LINK'], ['Avalanche', 'AVAX'], ['Litecoin', 'LTC'], ['Polkadot', 'DOT'], ['Toncoin', 'TON'], ['Tron', 'TRX'], ['Monad', 'MON'], ['Ethena', 'ENA'], ['Aave', 'AAVE'], ['Uniswap', 'UNI'], ['Pendle', 'PENDLE'], ['Zcash', 'ZEC'], ['Monero', 'XMR'], ['Aptos', 'APT'], ['Arbitrum', 'ARB'], ['Celestia', 'TIA'], ['Injective', 'INJ'], ['World Liberty', 'WLFI'], ['Shiba Inu', 'SHIB'], ['Ripple', 'XRP'], ['Stellar', 'XLM'], ['Starknet', 'STRK'], ['Algorand', 'ALGO'], ['THORChain', 'RUNE'], ['Ondo', 'ONDO'], ['Sui', 'SUI'], ['Bittensor', 'TAO'], ['Pudgy Penguins', 'PENGU']];
  const NAME_RE = NAMES.map(([n, s, f]) => [new RegExp('(?<![\\w-])' + n.replace(/ /g, '\\s+') + '(?![\\w-])', 'g' + (f || '')), s]);

  /** ms time of an X post from its link, or null. */
  function snowTime(u) {
    const m = /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/[^/?#]+\/status(?:es)?\/(\d{15,20})/.exec(u || '');
    if (!m) return null;
    try { return Number(BigInt(m[1]) >> 22n) + XEPOCH; } catch (e) { return null; }
  }
  const tms = (s) => { const t = Date.parse(s || ''); return Number.isFinite(t) ? t : null; };

  /** When the item's news came out: { t, exact } — the earliest timed source inside the edition's window (a day of slack before it),
      else the edition's publication time (exact: false). A source is timed by its X status id, or (v114) by its own `at`
      (Telegram posts and articles carry the time copied from data/telegram.json or the article). */
  function itemTime(x, ed) {
    const gen = tms(ed && ed.generated_at) ?? tms(ed && ed.window && ed.window.to), from = tms(ed && ed.window && ed.window.from);
    const lo = (from ?? (gen != null ? gen - 12 * H : -Infinity)) - 24 * H, hi = (gen ?? Infinity) + H;
    const ts = (x && Array.isArray(x.src) ? x.src : []).map((s) => snowTime(s && s.u) ?? (s && s.at ? tms(s.at) : null)).filter((t) => t != null && t >= lo && t <= hi);
    return ts.length ? { t: Math.min(...ts), exact: true } : { t: gen, exact: false };
  }

  /** Coin universe from Hyperliquid's meta: { has(sym), coin(sym) } — "PEPE" trades as "kPEPE" (price per 1,000, same % moves). */
  function universe(names) {
    const C = new Map();
    for (const n of names || []) { if (typeof n !== 'string' || !n || n.includes(':')) continue; const m = /^k([A-Z0-9]{2,})$/.exec(n); C.set(m ? m[1] : n, n); }
    return { has: (s) => C.has(s), coin: (s) => C.get(s), size: C.size };
  }

  const txt = (o) => (o && typeof o === 'object' ? o.en || '' : o || '');
  /** Coins the item is about: [{ sym, by: 'bot'|'text' }], at most `max`. The bot's `syms` win; otherwise tickers ($BTC or BTC, whole
      upper-case word) and names (Bitcoin, Solana) in the EN title and body, the title counting 4x; ties keep the first mention. */
  function syms(x, U, max = 3) {
    if (x && Array.isArray(x.syms) && x.syms.length) {
      const out = [];
      for (const s of x.syms) { const k = String(s || '').toUpperCase().replace(/^\$/, ''); if (k && !out.some((o) => o.sym === k) && (!U || U.has(k))) out.push({ sym: k, by: 'bot' }); }
      if (out.length || !U) return out.slice(0, max);
    }
    if (!U) return [];
    const score = new Map(), first = new Map();
    const add = (s, w, at) => { if (!U.has(s)) return; score.set(s, (score.get(s) || 0) + w); if (!first.has(s) || at < first.get(s)) first.set(s, at); };
    [[txt(x && x.title), 4, 0], [txt(x && x.body), 1, 1e6]].forEach(([t, w, off]) => {
      for (const m of t.matchAll(/(?<![\w$/-])\$?([A-Z][A-Z0-9]{1,9})(?![\w-])/g)) { const s = m[1]; if (m[0][0] === '$' || !STOP.has(s)) add(s, w, off + m.index); }
      for (const [re, s] of NAME_RE) { re.lastIndex = 0; for (const m of t.matchAll(re)) add(s, w, off + m.index); }
    });
    return [...score.keys()].sort((a, b) => score.get(b) - score.get(a) || first.get(a) - first.get(b)).slice(0, max).map((sym) => ({ sym, by: 'text' }));
  }

  const SW = new Set('a an the and or of in on to for with as at by is are was be from into onto still new after before more less its it vs via over under up down out off than this that these those not no s'.split(' '));
  /** Meaningful words of a title, lower-case, plural "s" dropped. */
  function words(t) {
    return new Set(String(t || '').toLowerCase().replace(/[’']s\b/g, '').split(/[^a-z0-9$]+/).filter((w) => w && !SW.has(w)).map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)));
  }
  const MON = /^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec|January|February|March|April|June|July|August|September|October|November|December|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Weekend)$/;
  const proper = (t) => new Set((String(t || '').match(/\b[A-Z][a-z]+/g) || []).filter((w) => !MON.test(w)));
  /** Jaccard of meaningful words, 0 under 2 shared words, and 0 when each title names someone the other does not (Binance vs Mercado Bitcoin). */
  function similar(a, b) {
    const PA = proper(a), PB = proper(b);
    if ([...PA].some((w) => !PB.has(w)) && [...PB].some((w) => !PA.has(w))) return 0;
    const A = words(a), B = words(b); let n = 0;
    A.forEach((w) => { if (B.has(w)) n++; });
    return n >= 2 ? n / (A.size + B.size - n) : 0;
  }
  const slug = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

  /** Threads across editions. `eds` newest first (narrative.json order, archive merged in). Returns
      { key(edIndex, kind, itemIndex) -> thread, threads[] } where thread = { id, kind, hits: [{ e: edIndex, i, title, x }] oldest first }.
      Same `story` id, or the same EN title, joins across a gap of up to 3 days (6 editions); a near-identical title (≥ 2 shared words
      and Jaccard ≥ 0.5) across up to 1 day (2 editions); 6 hours of slack for late editions. Matching stays within one section (narratives, macro or concerns); one item per thread per edition. */
  const GAP_SAME = 78 * H, GAP_FUZZY = 30 * H, SIM = 0.5;
  function threads(eds) {
    const all = [], map = new Map(), live = { n: [], m: [], h: [], c: [] };
    for (let ei = eds.length - 1; ei >= 0; ei--) {
      const ed = eds[ei] || {}, age = tms(ed.generated_at) ?? 0;
      for (const [sec, k] of Object.entries(KINDS)) {
        const items = Array.isArray(ed[sec]) ? ed[sec] : [], used = new Set();
        const pend = items.map((x, i) => ({ x, i, title: txt(x.title), story: typeof x.story === 'string' && x.story ? slug(x.story) : null }));
        const open = live[k].filter((th) => age - th.last <= GAP_SAME);
        const take = (p, th) => { used.add(th); th.hits.push({ e: ei, i: p.i, title: p.title, x: p.x }); th.last = age; if (p.story) th.story = p.story; map.set(ei + ':' + k + ':' + p.i, th); p.done = true; };
        for (const p of pend) if (p.story) { const th = open.find((t) => !used.has(t) && t.story === p.story); if (th) take(p, th); }
        for (const p of pend) if (!p.done) { const th = open.find((t) => !used.has(t) && (!p.story || !t.story) && t.hits[t.hits.length - 1].title === p.title); if (th) take(p, th); }
        const cand = [];
        for (const p of pend) if (!p.done) for (const th of open) if (!used.has(th) && age - th.last <= GAP_FUZZY && !(p.story && th.story)) { const s = similar(p.title, th.hits[th.hits.length - 1].title); if (s >= SIM) cand.push([s, p, th]); }
        cand.sort((a, b) => b[0] - a[0]).forEach(([, p, th]) => { if (!p.done && !used.has(th)) take(p, th); });
        for (const p of pend) if (!p.done) { const th = { id: k + ':' + (p.story || slug(p.title)) + ':' + (ed.id || ei), kind: k, story: p.story, hits: [], last: age }; all.push(th); live[k].push(th); take(p, th); }
      }
    }
    return { threads: all, of: (ei, k, i) => map.get(ei + ':' + k + ':' + i) || null };
  }

  /** Compact archive entry of an edition (scripts/build_narr_archive.mjs writes data/narrative-archive.json with these). */
  function compact(ed) {
    const o = { id: ed.id, date: ed.date, slot: ed.slot, label: ed.label, generated_at: ed.generated_at, window: ed.window };
    for (const sec of Object.keys(KINDS)) {
      o[sec] = (Array.isArray(ed[sec]) ? ed[sec] : []).map((x) => {
        const t = itemTime(x, ed), r = { title: x.title };
        if (x.dir) r.dir = x.dir;
        if (x.story) r.story = x.story;
        if (Array.isArray(x.syms)) r.syms = x.syms;
        if (t.t != null) r.at = new Date(t.t).toISOString();
        if (!t.exact) r.atEd = true;
        return r;
      });
    }
    return o;
  }
  /** Time of an item from narrative.json or a compact archive entry. */
  const timeOf = (x, ed) => (x && x.at ? { t: tms(x.at), exact: !x.atEd } : itemTime(x, ed));
  /** Merge archive editions under the current ones (by id; the current file wins), newest first. */
  function merge(cur, arc) {
    const ids = new Set((cur || []).map((e) => e.id));
    return (cur || []).concat((arc || []).filter((e) => e && e.id && !ids.has(e.id))).sort((a, b) => (tms(b.generated_at) ?? 0) - (tms(a.generated_at) ?? 0));
  }

  const API = { KINDS, STOP, NAMES, snowTime, itemTime, universe, syms, words, similar, threads, compact, timeOf, merge, GAP_SAME, GAP_FUZZY, SIM };
  if (typeof module === 'object' && module.exports) module.exports = API; else root.NXC = API;
})(typeof self !== 'undefined' ? self : this);
