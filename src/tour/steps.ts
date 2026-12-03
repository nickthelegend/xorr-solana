/**
 * The guided walkthrough's steps (2026-11-20): one short line per thing, shown over the real screen with that thing
 * lit up. Nick: the screens should not explain themselves; the walkthrough does, once, then gets out of the way.
 *
 * Each step names the tab it runs on and the `TourTarget` it lights. Copy stays under ten words a line.
 */
export interface TourStep {
  /** The `TourTarget` id this step lights. */
  target: string;
  /** The tab route the step runs on; the walkthrough moves there first. */
  route: '/' | '/trade' | '/stats' | '/agent';
  title: string;
  body: string;
  /** The corner radius of the lit area, matching the thing itself. */
  radius?: number;
}

export const TOUR_STEPS: readonly TourStep[] = [
  {
    target: 'home-balance',
    route: '/',
    title: 'Your balance',
    body: 'Live from your wallet. Tap it to hide.',
    radius: 30,
  },
  {
    target: 'home-actions',
    route: '/',
    title: 'Add money, then trade',
    body: 'Top up with USDC. Buy in a tap.',
    radius: 30,
  },
  {
    target: 'tab-markets',
    route: '/',
    title: 'Markets',
    body: 'Stocks, perps, predictions and memes.',
    radius: 28,
  },
  {
    target: 'trade-kinds',
    route: '/trade',
    title: 'Pick a market',
    body: 'Switch between the four. Search any token.',
    radius: 16,
  },
  {
    target: 'trade-deck',
    route: '/trade',
    title: 'Swipe to discover',
    body: 'Right to buy, left to skip.',
    radius: 28,
  },
  {
    target: 'stats-network',
    route: '/stats',
    title: 'Market activity',
    body: 'Check confirmed swaps, wallets and fees by network.',
    radius: 18,
  },
  {
    target: 'tab-agents',
    route: '/trade',
    title: 'Agents',
    body: 'An agent trades for you, inside your limits.',
    radius: 28,
  },
  {
    target: 'agent-card',
    route: '/agent',
    title: 'Your agent',
    body: 'Chat with it. Set what it can spend.',
    radius: 30,
  },
  {
    target: 'agent-strategies',
    route: '/agent',
    title: 'Copy a strategy',
    body: 'Real records. Every trade has a receipt.',
    radius: 26,
  },
  {
    target: 'tab-plus',
    route: '/agent',
    title: 'Quick actions',
    body: 'Buy, send or ask the agent from anywhere.',
    radius: 32,
  },
  {
    target: 'home-wallet',
    route: '/',
    title: 'You',
    body: 'Profile, safety and settings.',
    radius: 26,
  },
];
