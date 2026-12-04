# DeFi map (v87, with v88's "Yours" and "Build your own")

What MON, dollars, ETH and BTC can actually do on Monad, in one place:
- a map of how the apps connect;
- paths you can compare and simulate;
- what a pasted wallet could do with its idle coins;
- a guided builder.

No community features or leaderboard: this site has few users.

- **Data:** `data/defimap.json`, built by `scripts/build_defimap.mjs`. The Action `defimap.yml` runs every 6 hours, and the heartbeat dispatches it too.
- **Maths:** `scripts/defimap-lib.mjs`.
- **Sources** (keyless): DefiLlama yields (pools, lendBorrow, per-pool history) and protocols (category, link, logo, audits, listing date).

## Model

**Actions.** Every pool of at least $250k (outliers removed) becomes an action:

| Pool type | Becomes |
|---|---|
| Lending | supply, or a collateral market (lent asset from `mintedCoin` or the Curvance pair, LTV, borrow rate) |
| Morpho vault | USDC in, a share out |
| Liquid staking | MON in, LST out |
| Pendle "For buying PT-X" | fixed rate; maturity read from the name |
| Pendle LP, DEX LP | liquidity |
| Vaults / allocators / yield | vault |
| RWA | real-world assets |
| Uncollateralised lending | credit |

Every action splits its rate into base and incentives. When DefiLlama gives no split, the remainder counts as base.

**Tokens.** Each token has a family: MON, USD, ETH or BTC. Tokens made by an action get that action's rate. Known Monad LSTs and yield-bearing dollars are listed by name, so their family is known even without a pool that makes them.

**Paths.** A path is at most two steps, plus a swap into the needed token:
- **One deposit.**
- **Make a token, then use it.** The rates add up. A Pendle second step instead *replaces* the token's own yield, because a PT's fixed rate already includes it.
- **A loop:**
  - It deposits a token that earns on its own as collateral, and borrows its own family's base token.
  - It borrows at **half** the allowed LTV: lev = 1 / (1 − LTV/2).
  - Rate = r + (r − borrow) × (lev − 1).
  - It is shown only when it beats holding the token. The break-even borrow rate is r.

A PT maturing within 21 days is left out.

**Risk.** Each step has a base level:

| Level | Steps |
|---|---|
| 1 | lend, collateral |
| 2 | stake, vault, fixed, LP, RWA |
| 3 | credit, loop |

Adjustments:
- +1 for an LP with impermanent loss.
- +1 for a pool under $1M.
- +0.5 for an app under $5M on Monad.
- +0.5 for an app listed under 180 days.
- +1 for no audit link.
- +0.5 for a rate over 15%.

The path's level is the highest step plus 0.5 per extra step (each step is one more contract that can fail):
- low ≤ 1.75;
- mid ≤ 2.75;
- high above that.

The page lists the reasons in plain language.

**Simulate.** Each step at its pool's own daily rate (DefiLlama history, 180 days kept), compounded daily, in the start token's units: the token's own price is left out.
- A step swapped into the next one earns nothing.
- A loop uses today's borrow rate, because DefiLlama's borrow history is paid.
- Fees and gas are not included.

## "Yours" (v88)

**Reading the wallet**
- **Balances:** the pasted address is read from Monad's public RPC (`rpc3.monad.xyz`), with `balanceOf` for every map token that has a contract address, in batches of at most 10 calls (the RPC refuses larger ones).
- **Prices and decimals:** from `coins.llama.fi`.
- **Privacy:** the address is kept only in this browser.
- **Limit:** money already deposited inside apps is not seen.

**Matching.** An idle token (MON, dollars, ETH, BTC) gets up to three paths that fit three answers:
- **Risk:** at or below the chosen level.
- **When you may need the money back:**
  - "any time" drops staking, PTs, credit and loops;
  - "within a month" drops PTs maturing later.
- **MON / ETH / BTC:** earn in the same coin, or sell for dollars first.

Each suggestion shows what it would pay over a year at today's rate. Tokens that already earn (an LST, a yield-bearing dollar) are labelled as such.

**Token addresses** come from single-token pools whose symbol is that token. A pool whose underlying is a known token under another name is a vault taking that token, so its address is not used.

## Build your own (v88)

1. Pick a first step from the real first steps for the family.
2. Then "stop here" or a second step that the data shows connects.

The result is always one of the generated paths. Saved paths are kept on this device as their step ids. If a saved path's pool closes, the page says so.
