# XORR Markets devnet keeper

Ported from the read-only source checkout at `xorrpad/keeper/` (its repo was not
modified). This separate daemon owns only its own **devnet** market creation,
liquidity and resolution. App user trades continue through their existing wallet
and shared order review. HTTP code never imports `chain.mjs`, `run.mjs`,
`keygen.mjs` or `fund.mjs` and never opens the creator signing file.

**Mainnet creation is BLOCKED.** Nick must fund a creator wallet and explicitly
approve mainnet in a later review. There is no environment switch to bypass the
devnet genesis/collateral guards. `XORR_MARKETS_MAINNET_CREATOR` is a **public
address for reads**, never activation or approval.

## Operator setup

Only exported environment is consumed; no `.env` loader. Do not print keys,
headers or credential-bearing RPC URLs. The agent did not run key generation,
funding or signing. A human operator can provision the isolated devnet wallet:

```sh
npm run keeper:keygen --prefix server  # once; only the public address is printed
npm run keeper:check --prefix server   # read-only; no key access/faucet requests
npm run keeper:fund --prefix server    # devnet only, actual balances checked
npm run keeper:devnet --prefix server -- --once
npm run keeper:devnet --prefix server  # recurring; stop by its PID
```

The key is exclusively created at `.keeper-devnet.json`, mode 0600, gitignored;
existing files are never overwritten. Public metadata is `.creator-devnet.json`.
`XORR_KEEPER_PUBLIC_KEY` can supply the same public address for separate API
hosting. Runtime state, locks and evidence directories are gitignored. Persist
and back up `state/` and `resolutions/` on a durable volume; never put a key in
either directory or mount the signing file into the HTTP process.

`KEEPER_RPC` defaults to public Solana devnet. `KEEPER_MINT`, if supplied, must
equal `3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ`. Before key access and
before every sign/send, the code checks devnet genesis and this mUSDC mint.
`KEEPER_DEPOSIT_USDC` defaults to 50 per market. A full scheduling pass requests
funding for 12 templates (600 mUSDC at the default); equity templates may wait for
an open session. The SOL guard is at least 0.5 devnet SOL; actual rent and fees
still must pass RPC preflight. Airdrop is attempted once per wallet; the provider
mUSDC faucet at most hourly, with journaled attempts. Pending signatures are never
blindly resubmitted, including after a crash. A missing key, funds or oracle key
is setup work, never a fabricated success.

## Local fork mode

`XORR_LOCALFORK=1` points the same keeper at a local `solana-test-validator` that
clones the pm-AMM program and the mUSDC mint (xorrpad's `tools/localfork/start.sh`
prints the variables). It needs all of: a loopback RPC in `KEEPER_RPC` (or
`SOLANA_RPC`; only `127.0.0.1`, `localhost` or `[::1]`), `XORR_LOCALFORK_GENESIS`
equal to that RPC's genesis and neither mainnet's nor devnet's, and an absolute
`XORR_LOCALFORK_DIR`. Every key, creator, funding, lock, state and resolution file
then lives under `$XORR_LOCALFORK_DIR/xorr-keeper/`, never in the repository, and
`XORR_KEEPER_PUBLIC_KEY` is ignored. Funding airdrops SOL from the fork's own faucet
and never calls the devnet faucets; mUSDC must be minted with the fork's local mint
authority. Without `XORR_LOCALFORK=1` nothing changes.

## Recurrence and oracle rules

The initial xStock universe is **NVDAx, TSLAx and AAPLx**, alongside SOL/BTC/ETH.
This is explicit product coverage, **not a claim of a live popularity ranking**.
Every asset has hourly and daily templates. Crypto expires on UTC hour/midnight
boundaries, skipping an expiry less than 360 seconds away. Equity hourly expiry
must fall within Pyth's reported open session; its daily expiry is the last full
minute before that session's close. Closed/stale/unknown sessions wait. No
weekend/holiday close price is substituted for a missing observation.

