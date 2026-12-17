# Number cross-check (v109)

`.github/workflows/xcheck.yml` runs `scripts/build_xcheck.mjs` every 6 hours and writes `data/xcheck.json`.

## What is compared

| Group | Ours | Reference | Fails when |
|---|---|---|---|
| venue | The site's own readers in `leverage.js`, loaded unchanged into a Node sandbox, for BTC, ETH and SOL on OKX, Hyperliquid, Bitget, Gate and Lighter | CoinGecko `/derivatives/exchanges/{id}` ticker for the same contract, fetched in the same run | open interest off by more than 12 %, mark price by more than 0.5 %, or funding (in the venue's own interval, in %) off by more than 0.01 percentage points with the opposite sign or more than 2x |
| file | `data/lev/recent.json` (OKX, Hyperliquid), `data/funding.json`, `smart_money.json`, `data/hlliq.json` open interest | CoinGecko now | off by more than 20 % (files can be a few hours old) |
| file | `screener.json` prices (CoinGecko), top 10 | OKX spot 1-minute close at the time the file was built | off by more than 1 % |
| file | `data/hlliq.json` coverage | at most 100 % of one side | above 100 %, or tracked longs + shorts over 2x open interest |

The limits catch units, sides and decimals (2x, 8x, 100x errors), not normal market drift. Binance and Bybit refuse GitHub's US servers, so their checks are recorded as skipped.

A failed check still writes `data/xcheck.json` (the Data status page shows it), then turns the run red, so GitHub emails the repository owner.

## What it found on its first run (Dec 17, 2026)

- Hyperliquid's `openInterest` counts longs and shorts, so every reader showed twice the one-side figure the other venues use. Fixed in v108.
- Bitget's `holdingAmount` is "the sum of long and short positions" (Bitget's API docs), so it was also shown at twice the figure. Fixed in v109.
