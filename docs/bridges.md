# On-chain › Bridges (v102)

Who controls each token that is bridged into Monad, read directly from Monad's chain every 3 hours. Facts, not a safety rating.

## What is read

`scripts/build_bridges.mjs` → `data/bridges.json` (workflow `bridges.yml`, every 3 h at :41; the heartbeat re-runs it if no run started in 400 min).

- **Token list:** every token in [monad-crypto/token-list](https://github.com/monad-crypto/token-list) (MIT) whose entry names a bridge (`extensions.bridgeInfo`): LayerZero OFT, Chainlink CCIP, Wormhole NTT, M0 Portal, Hyperlane, Circle CCTP, Wormhole.
- **Token contract:** total supply; proxy implementation and admin (EIP-1967 and older zeppelinos slots, beacon); `owner()`; `paused()`.
- **Controllers:** each admin or owner address is classified as a single wallet (no code, or an EIP-7702 delegation), a Safe (`getThreshold`, `getOwners`), a timelock (`getMinDelay`) or another contract.
- **LayerZero OFT:** the endpoint, then for 24 source chains `peers(eid)` and the receive library's ULN config: required and optional verifiers (DVNs), threshold, block confirmations. Verifier names come from LayerZero's public metadata. The page shows the weakest route.
- **Chainlink CCIP:** the token pool via the Router and OnRamp, its owner, and the inbound rate limiter on every supported chain.
- **Wormhole NTT:** manager version, owner, pauser, `isPaused`, rate-limit window.
- **Value:** CoinGecko prices, for sorting and totals only.

All calls go to Monad's public RPC (`rpc.monad.xyz`, batches of 20; `rpc3.monad.xyz`, batches of 8). Batches go out 120 ms apart, because GitHub's runners share IPs and get rate-limited. A reverted call is an answer (the function does not exist). Other errors are retried for up to 8 rounds, alternating endpoints. If fewer than 80% of the last run's tokens come back, or more than 200 calls fail, the previous file is kept.

**Unanswered calls (v103).** The first run on GitHub (Dec 17) had 132 unanswered calls, and three tokens lost LayerZero routes. So now:
- An address whose code could not be read is "not read this run". It is never called a single wallet.
- A token with any unanswered call keeps its last complete record, marked `carried` with that run's time. Without a complete record, it is marked `miss` (the number of calls that went unanswered), and the page says some facts may be missing.
- Carried or incomplete records never produce a change or a bell alert.

## Flags (facts only)

| Flag | Meaning |
|---|---|
| Single wallet | A plain wallet address controls the token, its upgrades, or its bridge (for CCIP: the token pool's owner, not Chainlink's shared Router). It may still be held by custody or MPC off-chain. |
| No upgrade delay | The token is a proxy and its upgrader is a single wallet or a Safe, with no timelock. An unidentified contract is not flagged, since it may add a delay. |
| 1 verifier | A LayerZero route accepts a message with one verifier. |
| Paused | The token or bridge reports paused. |
| No rate limit | No CCIP route has an inbound rate limit. |

## Changes and the bell

Each run is compared with the previous file. Changes to the implementation, upgrader, owner, bridge owner, pause state, required verifiers, verifier set, confirmations, CCIP rate limits, and supply moves over 25% (on tokens worth over $100k) are kept for 90 days (max 400). The bell's "Monad bridge changes" section lists those from the last 48 hours and appears only when there is one.

## Bridgescan

[Bridgescan](https://www.bridgescan.io) (Monad Foundation) publishes deeper per-route reports. Its terms (Monad's Terms of Service) don't allow copying or redistributing its content, so this page reads the same public chain facts itself and links to Bridgescan for full reports.

## Tests

`tests/bridges-core.mjs` (offline): ULN decoding from a real USDT0 config, rejection of truncated or inconsistent data, each flag, the CCIP pool-owner rule, and change detection.
