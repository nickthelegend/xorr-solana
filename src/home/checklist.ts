/**
 * Getting started (2026-11-13): the five things a new account does before XORR is useful, each ticked from real state
 * and never from a tap on the list itself.
 *
 *   fund       — the wallet holds money the app counts, USDC or a stock, read from the chain (SOL alone pays fees).
 *   trade      — an order sent from XORR confirmed on chain, or a crew call copied (`GET /me/checklist`).
 *   crew       — a member of any crew.
 *   agent      — the agent's spending limits signed on chain (its standing is not `none`).
 *   notify     — a phone registered for pushes with this account.
 *
 * Pure, so the rules are tested on Node; `useChecklist` reads the state and remembers a dismissal per wallet.
 */
export type StepKey = 'fund' | 'trade' | 'crew' | 'agent' | 'notify';

export type Step = {
  key: StepKey;
  title: string;
  detail: string;
  done: boolean;
  action: { label: string; href: string };
};

export type ChecklistFacts = {
  /** Null while a read has not answered: a step is never ticked or crossed on a guess. */
  funded: boolean | null;
  trades: number | null;
  crews: number | null;
  agentStanding: string | null;
  devices: number | null;
  web: boolean;
};

export function checklistSteps(f: ChecklistFacts): Step[] {
  return [
    {
      key: 'fund',
      title: 'Fund your wallet',
      detail: 'Send USDC to your Solana address. It shows the moment it lands.',
      done: f.funded === true,
      action: { label: 'Deposit', href: '/deposit' },
    },
    {
      key: 'trade',
      title: 'Make your first trade',
      detail: 'Buy a stock, open a perp or copy a call. Every fill gets a receipt.',
      done: (f.trades ?? 0) > 0,
      action: { label: 'Trade', href: '/trade' },
    },
    {
      key: 'crew',
      title: 'Join or start a crew',
      detail: 'Follow callers you trust and copy their trades from your own wallet.',
      done: (f.crews ?? 0) > 0,
      action: { label: 'Find a crew', href: '/crew/leaderboard' },
    },
    {
      key: 'agent',
      title: 'Set your agent’s limits',
      detail: 'Decide what the agent may spend before it can act. You can stop it any time.',
      done: f.agentStanding != null && f.agentStanding !== 'none' && f.agentStanding !== 'unreadable',
      action: { label: 'Set limits', href: '/agent-home' },
    },
    {
      key: 'notify',
      title: 'Turn on notifications',
      detail: f.web
        ? 'Open XORR on your phone once and allow notifications, so calls and fills reach you.'
        : 'Get told when a crew calls a trade, an alert fires or your agent acts.',
      done: (f.devices ?? 0) > 0,
      action: { label: f.web ? 'What you get' : 'Turn on', href: '/notifications' },
    },
  ];
}

/** Whether the list has anything left to say: shown until every step is done or it is dismissed. */
export function checklistOpen(steps: readonly Step[], dismissed: boolean): boolean {
  return !dismissed && steps.some((s) => !s.done);
}
