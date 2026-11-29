# For Nick: XORR's mainnet + submission steps, in order

Updated 2026-11-29. Budget and sources: [MAINNET.md](MAINNET.md). Score: [JUDGE.md](JUDGE.md).
Deadline: **2026-12-08 21:00 UTC** (not Dec 5).

1. **Pick the entry**: recommended one entry, XORR, with xorrpad as its hardware
   ([HACKATHON_SUBMISSION_FORM.md](../HACKATHON_SUBMISSION_FORM.md) has the page facts).
2. **Uncommitted work on `mono-proto`**: strategy-market and predict-compliance edits from Nov 22 are
   sitting uncommitted (app/market, server/src/routes/predict.ts, src/strategyMarket/*, web strategy
   pages). Finish or drop them before deploying; this session didn't touch them.
3. **Fund the payer** `6usPSsycKfrcmEc8zxmRmjVvUCGu2Ygf89RHk7peauhc` with 0.5 SOL (it has 0.0722).
4. **Create the Jupiter referral account** in Jupiter's referral dashboard with your wallet, plus its
   USDC and wSOL fee token accounts; put the referral account's public key in Railway as
   `XORR_REFERRAL_ACCOUNT` (fee stays 0% until then, by design).
5. **Check readiness** with the production env file:
   ```sh
   node scripts/mainnet-check.mjs --env server/.env.production
   ```
6. **Deploy v2** (decide first: replace v1 at api.xorr.finance, or a new Railway service):
   ```sh
   node scripts/deploy-executor.mjs executor
   node scripts/mainnet-check.mjs --env server/.env.production --api https://api.xorr.finance
   ```
7. **Smoke trades from your app wallet** for the README and film ($32 USDC + 0.03 SOL): a Phoenix
   perp, a Jupiter Perp, an xStock, a Jupiter Prediction position, a meme. Add each Solscan link to
   docs/MAINNET-LOG.md.
8. **Publish the repo** (v2 is private) and record the two videos.
9. **Submit** before Dec 8 21:00 UTC.

BLOCKED until you act: mainnet v2 deploy (your Railway account), referral account (your wallet),
`JUPITER_API_KEY`, `PREDICT_REGION_SECRET` and a funded `XORR_TEST_WALLET` for the 48 skipped live
tests, pm-AMM traction (devnet keeper SOL + real users).
