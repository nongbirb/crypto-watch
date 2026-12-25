# X mode (Grok): archived instructions

> Since v118 Grok has a new, separate job: the "On X right now" card, three rounds a day (`docs/grok-x-now.md`). The steps below are the
> old X steps for the News edition and coin pages, which stay with Google.

From v114 the morning and evening routines run without X (docs/antigravity.md). These are the X steps they used until
2026-12-16, kept word for word so they can be switched back on if a runner with X access (Grok, or the X API) is available again.

## What X filled, and what the site does without it
| Field | Filled from X | Without X (v114) |
|---|---|---|
| `judgment.json` `tokens[SYM].x` (split, mentions, points, top posts, accounts) | X search and post counts | left out. The coin page shows a "Sentiment" section from `sentiment` and `sentiment_note` instead of "Mood on X". The X layout in `extra.js` (`xHTML`) still renders whenever `x` is present. |
| `x_history.json` (7-day mention counts) | X post counts | no longer updated. Nothing on the site reads it; it feeds `mentions.prev`. |
| `narrative.json` `mentions` | X post counts | left out. The "Most mentioned" card hides itself. |
| `narrative.json` `posts` | X posts from T1/T2 accounts | optional. It may hold T1/T2 Telegram posts from `data/telegram.json`; the card and its filter hide when empty. |
| `narrative.json` `sentiment` (score, note) | X mood | optional. The newest edition always shows the live Fear & Greed; older editions show their note if any. |
| Story start time (price move since the news) | the X status id in a source link | a source's own `at` (Telegram post time, article time), see `narr-core.js` `itemTime`. |

## To switch X back on
1. Restore the X steps below into `NARRATIVE.md` (section 1) and `update_judgment.md` (X sentiment step).
2. Fill `tokens[SYM].x`, `mentions` and `posts` again; the pages show them as before. `scripts/check_ai.mjs` already accepts them.
3. Keep the v114 rules (push to `ai/update`, run `scripts/check_ai.mjs`): they do not depend on X.

## NARRATIVE.md as of v113 (X sources)

## 1. Gather (free tools only)
1. Read the `x-api-mcp-guide` skill first. X reads are free, so never mention credits.
2. `x.search_news` (built-in `x` namespace): run a query for crypto (`bitcoin OR ethereum OR Binance OR ETF OR stablecoin OR Solana OR Hyperliquid`, `max_age_hours` 14) and a second for US macro (Fed, CPI, jobs, earnings, elections, oil, gold).
3. `x.search_posts_all`, `-is:retweet`, `start_time` set to the window start:
   - posts `from:` the **T1** and **T2** lists in `sources_tiers.json` (OR-joined, split into batches of about 30 handles)
   - topical searches for each candidate narrative
   - always request `expansions=author_id` and `user.fields=created_at,public_metrics,username`
4. `x.get_posts_counts_recent` (granularity `day` or `hour`) for each ticker and theme, used for the mention deltas. `$` is stripped by the API, so tickers match as words. Label the counts approximate.
5. Cross-check every market number (prices, ETF flows, Fed, data dates) with `WebSearch` on primary or T2 outlets (company IR, CNBC, AP, Reuters, CoinDesk, The Block, Farside).
   - If an X claim conflicts with these outlets, use the outlet's figure.
   - If you can't verify a claim, drop it or mark it `"confirmed": false`.

## 2. Source rules
- **T1:** official project, founder, foundation, exchange, government or regulator accounts, explorers, and primary press releases.
- **T2:** research firms, data providers, on-chain analysts and major news outlets.
- **T3:** community accounts. Use one only when a T1 or T2 source backs the same claim, and cite both.
- **Exclude:** accounts younger than about 6 months (check `created_at`), bought-follower patterns (large following but almost no engagement), engagement farming (giveaways, "like & RT", recycled "BREAKING" lists), bots, AI content farms, impersonators, and anything on `blocklist`. Add newly found offenders to the blocklist with a reason.
- Every item must have at least one `src` entry `{n, u, tier}`. Link the exact post (`https://x.com/<handle>/status/<id>`) or article.
- Write neutral, factual language. No price calls or financial advice.


## update_judgment.md as of v113: X sentiment step

## X sentiment step (daily) — fills `tokens[SYM].x`
Use the built-in `x` tools (free; never mention credits). `$` is stripped by the API, so use names/handles:
BTC `(bitcoin OR BTC)`, ETH `(ethereum OR ETH OR ether)`, MON `(monad OR monad_xyz OR monad_foundation)`, HYPE `(hyperliquid OR HYPE)`, AAVE `aave`, SOL `(solana OR solana_labs)`, NEAR `("near protocol" OR NEARProtocol OR "near intents")`, PENDLE `(pendle OR pendle_fi)`, LIT `(Lighter_xyz OR "lighter dex" OR "lighter perp" OR "LIT token")` (ignore "Lighter $LIT on Solana" spam: fake memecoin).
1. `get_posts_counts_recent` (query + ` -is:retweet`, granularity day) → `mentions.now` = 7-day total, `mentions.daily` = 7 daily counts. Append `{date, SYM: now}` to `x_history.json.rows`; set `mentions.prev` = the row from 7 days earlier (null until it exists).
2. `search_posts_all` (start_time = now−7d, sort_order relevancy, max_results 40, `-is:retweet -is:reply lang:en`, post.fields created_at,public_metrics,author_id, expansions author_id, user.fields username,public_metrics).
3. Classify the sample → `split` {bull,neu,bear} as % ; 3–4 `points`; top 5 `top` [{author,url:https://x.com/<user>/status/<id>,date(ISO Z),text(short paraphrase),likes}]; 2–3 `accounts` [{handle,stance bull|neu|bear,take}]; `sample`, `updated`.
4. Thai: `th:{points:[], top:[texts], accounts:[takes]}`, written per `docs/thai_style.md`.

