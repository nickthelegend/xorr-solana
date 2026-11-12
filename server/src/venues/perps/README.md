# Solana mainnet perps

Step 9 adds Pacifica, Adrena, Velocity, Bullet and Bulk alongside the original
Phoenix/Jupiter port. The complete nine-venue evidence table, exclusions and
verification limitations are in [VENUES.md](../../../../docs/v2/VENUES.md).
`GET /perps/markets` discovers/group markets across all registered interfaces,
returning per-venue errors without hiding healthy venues.

Ported from `xorrpad/desk/main/chains/phoenix.mjs`, `jupperps.mjs`,
`jupperps-accounts.json` and `xorrpad/docs/VENUES.md`. Adapters never instantiate
signers, load secret files, submit transactions or call a provider execute route.
HTTP routes are mounted behind the existing app authentication middleware.

## API

- `GET /perps/venues`
- `GET /perps/:venue/markets`
- `GET /perps/:venue/mark?market=SOL`
- `GET /perps/:venue/funding?market=SOL`
- `GET /perps/:venue/quote?market=SOL&side=long&usd=10&leverage=2`
- `GET /perps/quote?market=SOL&side=long&usd=10&leverage=2`: seven interfaces, best and alternatives.
- `GET /perps/:venue/positions?owner=<public-key>`
- `GET /perps/phoenix/onboarding?owner=<public-key>`
- `POST /perps/:venue/open`: `{owner,market,side,usd,leverage,slippageBps?}`
- `POST /perps/:venue/close`: `{owner,market,position?,slippageBps?}`
- `POST /perps/:venue/tpsl`: `{owner,market,position?,takeProfit?,stopLoss?,slippageBps?}`

Venue IDs are `phoenix`, `jupperps`, `pacifica`, `adrena`, `velocity`, `bullet`
and `bulk`. Phoenix accepts optional
`traderPdaIndex` and `subaccountIndex` on account reads and builds. Jupiter close
and TP/SL require the exact `position` public key, checked against that owner's
live positions. All closes are entire-position reductions. TP/SL acts on an
existing position, covers 100%, and is never silently ignored on open. Passing
unsupported fields to an HTTP build is rejected.

`usd` is collateral **USD**, not notional. Phoenix sizes a market IOC from live
book depth and live lot/tier/risk parameters. Its order does not deposit
collateral or set account leverage. A cross-account liquidation estimate
excludes other positions, open orders and future funding. Isolated-only markets
require a nonzero isolated subaccount. Market closes set `ReduceOnly` and use the
absolute live position size; ambiguous subaccounts are rejected. TP/SL uses
native position conditional orders, creates their account when absent, and
converts dollar prices to the market's tick scale using the SDK.

Phoenix reports actual exchange gating, trader capabilities and the selected
subaccount's collateral. States include `needs_registration`, `needs_activation`,
`needs_subaccount`, `needs_funding`, `reduce_only`, `frozen`, `ready` and
`ready_via_cold_activation`. Nonzero trader PDA indexes cannot activate under
gating. Registration and funding remain user actions in Phoenix: the documented
activation endpoints can co-sign **and broadcast**, so this server does not call
them. `buildOpenCandidate` is a raw diagnostic used only by read-only tests;
HTTP returns only fully prepared/simulated orders, or BLOCKED.

Jupiter anonymous quotes are indicative oracle quotes, using the live Pool and
Custody accounts for entry/impact fees, borrowing rates, size/leverage limits and
available reserves. Its funding endpoint explicitly describes **borrow costs**,
not a payment between longs and shorts. Liquidation uses entry/exit fees and the
live maximum leverage maintenance threshold; collateral conversion, an existing
position and future borrow are excluded. The owner-specific increase builder
returns Jupiter's simulation-based liquidation estimate. API USD values are
integer micro-USD: positions/build quotes are converted to dollars, and TP/SL
prices are converted back to micro-USD. Raw fields are labeled separately.

Every Solana transaction builder checks an empty signature array and an explicit on-curve
wallet as the only signer/payer, then calls shared `prepareTrade`: genesis guard,
real lookup tables, fresh blockhash, sigVerify:false simulation, recent priority
fees, CU sizing, and final unsigned simulation. Required keeper co-signatures
that cannot simulate directly are returned as BLOCKED, never sent through
Jupiter `/transaction/execute`. The user signs using their existing wallet.
There is no new agent execution/delegation path; Solana transactions retain the shared sender.

