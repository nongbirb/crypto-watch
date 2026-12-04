# Delta-neutral (v86)

Earn funding without price risk: hold the coin (spot) and short the same amount on Hyperliquid's perp. Price moves cancel, and while funding is positive the longs pay the short every hour.

- **Hyperliquid only.** Its API is public. Other venues' terms forbid showing their market data.
- **Data:** `data/funding.json`, built by `scripts/build_funding.mjs`. The Action `funding.yml` runs every 3 hours, and the heartbeat dispatches it too.
- **Maths:** `scripts/funding-lib.mjs`. The page (`delta.js`) carries the same functions, and `tests/delta.mjs` checks they agree.

## Data

**Universe:** perps with at least $10M of open interest, plus every watchlist coin listed on Hyperliquid (31 coins at the first build).

**Per coin:**
- **Daily funding:** the sum of the day's 24 hourly rates, as a fraction of the position. Kept for up to 400 days.
- **Market data:** maximum leverage, open interest, 24h volume and mark price.
- **Spot:** whether Hyperliquid has a spot market for the coin (the coin itself or its `U`-token).
- **Statistics:** the ones the table shows.

Each run fetches only the hours after the last one stored. The page also reads the current hourly rate live from Hyperliquid.

## The table

| Column | Meaning |
|---|---|
| Now | This hour's rate × 24 × 365 |
| 7d / 30d / 90d / 1y | Mean complete day × 365 |
| Days < 0 | Share of the last 90 days when the short paid |
| Worst week | Lowest 7-day sum in the last year, as a % of the position |

About 11% a year is what Hyperliquid pays when the perp trades at spot (0.01% interest per 8 hours). Funding can go lower or negative.

## The calculator

**Position.** Money C is split into spot S and short margin M at leverage L:

- S = C·L / (L + 1)
- M = S / L
- Short notional N = S

**Liquidation of the isolated short.** Hyperliquid's maintenance margin is half the initial margin at the coin's maximum leverage: mmr = 1 / (2·maxLev). Setting equity M − q(P − P0) equal to maintenance mmr·q·P gives:

- P / P0 = (1 + 1/L) / (1 + mmr)

The page suggests rebalancing at half that move. Large positions use higher margin tiers, and the page says so.

**Fees.** Spot and perp, in and out, at Hyperliquid's base tier (checked against the fee schedule on 4 Dec 2026):

| | Taker | Maker |
|---|---|---|
| Perps | 0.045% | 0.015% |
| Spot | 0.070% | 0.040% |

**Outputs:**
- **Yield on all the money:** 30-day funding rate × N / C.
- **Payback:** fees ÷ the 30-day daily income.
- **Likely range over 7 / 30 / 90 days:** the 10th–90th percentile of every such window in the last year, minus fees. For one year, the last year's real result.
- **"If you had done it":** funding on N, day by day, minus fees. Days the short paid are shaded red.
