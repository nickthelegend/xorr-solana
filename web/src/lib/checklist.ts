/**
 * The getting-started checklist, adapted from the Expo app's `src/home/checklist.ts` (2026-11-14) for the web app's
 * pages: each step is done only when the server's record says so (`/me/checklist`, `/wallet/balance`, `/agents`).
 * An unknown fact (a read that failed) leaves its step open rather than ticking it.
 */
export type StepKey = "fund" | "trade" | "crew" | "agent" | "notify";
export type Step = { key: StepKey; title: string; detail: string; done: boolean; action: { label: string; href: string } };

export type ChecklistFacts = {
  funded: boolean | null;
  trades: number | null;
  crews: number | null;
  agentsHired: number | null;
  devices: number | null;
};

export function checklistSteps(f: ChecklistFacts): Step[] {
  return [
    {
      key: "fund",
      title: "Fund your wallet",
      detail: "Send SOL or USDC to your Solana address. It shows the moment it lands.",
      done: f.funded === true,
      action: { label: "Deposit", href: "#deposit" },
    },
    {
      key: "trade",
      title: "Make your first trade",
      detail: "Buy a stock, open a perp or ape a meme. Every fill gets a receipt.",
      done: (f.trades ?? 0) > 0,
      action: { label: "Discover", href: "/" },
    },
    {
      key: "crew",
      title: "Join or start a crew",
      detail: "Follow callers you trust and copy their trades from your own wallet.",
      done: (f.crews ?? 0) > 0,
      action: { label: "Crews", href: "/crews" },
    },
    {
      key: "agent",
      title: "Hire an agent",
      detail: "Pick one of the four agents, or make your own, and decide what it may spend.",
      done: (f.agentsHired ?? 0) > 0,
      action: { label: "Agents", href: "/agents?tab=fleet" },
    },
    {
      key: "notify",
      title: "Turn on notifications",
      detail: "Open XORR on your phone once and allow notifications, so calls and fills reach you.",
      done: (f.devices ?? 0) > 0,
      action: { label: "Get the app", href: "https://xorr.finance" },
    },
  ];
}

export function progress(steps: readonly Step[]): { done: number; total: number } {
  return { done: steps.filter((s) => s.done).length, total: steps.length };
}
