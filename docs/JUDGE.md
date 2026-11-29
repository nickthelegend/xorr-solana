# XORR self-judgement (2026-11-29, mainnet-readiness round)

Judged by the xorrpad session on evidence it ran today. **The UI was not re-judged this round** (no
phone or web stack was started; RAM is shared with other chain sessions). The last UI scores are Nick's
own (Nov 20 v10 round: 6/10, then rounds v10–v11 to f6572ff), so the UX number below is carried, not new.

## Evidence run today

| Check | Result |
|---|---|
| Mainnet live suite (`vitest.v2-live.config.mts`, LIVE=1, solana-mainnet) | 92 tests: 42 passed, 2 failed (RugCheck HTTP 400 upstream; devnet RPC 429), 48 skipped for missing keys |
| Bug found + fixed | Pre-sign simulation broke on `BlockhashNotFound` from a load-balanced RPC; now retried with the node's blockhash on that error only |
| Jupiter Perps co-signed transactions | Already routed through `/trade/cosigned/send` → Jupiter's execute relay (xorrpad had this bug; XORR didn't) |
| `scripts/mainnet-check.mjs` vs production | RPC mainnet, payer 0.0722 SOL, vault 0.0936 SOL, venue APIs up, api.xorr.finance on solana-mainnet (v1); env + referral missing on this Mac |

## Scorecard (honest)

| Area | Score | Why |
|---|---:|---|
| Perps | 6.5 | Phoenix + Jupiter Perps builders simulate on mainnet (perps live files: 29 passed, 0 failed, 18 skipped for missing keys); no v2 fill yet |
| Prediction markets | 7.5 | Jupiter Prediction (real Polymarket/Kalshi books), pm-AMM XORR Markets, Triad; pm-AMM markets are devnet only |
| Mainnet readiness | 7 | v1 already on mainnet; v2 needs one deploy + env + referral (Nick) |
| UX (carried) | 6–7 | Nick's last score; not re-checked today |
| **Main track** | **7** | A deployed v2 with real perps/prediction fills and the film moves it to 8+ |
| **pm-AMM bounty** | **5** | Traction (its biggest weight) is zero on XORR Markets |

## Gaps to 9

v2 deployed on mainnet with real fills in MAINNET-LOG; pm-AMM devnet traction from real users;
public repo; films; a UI re-judge at 375 and 1440 on the deployed build; the uncommitted Nov 22 work resolved.
