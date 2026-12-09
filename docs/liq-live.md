# Liquidation map live layer + Patterns fixes (v93)

## Hyperliquid On-chain map: near-real-time
A full read of the largest 5,000 Hyperliquid accounts takes about 10 minutes at the API's rate limit (`clearinghouseState` costs weight 2, and the limit is 1,200 per minute per IP). GitHub Pages also limits how often the site can rebuild. So the map is refreshed in two layers:

| Layer | What | How often |
|---|---|---|
| Snapshot | `scripts/build_hl_liq.py` → `data/hlliq.json` (all 5,000 accounts) | `hl_liq.yml` on its own cron, and now also dispatched by `heartbeat.yml` every hour (before v93 it often ran only 2–3 times a day because GitHub skipped scheduled runs) |
| Live | the browser re-reads each coin's largest accounts | every 30 s while the On-chain tab is open and the page is visible |

**Hot accounts (server).** For each coin, the builder lists the largest accounts by that coin's notional. It keeps adding them until they hold 80% of the coin's tracked amount (`HL_HOT_SHARE`), up to 40 accounts (`HL_HOT_MAX`), skipping any account under $100k. Each position is written as `hot: [[address index, 1 short / 0 long, usd, bin or null]]`, alongside `hotN`, `hotShare` and a shared `addrs` list.

Measured on 2026-12-08:
- The file grows from 23 KB to about 62 KB.
- Hot accounts per coin: BTC 40 = 57%, ETH 40 = 72%, HYPE 40 = 59%, SOL 33 = 80%; the median coin is 65%.

**Live (browser, `leverage.js`).**
- `hlqLive` reads the hot accounts 5 at a time. For BTC, 40 accounts every 30 s costs weight 160 per minute, about 13% of one user's limit.
- `hlqLiveBins` takes each account that answered out of the bin the builder put it in, and adds the account's current positions to the bins against the snapshot mark, using the same rule (`binof` in Python).
- An account that fails keeps its snapshot part.
- A level an account holds right now is never shown as already reached (`fresh`).
- A status line says how many accounts were re-read, what share of the tracked amount they hold, and how many seconds ago.

## Other liquidation fixes
- One reading for both maps (`lvNear`):
  - It takes the nearest big cluster (at least 45% of the largest) on each side.
  - Both sides are named when the far one is no more than 1.5 times as far as the near one.
  - Before v93 a tie depended on sort order, so a phone and a desktop could give opposite readings.
- Each side's largest cluster is always inside the chart's price range. The HYPE short clusters at +25% were cut off before.
- Snapshot age is shown in hours past 90 minutes. Past 3 hours it is flagged: "older than 3 h: clusters may have moved".

## Patterns fixes (`patterns.js`)
- `PE.sane` drops a pattern when a level it shows is zero, negative or not a number. A NEAR weekly falling channel had drawn its lower line at −$0.71 and its target at −$7.06. The check runs before scoring, so `scripts/build_patterns_backtest.mjs` skips the same cases.
- The breakout line of a confirmed two-line pattern is its level at the breakout candle, not extended to today. On BTC 1H the breakout line used to sit on the wrong side of the invalidation level.
- A failed pattern shows "Failed <date>" instead of an invalidation level that two-line patterns never had.

## Tests
- `tests/patterns-sane.mjs`: unit checks plus 300 falling series. It fails without the fix.
- `tests/hlliq-hot.mjs`: the hot lists and the validator.
- `tests/hlliq-ui.mjs` sections 5–6:
  - live re-read with a mocked `clearinghouseState`: a moved position, a closed position, a failed read;
  - the "both" reading;
  - an old snapshot;
  - a far cluster inside the chart range.

## v95: total liquidated if price reaches a level

Under both maps (On-chain and Estimated), a line reads the total that would be liquidated on the way to a price:

- By default, the totals to each side's largest cluster.
- Pointing at the map (or tapping on a phone) reads any price: a guide line marks it, and it is kept across the 2 s redraws.
- With a mouse, leaving the map restores the default. A tap keeps its reading.

How it is computed:

- Going up counts shorts above the price; going down counts longs below it.
- A band crossed in part counts in proportion.
- On the On-chain map, levels already reached (faded) are left out, the same as the chips. The total to ±5% equals the "within 5%" chips.

Tests: `tests/hlliq-ui.mjs`, the L1 checks in section 1.
