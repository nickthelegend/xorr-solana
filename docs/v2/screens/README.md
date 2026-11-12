# XORR v2 screen evidence

## Step 11 — current evidence

All **12 pre-existing PNGs were retaken** from the current Expo web app. The six
legacy setup images now show the explicit missing-sign-in-configuration screen;
the six public stats captures still show real creator-setup errors. Historical
sections below describe the original captures; they are not current sign-off.

- [Native setup, 375 × 667](./step11-ios-setup-required-375.png), [raw 750 × 1334 capture](./step11-ios-setup-required-native.png), [native manifest](./step11-native.json). The raw image was resampled to half size; Expo’s development-tools button remains visible.
- [Web setup, 375 px](./step11-setup-required-375.png) and [reduced motion](./step11-setup-required-reduced-375.png).
- [38 targets × 2 preferences](./step11-captures.json): **76 blocked**, **0 authenticated screen captures**, 2 setup captures; no measured setup-screen overflow.
- [Legacy image refresh](./step11-refresh.json): six actual setup states, no browser errors or horizontal overflow.
- [Public stats refresh](./step10-captures.json): six captures, real refresh and network-selection checks; no overflow or browser errors. Identical state captures can have unchanged PNG hashes.
- [Actual tests and limitations](../TESTING.md#step-11--final-polish-2026-11-12), [portable totals](../step11-results.json).

Authenticated tabs, all four order-sheet kinds, populated/empty financial states,
claims, positions and wallet-signing behavior remain **BLOCKED** by
`EXPO_PUBLIC_PRIVY_APP_ID` and a real signed-in session. Screenshots of setup
failures do not prove these screens passed visual QA.


Historical phone web captures use the real local Expo app at **375 × 812**, device scale 1, on
localhost:8730. No sessions, accounts, market data, prices or fills were mocked.

## Step 7 — Agent, You and polish

- [Normal-motion setup failure](./step7-setup-required-375.png)
- [Reduced-motion setup failure](./step7-setup-required-reduced-375.png)
- [Complete capture manifest](./step7-captures.json)
- [Actual test totals](../step7-test-results.json) and [verification report](../TESTING.md)

**0 app-screen captures; 2 setup-error screenshots; 76 blocked checks**
(**38 targets × 2 motion preferences**). Both genuine screenshots show
`Setup required: EXPO_PUBLIC_PRIVY_APP_ID` before the app mounts. They are setup
failure evidence, not screenshots of the finished Agent, You or Trade UI.
No no-overflow, 44 px target, reduced-motion or native-runtime pass is claimed.

The manifest lists every target: Home; Agent and Advanced; You and its wallet,
deposit, withdrawal, activity, notification, settings, Device and legal routes;
All tools and dynamic tool opening; the four Trade hubs, assets, order sheets
and Details views; Meme Watchlist/sell; perps positions/TP-SL; prediction
claim/eligibility. Destinations that predate v2 are included to review the You
navigation. Source-level fixes are detailed in `TESTING.md`; they do not count
as screenshots or successful browser measurements.

To repeat with actual runtime configuration already exported (no secret-file
loading):

```sh
EXPO_NO_DOTENV=1 EXPO_PUBLIC_XORR_CHAIN=solana-mainnet CI=1 npx expo start --web --localhost --port 8730
# Separate terminal:
node scripts/capture-v2-polish.mjs http://localhost:8730
```

The runner uses a fresh Chromium context, tries both `no-preference` and `reduce`,
checks root setup errors and route redirects, and closes its browser. When the
app mounts it captures direct screens and selects asset rows from actual live
discovery. It can open order/Details sheets but never reviews, signs or submits
an order. Each successful capture records visible target sizes, horizontal
overflow and browser-animation counts. Native/Reanimated behavior and scrolling,
keyboard/focus, data-dependent layouts and offscreen controls still need review.
Conditional position/claim/watchlist flows require real account state and manual
captures; the runner explicitly blocks them. A configured runtime and a real
session are prerequisites for completing the visual pass. Stop the Expo process
and its descendants by PID after use.

## Earlier evidence retained

| Step | Real evidence | Outcome |
| --- | --- | --- |
| 5 | [Setup screenshot](./step5-setup-required-375.png), [manifest](./step5-captures.json) | Missing Privy configuration before shell mount; intended screens blocked. |
| 6 | [Setup screenshot](./step6-setup-required-375.png), [manifest](./step6-captures.json) | Same root error; **22** intended Trade/asset/order/interaction captures blocked. |

Earlier reproduction scripts remain available: `scripts/capture-v2-shell.mjs`
and `scripts/capture-v2-trade.mjs`. Their results are historical, not added to the
step 7 totals. iOS bundle exports passed; simulator runtime remains blocked by
runtime identity/session setup. No simulator screenshots were fabricated.


Step 9: [capture manifest](./step9-captures.json) records four BLOCKED targets
(best venue list, alternatives, wallet-message review, submission status).
[Actual 375px capture](./step9-runtime-blocked-375.png) is blank because the
production export throws `Setup required: EXPO_PUBLIC_PRIVY_APP_ID` before app
mount; it is not an authenticated perps-screen screenshot. No UI pass claimed.

## Step 10: public stats

[Capture manifest](./step10-captures.json) contains six real exported-app captures
at 375 × 812 and 1280 × 812: `step10-mainnet-*`, `step10-devnet-*` and
`step10-alias-*`. They show actual missing-creator responses from the production
read-only stats handler, without Privy, invented metrics or API interception.
These prove setup-state UI, public refresh and accessible network selection only;
no successful XORR trading, settlement, populated totals or iOS runtime is claimed.
The identical devnet/alias images at each width reflect the shared canonical page.
