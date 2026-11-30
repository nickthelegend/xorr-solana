# For Nick: XORR's mainnet + submission steps, in order

Updated 2026-12-01. Budget and sources: [MAINNET.md](MAINNET.md). Score: [JUDGE.md](JUDGE.md).
Deadline: **2026-12-08 21:00 UTC** (not Dec 5).

1. **Pick the entry**: recommended one entry, XORR, with xorrpad as its hardware
   ([HACKATHON_SUBMISSION_FORM.md](../HACKATHON_SUBMISSION_FORM.md) has the page facts).
2. **Uncommitted work on `mono-proto`**: strategy-market and predict-compliance edits from Nov 22 are
   sitting uncommitted (app/market, server/src/routes/predict.ts, src/strategyMarket/*, web strategy
   pages). Finish or drop them before deploying; this session didn't touch them.
3. **Fund the payer** `6usPSsycKfrcmEc8zxmRmjVvUCGu2Ygf89RHk7peauhc` with the planned 0.5 SOL top-up for fees and rent. Its finalized balance was 0.072183080 SOL at mainnet slot 475900719.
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

## BLOCKED for the Solana Perps & PM entry

| Proof or release step | What Nick needs to provide |
| --- | --- |
| Mainnet deployment and trade receipts | Choose the Railway target, supply its production configuration, and fund an app wallet with the budget in step 7. The payer, app wallet and referral account have separate roles. Initialize the Jupiter referral account and its fee token accounts to verify fee collection. |
| Jupiter swaps, sells and claims | Configure `JUPITER_API_KEY`. Supply `XORR_TEST_WALLET` as a public address with SOL for fees and the specific token or winning position under test. A sell needs inventory. A claim needs a winning holding in a redeemable market. |
| Jupiter Prediction | Configure matching `PREDICT_REGION_SECRET` values at the executor and geolocating edge. Use an eligible caller through that edge. The direct local request returned HTTP 451. |
| XORR-created prediction markets | Provide the isolated devnet creator’s public address in `XORR_KEEPER_PUBLIC_KEY` and `PYTH_API_KEY` for signed prices. The 12-template launch checks for at least 0.5 **devnet SOL** and 600 **devnet mUSDC**. Mainnet creation requires a separately funded creator and Nick’s explicit approval. |
| Perps and meme trade receipts | Register and fund the selected venue account. Provide the corresponding public `*_AUTHORITY` for simulations, an open position for close/TP/SL, and `MEMES_TEST_OWNER` with SOL and the token being sold. Actual submissions need the owner’s signature. |
| Repeatable market and history reads | Supply mainnet RPC capacity for indexed program scans, multi-account reads, transaction history and holder rankings. Configure the applicable venue RPCs, including `PMAMM_RPC`, `TRIAD_RPC` and `MEMES_RPC`. For devnet history, point `KEEPER_RPC` (keeper tests) and `XORR_MARKETS_ARCHIVE_RPC` (stats endpoint) at an archive-capable devnet RPC. Public endpoints returned HTTP 403 or 429 during verification. |

The historical Base live tests also need a working `ONEINCH_API_KEY`, a matching Base executor/fork and registered test wallets with the grants each case exercises. Privy rate-limited repeated test-account logins. CoinGecko and GeckoTerminal also limited public market-data reads. The configured OpenRouter credential returned HTTP 401. The local Claude provider and developer sign-in both worked.

Local Solana now uses `xorr_v2_local` by default. The older `xorr` database holds 96 strategies and a wallet schema without v2 user IDs. Importing those records would require a verified wallet-to-user mapping. [Dec 1 verification and results](v2/TESTING.md#dec-1-solana-perps--pm-verification)
