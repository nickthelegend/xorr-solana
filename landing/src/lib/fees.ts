/** Every number here is from docs/v2/FEES.md (steps 1–9) and docs/v2/STRATEGY-MARKET.md §4. */
export const FEE_HEADLINES = [
  {
    value: "0.5%",
    label: "Stock and meme swaps",
    note: "XORR's swap fee. Shown on every order.",
    accent: true,
  },
  {
    value: "0%",
    label: "XORR fee on perps",
    note: "The venue's own fees still apply, shown up front.",
    accent: false,
  },
  {
    value: "0%",
    label: "XORR fee on predictions",
    note: "The venue's own fees still apply, shown up front.",
    accent: false,
  },
  {
    value: "20%",
    label: "Of XORR's fee goes to Jupiter",
    note: "Out of the quoted total, not on top: at 0.5%, about 0.4% to XORR and 0.1% to Jupiter.",
    accent: false,
  },
];
