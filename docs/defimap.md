# DeFi map (v87 Monad; v88 four chains and "Yours"; v90 Suggested | Build your own; v91 accuracy)

What dollars, MON, ETH, BTC, HYPE and SOL can actually do on **Monad, Ethereum, Hyperliquid (HyperEVM) and Solana**, every chain ranked together after the cost of moving in and out, in one place:
- **Suggested:** paths you can compare and simulate, each with what its last coin can go on to;
- what a pasted wallet could do with its idle coins;
- **Build your own (v90):** Lego-like blocks, from a coin to the apps that take it.

The big map of how the apps connect (v87–v89) is gone: a card shows its own steps, and "Open as blocks" draws them.

No community features or leaderboard: this site has few users.

- **Data:** `data/defimap.json` and, since v91, the rate histories in `data/defimap-hist.json`, both built by `scripts/build_defimap.mjs`. The Action `defimap.yml` runs every 6 hours, and the heartbeat dispatches it too.
- **Maths:** `scripts/defimap-lib.mjs`.
- **Sources** (keyless): DefiLlama yields (pools, lendBorrow, per-pool history), protocols and parent protocols (category, link, logo, audits, listing date) and coin prices; each EVM chain's public RPC for its gas price.

## Chains (v88)

| Chain | Pools from | A holder starts with |
|---|---|---|
| Monad | $250k | USDC, MON, WETH, cbBTC |
| Ethereum | $5M (there are thousands of pools) | USDC, ETH, WBTC |
| Hyperliquid (HyperEVM) | $250k | USDC, HYPE, UETH, UBTC |
| Solana | $1M | USDC, SOL, cbBTC |

A pool with a tokenised stock or gold in it counts from $500k on every chain, because there are few of them.

