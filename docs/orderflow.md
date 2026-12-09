# Order flow tab (v94)

A coin tab, "Order flow" / "แรงซื้อขาย", built only in the browser from the venues' public feeds. Nothing is stored or sent anywhere. `flow.js` is loaded only when the tab is first opened.

## What it shows
| Part | Source | Update |
|---|---|---|
| **Taker flow:** buy share, buy / sell / net notional over 1, 5 and 15 min | trade feeds over WebSocket (Binance USDⓈ-M `aggTrade` on `fstream.binance.com/market`, Bybit linear `publicTrade`, OKX swap `trades`, Hyperliquid `trades`); recent trades read once over REST so the first numbers are not empty | each trade, drawn every second |
| **CVD vs price:** net taker volume added up in 10 s steps over 15 min, with the volume-weighted price | the same trades | every second |
| **Large trades:** the largest 1% of the last 15 min, never under $10k | the same trades | every second |
| **Book pressure:** resting bids vs asks within ±0.5 / 1 / 2 % of each venue's own mid, in 0.25 % bins, plus walls | REST snapshots: Binance `depth` 1,000 levels, Bybit `orderbook` 500, OKX `books-full` up to 5,000, Hyperliquid `l2Book` at full precision and grouped to 4 and 3 significant figures | every 10 s for the first 5 min on the tab, then every 30 s; paused while the page is hidden |

## Rules
- **Aggressor side:**
  - Binance `m` (buyer is maker) means a sell;
  - Bybit `S` and OKX `side` are the taker's side;
  - Hyperliquid `B` is a buy. This was checked live: 21 of 31 `B` trades printed at the ask, 23 of 24 `A` trades at the bid.
- **Sizes:**
  - OKX swaps count contracts, so they are multiplied by `ctVal` from `public/instruments`;
  - the other venues use the base coin.
- **No double counting:** each trade is keyed by venue and trade id, so a trade read over REST and then sent again over the WebSocket counts once.
- **How much of a window was seen:**
  - A window starts at the latest of the venues' "seen since" times. For each venue that is its oldest read-back trade, or the time it connected.
  - A feed that connects but sends nothing (shown `idle`) does not shorten the windows.
  - A reconnect restarts that venue's time.
  - A window not yet covered says "seen X".
- **Book bins:**
  - A level's distance from its own venue's mid puts it in a 0.25 % bin. Bins include their lower edge and exclude the upper one, so a level exactly 1.00 % away counts from ±1.25 %.
  - A bin is filled only by a snapshot that reaches past it. For Hyperliquid that is the finest of its three snapshots that does, so a level is never counted twice.
  - A side that returned fewer levels than asked is the whole book.
  - A venue whose book ends before a range is named on that range.
- **Walls:** a bin holding at least twice the lower median of that side's filled bins, and at least 20 % of that side's ±2 % total.
- **Lifetime:**
  - The feeds keep running while the same coin's page is open, so switching tabs keeps collecting.
  - Opening another coin replaces them, and leaving the coin page closes them all.
  - They also close after the page has been hidden for 2 minutes.

## Measured on 2026-12-09 (BTC)
| Book | Reaches |
|---|---|
| OKX `books-full` 5,000 levels | ±1.6 % (about 55 KB gzipped per read) |
| Hyperliquid plain | ±0.05 % |
| Hyperliquid 4 significant figures | ±0.4 % |
| Hyperliquid 3 significant figures | ±4.1 % |

Binance and Bybit refuse the build container (HTTP 451 / 403). They are covered by fixtures, and work from the user's side.

## Tests
- `tests/flow-core.mjs` (offline math):
  - bins and the finest snapshot that reaches a bin;
  - short venues and walls;
  - flow windows and how much of each was seen;
  - the large-trade cut and CVD.
- `tests/flow-ui.mjs` (Chromium, every feed faked):
  - lazy load and subscriptions;
  - merged trades without repeats;
  - windows, book pressure, walls and venues;
  - teardown when the coin changes or the page is left;
  - phone EN.

## v95 additions

### Cost to trade now

For $10k, $100k and $1M, buy and sell, on each venue whose book was read: the average fill of a market order of that size, walking the venue's book from the best price, as a % away from that venue's own mid (half the spread plus the depth it eats).

- Each venue uses its finest snapshot that is deep enough. When only a Hyperliquid grouped snapshot (4 or 3 significant figures) is deep enough, the number is marked ≈, because grouped levels round prices.
- An order larger than the book that was read shows "too thin" (ไม่พอ). Nothing is extrapolated.
- The cheapest exact number in each row is highlighted; ≈ numbers are not ranked.
- Fees are not included, because they depend on the reader's account tier. The books are 10–30 s old (the age is shown), and hidden orders (iceberg, Bybit RPI) are not in them.

### Live liquidations

Forced closes on the same connections as the trades:

| Venue | Feed | Long liquidated when |
| --- | --- | --- |
| Binance USDⓈ-M | `!forceOrder@arr` on `/market`, filtered to the coin | order side `SELL` |
| Bybit linear | `allLiquidation.<SYM>` | `S` is `Buy` (Bybit v5 docs: a long position was liquidated) |
| OKX swap | `liquidation-orders` (all swaps, filtered by `instId`); size in contracts × `ctVal` | `posSide` long, or one-way mode with order side `sell` |

- Hyperliquid has no public liquidation feed, so it is not included.
- Binance pushes at most the latest liquidation per symbol each second, so its total can be lower than the real one.
- The 1, 5 and 15 minute cards count only liquidations after every liquidation feed was open, with "seen X" until the window is full.
- OKX also lists its last 100 liquidations (about an hour on BTC). They appear in the list but not in the windows, because the other venues have no such history.
- The OKX socket opens only after its contract size is known, so no trade or liquidation is ever counted in contracts.

Tests: `tests/flow-core.mjs` (cost, approx, too thin, liquidation windows) and `tests/flow-ui.mjs` (subscriptions, other coins ignored, OKX read-back kept out of the windows, the reading, the cost table).
