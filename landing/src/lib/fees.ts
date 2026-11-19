/** Every number here is from docs/v2/FEES.md (steps 1–9) and docs/v2/STRATEGY-MARKET.md §4. */
export const FEE_HEADLINES = [
  {
    value: "0.5%",
    label: "On Jupiter swaps",
    note: "Stocks and routable memes, when XORR's referral account is set. Unset, the order sheet says 0% fee.",
    accent: true,
  },
  {
    value: "0%",
    label: "XORR fee on perps",
    note: "Every perps venue. Each venue's own trading, funding and borrow fees still apply and are shown.",
    accent: false,
  },
  {
    value: "0%",
    label: "XORR fee on predictions",
    note: "Jupiter Prediction's own fees are shown as quoted; the pm-AMM charges 2% on the USDC leg.",
    accent: false,
  },
  {
    value: "20%",
    label: "Of XORR's fee goes to Jupiter",
    note: "Out of the quoted total, not on top: at 0.5%, about 0.4% to XORR and 0.1% to Jupiter.",
    accent: false,
  },
];
