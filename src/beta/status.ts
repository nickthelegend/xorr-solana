/**
 * The executor's health report, in plain words, for the System status screen.
 *
 * `/system` is the engineer's view: probe names, milliseconds, raw details. This is the same report for someone who
 * wants to know whether the app is working: what each part does for them, and whether it is working right now.
 * Pure, so the wording is tested without a server.
 */
import type { Health, HealthDependency } from '@/data/system';

export type Tone = 'up' | 'degraded' | 'down';

const PARTS: Record<string, { title: string; what: string }> = {
  postgres: { title: 'Accounts and history', what: 'Your account, settings, alerts and trade history.' },
  rpc: { title: 'Network connection', what: 'Reading balances and sending trades on chain.' },
  gas: { title: 'Transaction fees', what: 'The fee balance agents use to send trades.' },
  pyth: { title: 'Stock prices', what: 'Live stock prices from Pyth, used before an agent buys.' },
  tessera: { title: 'Pre-IPO prices', what: 'Independent prices for private companies.' },
  upstreams: { title: 'Price and quote sources', what: 'The outside services prices and quotes come from.' },
  delegation: { title: 'Trading permission', what: 'The contract that holds your spending limits.' },
  subgraph: { title: 'Trade index', what: 'The index agents read your past trades from.' },
};

export function toneOf(status: string | undefined): Tone {
  if (status === 'up') return 'up';
  if (status === 'down') return 'down';
  return 'degraded';
}

export function toneWords(tone: Tone): string {
  return tone === 'up' ? 'Working' : tone === 'down' ? 'Not working' : 'Partly working';
}

export type PlainPart = { key: string; title: string; what: string; tone: Tone; words: string; critical: boolean };

export function plainPart(dep: HealthDependency): PlainPart {
  const known = PARTS[dep.name];
  const tone = toneOf(dep.status);
  return {
    key: dep.name,
    title: known?.title ?? dep.name.charAt(0).toUpperCase() + dep.name.slice(1),
    what: known?.what ?? 'Part of the service.',
    tone,
    words: toneWords(tone),
    critical: dep.critical === true,
  };
}

/** The one sentence at the top. */
export function headline(h: Pick<Health, 'status' | 'dependencies'>): { tone: Tone; title: string; detail: string } {
  const tone = toneOf(h.status);
  const parts = h.dependencies.map(plainPart);
  const off = parts.filter((p) => p.tone !== 'up');
  if (tone === 'up') return { tone, title: 'Everything is working', detail: 'All parts of XORR answered just now.' };
  if (tone === 'down') {
    const names = off.filter((p) => p.critical).map((p) => p.title.toLowerCase());
    return {
      tone,
      title: 'XORR is having trouble',
      detail: `Not working: ${names.length ? names.join(', ') : 'a core part'}. Your funds stay in your own wallet.`,
    };
  }
  return {
    tone,
    title: 'Mostly working',
    detail: `Slow or partly down: ${off.length ? off.map((p) => p.title.toLowerCase()).join(', ') : 'one part'}. The rest works.`,
  };
}

/** The chain key the executor reports, as a person would name it. */
export function chainWords(chain: string | undefined): string {
  switch (chain) {
    case 'solana-mainnet':
      return 'Solana';
    case 'solana-devnet':
      return 'Solana devnet (test network)';
    case 'solana-localnet':
      return 'Solana local test network';
    case 'solana-fork':
      return 'Solana test fork';
    case 'base':
      return 'Base';
    case 'base-sepolia':
      return 'Base Sepolia (test network)';
    case undefined:
    case '':
      return 'Not reported';
    default:
      return chain;
  }
}

/** The commit the server runs, short, or a plain "not recorded". */
export function versionWords(version: string | null | undefined): string {
  return version ? version.slice(0, 7) : 'Not recorded';
}

/** How long ago a check was, in words. */
export function checkedAgo(at: number, now: number): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 10) return 'Just now';
  if (s < 60) return `${s} seconds ago`;
  const m = Math.round(s / 60);
  return m === 1 ? '1 minute ago' : `${m} minutes ago`;
}
