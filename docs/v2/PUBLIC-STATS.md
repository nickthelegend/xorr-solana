# Public pm-AMM stats

This is a narrow extension of XORR’s existing UI for public chain evidence. The surface uses **Read mode**: help a visitor understand the observed activity, its source and its limits. The incumbent design authority remains `src/ui`, `src/design` and [XORR-V2.md](./XORR-V2.md); this work does not replace the global product or design system.

## Routes and access

- `/stats` is the canonical public page. Missing or unsupported `cluster` values select `mainnet-beta`.
- `/stats?cluster=devnet` shows a separate **Devnet preview**, labeled as test activity with no monetary value and excluded from mainnet traction.
- `/predict/stats` redirects to `/stats`, preserving the normalized network selection. `/predict/stats?cluster=devnet` therefore opens the devnet preview.
- The **Open source JSON** link targets the executor’s public `/predict/stats?cluster=<network>` endpoint. The UI fetch uses `credentials: 'omit'` and no auth token getter.

Only these two page paths, including their trailing-slash forms, take the public root-layout branch. They keep the real navigator, font loading, safe-area handling and status bar while bypassing the authenticated provider and background effects. Privy’s missing-app-ID validation now runs when its web/native provider mounts, allowing these public pages to load without identity configuration. Private routes still mount the existing provider, wallet hydration, device registration, agent alerts, Pad session, reachability, notification routing and route guard. Following **Open XORR Predict** returns to that normal private flow; the public page does not grant wallet or trading access.

## Visual and interaction contract

The page retains XORR’s true-black background, Inter typography, shared text/button/press primitives and simple metric rows. Its full-width reading column is centered with a maximum width of **760 px**. It adds no replacement visual system or fabricated activity.

The reading order is title and purpose, network tabs, network notice, observed state and metric rows, the single primary **Refresh chain stats** action, then source and measurement evidence. Mainnet and Devnet preview use tab roles within a tablist, native selected state and explicit `aria-selected`; the selected treatment uses the incumbent neutral control surface. Tabs are 48 px high, the refresh button is 54 px, and evidence links have at least 44 px hit targets.

The page reads immediately, refreshes every **60 seconds**, and supports manual refresh. A read has a 45-second client timeout. Loading disables refresh, clears the prior result and announces the current state through a polite live region. Network changes clear the prior network’s result. Setup, transport and incompatible-response errors remain visible with a retry action; missing setup is never displayed as zero activity. Evidence-link opening failures show a local retry message.

The server caches successful scans for **60 seconds** per network and creator, shares an in-flight scan and removes failed cache entries. Manual refresh can therefore return the current server snapshot. The observation timestamp and confirmed commitment identify what was read.

## What the numbers mean

Discovery verifies the dedicated creator, collateral and deterministic XORR v2 template PDA; a matching title alone is insufficient. The scope is **currently discoverable market accounts**, including those closed to trading, with all available history for those accounts. Closed/deallocated accounts are not indexed, so the result is not an unconditional lifetime total for every market ever created.

The scanner paginates and deduplicates signatures, excludes failed transactions, verifies creation history and parses successful swap instructions and their actual SPL transfers. It adds no analytics, database or keeper-journal totals.

- **Verified markets:** accounts satisfying the discovery checks.
- **Unique trader wallets:** distinct swap signer addresses, not verified people. Self-trades are included; this does not establish organic acquisition.
- **Trades:** swap instructions. Liquidity deposits, claims and failed transactions are excluded. YES/NO conversions count as swaps with zero USDC volume.
- **Volume:** gross USDC input for buys and actual vault outflow for sells.
- **Creator fees received:** actual SPL transfers to the creator inside each swap’s scope. Waived self-trading fees and protocol fee shares are excluded.

Collateral amounts retain six decimals. Mainnet uses USDC; devnet uses test mUSDC.

When any transaction or market creation proof is missing, the server returns `complete:false` and null headline wallet, trade, volume and fee totals. The page shows **History incomplete. Totals unavailable.**, keeps the verified market count, suppresses those headline totals and per-market numeric activity, labels partial observations and requests `XORR_MARKETS_ARCHIVE_RPC`. A complete verified scan with no markets may show the genuine empty state. These are implemented behaviors, not populated or empty states demonstrated by the current captures.

For real responses, **Verify the numbers** exposes the scope and definitions plus Solana Explorer links for the creator, program, collateral mint, each discovered market and up to 20 recent successful transaction signatures. Explorer links preserve the network. The recent sample includes non-trade activity and is labeled accordingly. Without a valid data response, the page does not invent addresses or proof links; source JSON and the measurement explanation remain available.

## Finish review and evidence boundary

The finish reviewer’s **ship** verdict is scoped only to the six real **setup-required web captures** below, at 375 px and 1280 px. It is not a populated-state, empty-state, incomplete-history, native-runtime or actual-traction approval. No mocks were used: the capture manifest records the real exported app and production public stats handler.

| Route captured | 375 px | 1280 px | Actual state |
|---|---|---|---|
| `/stats` | [Mainnet](./screens/step10-mainnet-375.png) | [Mainnet](./screens/step10-mainnet-1280.png) | `Setup required: XORR_MARKETS_MAINNET_CREATOR` |
| `/stats?cluster=devnet` | [Devnet](./screens/step10-devnet-375.png) | [Devnet](./screens/step10-devnet-1280.png) | `Setup required: XORR_KEEPER_PUBLIC_KEY` |
| `/predict/stats?cluster=devnet` | [Alias](./screens/step10-alias-375.png) | [Alias](./screens/step10-alias-1280.png) | Redirected devnet setup state |

[The capture manifest](./screens/step10-captures.json) records successful page mounting, public requests without authorization, refresh requests, selected-tab state, no reported browser errors and no horizontal overflow for these observed states. It does not establish chain activity or validate unobserved states.

## Remaining operational blockers

Mainnet requires the configured public creator address, a funded creator wallet and Nick’s explicit approval before market creation. Devnet currently lacks `XORR_KEEPER_PUBLIC_KEY`. Complete historical reads may additionally require an archive RPC for the selected verified network. Keeper operation and actual Pyth settlement/publication remain blocked by their real setup requirements, including `PYTH_API_KEY`; these screenshots do not resolve them. Authenticated trading runtime still requires real Privy configuration and a session. Native stats runtime remains unverified because this checkout has no prepared native build; the public stats route itself does not require Privy.

No creator configuration, market activity, revenue, settlement proof or mainnet traction is claimed by this documentation. Operational verification remains tracked in [TESTING.md](./TESTING.md) and the [keeper documentation](../../server/keeper/README.md).
