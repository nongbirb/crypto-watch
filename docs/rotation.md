# Rotation (v78)

A relative rotation graph: which coins are getting stronger or weaker against BTC (or ETH).

- **Universe:** the Market-health top 100 (stablecoins, wrapped and staked tokens left out) plus every coin in `tokens.json` (always drawn).
  Coins under $5M of CoinGecko 24h volume are left off the chart.
- **Candles:** closed daily bars, Binance vision → OKX → Gate (watchlist coins also use their own venues). A candle set whose last close is
  more than 25% from CoinGecko's price is dropped (same ticker, different token). Weekly = completed Monday–Sunday weeks.
- **RS** = coin close / benchmark close at the same bar.
  - **RS-Ratio** = 100 + z-score of EMA(RS, `sm`) against its own `n`-bar mean and standard deviation.
  - **RS-Momentum** = 100 + z-score of the ratio's `sm`-bar change against its own `n`-bar history.
  - Daily `n = 21`, `sm = 5`; weekly `n = 10`, `sm = 2` (`scripts/rotation-lib.mjs`, also written into `data/rotation.json`).
- **Quadrants:** Leading (ratio ≥ 100, momentum ≥ 100), Weakening, Lagging, Improving.
- **USD trend:** close above its 50-day (weekly: 10-week) average.
  - A coin "Leading" with a falling USD price is only falling less than the benchmark.
  - The page lists it separately.
- **Backtest** (BTC benchmark):
  - **Method:** every 7 days (weekly: every week), each group's average forward change vs BTC over the next week, minus the whole universe's average that date. Reported: mean excess, share of dates the group beat the universe, number of dates, and a t-statistic. Tiles say "statistically clear" only when |t| ≥ 2.
  - **Groups:** Leading + USD uptrend, Leading + USD downtrend, top 20% and bottom 20% by (ratio − 100) + (momentum − 100).
  - **Caveats:** today's top 100 only (survivors), no fees.
- **Build:** `node scripts/build_rotation.mjs` (`.github/workflows/rotation.yml`, 00:41 and 06:41 UTC).

## v79
- **Alpha lens** replaces "vs ETH". Each day's return minus beta × BTC's return. Beta comes from the previous 60 days only (at least 30; no look-ahead), and the running product is the coin's alpha index. RS-Ratio and RS-Momentum are computed on that index exactly as on the price ratio. The backtest measures the next week against BTC for both lenses, so they compare on one yardstick.
  - **Why:** a high-beta alt that only moved more than BTC no longer shows up as strong. This is the same idea as the "residual momentum" quants use.
  - **Result (since 2021, 82–95 coins):** Alpha separates strong from weak coins better than the plain ratio. Prototype top − bottom 20% gap: about +1.0%/week vs +0.76%/week, with both ends at |t| ≥ 2.
- **Page:**
  - Every coin is drawn as a logo, with no names on the chart; pointing at a coin opens a window with its numbers and a live price (exchange ticker, else the hourly CoinGecko price).
  - A strip above the chart says what is compared.
  - 5-day tails fade towards the oldest day: faint by default, and stronger but never fully opaque on the coin pointed at.
  - Zoom with the wheel, a pinch or the buttons; drag to pan; double-click resets. When zoomed, coins outside the view are not drawn.

## v80 (phones only, screen <= 560 px; desktop and tablets unchanged, checked pixel for pixel)
- **Controls:** one row (daily / weekly, BTC / Alpha, Filter). Sectors, "My coins" and search live in a filter sheet; picking a filter closes it.
- **Explanation:** one line; the full explanation and the method are behind the i button.
- **Chart:** starts in the first screen and is taller (62% of the screen height).
- **Focus mode:** the 20 coins farthest from the middle plus your coins are logos, the rest small dots; "All" shows every logo.
- **Zoom:** tapping a spot with three or more coins within 26 px zooms there, and zoomed in, every coin in view is a logo.
- **Full screen:** a button opens the chart full screen.
- **Coin card:** tapping a logo docks a card under the chart (price, change vs the lens, USD change); ‹ › or a swipe goes to the next or previous coin by score; "More" opens the full sheet.
- **Below the chart:** a one-line legend, five rows per list group with "Show all", and the backtest folded into one line.

## v81 tail fix
- **The bug:** a leader whose latest point lay outside the 96th-percentile range was pinned to the edge, but its tail was drawn to the true spot and cut at the edge, so the tail ended in the air (e.g. HYPE in the Alpha view, momentum 103.3 vs an edge at 102.2).
- **The range:** it now also holds the whole 5-step tails of the leaders (the tails drawn by default), growing at most 1.8× past the percentile range.
- **A point still beyond the edge:** unzoomed, it is drawn on the edge with a dashed segment, so the tail runs to the pinned logo. Zoomed in, the tail of a coin out of view is not drawn.
- **On phones:** a coin drawn with a tail is always a logo.

