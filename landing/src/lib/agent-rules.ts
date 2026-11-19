/**
 * What the agent can and cannot do, from README.md ("What it does", "Why it is built this way"),
 * server/src/solana/grant.ts and docs/v2/STRATEGY-MARKET.md §4. `tag` says what holds each line: Solana's token
 * program, XORR's executor, or your wallet. The site never says the chain enforces something only the executor checks.
 */
export type Rule = { title: string; body: string; tag: string };

export const CAN: Rule[] = [
  {
    title: "Spend the USDC you approved",
    body: "Up to what you approved, and never past today's cap.",
    tag: "Solana holds the ceiling · XORR holds the daily cap",
  },
  {
    title: "Trade the markets you picked",
    body: "At a live price, and only in assets your wallet is allowed to hold.",
    tag: "XORR checks it",
  },
  {
    title: "Close trades while you sleep",
    body: "Stop-losses and take-profits sell while you're away.",
    tag: "Uses your sell approval",
  },
  {
    title: "Ask you before any perps trade",
    body: "Perps trades come to you to sign, with the reason.",
    tag: "You sign",
  },
];

export const CANNOT: Rule[] = [
  {
    title: "Move more than you approved",
    body: "Solana itself blocks anything past what you approved.",
    tag: "Solana enforces it",
  },
  {
    title: "Go past your cap or end date",
    body: "XORR checks both before every trade and says no.",
    tag: "XORR enforces it",
  },
  {
    title: "Trade after you hit stop",
    body: "Stopping cancels the permission on Solana. Stop-losses stop too.",
    tag: "Solana enforces it",
  },
  {
    title: "Touch your keys",
    body: "Your wallet's key never reaches XORR. A failed swap refunds you.",
    tag: "Your wallet",
  },
];
