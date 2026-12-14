# v101: Bitget, Gate and Lighter in Leverage and Positioning; Lighter on the On-chain map

## Leverage tab (estimated map, heatmap, totals)

Three more perp venues join Binance, Bybit, OKX and Hyperliquid (`extraVenues` in `leverage.js`). All are keyless and answer browsers (CORS `*`).

| Venue | Open interest | History for the map | Funding | Account ratio |
|---|---|---|---|---|
| Gate | `contracts/{c}`: `position_size × quanto_multiplier × mark` | `contract_stats` hourly, 170 h. Its `open_interest` counts **both sides** (exactly 2× `position_size`, checked on BTC, ETH, SOL), so it is halved | `funding_rate` history, `funding_interval` | `lsr_account` (long users / short users), plus `top_lsr_size` (top traders' long / short size) |
| Bitget | `holdingAmount × markPrice` (same number as its open-interest endpoint) | none: added flat and named | `history-fund-rate`, `fundInterval` | `account-long-short` hourly (30 h) |
| Lighter | `open_interest` (coins, one side) `× mark_price`. Its `open_interest_usd` is twice that (both sides) and is not used | none: added flat and named | `fundings` hourly, `rate` in **percent**, `direction` "short" = negative | none |

Rules:
- An extra venue that doesn't list the coin, doesn't answer, or prices it more than 15% away from the core venues' median mark (same ticker, other token) is left out silently. It is never shown as an error; the core four keep their error line.
- Gate's history joins the shared hourly timeline only when it is complete (≥ 150 hourly rows, no gaps); otherwise Gate is added flat, so a new listing cannot cut the heatmap window.
- Texts that said "4 venues" now count the venues that answered (estimated map read-out, heatmap switch "Model · N venues").

## Positioning tab

- Bitget and Gate account ratios (rows under "By exchange", and in the head-count summary, weighted by open interest).
- Gate's top-trader size ratio joins "Big traders' money" with Binance and OKX.
- Lighter real money (see below): a summary row "Real money (Lighter)" and a Lighter row.

## Lighter on-chain positions (`scripts/build_lt_liq.py`, workflow `lt_liq.yml`, hourly at :53)

Lighter publishes every account's positions with the liquidation price it computes (`/account?by=index`). There is no public list of accounts by size (the leaderboard masks addresses), but every trade names both accounts and each one's position size before the trade. So each run:

1. pages back through the last hour of trades (since the previous scan, at most 2 h) of the 40 largest markets, within a 6-minute budget;
2. remembers each account seen with the biggest position it showed, and what it held at its last read (`data/lt/cands.json`, kept in the Actions cache, not in git; dropped after 21 days unseen and small);
3. reads the 1,500 largest candidates in full (110 requests a minute: a 120-request burst from here got no 429, but GitHub runners got 72 at 150 a minute);
4. bins every position at its real liquidation price with the Hyperliquid builder's own `aggregate` (same step, range, `noLiq`, `outside`), and writes `data/ltliq.json` in the same shape as `data/hlliq.json`.

Coverage per coin = tracked long + short / (2 × open interest). An account that never trades is found only once it does, so coverage starts lower than Hyperliquid's and grows as the list fills. First local run (400 accounts, 2.5-minute scan): BTC 20%, ETH 16%, SOL 38%.

`validate.py ltliq` uses the hlliq checks (bins inside the range and in order, totals add up, coverage 0–100%) with Lighter's floors: at least 300 accounts asked, 80% read, 10 coins.

### On the page

- Leverage → Liquidation map → **On-chain** (was "Hyperliquid On-chain"): Lighter's bins are added onto the Hyperliquid bins. Each Lighter bin moves to the Hyperliquid bin that holds its middle price (each file uses its own snapshot mark). Accounts and coverage are summed; a line splits the two venues' totals.
- Added only when the Lighter snapshot is under 3 hours old and its mark is within 15% of Hyperliquid's.
- The 30-second live re-read still covers Hyperliquid accounts only; the line says so.
- The On-chain heatmap history (`data/hlh`) stays Hyperliquid only.

## Not done

- **Smart Money stays Hyperliquid only.** Its panel is chosen by 30-day profit from Hyperliquid's leaderboard. Lighter has per-account daily PnL (`/pnl`), but no public ranking, so a Lighter skill panel would need one PnL read per candidate on top of the position reads.
- **CEX accounts** (Binance, Bybit, OKX, Bitget, Gate) publish only ratios, never individual positions, so they can't be on the On-chain map.

## Big Picture (FRED)

All five FRED series timed out from GitHub's runners on Dec 14 (3 tries × 40 s, in parallel). They are now fetched one at a time with a 60-second timeout and only from Dec 2013 (the oldest point used). If one fails every try with a network error, or the FRED step passes 5 minutes, the rest are skipped for that run. The page keeps showing the last good values with their date, as before.