## v82: hourly live head, volatility

**Live head.** The Action now runs every hour (`41 * * * *`).
- **When a new UTC day has closed:** the first run rebuilds `data/rotation.json` (closed bars, backtest) and `data/vol.json`. Later runs leave both alone, so the closed tails never change during the day.
- **Every run:** writes `data/rotation-live.json`. It holds the same maths with the bar still forming appended: today for the daily view, and this week so far (from Monday 00:00 UTC) for the weekly view.
- **Per coin and view:** `[strength, momentum, change vs BTC, change in USD, USD trend]`, plus `base` (the closed bar it extends) and `t`.
- **Page behaviour:** the page uses the file only when `base` equals the closed view's `asof` and the file is under 3 hours old. The live point then becomes the coin's newest tail point, the last step is dashed, and the window says "today, not closed · time". The lists and quadrants follow it.
- **The "Live" pill** switches back to closed bars only, and the choice is remembered.
- **No look-ahead:** appending the forming bar leaves every closed point unchanged (tested in `tests/rotation.mjs`).

**Volatility** (`data/vol.json`, Screener).
- **Volatility (`rv30`, `rv7`):** the annualised standard deviation of daily log returns, over 30 and 7 days.
- **Rank** = the share of the past 365 days whose 30-day volatility was at or below today's (0 = calmest of its year).
- **Squeeze** = Bollinger band width (20 days, ±2 sd, ÷ the 20-day average) at or below its own 10th percentile of the past year. `sqd` = the number of days in a row.

**Squeeze backtest.** Every 7 days per coin, on a fixed weekly grid, it looks at the absolute move over the next 7 days.
- First build (98 coins, 1,839 squeezes): after a squeeze the average move was 7.5%, against 8.5% on every date. So a squeezed coin still moved less than a typical one.
- Measured in units of what its own quiet 30-day volatility implied, the move was 1.13× (every date: 1.00×, t 4.4). So the quiet tends to end.
- The direction was up 45% and down 55%: no direction.
- The page states all three.

## v85: survivorship, liquidity, Yang-Zhang, weekly live from day 3

**Delisted coins.** `data/rotation-delisted.json.gz` holds daily candles from Binance's public archive for every USDT pair Binance has delisted since 2020:
- 182 coins.
- Excluded: stablecoins and leveraged tokens.
- Built by `scripts/fetch_delisted.py`, refreshed by hand.

The Rotation and squeeze backtests now include these coins. A coin that disappears inside the horizon exits at its last close, so a pre-delisting crash counts. A live coin whose future is not known yet is still skipped.

**Liquidity filter.** A date counts for a coin only if that coin's 30-day average quote volume was at least $10M a day ($70M a week for weekly bars). This applies to live and delisted coins alike.
- **Why $10M:** at $1M, dead small caps made up about 2/3 of the sample, while today's universe is only the top 100.
- **Effect:** at $10M the universe is about "coins that traded like a top-100 coin then".

**Results after the change (closed bars, 4 Dec 2026):**

| Test | Before | After |
|---|---|---|
| Daily vs BTC, leading + up | +0.58% (t 1.0) | +1.05% (t 1.6) |
| Daily vs BTC, top 20% | +0.46% | +0.42% |
| Weekly top 20% | +0.42% | +0.15% |
| Alpha weekly top 20% | +0.61% (t 2.5) | +0.29% (t 0.9) |

The weekly edges mostly disappeared.

**Squeeze, after the change:** a squeezed coin moved 8.5% over the next 7 days, against 10.5% on all dates. Against its own quiet volatility it moved 1.17× (t 4.3). Same conclusion as before.

**Volatility estimator.** Volatility is now Yang-Zhang: open, high, low and close, with a missing open taken as the previous close. It is less noisy than close-to-close and reads higher in crypto (BTC 68% vs 57% close-to-close), because the daily range is wide relative to the close-to-close move.

**Coins under a year old** have no rank against their own year. They get `rvx`, their rank against every coin today, shown as a striped bar and "among all coins".

**Weekly live point.** `rotation-live.json` weekly views carry `n` (days of the week so far). The page draws the live point only from day 3, and says so before that.

**Quadrant rounding.** The quadrant and score come from the rounded point the file stores. A coin at exactly 100.00 used to get a quadrant from the unrounded value.
