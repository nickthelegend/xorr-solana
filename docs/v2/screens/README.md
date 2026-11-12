# Step 5 capture evidence

`step5-setup-required-375.png` is a real Expo web screenshot at **375 × 812**, taken from localhost:8730. It records the missing `EXPO_PUBLIC_PRIVY_APP_ID` error before the app can mount. It is **not** a screenshot of the completed shell.

`step5-captures.json` records the intended new-screen captures as **BLOCKED** by that root configuration failure. No credentials, account balances, market data or fills were mocked to manufacture screenshots.

After runtime setup, run `node scripts/capture-v2-shell.mjs http://localhost:8730` against an already running Expo web server. The script uses a fresh browser, records authentication redirects as blockers, and closes the browser. The venue-detail target intentionally has no fabricated market identifier; it records the real selection-required state. Full interaction/selected-market captures and iOS simulator verification remain pending.
