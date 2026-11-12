# Why XORR Markets uses the pm-AMM

XORR Markets turns a price view into a bounded, expiring YES/NO position: “SOL above $X at 17:00 UTC?” Hourly and daily SOL/BTC/ETH markets, plus NVDAx/TSLAx/AAPLx underlying-equity reference markets, are the implemented templates. This is our engineering rationale, not a measured claim that one mechanism always wins. Mainnet creation is blocked; no performance or traction result is inferred from this design.

## The fit: finite time, binary payoffs

Moallemi and Robinson’s [Paradigm paper, *pm-AMM: A Uniform AMM for Prediction Markets* (November 5, 2024)](https://www.paradigm.xyz/writing/pm-amm) models outcomes as a score crossing a threshold at expiry. Static pm-AMM makes expected loss-versus-rebalancing (LVR) uniform as a fraction of pool value across prices under Gaussian score dynamics. Dynamic pm-AMM also reduces liquidity as expiry approaches. This allocates arbitrage exposure; it does not eliminate it. [Paper, model and dynamic invariant](https://www.paradigm.xyz/writing/pm-amm).

Our inference: recurring price-threshold questions are a plausible application of that model. Jumps, equity-session gaps, stale feeds and sudden news violate its smooth-information assumptions. A protocol quote is not a calibrated forecast or proof of LP profitability.

## Alternatives, evaluated for XORR’s recurring markets

| Mechanism | What we would gain | Why we chose pm-AMM for this product; tradeoff retained |
| --- | --- | --- |
| Order book | Maker control, limit orders and potentially better execution in a deep market. | Every new asset × threshold × expiry needs two-sided quoting. We prefer seedable liquidity when rolling many small markets rather than depending on makers refreshing each book. A funded pool still needs arbitrage, traders and price discovery; pm-AMM does not manufacture demand. A deep book may beat it on spread and size. |
| LMSR | A useful sponsor-budget model, with binary worst-case subsidy bounded by `b ln 2` for fixed `b` and the usual zero-inventory start. | That budget guarantee is different from managing an LP’s changing expiry exposure. Our preference is time-aware liquidity for a fixed deadline, while accepting thinner execution near expiry. An LMSR sponsor seeking a fixed information-purchase budget may prefer LMSR. [Hanson’s original scoring-rule paper](https://mason.gmu.edu/~rhanson/mktscore.pdf). |
| Constant-product AMM | Familiar tooling and simple reserve-product accounting. | `x*y=k` has no native clock or binary-settlement model. We would need an additional withdrawal/rebalancing policy across repeated expiries. pm-AMM encodes time-dependent liquidity in the venue we integrate. We still pay fees and slippage, and need independent settlement evidence. |
| Parimutuel | Pool-funded payouts and an understandable event-betting model. | A basic parimutuel ticket’s eventual payout depends on the final pool composition. XORR wants a secondary-market position with an executable entry/exit quote and fixed winning-token redemption. Adding a separate secondary market could address that, but introduces another liquidity mechanism. pm-AMM gives this product that mechanism directly. |

These are product choices, not impossibility claims: books can use automated makers, LMSR can be extended, CPMMs can be actively managed and parimutuel tickets can trade. We chose an existing Solana outcome-token engine rather than implement those extensions.

## What PREDICT supplies, and what XORR builds

[PREDICT’s deployed specification](https://predict-pm-amm.dev) lists program `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`, mainnet USDC collateral, a 2% USDC-leg swap fee split equally between protocol and creator, free YES↔NO conversion, and 1 USDC winning-token redemption. It also discloses centralized resolution, single-key upgrades and no third-party audit. These are venue properties, not XORR inventions. [Deployment and limitations](https://predict-pm-amm.dev).

XORR’s integration adds recurring scheduling, deterministic market identity, current-time reserve accrual before quoting, wallet-reviewed trading/claim paths, matched perp-side payout proposals, creator-operated Pyth settlement evidence, and public chain-history reporting. Source: [keeper](../../server/keeper/README.md), [quote implementation](../../server/src/venues/predict/pmamm-math.ts), [market adapter](../../server/src/venues/predict/xorr.ts).

Depth matters here: removing pm-AMM would remove the underlying XORR market positions and liquidity, not merely a marketing badge. The shared order sheet and xorrpad desk mode serve those same positions; Jupiter Prediction remains a separate route for sports, politics and culture.

## What this does not solve

- A threshold payout at expiry is not a guarantee against interim perp liquidation, basis differences or the full loss amount. Premium, fees and market impact matter.
- Liquidity decays with time: a stale quote can overpromise output. XORR accrues reserves before quoting and still requires unsigned simulation and wallet review.
- The creator submits the outcome. Pyth observations and matching resolution transactions make its decisions inspectable; the pm-AMM program does not verify Pyth itself. Signed bytes are retained, not independently signature-verified by XORR’s current evidence reader. Missing exact-time observations or overlapping confidence intervals leave a market unresolved.
- Stock-reference questions use the underlying Pyth equity feed, not the xStock token’s secondary-market price; session guards limit scheduling.
- Mainnet activation requires Nick’s explicit approval and a funded creator wallet. Current devnet operation also needs creator setup and oracle access. A successful public read or a non-XORR protocol test is not evidence of XORR user adoption.

## How to judge the decision

Use `/stats` (alias `/predict/stats`) with the cluster visible. Compare unique signer wallets, swaps, gross collateral volume and actual creator-fee transfers across the verified market scope; inspect timestamps and Explorer links. Mainnet and valueless devnet activity remain separate. Missing setup/history is unavailable, never inferred zero. Then measure repeat participation, funded liquidity, size-dependent slippage and settlement reliability before expanding market cadence. Fees can support recurring market operation only if real activity exceeds liquidity and operational costs; no revenue forecast is claimed.
