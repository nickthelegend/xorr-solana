# XORR Markets on a local fork

## December 3 product replay

On a fresh Agave 3.1.11 validator, we waited for a finalized slot above 4 before funding the disposable accounts. The keeper created a trade-path market, both buys settled and the venue book returned 18.503828 YES and 4.376637 NO. The product builder completed the LP deposit, full withdrawal and redemption. All three LP orders used the wallet-signed transaction that the Hono trade path prepares.

The market-specific scan found one test trader, two swaps, 12 mUSDC of volume and 0.12 mUSDC in creator fees. The public keeper-template aggregate correctly returned zero verified markets. Resolution and winning claims remain **BLOCKED** on `PYTH_API_KEY`. The ledger includes the local genesis, wallet balances, full signatures and earlier unsuccessful attempts. [December 3 prediction ledger](../proof/predict-solana.json)

## November 29 run

What this proves: XORR's own pm-AMM markets can be traded through the server's
devnet builder, the same code `POST /trade/prepare` runs for
`{ kind: 'predict', venue: 'pmamm', cluster: 'devnet' }`, and the server's own
`sendTrade`. Everything ran on a local `solana-test-validator` that clones the
pm-AMM program `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y` from devnet and the
mUSDC mint `3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ` with a local mint
authority. No devnet or mainnet transaction was sent, no faucet was called, and
no real money was involved. Raw output: [`docs/proof/xorr-markets-fork.json`](../proof/xorr-markets-fork.json).

**Status: partial.** The trade path ran end to end. Oracle market creation,
resolution and the claim are **BLOCKED: Setup required: `PYTH_API_KEY`**. The
keeper sets every XORR template's strike from a signed Pyth price and resolves
from the exact-expiry Hermes update, and every Hermes price endpoint answered
HTTP 401 without a key (checked 2026-11-29). So this run used a keeper market
named `XORR fork trade-path test, no oracle`, which `/predict/ours` correctly
leaves out because it is not a template market. Nothing was resolved by hand.

## Command

```sh
# 1. The fork (xorrpad, read-only): pm-AMM + mUSDC, keys and ledger outside both repos
XORR_LOCALFORK_DIR="/Volumes/Extreme SSD/Projects/xorr-v2-localfork" XORR_FORK_NO_GRANT=1 \
  zsh "/Volumes/Extreme SSD/Projects/xorrpad/tools/localfork/start.sh"
# 2. Paste the `export XORR_LOCALFORK=1 ...` line it prints, then:
cd server && npm run keeper:fork-cycle
# With PYTH_API_KEY exported too, the same script creates a SOL template market, waits for
# expiry, resolves it with keeper resolveOne and claims through pmamm.buildClaim.
```

The keeper only starts in fork mode with a loopback RPC and an explicit
`XORR_LOCALFORK_GENESIS` that matches the RPC and is neither mainnet's nor
devnet's. Its key, creator, funding, state and resolution files live in
`$XORR_LOCALFORK_DIR/xorr-keeper/`. The trader and LP are throwaway keys that
exist only in the script's process.

## Results (fork genesis `HcR7xAgd7QFBBiBbCKfZ9tr3P8YRtDBdJFV2HmEQtRuW`, Agave 3.1.11)

Market `8Znv6JTRt1QXaXKtL7K18o7ks122q93uNMm8eyjxoCJx`, creator (fork keeper)
`89zcYgno24oAec9icTwoZpJWm6jtgWsz9w5Ppy2HeAHb`, 50 mUSDC of keeper liquidity.
Amounts are mUSDC with 6 decimals.

| Step | Path | Signature | Before | After |
|---|---|---|---|---|
| Keeper creates market + deposits 50 | keeper `chain.mjs` | `595dv97S…Fo5ap9RK` | | market live, 50/50 |
| Trader buys YES for 10 | server `pmamm.buildTrade` → `sendTrade` | `2zpBdM21…qRYzqeLJ` | 100.000000 mUSDC, 0 YES | 90.000000 mUSDC, 18.502327 YES (quote 18.502326, fee 0.20, avg 0.5405) |
| Trader buys NO for 2 | server `pmamm.buildTrade` → `sendTrade` | `4jFtRdPX…Gvwj62Xj` | 90.000000 mUSDC, 0 NO | 88.000000 mUSDC, 4.377461 NO (quote 4.377356, fee 0.04) |
| LP deposits 20 | SDK `depositLiquidity` | `3ecUHuve…rUdcehaq` | 50.000000 mUSDC | 30.000000 mUSDC, 4952088796616442989452 shares |
| LP withdraws every share | SDK `withdrawLiquidity` | `3gWd9xCx…E24DQJ3q` | 30.000000 mUSDC | 30.000000 mUSDC + 19.999999 YES + 19.999999 NO, 0 shares left |
| LP redeems the pairs | SDK `redeemPair` | `7ebuqRGM…XVZx7u2T` | 19.999999 YES + NO | 49.999999 mUSDC |
| Builder refuses a mUSDC market the keeper did not create | server `pmamm.buildTrade` | market created `2ipjX2U3…rh3D27sn` | | `Devnet trading is limited to XORR Markets` |
| Wait for expiry, keeper `resolveOne` from Pyth | keeper | | | **BLOCKED: `PYTH_API_KEY`** |
| Trader claims | server `pmamm.buildClaim` → `sendTrade` | | | **BLOCKED: needs resolution** |

Reads on the fork after the trades:

| Read | Result |
|---|---|
| `xorr.xorrMarkets('devnet')` (`/predict/ours`) | creator `89zc…eAHb`, 0 template markets (the trade-path market is not a template, so it is left out) |
| `xorr.stats('devnet')` (`/predict/stats`) | complete, 0 markets, 0 swaps |
| `scanMarketHistory` over this market (the stats parser) | complete, 1 trader wallet, 2 swaps, 12.000000 mUSDC volume, 0.120000 mUSDC creator fees |

Every order the server built for devnet came back with `cluster: 'devnet'`,
`transport: 'rpc'` and no priority fee, and landed in under 500 ms on the fork.
Full signatures, slots, compute limits, quotes and balances are in the JSON.

## Bug found on the way

The first run's NO buy simulated at about 220k CU and then ran out of its 1.2x
compute limit on chain (`exceeded CUs meter`): the pm-AMM swap's numeric solve
costs more once the curve has accrued between simulation and landing. Devnet
orders now get a 2x compute margin (no priority fee on devnet, so it costs
nothing). The mainnet pm-AMM path still uses the default 1.2x. It was left
unchanged on purpose and is the same risk there.

## What's needed to finish

- `PYTH_API_KEY` (Pyth Hermes, for `pyth.dourolabs.app/hermes`). With it, rerun
  the command above: the template market, its resolution evidence and the
  trader's claim get recorded the same way.
- To trade on real devnet in the app, a wallet needs devnet SOL and devnet
  mUSDC, and the hosted server needs `XORR_KEEPER_PUBLIC_KEY` plus a running
  devnet keeper.
