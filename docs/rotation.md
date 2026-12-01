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
