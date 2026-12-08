# News: price since the news, stories across editions (v92)

The News page (`#/narrative`, `narrative.js`) shows two things on every story card (rising, fading, macro, concerns).

## Price since the news
Each story gets up to 3 coin chips, such as **BTC −1.3%**: how far the coin moved from the moment the news came out to now.

- **Which coins:**
  - the bot's optional `syms` field comes first;
  - otherwise the page looks for tickers (`BTC`, `$SOL`) and names (Bitcoin, Ethereum, Solana…) in the English title and body;
  - only coins listed on Hyperliquid count; `kPEPE` is read as PEPE;
  - a title mention counts 4 times a body mention, and ties keep the first mention;
  - words and acronyms that collide with tickers are skipped: JST, GMT, ETF, ZK, "near"/"night" (tickers must be upper case), and others (`STOP` in `narr-core.js`).
- **Macro items** name no coin, so they show BTC, marked "market".
- **When the news came out:** the earliest X post among the story's sources. An X status id holds its time: `(id >> 22) + 1288834974657` ms.
  - Posts more than a day before the edition's window are ignored: they are background, not the news.
  - A story with no X source uses the time the edition came out. Its note says "since this edition came out".
- **Prices** come from Hyperliquid perps: the mark now, and the open of the candle the news time falls in:
  - hourly candles for the last 10 days, 4-hourly before that;
  - one request per coin and range, cached, at most 3 at a time;
  - hovering a chip shows both prices and the time. "Read more" shows the same as a line.
- If Hyperliquid does not answer, the chips are left out; the rest of the page works.

## Stories across editions
`narrative.json` keeps 14 editions (7 days). The **news archive** Action keeps a compact copy of every edition in `data/narrative-archive.json`:
- what it keeps: titles, direction, `story`, `syms`, news time;
- 180 days; ~190 KB, ~31 KB gzipped for 70 editions;
- it runs on every push of `narrative.json` and twice a day;
- it was first filled from the git history of `narrative.json`, back to the first edition (Nov 2, 2026).

The page loads it after the edition is drawn, merges it under the current file, and groups items into threads (`NXC.threads`):
1. **the same `story` id** (optional, from the bot) joins, whatever the title;
2. else **the same English title** joins, within a gap of 3 days;
3. else **a near-identical title** joins, within 1 day: at least 2 shared meaningful words and Jaccard ≥ 0.5 (plural "s" dropped).
   - Two titles that each name someone the other does not never match ("Binance hacker funds…" vs "Mercado Bitcoin hacker…").
   - This links "Long liquidation flush" → "Long liquidation cascade" and "Undisclosed cryptography findings" → "…flaws".

More rules:
- Matching stays within one section; each thread takes one item per edition.
- Two items with different `story` ids never join.

On the card:
- **↻ Followed in N editions · since <date>**: tap it for the timeline, newest first. Each row has the edition, the direction (▲/▼), the title then, and the first coin's price at that time.
- A date that is still in `narrative.json` opens that edition.
- Next to it: the first coin's move **since the story began**.

The "Changed since last edition" box uses the same threads, so a renamed story is neither "new" nor "dropped".

Open cards and timelines stay open when the page re-renders: a new edition, the archive arriving, the app's refresh.

## Files
- `narr-core.js` (UMD: browser `NXC`, node `require`): `snowTime`, `itemTime`, `universe`, `syms`, `similar`, `threads`, `compact`, `merge`.
- `scripts/build_narr_archive.mjs` (`--git` reads every past `narrative.json` in git history) and `.github/workflows/narrative-archive.yml`.
- `tests/news-track.mjs`:
  - unit checks of `narr-core`;
  - the archive holds the current editions;
  - the page with Hyperliquid mocked: every chip = mark ÷ the open of the right candle; thread counts = `NXC.threads` over archive + file; the timeline and its edition links; state kept on re-render; no archive; no Hyperliquid; phone width.
