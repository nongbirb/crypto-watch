# KMS Capital (crypto-watch)

**An open-source crypto market dashboard that shows where the money, leverage and liquidations are, using only public data, with every number traceable to its source.**

[![tests](https://github.com/nongbirb/crypto-watch/actions/workflows/tests.yml/badge.svg)](https://github.com/nongbirb/crypto-watch/actions/workflows/tests.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Live site](https://img.shields.io/badge/live-nongbirb.github.io%2Fcrypto--watch-0a7cff)](https://nongbirb.github.io/crypto-watch/)
![No API keys](https://img.shields.io/badge/API%20keys-none-success)
![Languages](https://img.shields.io/badge/UI-English%20%7C%20Thai-orange)

**Live:** https://nongbirb.github.io/crypto-watch/

![Markets page with the daily brief](docs/img/markets.webp)

## Why this exists

Good derivatives and on-chain data usually sits behind paid terminals. The raw feeds are public, but they are spread across a dozen exchanges and chains, they use different units, and they disagree with each other. KMS Capital pulls them into one place and puts them in the same units, and it is open about what each number is:

- **No API keys and no backend.** The site is static files on GitHub Pages. Live numbers stream straight from exchange APIs into the browser. Slower data is rebuilt on a schedule by GitHub Actions and committed as JSON.
- **Every number has a source and an age.** Each panel says where its numbers came from and how old they are. When a feed is missing or stale, the panel says so instead of showing an old or guessed value.
- **Estimates are labelled as estimates.** For example, the model liquidation heatmap and the real on-chain positions are separate views with different labels.
- **Free to run.** It runs on free GitHub Pages and Actions, with nothing to sign up for.
- **Works on phones.** The site is an installable PWA with English and Thai UI and dark and light themes.

## Features

### Coin pages: Chart · Patterns · Trade plan · Leverage · Order flow · Positioning

| | |
|---|---|
| ![Liquidation heatmap](docs/img/heatmap.webp) | ![Chart with indicators](docs/img/chart.webp) |
| **Liquidation heatmap (time × price):** a model map built from 8 days of hourly open interest across 7 perp venues (Binance, Bybit, OKX, Hyperliquid, Bitget, Gate, Lighter). A second mode uses **real positions** read from Hyperliquid and Lighter accounts, hourly, with the latest column refreshed live. | **Chart:** candles with MA20/50/200, volume, RSI, MACD, Stochastic and Bollinger bands (TradingView Lightweight Charts). It also detects chart patterns and backtests them. |

- **Order flow, all live in the browser:**
  - Taker buy/sell flow and CVD over 1, 5 and 15 minutes from 9 venues (Binance, Bybit, OKX, Hyperliquid, Coinbase, Kraken, Bitget, Gate, Lighter).
  - Large trades, with fills grouped back into the orders that caused them.
  - Order-book pressure within ±0.5/1/2 % of each venue's mid, with walls marked.
  - The cost to buy or sell $10k, $100k or $1M right now on each venue.
  - Live liquidations, the Coinbase and Korean (Upbit) premiums, and Polymarket odds for BTC/ETH price ranges.
  - Per-venue feed health: stale, silent and crossed-book flags.

  ![Order flow tab](docs/img/orderflow.webp)

- **Leverage:**
  - Open interest and funding by venue.
  - A cumulative "if price reaches X, this much gets liquidated" readout.
  - An on-chain liquidation map from the 5,000 largest Hyperliquid accounts plus Lighter's large accounts, with the biggest accounts re-read every 30 s while the tab is open.
- **Positioning:** long/short account ratios and top-trader ratios per venue, with real-money positions from Hyperliquid and Lighter set alongside them.
- **Trade plan:** support and resistance, a fair-value range, reward-to-risk, and a setup card whose rules are tested in `tests/setup-card-p3.mjs`.

### Market-wide pages

| Page | What it shows |
|---|---|
| **Markets** | Daily brief, market cap, BTC dominance, Fear & Greed, a today-at-a-glance summary and what changed since the last run |
| **Market health / Rotation** | A map of the top 100 coins' moves, and a relative rotation graph of which coins are gaining or losing strength against BTC or ETH |
| **On-chain** | TVL, stablecoins and flows for 15 chains (Ethereum, Solana, Tron, Base, BSC, Arbitrum, Hyperliquid L1, Monad and more), bridges and interop, and who controls each token bridged into Monad (owners, upgrade keys, verifiers, rate limits), read from Monad's chain every 3 hours with change alerts |
| **Screener** | Top 200 coins with 24 h / 7 d change, funding, RSI, distance from MA50/MA200 and support, and breakout flags |
| **Smart Money** | Positions and recent moves of the most profitable Hyperliquid accounts |
| **Calendar / Events** | Macro release calendar (BLS, Fed, ECB, BoJ), and event write-ups that trace a release through rates, the dollar and liquidity to crypto, with the crypto reaction measured from 1-minute candles |
| **Big Picture** | Rates, liquidity, the dollar and CFTC positioning (FRED, with automatic fallback to the Fed Board, NY Fed and US Treasury; CFTC), plus live Polymarket odds for the next Fed decisions |
| **DeFi map / Delta-neutral** | Yields and looping routes (DefiLlama), and funding carry history with a "what if I had started on…" backtest |
| **Track record / Reports** | Every change in the site's Long / Wait / Avoid verdicts and chart patterns is appended to a ledger and graded 1, 7 and 30 days later, alongside weekly backtests |
| **Learn** | Plain-language explanations of each metric, in English and Thai |

<p align="center"><img src="docs/img/mobile.webp" width="260" alt="Phone view"></p>

## How it works

```mermaid
flowchart LR
  subgraph Browser["Browser (live, no keys)"]
    WS["WebSocket and REST feeds<br/>Binance · Bybit · OKX · Hyperliquid<br/>Coinbase · Kraken · Bitget · Gate · Lighter · Upbit"]
    UI["Static app<br/>index.html + JS modules"]
    WS --> UI
  end
  subgraph Actions["GitHub Actions (scheduled)"]
    B["25 builder jobs<br/>Python + Node scripts/"]
    V["validate.py<br/>schema and sanity checks"]
    B --> V
  end
  SRC["Public APIs<br/>exchanges, Hyperliquid and Lighter accounts,<br/>DefiLlama, FRED, CFTC, BLS, Polymarket, RSS"] --> B
  V -->|commit JSON| REPO[("Repo: data/*.json")]
  REPO -->|GitHub Pages| UI
```

- **Fast data** (trades, order books, liquidations, the latest heatmap column) is read by the visitor's browser only while the relevant tab is open. Feeds pause when the page is hidden and close when you leave the page.
- **Slow or heavy data** (reading 5,000+ on-chain accounts, 8-day OI history, macro series, news, backtests) is built by scheduled Actions, mostly hourly. `scripts/validate.py` checks it before it is committed. A heartbeat job re-runs builders that GitHub's scheduler skipped.
- **Every builder writes an `updated` timestamp.** The UI shows the data's age and warns when it is older than expected.

## Data sources

| Area | Sources |
|---|---|
| Perp markets (prices, OI, funding, books, trades, liquidations) | Binance, Bybit, OKX, Hyperliquid, Bitget, Gate, Lighter, Coinbase, Kraken, Upbit, Deribit |
| On-chain positions | Hyperliquid (`clearinghouseState`, leaderboard), Lighter (public account API) |
| Chains, DeFi, stablecoins | DefiLlama, L2BEAT, Coin Metrics, Blockscout, NearBlocks, public RPCs |
| Monad bridge controls | Monad public RPC, [monad-crypto/token-list](https://github.com/monad-crypto/token-list) (MIT), LayerZero verifier metadata |
| Prices and market caps | CoinGecko, Binance public data |
| Macro | FRED, US Treasury, BLS, BEA, Federal Reserve, ECB, BoJ, Japan MoF, CFTC |
| Sentiment and odds | Polymarket, alternative.me Fear & Greed |
| News | Public RSS feeds, ranked by `sources_tiers.json`; public Telegram channel previews (official exchange and news-desk channels) |

All of them are free public endpoints. None needs an account or a key.

## Accuracy principles

These rules were added after real bugs were found and fixed, and the tests enforce them:

1. **Same units everywhere.** For example, OKX contracts are multiplied by `ctVal`, Gate's open interest, which counts both sides, is halved, and every venue's mid is computed the same way.
2. **Never fill a gap with a guess.** If a book doesn't reach ±2 %, or a window hasn't been fully seen yet, the UI says "seen X" or "book too shallow" instead of showing a number.
3. **Show staleness.** Each panel shows its data's age and warns past a threshold. Stale side data, such as Lighter positions older than 3 h, is left out of totals rather than mixed in.
4. **Drop impossible values.** A venue whose price is more than 15 % from the consensus is excluded. Patterns with zero or negative price levels are discarded.
5. **Cross-check against the source.** Numbers have been checked against DefiLlama, Hyperliquid and exchange UIs. The method for each feature is written up in [`docs/`](docs).

The model views are estimates, like every public liquidation heatmap, because nobody outside an exchange can see the leverage each account uses. They are labelled as models in the UI, and the real-position views are kept separate.

## Run it locally

You need Python 3 for the static server. Node 22 is optional, for the tests and the minify step.

```bash
git clone https://github.com/nongbirb/crypto-watch.git
cd crypto-watch
python3 -m http.server 8787   # then open http://localhost:8787
```

The committed `data/*.json` files are enough to render every page, and live feeds connect from your browser. To rebuild a dataset yourself, run its builder, for example `python3 scripts/build_hl_liq.py` or `node scripts/build_funding.mjs`. Each workflow in `.github/workflows/` shows the exact command it runs.

After editing app JavaScript, rebuild the minified bundle the page loads:

```bash
npm install
npm run build        # terser → min/*.js
```

## Tests

```bash
npm test             # 25 browser-free test files, no network, about 1 minute
```

`npm test` runs on every push and pull request (the [tests workflow](.github/workflows/tests.yml)). It covers liquidation-map maths, the heatmap model, order-flow aggregation, funding history merging, pattern sanity (no negative levels, breakouts on the correct side), verdict and backtest scoring, the Delta-neutral and DeFi maths, event locking, and data freshness rules.

The remaining `tests/*.mjs` files are end-to-end UI tests. They drive headless Chrome against a local server, on phone and desktop, in EN and TH, dark and light, and check for console errors. They need `playwright-core` and a Chrome binary, which the scripts look for at `/usr/bin/google-chrome`.

## Project structure

```
index.html, style.css, sw.js     app shell, styles, offline service worker (PWA)
*.js                             one module per feature, loaded only when needed (min/ holds the minified copies)
  app.js i18n.js                 router, shared UI, EN/TH strings
  leverage.js lev-core.js        Leverage tab, liquidation maps
  liqheat.js                     time × price liquidation heatmap
  flow.js                        Order flow tab (live trades, books, costs, premiums, feed health)
  positioning.js smartmoney.js   long/short ratios, Smart Money
  patterns.js setup*.js proof.js chart patterns, trade-plan setup card, track record
  bigpicture.js delta.js defimap.js onchain.js interop.js odds.js …
scripts/                         dataset builders (Python and Node) and validate.py
.github/workflows/               25 scheduled builders, plus build (minify) and tests
data/ *.json                     generated datasets served to the app
docs/                            per-feature method notes and QA reports
tests/                           test files (browser-free and Playwright UI)
vendor/ fonts/ icons/            TradingView Lightweight Charts, Noto fonts, app icons
```

## Documentation

How each feature is calculated, and what it can't do, is written up in `docs/`:

- **Leverage and liquidations:** [Leverage](docs/leverage-p4.md) · [Liquidation heatmap](docs/liq-heatmap.md) · [Live liquidation map](docs/liq-live.md) · [Venues: Bitget, Gate, Lighter](docs/venues-v101.md)
- **Order flow:** [Order flow](docs/orderflow.md)
- **Smart Money:** [Smart Money](docs/smart-money-v2-p2.md)
- **Macro and on-chain:** [Big Picture](docs/bigpicture.md) · [Market health](docs/market-health-p6.md) · [Rotation](docs/rotation.md) · [DeFi map](docs/defimap.md) · [Delta-neutral](docs/delta.md) · [Monad bridges](docs/bridges.md)
- **Track record:** [Proof layer](docs/proof-layer-p1.md) · [Setup card](docs/setup-card-p3.md)
- **Events and news:** [Events](docs/events-v1.md) · [News tracking](docs/news-tracking.md) · [Morning and evening AI updates](docs/antigravity.md)

## Known limitations

- **Some venues block some regions.** Binance and Bybit don't serve some regions, including GitHub's US runners, so a few server-built datasets rely on the other venues. In the browser, every venue your network can reach is used.
- **Liquidation heatmaps are models.** The model view estimates leverage, so its numbers won't match other sites exactly. The on-chain view is real, but it only covers venues that publish positions (Hyperliquid and Lighter).
- **Scheduled jobs can be late.** GitHub Actions can delay or skip scheduled runs. The heartbeat job re-runs skipped builders, and the UI shows the age of every dataset.
- **FRED is often unreachable from GitHub runners.** Big Picture then reads each series from the agency FRED copies it from (Fed H.4.1 and H.10, NY Fed, US Treasury) and says so under the chart. The values are the same series; only if both fail does it keep the last good values and show their date.
- **Bridge facts are not a security rating.** The Bridges tab reports who controls each contract and what limits are set. A single wallet may still be held by custody or MPC off-chain, which the chain does not show.

## Roadmap

- Smart Money for Lighter accounts, ranked by realized 30-day PnL
- Live Screener prices instead of the 3-hourly snapshot
- More on-chain perp venues as they publish account-level data

Ideas and bug reports are welcome in [Issues](https://github.com/nongbirb/crypto-watch/issues).

## Contributing

Pull requests are welcome. Please:

1. Keep it key-free. Any new data source must be a free public endpoint.
2. Show the source and age of any new number in the UI, and add a short method note under `docs/`.
3. Run `npm test`, and `npm run build` if you changed app JavaScript.

## Acknowledgements

- [TradingView Lightweight Charts](https://github.com/tradingview/lightweight-charts) (Apache-2.0), bundled in `vendor/`
- [Noto Sans and Noto Sans Thai](https://fonts.google.com/noto) (SIL Open Font License)
- Order-flow and liquidity metrics were adapted from ideas in [monad-xyz/monte](https://github.com/monad-xyz/monte) (Apache-2.0)
- The exchanges and data providers listed above, for their free public APIs

## Disclaimer

This project is for information and education only. It is **not financial advice**. Market data can be delayed, incomplete or wrong, so check anything important against the original source before acting on it.

## License

[MIT](LICENSE) © 2026 nongbirb
