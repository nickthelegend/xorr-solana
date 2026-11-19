/**
 * What the agent can and cannot do, from README.md ("What it does", "Why it is built this way"),
 * server/src/solana/grant.ts and docs/v2/STRATEGY-MARKET.md §4. `tag` says what holds each line: Solana's token
 * program, XORR's executor, or your wallet. The site never says the chain enforces something only the executor checks.
 */
export type Rule = { title: string; body: string; tag: string };

export const CAN: Rule[] = [
  {
    title: "Spend the USDC you approved",
    body: "Up to the amount on the approval, and no more than today's cap allows.",
    tag: "Ceiling: Solana's token program · daily cap: XORR's executor",
  },
  {
    title: "Buy and sell on the markets you allowed",
    body: "Through a live quote, and only for an asset the issuer's own rules let your wallet hold.",
    tag: "Checked by XORR's executor",
  },
  {
    title: "Close a position while you sleep",
    body: "Stop-losses and take-profits sell on the approval you gave for that asset.",
    tag: "Uses the sell approval you signed",
  },
  {
    title: "Propose a trade for you to sign",
    body: "Perps orders and anything past its limits come to you as a proposal with its reason.",
    tag: "Your wallet signs",
  },
];

export const CANNOT: Rule[] = [
  {
    title: "Move more than you approved",
    body: "The SPL token program stops it at the approved amount, whatever XORR's server says.",
    tag: "Enforced by Solana's token program",
  },
  {
    title: "Pass the daily cap or the end date",
    body: "XORR's executor checks both before every trade and refuses with the amount it would have passed.",
    tag: "Enforced by XORR's executor",
  },
  {
    title: "Keep trading after you revoke",
    body: "Your Revoke is an SPL instruction your wallet signs. It needs no XORR server and stops stop-losses too.",
    tag: "Enforced by Solana's token program",
  },
  {
    title: "Hold your keys",
    body: "Privy creates your wallet and its key never reaches XORR. A swap that does not fill refunds you.",
    tag: "Your wallet, your key",
  },
];