Each chain has its well-known token addresses (native ETH / HYPE as the zero address, WETH, USDC, Solana's mints). The rest come from single-token lending pools, where the most common symbol for an address wins. Solana addresses keep their case; EVM addresses are lower-cased.

**Moving in and out** (`cost` in the library, repeated on the page). The page asks where your coins are, how much, and for how many days (default $1,000 for 90 days). Each way, in and then out again:
- one transaction per step on the path's chain (a loop takes 3 more);
- each swap's fee: dollar to dollar 0.01%, otherwise 0.05%, and a half swap into a stock or gold token 0.3% on that half;
- a pool of two coins (v90): half is swapped into the other coin (0.01% if both are dollars, else 0.05%) in one more transaction;
- a path on another chain:
  - dollars use Circle's own bridge (CCTP): burn on one chain, mint on the other, with no fee on a standard transfer, plus one transaction on each side. All four chains support it; a transfer from Ethereum takes about 15 to 19 minutes;
  - other coins are costed by the plain route that always exists: swap to USDC, Circle's bridge, swap back. That adds 2 swaps and 2 transactions each way; a dedicated bridge can be cheaper;
  - the path's risk score goes up 0.5 and it gets a reason.

A transaction's cost is the chain's gas price at the update × 200,000 gas × the coin's price, or 0.00005 SOL on Solana. The rate shown = the pool rate − (cost ÷ amount × 365 ÷ days). Paths are ranked by that.

**One-day bursts.** A pool whose rate today is more than twice its 30-day average plus 2 points (fees from one big price move) uses the 30-day average, and says so with today's rate.

**Stocks, gold and real-world assets** (for a dollar holder):
- **Treasury / RWA tokens** (USDY, BUIDL, USTB, OUSG, Midas, Spiko and others) are bought with USDC. The card shows "Buy X at app".
- **KYC tags:**
  - `kyc`: verified investors only; the issuer must approve the wallet before it can buy or hold. Applies to BUIDL, USTB, OUSG, USYC, Securitize and Centrifuge funds, Spiko and others. BUIDL's $5M minimum for professional investors is stated.
  - `dex`: KYC only to buy from the issuer; the token can also be bought on an exchange (USDY, Midas).
  - A filter hides `kyc` paths.
  - A fund gets no "no audit" penalty: its risk is the issuer and its legal set-up. The reason is still shown.
- **Half dollars, half a stock or gold token in one pool** (xStocks like NVDAx or TSLAx on Raydium; XAUT or PAXG with USDC or USDT on Ethereum). Swap half, provide both. At least high risk: half the money moves with that price, and the pool sells the winner as it rises.
- **Lending dollars in a market that takes tokenised stocks as collateral** (Kamino's xStocks markets): +0.5 risk, because stock markets close and gap.
- Monad lists many tokenised stocks, but no DeFi pool uses them yet. When one appears it is picked up the same way.

**Parents and unknown apps.** Some pools are listed under a parent app (Lido, Vesper, Project 0). That app takes its name, link and logo from DefiLlama's parent list and its category from its biggest child. An app holds at least what its own pools on a chain hold. An app found only in the yields list counts as having no audit.

## Model

**Actions.** Every pool above the chain's size bar (outliers removed) becomes an action:

| Pool type | Becomes |
|---|---|
| Lending | supply, or a collateral market (lent asset from `mintedCoin` or the Curvance pair, LTV, borrow rate) |
| Morpho vault | USDC in, a share out |
| Liquid staking | MON in, LST out |
| Pendle "For buying PT-X" | fixed rate; maturity read from the name |
| Pendle LP, DEX LP | liquidity |
| Vaults / allocators / yield | vault |
| RWA | real-world assets (bought with dollars when the token itself is the yield) |
| Uncollateralised lending | credit |

Every action splits its rate into base and incentives. When DefiLlama gives no split, the remainder counts as base.

**Tokens.** Each token has a family: USD, MON, ETH, BTC, HYPE or SOL (per chain). Tokens made by an action get that action's rate. Known Monad LSTs and yield-bearing dollars are listed by name, so their family is known even without a pool that makes them.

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
- +0.5 for an app under $5M on that chain.
- +0.5 for an app listed under 180 days.
- +1 for no audit link.
- +0.5 for a rate over 15%.

The path's level is the highest step plus 0.5 per extra step (each step is one more contract that can fail):
- low ≤ 1.75;
- mid ≤ 2.75;
- high above that.

The page lists the reasons in plain language.

**Simulate.** Each step at its pool's own daily rate (DefiLlama history, 180 days kept), compounded daily, in the start token's units: the token's own price is left out.

**Histories (v89).** DefiLlama's per-pool chart returns a pool's whole life and takes seconds each, so fetching all ~480 took about 20 minutes of a 30-minute run. Now:
- a history in the last file that already has yesterday's point is kept, trimmed to 180 days;
- the rest are fetched within an 8-minute budget: pools with no history first, then the oldest;
- a pool not reached in time, or whose fetch fails, keeps its last history (the next run picks it up); one with none is left out and the simulator says so.

With four runs a day every history stays within about a day. A typical run now takes seconds; the file's `histInfo` says how many were fetched, kept and missing.
- A step swapped into the next one earns nothing.
- A loop uses today's borrow rate, because DefiLlama's borrow history is paid.
- Fees and gas are not included; the note under it gives the cost of moving in and out.

## "Yours" (v88)

**Reading the wallet**
- **EVM (one 0x address):** read on Monad (`rpc3.monad.xyz`), Ethereum (`ethereum-rpc.publicnode.com`) and HyperEVM (`rpc.hyperliquid.xyz/evm`), with `balanceOf` for every map token that has a contract address on that chain, in batches of at most 10 calls (public RPCs refuse larger ones). Decimals come from DefiLlama, or else from the token's own `decimals()`.
- **Solana (optional second address):** public RPCs do not serve "every token account of a wallet". Instead the page derives each map token's associated token account (wallet + token program, both the classic one and Token-2022, + mint; a SHA-256 program address that must be off the ed25519 curve) and reads them all in one `getMultipleAccounts` call, plus `getBalance` for SOL. The derivation was checked against a real wallet on mainnet.
- **A chain that does not answer** is named; the others still show.
- **Prices:** from `coins.llama.fi`.
- **Privacy:** the address is kept only in this browser.
- **Limit:** money already deposited inside apps is not seen.

**Matching.** An idle token (dollars, MON, ETH, BTC, HYPE, SOL) gets up to three paths that fit three answers. The paths can be on any chain, ranked after the cost of moving from the chain the token is on, for its dollar value and the page's days:
- **Risk:** at or below the chosen level.
- **When you may need the money back:**
  - "any time" drops staking, PTs, credit and loops;
  - "within a month" drops PTs maturing later.
- **MON / ETH / BTC:** earn in the same coin, or sell for dollars first.

Each suggestion shows what it would pay over a year after costs. Opening one sets "where your coins are" to that holding's chain. Tokens that already earn (an LST, a yield-bearing dollar) are labelled as such.

**Token addresses:** see Chains above.

## Suggested | Build your own (v90)

The page has two tabs; the last one used is remembered.

**Suggested.** The filters, then the cards (no map). Each card has:
- **Open as blocks:** draws the path in the builder;
- **can go on:** when the path ends with a coin (a vault share, a staked token), up to three apps on the same chain that take that coin alone, best rate first. Each opens the path as blocks with that app added. Only a few paths have one: most receipts are taken nowhere else.

**Build your own.** No wallet needed.
1. **Start** from a list of well-known assets: dollars, coins, earning tokens, real-world assets, gold and the 8 tokenised stocks most used. Each is placed on the chain with the most apps for it; the block lets you change the chain and the amount (in units, priced by DefiLlama).
2. **Add a block** after any block. The picker shows:
   - every app on that chain that takes the coin flowing in, highest rate first, with ★ on the best one that is not higher risk;
   - borrow against it (lending markets that take it as collateral), and a loop when it earns on its own;
   - swap to another coin on that chain;
   - move chain, for USDC only (Circle's bridge);
   - greyed, with why: apps on that chain that do not take it, the same coin's apps on other chains, moving chain for other coins.
3. Each block takes all of what flows in, or a part (25 / 50 / 100% or a dollar amount); the rest stays where it is. A second block from the same parent gets what is left.
4. **Fill** adds the best next block up to three times; **undo**, **clear**, **save** (on this device), **copy link** (`#/defimap?lego=…`, the plan packed into the link).

The numbers, per block and for the plan, for 30 / 90 / 180 / 365 days:
- a deposit earns its rate on its amount; a pair pool also pays the half swap and one more transaction;
- a swap gives amount × (1 − fee) at DefiLlama prices; it costs its fee and gas, in and out;
- moving chain costs gas on both chains, in and out;
- borrowing gives the debt coin at the market's safe LTV (half the allowed) and costs its borrow rate;
- a loop earns (rate − borrow) × (leverage − 1);
- only the part not swapped or moved on earns at a block;
- **net** = what it earns a year − (gas, fees) spread over the days; **simulated** uses each pool's daily history over those days;
- risk: the riskiest block plus 0.5 per extra app.

A suggested path opened as blocks earns the path's rate and costs what the library says. When a path goes from USDC straight into a pool of other dollar coins, the builder puts the swap in front, so it costs a little more.

**Computer (≥ 900 px):** a canvas. Drag a block by its header, pan the background, zoom with the wheel or the buttons, fit. Drag a block's right dot onto another block to join two flows of the same coin; a different coin, a loop or a join that already exists is refused.

**Phone:** blocks stacked in order. A block that follows an earlier one (a second branch) says "after block N". No sideways scroll.

**Data (v90).** `data/defimap.json` now carries:
- every action (≈1,000), not only those on paths, each with `rk` = [risk score, reasons];
- every token an action takes or gives, with its family, kind and DefiLlama price `px` (confidence ≥ 0.8);
- histories for every action (path steps first).

The workflow's check needs at least 300 actions, an `rk` on each, and a USDC price on each chain.

## Accuracy (v91)

**Coin prices.** Most coins are only seen in a pool's name ("AUSD-USDM"), so v90 had no contract for them, and so no price: 532 of 689 tokens. The builder could not swap into stETH, PAXG, USDM, FRXUSD or DOLA, so the apps that take them could not be reached. Now each coin is matched by symbol to the contracts its apps' own pools list (DefiLlama's `underlyingTokens`):
- DefiLlama's coin API gives each contract's symbol and price (confidence ≥ 0.8);
- the contract most of those pools list wins;
- the coin gets that address too, so a pasted wallet can read it.

Vault shares are still unpriced: no pool lists them, and the builder carries their value in dollars from the block before.

**A pool that does not take the start coin.** A dollar path from USDC into an AUSD/USDM pool now starts with the swap into one of its coins (a dollar one first). Its card costs that swap.

**Rate histories in their own file.** They were ~70% of the file. The list now opens with `data/defimap.json` alone (about 0.5 MB, 120 KB compressed, instead of 1.2 MB and 300 KB), and `data/defimap-hist.json` loads only for Simulate, Compare (2 or more) or Build your own; until then those show "Loading past rates…". If the file fails, the simulator says it has no history. Both files come from the same run (`updated` matches; the workflow checks it).

**Liquidation, in borrow and loop blocks.** Debt ÷ collateral = the share used. Liquidation is taken at the market's max LTV: DefiLlama gives no liquidation line, and the real one is a little further, so this is on the safe side.
- **Coins of the same family** (wstETH and ETH, sUSDe and USDC): "liquidated if wstETH falls X% against ETH", where X = 1 − used ÷ max.
- **Dollar debt:** "liquidated if ETH falls X% (to about $P) with USDC steady".
- **Dollar collateral, coin debt:** "liquidated if ETH rises Y% against USDC", where Y = max ÷ used − 1.

At the builder's default (half the max LTV), X is 50%. Under 25% the line turns red.

**Large swaps.** A swap block compares its amount with the biggest pool on that chain that holds both coins (else the biggest pool with the coin bought). The price impact on a plain pool of that size is about 2 × amount ÷ pool. The block warns over 0.5%, and in red over 2%. Concentrated pools and aggregators usually do better, so this is an upper bound. When no pool for the coin is in the data, the block says to check the quote.

**Block header.** The app's name shows in full on its own line, with the kind and risk below it.

## Build your own (v88, replaced in v90)

1. Pick a first step from the real first steps for the family.
2. Then "stop here" or a second step that the data shows connects.

The result is always one of the generated paths. Saved paths are kept on this device as their step ids. If a saved path's pool closes, the page says so.
