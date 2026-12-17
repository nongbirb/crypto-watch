# Daily judgment update (around 08:40 JST)

Scope of this routine: `judgment.json` (with Thai), `calendar.json`, and the Monday weekly report. All keyless data builds run in GitHub Actions.
Since v114 it runs **without X** (docs/antigravity.md); the X sentiment step it used before is archived in `docs/grok-x-mode.md`.

The live app computes prices, indicators and the trade plan itself. Only the judgment content in `judgment.json` is refreshed once a day.

Since v54 the app's Technical setup (Long / Wait / Avoid / Insufficient) reads closed daily candles only, so it changes at the 00:00 UTC daily close.
Write each `verdict_note` from the state after that close (this routine runs after it), so the note agrees with the page. The stored state codes never change; only display labels do.

0. Start from the latest main and collect the numbers:
   ```bash
   git fetch origin main && git checkout -B ai/update origin/main
   node scripts/ai_context.mjs --slot judgment     # writes ai_context.json (never commit it)
   ```
   Per tracked coin `ai_context.json` holds the Hyperliquid price, 24 h and 7 d moves, funding (the 24 h average of settled hourly rates, with `funding.read`), open interest, the site's Technical setup
   state (`setup.label` / `setup.th`, from the track-record ledger), the 50/200-day averages and RSI from closed daily candles, and the RSS news and
   Telegram posts that name it. **Every number you write comes from this file or from a page you opened. Never from memory.**
1. For each token in `tokens.json`, gather news from the last 24–48 h: `ai_context.tokens[SYM].news` and `.telegram`, the project's blog or docs,
   CoinDesk / The Block / Decrypt / Cointelegraph, and Google News RSS (`https://news.google.com/rss/search?q=<name>+when:2d&hl=en-US&gl=US&ceid=US:en`).
   Open every article you use and cite the publisher's URL, never a news.google.com link. A T3 Telegram post (BWEnews, WatcherGuru) is a lead only:
   use it when an official page or a news desk confirms it, and cite that.
   **Read the page itself, never a search snippet or a headline.** A fact goes in only if you saw it on the page you cite. If that page will not open for you
   (403, "Just a moment…", a paywall), the fact needs a second source that does open, or it stays out. If two sources disagree, use the primary one (the project,
   the regulator) or leave the fact out.
   **Which articles count as news** (see "Sources" below): published in the last 48 h; not a "price prediction" or "price forecast" piece; not an X post.
2. Edit `judgment.json`:
   - top level: `updated` (ISO with +09:00, the time of this run), `updated_label` ("Nov 3, 2026, 8:40 AM JST"), `market_note`
   - **`market_note` and `th.market_note`: one topic per line, separated by `\n`, in this order:** (1) market, Fear & Greed and BTC; (2) top news; (3) standout tokens;
     (4) setup states; (5) what to watch. Each line is short and factual, at most about two sentences, no predictions. The app adds the "Not financial advice" footer itself.
   - `tokens.SYM`: what, trend, sentiment (Bullish|Neutral|Bearish|Mixed), sentiment_note, risk (Medium|High|Very high), news[{title,source,url}] (3–5 items, real URLs only,
     each published in the last 48 h; for a quiet coin keep an older item from the previous file rather than add an old article),
     bull[], bear[], watch[], take, verdict_note
   - **`sentiment` and `sentiment_note` (no X):** judge the sentiment from what can be measured: the coin's news flow (tone of the last 24–48 h of articles and official posts),
     funding and open interest from `ai_context.tokens[SYM].price` (funding is a 24 h average: read `price.funding.read`; about +0.0013%/hr ≈ 11% APR is Hyperliquid's
     default and means neutral, not "long appetite"), and the market-wide Fear & Greed. `sentiment_note` is 1–2 short sentences that name that evidence,
     for example "Funding is near zero and open interest fell 8% in a week while news is dominated by the ETF outflows." Never claim what "people on X" think, never give
     percentages of bullish/bearish posts, never count mentions. The coin page shows this as "Sentiment", read from the news and derivatives data.
   - Leave `tokens.SYM.x` out (it was the X read; the page hides the X layout without it). Do not update `x_history.json`.
   - `glossary[{term,def}]`: only change it if needed
   - **Thai (required, the app has an EN/ไทย toggle):** top-level `th:{market_note}`; each token `th:{what, sentiment_note, take, verdict_note, bull[], bear[], watch[]}`;
     each news item `th:{title}`; each glossary item `th:{term, def}`. Follow `docs/thai_style.md`: write the Thai from the facts, not word by word from the English.
     Keep tickers, numbers and terms like RSI, MA50, TP, SL in English. Keep enum fields (trend, sentiment, risk) in English; the app translates them.
