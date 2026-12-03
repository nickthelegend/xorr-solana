# Perps and prediction screen audit

December 3, 2026. Each score applies to the visible state at **375 × 812** and **1440 × 900**. Expo ran its web renderer in Chromium, including its phone layout at 375 px. Next ran its production browser build. Both used the local Hono API, fresh developer sessions and real venue reads. The public SOL position belongs to a different wallet. Its actions correctly open the read-only view.

The November 18 phone judging notes and the layout blueprint supplied the reference for hierarchy, venue identity, empty states and the trade sheet. The December pass used XORR’s black, white and lavender palette, with green for gains and fills. [Layout blueprint](LAYOUT-BLUEPRINT.md)

## What changed during the three rounds

| Screen | Score /10 | Problems | Fix |
| --- | --- | --- | --- |
| Expo trade and positions, round 1 | 7 | A reachable local executor returned a dependency health error and the app covered otherwise usable screens with an offline banner. | The heartbeat recognizes the executor’s structured HTTP 503 response. Failed balance and venue reads keep their own error states. |
| Expo perp ticket, round 1 | Unscored | The capture followed a legacy route that redirected to the unsupported-network screen. | Followed the actual market-list route to SOL on each venue. |
| Expo prediction detail, round 2 | 7 | The captured fork fixture address did not exist on public devnet. The action colors also made an unfilled order look like a gain. | Opened a market from the live pm-AMM listing and corrected the action colors. |
| Expo positions and Phoenix setup, round 2 | 7 | Empty holdings disappeared. A venue funding check used the offline local RPC and hid the Phoenix registration steps. | Added an empty state, retained read errors, and read funding through the venue RPC. |
| Expo stats and LP ticket, round 2 | 8 | The activity intro repeated the page title. The pair-redemption amount was formatted as dollars. | Moved activity guidance into the white spotlight tour and gave paired outcomes a share label and six-decimal precision. |
| Next terminal, round 2 | 5 at 375 · unscored at 1440 | The phone install screen had no browser entry. The static development capture at desktop width stopped at session loading. | Preserved the download screen and added “Continue in browser”. Used a production build for both final viewports. |
| Next orders and receipts, round 2 | 8 | A submitted relay order and a confirmed fill shared a success color. Phone trade buttons retained the earlier buy/sell colors. | Distinguished relay status from confirmation and updated the selectors and action bar. |

## Final screen scores

The screen names correspond to the filename prefixes in the [Expo captures](screens/solana-dec3/expo-3) and [Next captures](screens/solana-dec3/next-3). Green on charts and position balances represents an increase or gain. A venue setup notice is a valid outcome when the required account or service is unavailable.

| Screen | Score /10 | Problems | Fix |
| --- | --- | --- | --- |
| Expo perps discovery | 9 | A few additional venue books could not be read. | Their retry state leaves SOL, BTC and the other available listings navigable. |
| Expo SOL detail, Jupiter and Phoenix | 9 | The two venues expose different funding fields, and candle history loads asynchronously. | The UI identifies the venue and missing rates. Market actions open the selected venue ticket. |
| Expo perp order entry | 9 | The dev wallet cannot produce a signature. | The order sheet shows the wallet restriction and a distinct side selection. |
| Expo public position | 9 | No owner-only management controls can be exercised from a read-only public book. | The screen shows the observed PnL, entry, mark and liquidation details. Direction and leverage use neutral styling. Owner-only signing remains a separate verification requirement. |
| Expo Phoenix setup | 9 | The new account has no trader registration or collateral. | The actual venue checklist now loads without the localnet RPC. |
| Expo portfolio and holdings | 9 | The localnet balance read can fail. | A failed balance remains unavailable and a new history remains empty. |
| Expo prediction discovery | 9 | The trusted Jupiter edge and published keeper are unavailable locally. | Preserved the Jupiter source in deep links, showed venue read failures, and kept each holding and winning claim on its own cluster. |
| Expo pm-AMM detail and YES/NO ticket | 9 | History and liquidity vary by market. | The selected market exposes its on-chain odds, underlying venue and two order sides. |
| Expo LP deposit, withdraw and pair redemption | 9 | A developer wallet has no LP shares or signing capability. | All three operations have separate review controls. Withdrawal uses all shares. Redemption shows paired outcomes on the phone and in the docked desktop ticket. |
| Expo market activity | 9 | The production creator is unconfigured. | Removed the duplicate intro. The network switch, setup requirement and evidence links remain visible. |
| Expo agent | 9 | No local agent has a funded permission. | The agent shows its empty strategy list and the actual permission-read result. |
| Next perps discovery | 9 | Some secondary venues time out. | Available markets and unavailable venue status share the same list. |
| Next SOL terminal and order ticket | 9 | Phone-width users originally could not enter the terminal. | The browser entry now reaches the same chart and ticket. Full funding and signing require the owner wallet. |
| Next public position | 9 | The inspected owner has a losing position. | The book shows signed PnL and venue prices. Copy trade now opens on the selected position’s side. |
| Next portfolio | 9 | No value history or local balance is available for the fresh wallet. | The portfolio reports the source error and empty history separately. |
| Next prediction discovery | 9 | Some sources have no local eligibility or creator configuration. | A blocked source now shows its reason and a way back to all venues. Outcome buttons and probability gauges use the approved palette. |
| Next pm-AMM detail and YES/NO ticket | 9 | The selected market has no historical chart series. | The terminal shows the empty chart state, venue rules and odds. Its sizing ticket labels the price and share estimate. |
| Next LP deposit, withdraw and pair redemption | 9 | A funded signing wallet is unavailable. | Each action has a distinct form and a disabled signing state for the developer account. |
| Next market activity | 9 | Mainnet creator setup is incomplete. | The actual setup state replaces numerical totals. Devnet has its own network selector. |
| Next agents | 9 | The fresh wallet has no completed agent trades. | The arena and history show the corresponding empty record. |

## Verification boundary

The final set contains 74 Playwright images. Each width has 20 Expo captures and 17 Next captures. All measured zero horizontal document overflow and recorded no uncaught page exceptions. Each client’s capture directory includes `observations.json` with the route, viewport, visible text and error list. The earlier rounds retain 55 images.

The browser measurements cover the states in the captures. Signing, filled-order screens for an owned perp, collateral/TP/SL confirmation, Jupiter Prediction’s eligible trading screens and a winning keeper claim require the owner or credentials in [Nick’s checklist](../NICK.md). Those states have no visual score. Order simulations and local-validator receipts are recorded separately in the [perps](../proof/perps-solana.json) and [prediction](../proof/predict-solana.json) ledgers.
