# XORR Markets — step 8, 2026-11-12

Implementation is local on `xorr-v2`. **Operational devnet creation/resolution is
BLOCKED by missing creator setup and `PYTH_API_KEY`. Mainnet creation remains
BLOCKED until Nick funds a creator wallet and explicitly says yes.** No XORR
market, signed Pyth observation, resolution evidence or traction is invented to
cover those missing prerequisites.

The [ported keeper and operator guide](../../server/keeper/README.md) describe
the scheduler, genesis/mint guard, funding checks, restart journals,
pending-signature recovery and exact settlement/evidence rules. The source
`xorrpad` checkout was read only. A port bug in its `bs58` v6 CJS usage was fixed.

| Requirement | Implemented behavior / observed limitation |
| --- | --- |
| Recurring crypto | SOL, BTC, ETH each have UTC hourly and daily templates. |
| Top xStock coverage | Initial universe NVDAx, TSLAx, AAPLx; each has hourly and daily templates. This is a pinned product universe, not a live popularity ranking. Pyth underlying equity/USD references are explicitly labeled `ref`; they are not token prices. |
| Equity sessions | Create only during the Pyth-reported open session; hourly expiry must stay within it. Daily expiry is its last full minute. Unknown/closed/stale sessions wait. |
| Exact Pyth settlement | Integer strikes and confidence comparisons; exact expiry publish second required, signed binary preserved. Missing seconds or touching/straddling confidence bounds remain unresolved; no later-price substitution. |
| Published evidence | Signed update and parsed fields journaled before send; publication requires the matching confirmed creator resolution instruction and current chain winner. Public API revalidates it. Actual publication remains BLOCKED until a real market is funded and resolved. |
| XORR identity | Dedicated public creator plus deterministic XORR v2 template ID/PDA, collateral, exact question and expiry checked on chain. Other pm-AMM markets stay under All pm-AMM. |
| Predict leads with XORR | Default XORR Markets, labeled Devnet preview/Mainnet choice, closed-market access for evidence, chain stats. All pm-AMM and Jupiter category events retained. |
| One-tap hedge | Authenticated current-wallet open-perp selection; a matching mainnet-USDC XORR payout opens YES/NO in the existing shared order sheet with one tap. Fresh quote/simulation and user signature remain required. Devnet never becomes a mainnet economic hedge. Actual matched-market flow remains BLOCKED. |
| Chain traction | `/predict/stats?cluster=…` paginates/deduplicates market history, ignores failed transactions, counts swap signers and gross USDC legs, and sums actual creator-fee transfers within each swap. Incomplete history produces null totals and labeled partial observations. No database/journal/API totals participate. |
| Public verification | `/predict/ours`, `/predict/stats`, `/predict/resolutions` and `/predict/resolutions/<PDA>` are public read-only routes. Wallets, hedge selection, venue data/builders and sends retain authentication; Jupiter region/eligibility requirements are unchanged. |

The keeper is a creator-operated oracle service. It trusts parsed HTTPS responses
and preserves signed update bytes for independent checking; it does not
cryptographically verify those bytes itself or add an on-chain Pyth verifier to
pm-AMM. Evidence is served from the HTTP process's mounted public resolution
directory; signing files must never be mounted there. The devnet daemon has no
mainnet activation switch. A mainnet creator address configures reads only.

## This run's evidence

| Check | Actual result |
| --- | --- |
| Root `npm test`, env-file loading disabled | **2,940 passed, 4 skipped, 0 failed**, 298 selected files. Includes **13 new boundary/settlement/hedge/preview cases**, no new external API mocks. |
| Original step 3 prediction live checks | **5 passed, 9 BLOCKED**. Real Jupiter events/prices/positions and pm-AMM mainnet reads pass. Ten mainnet USDC pm-AMM markets observed, none currently tradable. |
| New keeper live checks | **4 passed, 4 BLOCKED**. Actual devnet genesis/executable program/collateral, all six Pyth feed identities, actual transaction history parser, and mainnet activation boundary pass. Signed Pyth prices, XORR-specific chain reads, unsigned creation simulation and unsigned resolution simulation are BLOCKED by setup. |
| Combined unit + selected prediction live | **2,949 passed, 17 skipped/BLOCKED, 0 failed**; 2,966 checks across disjoint selections. |
| App and server typechecks; changed client lint | **Passed**. |
| Impeccable detector on changed UI surfaces | **No findings**; source analysis, not runtime accessibility verification. |
| Solana-mainnet Expo web/iOS exports | **Passed**, `/tmp/xorr-v2-step8-web` and `/tmp/xorr-v2-step8-ios`. Bundle export is not iOS simulator execution. |
| Real web at 375 × 812 | **8 targets BLOCKED before app mount** by `Setup required: EXPO_PUBLIC_PRIVY_APP_ID`. One actual setup-error screenshot, zero app-screen captures. |
| iOS simulator, funded review and hedge execution | **BLOCKED** by runtime identity/session/funding and a matching mainnet market. No simulator boot or signing success claimed. |

Portable [test results](./step8-test-results.json), [read-only readiness](./step8-readiness.json),
[375 px capture manifest](./screens/step8-captures.json) and
[actual setup screenshot](./screens/step8-setup-required-375.png) record the limits.
The scanner's live sample was another creator's actual devnet market: five
successful signatures and complete history. It verifies the scanner, **not XORR
traction**. No creator address, market, oracle price, fill or proof was fabricated.

Jupiter live blockers were an unfunded owner, provider-disabled Kalshi buys,
untradable sampled Forecast markets, and missing owned/claimable positions.
pm-AMM quote/buy/sell were blocked by the absence of a live liquid market;
claims need a real winning owner. These remain step 3 operational blockers.
No live venue transaction simulation succeeded in this run.

## Reproduce without opening secret files

```sh
XORR_TEST_NO_ENV_FILE=1 DOTENV_CONFIG_PATH=/dev/null npm test -- --maxWorkers=4
LIVE=1 XORR_TEST_NO_ENV_FILE=1 DOTENV_CONFIG_PATH=/dev/null npx vitest run --config vitest.v2-live.config.mts server/src/venues/predict/predict.live.test.ts server/src/venues/predict/xorr.live.test.ts
DOTENV_CONFIG_PATH=/dev/null npm run keeper:check --prefix server
EXPO_NO_DOTENV=1 npm run typecheck
DOTENV_CONFIG_PATH=/dev/null npm run typecheck --prefix server
EXPO_NO_DOTENV=1 EXPO_PUBLIC_XORR_CHAIN=solana-mainnet npx expo export --platform web --output-dir /tmp/xorr-v2-step8-web
EXPO_NO_DOTENV=1 EXPO_PUBLIC_XORR_CHAIN=solana-mainnet npx expo export --platform ios --output-dir /tmp/xorr-v2-step8-ios
EXPO_NO_DOTENV=1 EXPO_PUBLIC_XORR_CHAIN=solana-mainnet CI=1 npx expo start --web --localhost --port 8730
# In a second terminal, then stop the Expo listener by its PID:
node scripts/capture-v2-predict.mjs http://localhost:8730
```

Tests use public creator addresses only and never import the keeper signer/funder,
request faucets, create markets, sign or send. Conditional creation/resolution
checks build unsigned bytes and simulate with `sigVerify:false`. Runtime capture
uses a fresh browser, never intercepts APIs or invents a session, and never
reviews/signs orders. All task-started processes exited or were stopped by PID;
the browser closed in `finally`. No secrets or `.env` files were opened or printed,
no keys were generated, and nothing was pushed or deployed.
