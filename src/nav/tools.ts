/** Every screen is indexed, including guarded legacy URLs and dynamic routes. */
export const TOOLS: readonly { route: string; label: string }[] = [
  { route: '/stats', label: 'Public market activity' },
  { route: '/crew', label: 'Clubs' },
  { route: '/chats', label: 'Chats' },
  { route: '/stickers', label: 'Stickers' },
  { route: '/discover', label: 'Discover' },
  { route: '/beta', label: 'Invite code' },
  { route: '/invite', label: 'Invite friends' },
  { route: '/feedback', label: 'Send feedback' },
  { route: '/help', label: 'How XORR works' },
  { route: '/name', label: 'Pick your name and look' },
  { route: '/dm/[wallet]', label: 'Direct message' },
  { route: '/service-status', label: 'System status' },
  { route: '/crew/new', label: 'Start a club' },
  { route: '/crew/[id]', label: 'Club chat' },
  { route: '/crew/[id]/info', label: 'Club info' },
  { route: '/crew/leaderboard', label: 'Clubs and top callers' },
  { route: '/u/[wallet]', label: 'Trader profile' },
  { route: '/trades', label: 'Trade history' },
  { route: '/find', label: 'Find' },
  { route: '/deck', label: 'Discover deck' },
  { route: '/perps-setup', label: 'Set up a perps venue' },
  { route: '/tour', label: 'Tour' },
  { route: '/notify', label: 'Notifications, before the phone asks' },
  { route: '/trades/[signature]', label: 'Trade receipt' },
  { route: '/agent-home', label: 'XORR Agent' },
  { route: '/predict/stats', label: 'Prediction market activity' },
  { route: '/predict', label: 'Predict' },
  { route: '/predict/[market]', label: 'Prediction market' },
  {
    route: '/delegate',
    label: 'Delegate',
  },
  {
    route: '/fund',
    label: 'Fund',
  },
  {
    route: '/goals',
    label: 'Goals',
  },
  {
    route: '/proposal',
    label: 'Proposal',
  },
  {
    route: '/wallet',
    label: 'Wallet',
  },
  {
    route: '/welcome',
    label: 'Welcome',
  },
  {
    route: '/agent',
    label: 'Agent',
  },
  {
    route: '/bot',
    label: 'Bot',
  },
  {
    route: '/holdings',
    label: 'Holdings',
  },
  {
    route: '/',
    label: 'Home',
  },
  {
    route: '/markets',
    label: 'Markets',
  },
  {
    route: '/more',
    label: 'More',
  },
  {
    route: '/pad',
    label: 'Pad',
  },
  {
    route: '/pad/bluetooth',
    label: 'Pad \u00b7 Bluetooth',
  },
  {
    route: '/pad/desktop',
    label: 'Pad \u00b7 Desktop',
  },
  {
    route: '/trade',
    label: 'Trade',
  },
  {
    route: '/you',
    label: 'You',
  },
  {
    route: '/_dev/boom',
    label: '_dev \u00b7 Boom',
  },
  {
    route: '/_dev/fidelity',
    label: '_dev \u00b7 Fidelity',
  },
  {
    route: '/_dev/ui-edge',
    label: '_dev \u00b7 Ui edge',
  },
  {
    route: '/_dev/ui',
    label: '_dev \u00b7 Ui',
  },
  {
    route: '/activity',
    label: 'Activity',
  },
  {
    route: '/agent/[id]',
    label: 'Agent \u00b7 Id',
  },
  {
    route: '/agent/basket',
    label: 'Agent \u00b7 Basket',
  },
  {
    route: '/agent/new',
    label: 'Agent \u00b7 New',
  },
  {
    route: '/agent/policy',
    label: 'Agent \u00b7 Policy',
  },
  {
    route: '/agent/risk',
    label: 'Agent \u00b7 Risk',
  },
  {
    route: '/agent/strategies',
    label: 'Agent \u00b7 Strategies',
  },
  {
    route: '/agent/wallet',
    label: 'Agent \u00b7 Wallet',
  },
  {
    route: '/alerts/new',
    label: 'Alerts \u00b7 New',
  },
  {
    route: '/alerts',
    label: 'Alerts',
  },
  {
    route: '/allocation',
    label: 'Allocation',
  },
  {
    route: '/allowlist',
    label: 'Allowlist',
  },
  {
    route: '/approvals',
    label: 'Approvals',
  },
  {
    route: '/asset/[symbol]',
    label: 'Asset \u00b7 Symbol',
  },
  {
    route: '/audit/[seq]',
    label: 'Audit \u00b7 Seq',
  },
  {
    route: '/audit/anchor',
    label: 'Audit \u00b7 Anchor',
  },
  {
    route: '/audit/chain',
    label: 'Audit \u00b7 Chain',
  },
  {
    route: '/auto-close/[id]',
    label: 'Auto close \u00b7 Id',
  },
  {
    route: '/backtest',
    label: 'Backtest',
  },
  {
    route: '/balance',
    label: 'Balance',
  },
  {
    route: '/basename',
    label: 'Basename',
  },
  {
    route: '/bot/[id]/backtest',
    label: 'Bot \u00b7 Id \u00b7 Backtest',
  },
  {
    route: '/bot/[id]/intro',
    label: 'Bot \u00b7 Id \u00b7 Intro',
  },
  {
    route: '/bot/[id]/settings',
    label: 'Bot \u00b7 Id \u00b7 Settings',
  },
  {
    route: '/bot/leaderboard',
    label: 'Bot \u00b7 Leaderboard',
  },
  {
    route: '/bot/roster',
    label: 'Bot \u00b7 Roster',
  },
  {
    route: '/briefing',
    label: 'Briefing',
  },
  {
    route: '/business',
    label: 'Business',
  },
  {
    route: '/catchup',
    label: 'Catchup',
  },
  {
    route: '/chart/[symbol]',
    label: 'Chart \u00b7 Symbol',
  },
  {
    route: '/compare',
    label: 'Compare',
  },
  {
    route: '/coverage',
    label: 'Coverage',
  },
  {
    route: '/crosschain',
    label: 'Crosschain',
  },
  {
    route: '/crosscheck/[symbol]',
    label: 'Crosscheck \u00b7 Symbol',
  },
  {
    route: '/delegation',
    label: 'Delegation',
  },
  {
    route: '/deposit',
    label: 'Deposit',
  },
  {
    route: '/disposals',
    label: 'Disposals',
  },
  {
    route: '/edit-profile',
    label: 'Edit profile',
  },
  {
    route: '/earnings',
    label: 'Earnings',
  },
  {
    route: '/explain/[seq]',
    label: 'Explain \u00b7 Seq',
  },
  {
    route: '/explore',
    label: 'Explore',
  },
  {
    route: '/export',
    label: 'Export',
  },
  {
    route: '/flatten',
    label: 'Flatten',
  },
  {
    route: '/funding',
    label: 'Funding',
  },
  {
    route: '/futures',
    label: 'Futures',
  },
  {
    route: '/graph/decision',
    label: 'Graph \u00b7 Decision',
  },
  {
    route: '/graph',
    label: 'Graph',
  },
  {
    route: '/graph/spends',
    label: 'Graph \u00b7 Spends',
  },
  {
    route: '/history',
    label: 'History',
  },
  {
    route: '/inbox',
    label: 'Inbox',
  },
  {
    route: '/judge',
    label: 'Judge',
  },
  {
    route: '/legal/[doc]',
    label: 'Legal \u00b7 Doc',
  },
  {
    route: '/limit-orders',
    label: 'Limit orders',
  },
  {
    route: '/limits',
    label: 'Limits',
  },
  { route: '/market', label: 'Strategy Market' },
  { route: '/market/[id]', label: 'Strategy Market · Strategy' },
  { route: '/market/me', label: 'Strategy Market · My strategies and earnings' },
  { route: '/market/new', label: 'Strategy Market · New strategy' },
  { route: '/market/try', label: 'Strategy Market · Try a strategy' },
  { route: '/market/copy', label: 'Strategy Market · Copy a strategy' },
  { route: '/market/limits', label: 'Strategy Market · Copy limits' },
  { route: '/market/review', label: 'Strategy Market · Review a copy' },
  { route: '/market/copied', label: 'Strategy Market · Copying' },
  { route: '/market/copies', label: 'Strategy Market · My copies' },
  {
    route: '/markets/[classId]',
    label: 'Markets \u00b7 Classid',
  },
  {
    route: '/memes/[mint]',
    label: 'Memes \u00b7 Mint',
  },
  {
    route: '/memes',
    label: 'Memes',
  },
  {
    route: '/metrics',
    label: 'Metrics',
  },
  {
    route: '/movers',
    label: 'Movers',
  },
  {
    route: '/network',
    label: 'Network',
  },
  {
    route: '/networks',
    label: 'Networks',
  },
  {
    route: '/not-here',
    label: 'Not here',
  },
  {
    route: '/notifications',
    label: 'Notifications',
  },
  {
    route: '/oracle/[symbol]',
    label: 'Oracle \u00b7 Symbol',
  },
  {
    route: '/order/[symbol]',
    label: 'Order \u00b7 Symbol',
  },
  {
    route: '/perp/[symbol]',
    label: 'Perp \u00b7 Symbol',
  },
  {
    route: '/pnl',
    label: 'Pnl',
  },
  {
    route: '/policy',
    label: 'Policy',
  },
  {
    route: '/portfolio',
    label: 'Portfolio',
  },
  {
    route: '/position/[id]',
    label: 'Position \u00b7 Id',
  },
  {
    route: '/pre-ipo',
    label: 'Pre ipo',
  },
  {
    route: '/profile',
    label: 'Profile',
  },
  {
    route: '/proposals',
    label: 'Proposals',
  },
  {
    route: '/rates',
    label: 'Rates',
  },
  {
    route: '/recovery',
    label: 'Recovery',
  },
  {
    route: '/return-funds',
    label: 'Return funds',
  },
  {
    route: '/risk',
    label: 'Risk',
  },
  {
    route: '/roster-compare',
    label: 'Roster compare',
  },
  {
    route: '/route/[symbol]',
    label: 'Route \u00b7 Symbol',
  },
  {
    route: '/runs/[id]',
    label: 'Runs \u00b7 Id',
  },
  {
    route: '/runs',
    label: 'Runs',
  },
  {
    route: '/safety',
    label: 'Safety',
  },
  {
    route: '/schedule',
    label: 'Schedule',
  },
  {
    route: '/search',
    label: 'Search',
  },
  {
    route: '/sell-everything',
    label: 'Sell everything',
  },
  {
    route: '/send',
    label: 'Send',
  },
  {
    route: '/settings',
    label: 'Settings',
  },
  {
    route: '/sources',
    label: 'Sources',
  },
  {
    route: '/spend',
    label: 'Spend',
  },
  {
    route: '/sponsors',
    label: 'Sponsors',
  },
  {
    route: '/stocks',
    label: 'Stocks',
  },
  {
    route: '/strategies',
    label: 'Strategies',
  },
  {
    route: '/strategy/[id]',
    label: 'Strategy \u00b7 Id',
  },
  {
    route: '/strategy/dca',
    label: 'Strategy \u00b7 Dca',
  },
  {
    route: '/strategy/grid',
    label: 'Strategy \u00b7 Grid',
  },
  {
    route: '/strategy/yield',
    label: 'Strategy \u00b7 Yield',
  },
  {
    route: '/strategy-library/[id]',
    label: 'Strategy library \u00b7 Id',
  },
  {
    route: '/swap',
    label: 'Swap',
  },
  {
    route: '/system',
    label: 'System',
  },
  {
    route: '/tokens',
    label: 'Tokens',
  },
  {
    route: '/tool',
    label: 'Tool',
  },
  {
    route: '/tools-home',
    label: 'Tools home',
  },
  {
    route: '/tools',
    label: 'Tools',
  },
  {
    route: '/venue-market',
    label: 'Venue market',
  },
  {
    route: '/venues',
    label: 'Venues',
  },
  {
    route: '/verify',
    label: 'Verify',
  },
  {
    route: '/voice',
    label: 'Voice',
  },
  {
    route: '/watchlist',
    label: 'Watchlist',
  },
  {
    route: '/withdraw-everything',
    label: 'Withdraw everything',
  },
  {
    route: '/xstock/[symbol]',
    label: 'Xstock \u00b7 Symbol',
  },
  {
    route: '/xstocks',
    label: 'Xstocks',
  },
  {
    route: '/yield',
    label: 'Yield',
  },
];
export function routeParameters(route: string): string[] {
  return [...route.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]!);
}
export function toolHref(route: string): string {
  return routeParameters(route).length ? `/tool?route=${encodeURIComponent(route)}` : route;
}
export function resolveToolRoute(route: string, values: Record<string, string>): string | null {
  if (!TOOLS.some((t) => t.route === route)) return null;
  const parameters = routeParameters(route);
  if (parameters.some((key) => !values[key]?.trim() || /[/?#]/.test(values[key]!))) return null;
  return route.replace(/\[([^\]]+)\]/g, (_, key: string) =>
    encodeURIComponent(values[key]!.trim()),
  );
}

/** The tools a person browses (2026-11-19): every indexed screen but the developer-only ones under /_dev. */
export const BROWSABLE_TOOLS = TOOLS.filter((t) => !t.route.startsWith('/_dev'));
