export const SHELL_TABS = ['home', 'trade', 'agent', 'you'] as const;
export type ShellTab = (typeof SHELL_TABS)[number];
export function activeTab(path: string): ShellTab | null {
  if (path === '/') return 'home';
  if (path === '/trade' || path === '/markets') return 'trade';
  if (path === '/agent' || path === '/bot') return 'agent';
  if (['/you', '/pad', '/more', '/holdings'].includes(path)) return 'you';
  return null;
}
