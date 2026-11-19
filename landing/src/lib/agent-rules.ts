/**
 * What the agent can and cannot do, from README.md ("What it does", "Why it is built this way"),
 * server/src/solana/grant.ts and docs/v2/STRATEGY-MARKET.md §4. `by` says who enforces each line: the chain, or XORR's
 * executor. The site never says the chain enforces something only the executor checks.
 */
export type Rule = { title: string; body: string; by: "chain" | "executor" | "wallet" | "app" };

export const CAN: Rule[] = [
  {
    title: "Spend the USDC you approved",
    body: "Up to the amount on the approval, and no more than today's cap allows.",
    by: "chain",
  },
  {
    title: "Buy and sell on the markets you allowed",
    body: "Through a live quote, and only for an asset the issuer's own rules let your wallet hold.",
    by: "executor",
  },
  {
    title: "Close a position while you sleep",
    body: "Stop-losses and take-profits sell on the approval you gave for that asset.",
    by: "chain",
  },
  {
    title: "Propose a trade for you to sign",
    body: "Perps orders and anything past its limits come to you as a proposal with its reason.",
    by: "wallet",
  },
];

export const CANNOT: Rule[] = [
  {
    title: "Move more than you approved",
    body: "The SPL token program stops it at the approved amount, whatever XORR's server says.",
    by: "chain",
  },
  {
    title: "Pass the daily cap or the end date",
    body: "XORR's executor checks both before every trade and refuses with the amount it would have passed.",
    by: "executor",
  },
  {
    title: "Keep trading after you revoke",
    body: "Your Revoke is an SPL instruction your wallet signs. It needs no XORR server and stops stop-losses too.",
    by: "chain",
  },
  {
    title: "Hold your keys or your money",
    body: "Your wallet's key never reaches XORR, and a swap that does not fill refunds you.",
    by: "wallet",
  },
];