2b. Maintain `calendar.json` (`events[{date YYYY-MM-DD JST, time HH:MM JST optional, type unlock|macro|listing|upgrade|exchange|airdrop|other, tokens[] (empty = macro),
    impact high|medium|low, title, th_title, note, th_note, url}]`): add newly announced unlocks, listings, upgrades and macro dates (CPI, PPI, jobs, FOMC) for the next ~60 days,
    fix changed dates, drop events older than 30 days, set `updated`. Verify each date against an official/primary source and include its url.
    `calendar_auto.json` is built by an Action; do not copy its events into `calendar.json`.
2c. On-chain, bridge flows, news, Telegram and screener are NOT built here. GitHub Actions rebuild and validate them on a schedule. Do not run those build scripts in this routine.
    If the Data status page (`#/status`) shows a feed late for over 12 h, mention it in the summary.
3. When a token is added to `tokens.json` ({symbol,name,coingecko,sources:[{ex,pair}]}; ex = binance|bybit|okx|hyperliquid), add a matching `tokens.SYM` entry.
4. Check, then push to `ai/update` (never to main):
   ```bash
   git fetch origin main                                   # check_ai compares with GitHub: a stale origin/main fails
   node scripts/check_ai.mjs --base origin/main --links   # must end "OK check_ai". Fix every FAIL line, read every WARN line
   #   it fails on: files other than judgment/calendar changed, a stale origin/main, prediction articles, X links, guessed causes,
   #   coin news older than 7 days. A WARN "answered 403" means the checker could not open the page: the claim it backs needs a second source
   python3 scripts/validate.py thai                        # rewrite any WARN item, read the 3 spot-check lines
   git add judgment.json calendar.json && git commit -m "Daily analysis: <date>" && git push -f origin ai/update
   ```
   The `ai gate` workflow copies `judgment.json` and `calendar.json` onto the latest main, runs the same checks plus page tests (every coin page in English and Thai,
   desktop and phone), and publishes only if all pass. Do not edit `*.js` files in this routine.
5. After about 5 minutes, check `https://nongbirb.github.io/crypto-watch/judgment.json` shows your `updated`. If not, the gate failed: say so in the summary
   (`https://api.github.com/repos/nongbirb/crypto-watch/actions/runs?branch=ai/update&per_page=1`). Never push to main yourself.
Not financial advice. Keep the wording neutral and educational.

## Wording and data rules (apply to every field above)
- **Setup labels in prose:** write the display labels, never the codes: Uptrend setup / Mixed / Downtrend / Insufficient data (Thai: เซ็ตอัปขาขึ้น / ยังไม่ชัด / ขาลง / ข้อมูลไม่พอ).
  The stored codes Long / Wait / Avoid / Insufficient in judgment.json stay exactly as they are. `ai_context.tokens[SYM].setup` gives both.
- **Never use "Avoid" as advice** ("avoid this token", "stay away"). Describe the state: "in a Downtrend".
- **No pending wording:** no "waiting for confirmation", "pending", "awaiting a breakout". Say what the data shows now.
- **No predictions and no buy/sell language:** no "will rise", "likely to bounce", "good entry", "wait for a dip". State facts, levels and scheduled dates.
- **No guessed causes:** do not write that a piece of news "drove", "boosted", "fuelled" or "triggered" a price move. Put the news and the move side by side as two facts
  ("AAVE rose 7.0% in 24 h. The same day the SEC published …"). Only if the cited article itself makes the link, say whose claim it is: "… per crypto.news".
  The whole market moving the same way (BTC +4%) is usually the bigger fact: say it. Words like "crowded shorts" or "long appetite" need a 24 h average that shows it
  (`funding.negHours`, `funding.read`), never one hour.
