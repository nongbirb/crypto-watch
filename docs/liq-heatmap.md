# Liquidation heatmap over time (v96)

The Leverage tab's Liquidation map has a "Heatmap" tab, which opens first. It shows price over time, with candles on top:

- Rows are price.
- Columns are hours.
- Colour is the USD that would be liquidated at that price, at that hour. Brighter means more.

Code: `liqheat.js`, loaded with the tab. The model is in `LXC`, so it can be tested in Node.

## Model

It is the same estimate as the Estimated map (`heatmap()` in `leverage.js`), kept over time.

- **Opening a level:** each hour's open-interest increase is opened at that hour's price. The OI is summed over Binance, Bybit, OKX and Hyperliquid, counted in coins. The increase is split long / short by the largest venue's account ratio.
- **Leverage:** the increase is spread across the assumed leverage tiers (`levMix`, capped at each venue's max leverage). In the heatmap only, each tier stands for the leverages around it: its weight is spread over 0.85–1.18× of its leverage, never above the highest tier. The total per tier is unchanged.
- **Closing a level:** a level starts in the hour it formed. It stays until a later hourly candle's low (long) or high (short) reaches it.
- **OI decreases:** a decrease scales every open level and the OI that was open before the window by the same factor.
- **Live price:** the last column follows the live price. The current hour's candle widens with it, and the levels it reaches close.

## Candles

The candles are hourly, from the first of the coin's venues that answers: Binance, Bybit, OKX, then Hyperliquid.

- The same highs and lows are given to the Estimated map's hourly rows. Both maps therefore drop the same swept levels; before, the Estimated map used hourly closes only.
- When no venue answers, hourly closes stand in for the candles, and the legend says so.

## Display

- **Ranges:** 1D, 3D (default) and 7D hours.
- **Price range:** the candles' range plus 20 % (at least ±2.5 %).
- **Colour:** viridis-like. Full brightness starts at the 90th percentile of non-empty cells; the contrast slider moves it.
- **Tooltip:** pointing at a cell, or tapping it, shows the hour, the cell's price band, the long and short USD, and the candle's OHLC.

## Limits

It is a model, not real positions. Numbers will not match other sites: each uses its own leverage assumptions and venues.

Tests: `tests/liqheat-core.mjs` (levels, sweeping, OI decrease, account split, range, spread, fallback candles), `tests/liqheat-ui.mjs` (first tab, spans, contrast, tooltip, live tick, Estimated wicks, phone TH), and the tab checks in `tests/leverage-ui.mjs`.

## v97: real positions (Hyperliquid)

The Heatmap has a source switch: "Model · N venues" (above; N = venues that answered, up to 7 since v101) or "Real · Hyperliquid". The choice is kept when you change coin.

**Data.** "Real · Hyperliquid" draws the actual liquidation prices of the largest 5,000 Hyperliquid accounts, hour by hour.

- `scripts/build_hl_hist.py` runs after each hourly `hl_liq.yml` build. It appends that snapshot of `data/hlliq.json` to `data/hlh/<COIN>.json`.
- Each file is one coin, the last 7 days, one snapshot per hour. A later run in the same hour replaces it.
- Each snapshot stores the mark and the long / short bins as [i, usd], with i in 0.5 % steps from that mark. USD is rounded to 3 significant figures, and bins under $1,000 are dropped.
- About 600 KB for all coins.
- `--backfill` rebuilds the files from every version of `data/hlliq.json` in git over the last 7 days. This seeded the history at release: 40 BTC snapshots, sparse before Dec 7, when the build ran only a few times a day.

**Drawing.**

- A column shows the latest snapshot taken in or before its hour, for up to 16 hours.
- In carried hours, the levels a later candle reached are removed, because those positions were liquidated.
- Hours with no snapshot in reach are left dark, and the tooltip says so.
- The last column is the On-chain map's own live model: the latest snapshot, the live re-read of the largest accounts, and the live price.
- Bins are drawn at the middle of their 0.5 % band. They step with each snapshot's mark, so lines look slightly jagged; this is the data's resolution.

Tests:

- `tests/hlh-core.mjs`: the script on fixtures (append, same-hour replace, skip older, rounding, drop small bins, remove stale coins), plus the grid (carry, sweep, live column, carry limit, band middle, file names).
- `tests/liqheat-ui.mjs`: real mode.
