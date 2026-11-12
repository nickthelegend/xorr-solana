# XORR v2 verification

Step 1, 2026-11-12, local branch `xorr-v2`. No push or deployment.

| Check | Result |
| --- | --- |
| Root `npm test` | **2,871 passed, 4 skipped**; 285 files passed, 1 skipped. Includes client and server. |
| `cd server && npm test -- --maxWorkers=4` | **1,496 passed, 4 skipped**; 163 files passed, 1 skipped. These are a subset of the root count. |
| New trade-core tests | **25 passed**: fee configuration/acknowledgement, CU/priority budgets, actual local Ed25519 signatures, message integrity and wallet-bound handles. No API mocks. |
| New fee presentation tests | **2 passed**, included in the root count. |
| Mainnet trade live suite | **2 passed, 2 skipped**. Actual RPC reads, unsigned simulation and confirmation of an existing mainnet signature. No sends. |
| Server typecheck | **Passed**. |
| App typecheck | **BLOCKED** by 20 errors in untouched desktop hover callbacks (`src/desktop/`), incompatible with `PressableStateCallbackType`. No errors in changed files. |
| Expo web export | **Passed**, `/tmp/xorr-v2-web`. |
| Expo iOS bundle export | **Passed**, `/tmp/xorr-v2-ios`. |
| Authenticated runtime / simulator trade screens | **BLOCKED**: `Setup required: EXPO_PUBLIC_PRIVY_APP_ID` and a signed-in wallet/session. No secret files opened or setup values invented. No simulator was booted. |

Existing fork-chain tests account for the four skipped default-suite tests. Existing tests and features were retained; their earlier mocks were not removed or expanded. New external verification uses actual mainnet services.

## Live execution-core checks

```sh
cd server
LIVE=1 npx vitest run --config vitest.trade.config.ts src/trade/pipeline.live.test.ts
```

This standalone configuration does not load secret files or wait for an executor server. It uses exported environment variables only. `SOLANA_RPC_URL` optionally selects a mainnet RPC; otherwise it uses the public mainnet endpoint. A genesis-hash check prevents accidentally treating a fork/devnet as mainnet.

The successful checks build a zero-SOL self-transfer using a public, funded Helius tip account as the **unsigned** fee payer, simulate both the maximum-CU candidate and the final budgeted message with `sigVerify:false`, and confirm a real existing signature. No private key is needed. No test calls `sendTrade`, `sendRawTransaction` or any provider's send endpoint.

The two skipped Jupiter V2 cases remain honestly **BLOCKED**:

- Real USDC → NVDAx quote: `Setup required: JUPITER_API_KEY`.
- Real unsigned NVDAx → USDC sale simulation: `Setup required: JUPITER_API_KEY, XORR_TEST_WALLET`. The latter is a **public address only**, with at least 1,000,000 raw NVDAx units and enough SOL for fees/account rent. No wallet key is read. The final transaction must fit the existing legacy signer; a route that does not fit fails visibly.

Set `XORR_REFERRAL_ACCOUNT` and, optionally, `XORR_FEE_BPS` to verify actual collection-account readiness and fee acknowledgement once Jupiter credentials are provided. Missing accounts do not become invented revenue. Sender/Jito broadcasts and actual time-to-landed performance are deliberately untested here: tests must never send transactions.

No new screens were introduced. Existing xStocks tickets and run receipts gained fee/timing text using the existing design tokens. Authenticated 375 px captures remain blocked with runtime verification; no screenshots were fabricated from mock quotes or fills.