- **Sources:** news a coin page lists is from the last 48 h. Background older than that (an upgrade announced last week) may go in `what` or a bull/bear line, with its date.
  No price-prediction or price-forecast articles (Coin Edition "Price Prediction", FXStreet "Price Forecast" and the like): they are opinions about the future.
  No x.com links: you cannot open X, so you cannot check what a post says. Cite the same news from the project's site, a T1/T2 Telegram post or an article.
- **Numbers:** prices, moves, funding, OI, averages and RSI come from `ai_context.json`; other figures (ETF flows, macro data, unlock sizes) from a page you opened and cite.
  Round as the source does. If a number is not in either, leave it out.
- **Never edit by hand** (build scripts and Actions own them): `data/` (all of it), `verdict_backtest.json`, `patterns_backtest.json`, `smart_money.json`, `positioning.json`,
  `onchain.json`, `news.json`, `x_history.json`, the existing `reports/` files, and any locked field. The gate ignores any file outside judgment, narrative, calendar,
  sources_tiers and new weekly reports.

Thai rule for every step in this file: **Thai (every `th` field): first read `docs/thai_style.md`.** Write the EN, then write the TH natively from the same facts,
as a Thai trader would post it (Siam Blockchain tone). Do not mirror English sentence order; no `;` or `—`; short sentences; keep long/short/funding/OI/ATH/TVL/perp/spot/tickers
in English. Then run `python3 scripts/validate.py thai`, rewrite any WARN item, and read the 3 spot-check lines it prints before pushing.

## Weekly report v1 (Monday around 09:30 JST)
Follow `docs/weekly-v1.md`. Run `node scripts/build_weekly.mjs` for the latest fully closed Monday–Sunday UTC week. It reads the shared `tokens.json` list and snapshots its membership,
never viewers' local lists. It records actual source/pair, quote currency and market type, verified daily candles and retrieval times.

- Return = (Sunday close / prior Sunday close − 1) × 100. Range % = (week high − week low) / prior Sunday close × 100. Require all eight consecutive UTC candles including the prior Sunday.
  Missing history is unavailable, not zero, and not a partial-week return.
- Main table: percentages only. Dated OHLC/source details are expandable, never a live price column. Technical/editorial verdict changes, historical narratives and numeric flows are excluded
  unless genuine archived evidence is added in a separately approved version.
- Historical daily F&G observations and sourced following-week calendar events are dated, with snapshot/retrieval times. Never insert today's F&G as a historic endpoint.
  Events are scheduled, not confirmed outcomes. A late backfill explicitly uses its real generation/snapshot dates.
- New archive name `weekly-v1-YYYY-MM-DD.json` uses the Monday after the reporting week. Existing files are immutable (the gate rejects a changed one). Re-running verifies the
  existing file and repairs only a missing index entry. Never rewrite an old file from current data.
- Validate using `node tests/weekly.mjs`. Commit only the newly generated report and `reports/index.json`, then push to `ai/update` as in step 4.

## Calendar unlocks & airdrops (weekly, plus when news breaks)
Sources (free): cryptolunar.com/token-unlocks-<month>-<year>/ (DefiLlama-derived table), defillama.com/calendar, cryptensive.com/dashboards/token-unlocks/,
project docs. DefiLlama's /emissions API is paid (402) — do not use.
Airdrops: calendar_auto.json no longer has an airdrop list (airdrops.io blocks automated access, so it was dropped in v116; it only adds Binance
listings and HODLer Airdrops). Add claim, snapshot, deadline and TGE dates for well-known projects yourself, each from the project's own blog, docs or
announcement page, or an exchange announcement (Binance, OKX, Bybit, Coinbase). Do not cite airdrops.io or other aggregators that block bots: the gate
cannot open them. Check calendar_auto.json first so a Binance listing is not added twice.
Add `type:'unlock'` events with value_usd, supply_pct (% of circulating), vs_vol (value ÷ 24h volume from screener.json `vol`), impact (high if ≥5% supply or ≥$40M),
JST date/time, th_title/th_note, url. Airdrops: `type:'airdrop'`, kind snapshot|claim|deadline|tge, url. Keep only well-known projects; skip testnet "est. allocation" spam.
