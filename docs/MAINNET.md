# XORR v2 on mainnet: what it takes, what it costs, how to check

Written 2026-11-29. SOL = **$70.73** (Jupiter price API); token-account rent 0.00148844 SOL (mainnet
`getMinimumBalanceForRentExemption(165)`). Nothing here was spent or deployed; Nick does both.

## Where things stand

| Piece | State |
|---|---|
| XORR v1 (Stocklana) | **Live on mainnet** since 2026-09-25: `api.xorr.finance` reports `chain: solana-mainnet` (checked today), app at app.xorr.finance |
| XORR v2 (`mono-proto`) | **Not deployed.** Same image, `XORR_CHAIN=solana-mainnet` + `ALLOW_MAINNET=yes` (the network switch; the server refuses mainnet without both) |
| Solana programs owned by XORR | None. Every venue is someone else's program (Phoenix, Jupiter Perps, Jupiter Swap/Prediction, pm-AMM, Triad, Pump). `contracts/` is EVM (Base Sepolia) only |
| Server accounts on mainnet | delegate `ACikuhfP…` (signs only), payer `6usPSsyc…` **0.0722 SOL**, venue vault `CZ1JQUm7…` **0.0936 SOL** (read today) |
| Jupiter integrator fee | **Not set up**: no `XORR_REFERRAL_ACCOUNT`, so the fee is 0% (the adapter never claims a fee without an initialized referral token account) |

## Budget

| # | Item | Amount | USD | Comes back? | Source |
|---:|---|---:|---:|---|---|
| 1 | Payer top-up: fees + rent for users' new token accounts (0.00149 SOL each; 0.5 SOL ≈ 300 accounts) | 0.5 SOL | $35.37 | Rent stays with the user's account | mainnet rent(165) |
| 2 | Jupiter referral account (one-time, created and signed by Nick in Jupiter's referral dashboard) | shown by the dashboard before signing | — | No | [Jupiter fees](https://developers.jup.ag/docs/swap/order-and-execute#fees) |
| 3 | Referral fee token accounts: USDC and wSOL | 2 × 0.00148844 SOL | $0.21 | No | rent(165) |
| 4 | Smoke trades for the submission, from Nick's own app wallet: Phoenix $10 deposit (+ 0.0084 SOL trader account, not refundable), Jupiter Perps $10 at 1.1×, xStock $5, a Jupiter Prediction position $5, a $2 meme | $32 USDC + 0.03 SOL | $34.12 | Capital back on close, minus fees and market moves | venue docs; Phoenix numbers in the xorrpad dry run |
| 5 | Hosting: Railway Hobby + Postgres (+ Apple developer) | ≈ $14–17 / month; ≈ $63–66 once Helius Developer is needed | — | No | docs/INFRA.md:188 |
| 6 | Privy | $0 for 0–499 monthly users; Core $299/month from the 500th | — | — | docs/INFRA.md:148 (privy.io/pricing) |
| 7 | Helius RPC | Nick's existing key (v1 already runs on it) | — | — | — |

**Send:** 0.55 SOL + $32 USDC ≈ **$71** one-time, plus hosting. Not needed for the hackathon:
`XORR_MARKETS_MAINNET_CREATOR` (mainnet pm-AMM market creation stays off; the keeper is devnet-only).

## The commands (Nick)

```sh
# 1. Check readiness with the production env file (values are never printed or stored):
node scripts/mainnet-check.mjs --env server/.env.production
# 2. Deploy v2 (the existing stamped deploy; it waits until /health reports this commit):
node scripts/deploy-executor.mjs executor          # replaces v1 at api.xorr.finance: your call
# 3. Check the deployed server:
node scripts/mainnet-check.mjs --env server/.env.production --api https://api.xorr.finance
```

Decide first whether v2 replaces v1 at `api.xorr.finance` or goes to a new Railway service (add it to
`SERVICES` in `scripts/deploy-executor.mjs`). `mainnet-check.mjs` exits 1 until every required check
passes and writes `docs/proof/mainnet-check.json`.

## Dry run (done, no money): `docs/proof/mainnet-dryrun.json`

`LIVE=1 XORR_CHAIN=solana-mainnet ALLOW_MAINNET=yes npx vitest run --config vitest.v2-live.config.mts`:
real mainnet reads and every venue's unsigned transaction simulated with `sigVerify: false`.

| Result | Count |
|---|---:|
| Tests | 92 |
| Passed | 42 |
| Failed | 2: RugCheck answers HTTP 400 "unable to generate report" for WIF (upstream), and the public devnet RPC rate-limited the pm-AMM history scan (429) |
| Skipped | 48: need `JUPITER_API_KEY`, a funded `XORR_TEST_WALLET`, `PREDICT_REGION_SECRET` or keeper keys, none on this Mac |

Found and fixed during the run: the trade pipeline's pre-sign simulation failed with
`BlockhashNotFound` when a load-balanced RPC node hadn't seen the blockhash another node handed out;
it now re-simulates with the node's own blockhash on that error only.

`node scripts/mainnet-check.mjs --api https://api.xorr.finance` (today, no env file): RPC is mainnet,
payer and venue vault funded, Phoenix / Jupiter Perps / Jupiter token APIs answer, the deployed
server reports `solana-mainnet` (v1, no `/readyz`); NOT READY only because the production env is in
Railway, not on this Mac, and the referral account doesn't exist yet.

## Read-only judge server

With a migrated PostgreSQL database, run the following from `server/`.

```sh
XORR_CHAIN=solana-mainnet ALLOW_MAINNET=yes XORR_ROLE=api XORR_JUDGE_MODE=1 npm start
```

The API boots without Solana keypairs. Public market reads and authenticated private reads use the normal access rules. Health reports `readOnly: true` and a null delegate. Transaction preparation, signing, relay broadcasts, wallet writes and worker ticks return HTTP 503 with `Setup required: XORR_KEY_DELEGATE`. The scheduler stays off. JSON-RPC reads and simulation remain available. Supplying a key while the mode is enabled keeps this restriction in effect.