Pacifica, Bullet and Bulk builders instead return `signing: "message"`, exact
base64 bytes, public owner, fixed endpoint, immutable request body and expiry.
They cannot simulate as Solana transactions. The shared order sheet obtains the
owner's signature using existing Privy/external Solana wallets, then calls the
authenticated `/trade/message/send` endpoint. `message-orders.ts` verifies
Ed25519 signatures against server-stored review bytes and never accepts an
arbitrary URL/body from the client. Reviews expire after 30 seconds; state is
marked started before I/O and never retried automatically. Status is submitted,
rejected or unknown, never a fabricated fill. The cache is process-local: a
restart/other worker cannot recover a review and requires checking venue history.
`GET /trade/message/status/:tradeId` is wallet-bound. Tests never submit.

Adrena uses `adrena-accounts.json`, a transitive account/type/instruction subset
of [AdrenaFoundation/adrena-abi at 73f7f911](https://github.com/AdrenaFoundation/adrena-abi/tree/73f7f911f1311fc76b1d89e1648ad8424aa9efae),
Apache-2.0. It is encoded/decoded by the existing Anchor dependency. SDK source
instruction/PDA patterns are from [adrena-sdk-ts](https://github.com/AdrenaFoundation/adrena-sdk-ts).
No SDK entrypoint, environment-file loader, key helper or auto-send method is
used. Legacy crypto feed IDs can be zero; match oracle names, select the newest
cached feed and reject stale values. Unpriced USDC-to-principal swaps on crypto
longs are excluded from ranking. Transaction builds must pass mainnet simulation.

Velocity uses its new program, actual market accounts and USDT collateral.
Polling loaders use no repeating interval and every client unsubscribes in a
finally block. DLOB quotes exclude non-firm indicative sources and check slot
freshness. Opens/closes use atomic place-and-take IOC; triggers remain separate.
Bullet's binary encoder pins the live rollup schema, including its actual TP/SL
struct rather than stale prose examples. Bulk uses `bulk-keychain` 0.1.32's
external-wallet preparation only; its invalid generated TypeScript declaration
uses a reserved `delete` parameter, so a narrow typed require loads that function.

Additional RPC fallbacks are `ADRENA_RPC` and `VELOCITY_RPC`, then the shared
mainnet RPC. Genesis checks are cached for 60 seconds per endpoint and failed
checks are evicted. No endpoint or raw upstream error is exposed to clients.

Missing account setup returns `Setup required: PHOENIX_AUTHORITY` or
`Setup required: JUPPERPS_AUTHORITY`; these are **public wallet addresses**.
RPCs use `PHOENIX_RPC` / `JUPPERPS_RPC`, falling back to `SOLANA_RPC_URL` and then
public mainnet RPC. No API key is required for the two read APIs. Snapshots and
Phoenix books have a 15-second cache; errors are evicted. No fake data fallback.

## Sources

- [Phoenix exchange/market data](https://docs.phoenix.trade/sdk/markets.md),
  [orders/conditionals](https://docs.phoenix.trade/sdk/orders.md),
  [margin SDK](https://docs.phoenix.trade/sdk/margin.md),
  [account model](https://docs.phoenix.trade/sdk/accounts.md),
  [onboarding](https://docs.phoenix.trade/sdk/register.md).
- [Jupiter official CLI PerpsClient](https://github.com/jup-ag/cli/blob/main/src/clients/PerpsClient.ts)
  and [PerpsCommand](https://github.com/jup-ag/cli/blob/main/src/commands/PerpsCommand.ts):
  `/v2` builds, TP/SL fields and micro-USD conversion.
- [Jupiter Position](https://developers.jup.ag/docs/perps/position-account.md),
  [Custody](https://developers.jup.ag/docs/perps/custody-account.md) and
  [Pool](https://developers.jup.ag/docs/perps/pool-account.md).
- Read-only `jupiter-accounts.json` retains the desk's modern Anchor IDL subset,
  sourced from the [Jupiter-linked reference IDL](https://github.com/julianfssen/jupiter-perps-anchor-idl-parsing/blob/630cfd72cad499f45453a53383d7ac6d3e09e022/src/idl/jupiter-perpetuals-idl.ts).
  Fee/borrow math follows that revision's `get-borrow-fee-and-funding-rate.ts`
  and `price-impact-fee.ts`. Liquidation math follows
  [get-liquidation-price.ts](https://github.com/julianfssen/jupiter-perps-anchor-idl-parsing/blob/main/src/examples/get-liquidation-price.ts).