xStock questions explicitly say `ref`: **Pyth Equity.US.<ticker>/USD** is the
underlying reference, not a Solana xStock token price. Strikes round with integer
arithmetic ($1 for SOL and these references, $100 BTC, $10 ETH). Questions include
UTC date and time. Market IDs hash the XORR v2 namespace, creator, symbol, cadence
and expiry; the on-chain PDA, creator, collateral, question and expiry must match.
State journals and exclusive process locks make restarts deterministic.

`PYTH_API_KEY` is required for authenticated signed price reads at
`https://pyth.dourolabs.app/hermes/v2/updates/price/{timestamp}`. Feed identity
discovery uses the official public Hermes feed search, matching full symbols and
pinned IDs (not the first search hit). Latest creation observations must be at
most 60 seconds old. At expiry, **publish_time must equal endTs exactly**. Hermes
can return the first update *after* the requested second; that does not qualify.
The keeper retries the same timestamp, at most once per minute, without changing
the payout rule. YES requires the entire confidence interval strictly above the
strike; NO requires it strictly below, or exact equality at zero confidence.
Touching/straddling bounds remain unresolved, potentially permanently. There is
no alternate API, operator guess or later-price fallback.

Full signed update bytes and parsed fields are durably journaled **before** a
resolution send. Successful evidence is published to `resolutions/<PDA>.json`
only after a confirmed transaction containing the creator's matching resolve
instruction and the matching on-chain winner. The API rechecks the payload,
question, feed, expiry, creator, outcome and transaction before serving it.
Unavailable archival transaction data blocks publication instead of inventing
a proof. **The creator still resolves pm-AMM**: this preserves signed Pyth bytes
for independent verification and trusts parsed HTTPS data; it is not an on-chain
Pyth verifier or an independent cryptographic verification of those bytes.

`--cycle` retains the source keeper's optional single SOL ten-minute experiment;
it is an operator command that signs on devnet, **not a test command**. Tests never
run it, create a market, request funds, sign or submit. The process opens no port.

## Public reads

- `/predict/ours?cluster=devnet|mainnet-beta&includeClosed=true`: current chain
  markets for the configured dedicated creator, with matching XORR template IDs.
- `/predict/resolutions` and `/predict/resolutions/<PDA>`: validated public
  evidence, including signed oracle bytes and the confirmed explorer link.
- `/predict/stats?cluster=devnet|mainnet-beta`: chain history only. Signatures are
  paginated and deduplicated, failed transactions excluded, actual swap signers
  counted once, and SPL fee transfers isolated within each swap's CPI scope.
  Volume is gross USDC input for buys and actual vault outflow for sells;
  YES↔NO conversions count as trades with zero USDC volume. Creator fees are
  actual transfers; waived self-trading fees do not become invented revenue.
  Missing transactions/creation history yield `complete:false` and **null totals**
  with separately labeled partial observations. `XORR_MARKETS_ARCHIVE_RPC` selects
  an archive on that same verified cluster. Successful scans are cached 60 seconds.
- `/predict/hedge`: authenticated current-wallet open-position selection. Neither
  entry price nor side is accepted from the caller. Only mainnet USDC XORR markets
  can be suggested for a mainnet perp; missing activation yields a blocked result.
  A long buys NO at a threshold no higher than entry; a short buys YES at a
  threshold no lower than entry. One tap selects this side in the shared order
  sheet, which obtains a fresh quote, simulates and requires the user's signature.
  Premium, fees, liquidation, reference basis and expiry mismatch remain risks;
  no guaranteed hedge or loss coverage is claimed.

Evidence and chain stats need no app login. Provider events, wallet positions,
hedge selection and all transaction builders/senders keep existing authentication
and provider eligibility gates. Neither a database total nor a keeper journal
is used as traction. A scan of another creator's devnet market tests the scanner
only; it is never labeled XORR activity.

See [step 8 evidence and blockers](../../docs/v2/XORR-MARKETS.md).

## Primary references

- [pm-AMM SDK, deployments, fees and ix builders](https://predict-pm-amm.dev/llms.txt)
- [Pyth exact-timestamp API semantics and authentication](https://docs.pyth.network/api-reference/hermes/price-updates-at-time)
- [Public Pyth feed identities](https://hermes.pyth.network/v2/price_feeds)

All six pinned feed identities were verified against real discovery in this run.
