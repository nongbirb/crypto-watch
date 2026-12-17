# Big Picture (v83)

One page for the slow backdrop: five lights, then a section for each, the companies holding BTC / ETH, and month-by-month seasonality.

- **Data:** `data/bigpicture.json`, built by `scripts/build_bigpicture.mjs` (Action `bigpicture.yml`, four times a day).
- **Maths:** `scripts/bigpicture-lib.mjs`.
- **Keys:** none needed.

## Sources

| Part | Source | Terms |
|---|---|---|
| Fed balance sheet `WALCL`, Treasury General Account `WTREGEN`, reverse repo `RRPONTSYD`, broad dollar `DTWEXBGS`, 10-year real yield `DFII10` | FRED | US government data |
| Stablecoin supply (all USD-pegged) | DefiLlama `stablecoins.llama.fi/stablecoincharts/all` | public API |
| BTC price, MVRV (`CapMVRVCur`), BTC on exchanges (`SplyExNtv`), ETH price | Coin Metrics Community API | CC BY-NC 4.0, attributed on the page |
| Companies holding BTC / ETH | CoinGecko `companies/public_treasury` | attributed; the file keeps its own daily history (CoinGecko gives a snapshot only) |
| CME Bitcoin (5 BTC a contract) and Ether (50 ETH) positioning | CFTC Traders in Financial Futures, futures only (`gpe5-46if`) | US government data |

The realized price is derived as price ÷ MVRV.

The short-term-holder cost basis was left out: the only free source found (BGeometrics) is 7 days late, and its terms for public display are unclear.

## v102: government fallback when FRED is unreachable

FRED's website is often unreachable from GitHub's runners (Big Picture went stale Dec 14-17, 2026). The builder still tries FRED first, then, per series, reads the agency FRED copies from. The page says which source was used.

| FRED series | Fallback (same series) | Check against FRED, Dec 17 2026 |
|---|---|---|
| `WALCL` | Fed H.4.1 data download, `RESPPMA_N.WW` ($ millions) | 156/156 weeks of net liquidity within $0.1B |
| `WTREGEN` | Fed H.4.1, `RESPPLLDT_XAW_N.WW` (week average, as FRED; not the Wednesday level) | (in the net liquidity check) |
| `RRPONTSYD` | NY Fed reverse repo operations API, `totalAmtAccepted` summed per day, $ billions | (in the net liquidity check) |
| `DTWEXBGS` | Fed H.10 data download, `JRXWTFB_N.B` | 742/742 days equal |
| `DFII10` | US Treasury daily real yield curve CSV, `10 YR` | 236/236 days equal |

The output adds `via` (`fred` or `gov` per series) and `fredErrors`. Tests: `tests/bigpicture-gov.mjs` (offline).

## The lights

Each light is one rule on one series. It is decided with data up to that day only (`tests/bigpicture.mjs` checks this).

| Light | Green | Red |
|---|---|---|
| Liquidity: net = WALCL − WTREGEN − RRP, 13-week change | > +2% | < −2% |
| Dollar & real rates: broad dollar and 10-year real yield, 60-day change | dollar < −1% and real yield down | dollar > +1% and real yield up |
| Stablecoins: supply, 30-day change | > +2% | < 0 |
| BTC valuation: MVRV rank against all its history up to that day | rank ≤ 20 | rank ≥ 85 |
| Institutions: CME asset managers' net long, 4-week change ÷ open interest | > +5% | < −5% |

Under each light, the page shows BTC's average change over the next 90 days at past weekly dates when the light had each colour, next to the average over all dates.

**Caveats:**
- The windows overlap, so the samples are not independent.
- The market mostly rose over this period.
- Publication lags of the weekly Fed data are not modelled.

**First build (2 Dec 2026):**
- Liquidity: green +42%, red +7% (all +22%).
- Dollar & rates: green +58% (90% up), red +6%.
- Stablecoins: weak.
- Valuation: green (cheap) +21% against yellow +37%. Cheap has not meant soon.
- Institutions: weak.

## Seasonality

- **Method:** month-end close ÷ the previous month-end close, from Coin Metrics prices (BTC since 2010, ETH since 2015).
- **The running month** is shown but kept out of the statistics.
- **Sample size:** about 10–16 samples a month, so it is labelled as a calendar habit, not a forecast.

## v85: publication dates, horizons, stability, carried data

**Publication lags** (`LAGS` in `scripts/bigpicture-lib.mjs`). Each series is moved to the day its value became public, both for today's colour and for the history:

| Series | Usable from |
|---|---|
| Fed H.4.1 (Wednesday data) | 2 days later |
| Reverse repo, real yield, stablecoins, Coin Metrics | the next day |
| Broad dollar (H.10: a week's values come out the following Monday) | the Tuesday after |
| CFTC (Tuesday data, out Friday) | Saturday |

**Horizons.** BTC valuation (MVRV) is judged over 365 days and shown as the median. A few +1,000% years swamp the average. The other lights use 90 days.

**Split-half check.** The weekly samples are cut in half by date. ✓ means each colour's result against "all" pointed the same way in both halves; ⚠ means it flipped.

First run:

| Light | Result |
|---|---|
| Liquidity | ✓ |
| Dollar & real rates | ✓ |
| Stablecoins | ⚠ |
| BTC valuation | ⚠ |
| Institutions | ⚠ |

**Carried data.**
- **A source that fails a run:** its section and light keep the last good data. They are listed in `carried`, and the light says "last run's value".
- **Section dates:** each section shows its data date, amber when older than usual (liquidity 12 d, dollar/real 12 d, stablecoins 3 d, valuation 4 d, CME 12 d).
- **Heartbeat:** `heartbeat.yml` now also dispatches `rotation.yml` (hourly) and `bigpicture.yml` (about every 6 hours), since GitHub skips many scheduled runs.
