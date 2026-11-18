/**
 * A Strategy Market perp approval's ticket (2026-11-18), as the order sheet opens it: the Phoenix market, the side and
 * margin the signal sized, and its leverage, or a close of that market. The person signs it there, in their own wallet.
 */
import type { SignalTicket } from '@/data/types';
import type { Action, Asset } from '@/trade/model';

export function ticketOrder(t: SignalTicket): { asset: Asset; action: Action; initialAmount?: string; initialLeverage?: number } {
  const asset: Asset = { kind: 'perps', market: t.market, name: t.market, venue: t.venue };
  if (t.kind === 'perps-close') return { asset, action: 'close' };
  return {
    asset,
    action: t.side === 'short' ? 'short' : 'long',
    initialAmount: t.usd > 0 ? String(Math.round(t.usd * 100) / 100) : undefined,
    initialLeverage: t.leverage,
  };
}
