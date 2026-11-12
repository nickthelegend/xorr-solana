/**
 * How a booked trade reads (2026-11-13): its title, the price it filled at, what it moved and what it cost. Pure, so
 * the phone list, the desktop table and the receipt say the same words, and so it is tested on Node.
 *
 * A figure the transaction did not give is said to be missing, never filled from the quote: a perp's entry and a
 * prediction share's price live in the venue's own account, and the receipt says so.
 */
import type { Fill } from '@/data/me';
import { money, price, quantity } from '@/ui/format';

/** "Bought", "Sold", "Opened long" — a fill's side in a word or two. */
export function fillVerb(f: Pick<Fill, 'side'>): string {
  switch (f.side) {
    case 'buy':
      return 'Bought';
    case 'sell':
      return 'Sold';
    case 'long':
      return 'Opened long';
    case 'short':
      return 'Opened short';
    case 'close':
      return 'Closed';
    case 'tpsl':
      return 'Set TP/SL';
    case 'yes':
      return 'Bought Yes';
    case 'no':
      return 'Bought No';
    case 'claim':
      return 'Claimed';
    default:
      return f.side;
  }
}

/** A meme's mint is not a name: the first and last four characters stand in until a symbol is known. */
export function fillMarket(f: Pick<Fill, 'kind' | 'market'>): string {
  return f.kind === 'memes' && f.market.length > 20 ? `${f.market.slice(0, 4)}…${f.market.slice(-4)}` : f.market;
}

export function fillTitle(f: Pick<Fill, 'kind' | 'side' | 'market' | 'leverage'>): string {
  return `${fillVerb(f)} ${fillMarket(f)}${f.leverage ? ` ${f.leverage}×` : ''}`;
}

/** SOL amounts run from whole coins to a billionth of one; four significant figures read at every size. */
export function solAmount(v: number): string {
  if (!Number.isFinite(v)) return '—';
  const digits = Math.abs(v) >= 1 ? 4 : Math.max(4, -Math.floor(Math.log10(Math.abs(v) || 1)) + 3);
  return `${Number(v.toPrecision(4)).toLocaleString('en-US', { maximumFractionDigits: Math.min(digits, 12) })} SOL`;
}

export function fillPrice(f: Pick<Fill, 'price' | 'priceUnit'>): string | null {
  if (f.price == null) return null;
  return f.priceUnit === 'SOL' ? solAmount(f.price) : price(f.price);
}

export function fillNotional(f: Pick<Fill, 'notional' | 'notionalUnit'>): string | null {
  if (f.notional == null) return null;
  return f.notionalUnit === 'SOL' ? solAmount(f.notional) : money(f.notional);
}

/** What the order asked for, as the person typed it on the ticket. */
export function fillAsked(f: Pick<Fill, 'amount' | 'amountUnit'>): string {
  const n = Number(f.amount);
  if (f.amountUnit === 'USDC') return money(n);
  if (f.amountUnit === '%') return `${f.amount}% of the holding`;
  if (f.amountUnit === 'SOL') return solAmount(n);
  return `${quantity(n)} ${f.amountUnit}`;
}

export function fillUnits(f: Pick<Fill, 'units' | 'kind' | 'market'>): string | null {
  if (f.units == null) return null;
  return `${quantity(f.units, f.units >= 1000 ? 0 : 4)} ${f.kind === 'stocks' ? f.market : 'tokens'}`;
}

export function fillFee(f: Pick<Fill, 'xorrFee' | 'networkFeeSol'>): string {
  const parts: string[] = [];
  if (f.xorrFee) parts.push(`XORR ${f.xorrFee.display ?? `${f.xorrFee.bps / 100}%`}`);
  if (f.networkFeeSol != null) parts.push(`network ${solAmount(f.networkFeeSol)}`);
  return parts.length ? parts.join(' + ') : '—';
}

/** Why a figure is missing, for the receipt's footnote. */
export function fillGap(f: Pick<Fill, 'kind' | 'price' | 'networkFeeSol'>): string | null {
  if (f.price != null) return null;
  if (f.kind === 'perps') return 'A perp fills into the venue’s own position account; its entry price is on the position, not in this transaction’s balances.';
  if (f.kind === 'predict') return 'A prediction share is held in the venue’s own account, so its price is not read off this transaction’s balances.';
  if (f.networkFeeSol == null) return 'The confirmed transaction could not be read back yet, so the fill price and network fee are not known. The transaction link has them.';
  return 'The balances in this transaction did not show the fill, so no price is given.';
}

/** The receipt, line by line: the same lines on the phone and the desktop. */
export function receiptLines(f: Fill): [string, string][] {
  const venue = f.venue.charAt(0).toUpperCase() + f.venue.slice(1);
  return [
    ['Status', 'Confirmed on chain'],
    ['Venue', venue],
    ['Asked', fillAsked(f)],
    ['Filled', fillUnits(f) ?? '—'],
    ['Price', fillPrice(f) ?? '—'],
    [f.side === 'sell' ? 'Received' : 'Paid', fillNotional(f) ?? '—'],
    ['XORR fee', f.xorrFee ? (f.xorrFee.display ?? `${f.xorrFee.bps / 100}%`) : 'None'],
    ['Network fee', f.networkFeeSol == null ? '—' : solAmount(f.networkFeeSol)],
    [
      'Landed',
      new Date(f.landedAt).toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
    ],
    ['Slot', f.slot.toLocaleString('en-US')],
    ['Signature', `${f.signature.slice(0, 8)}…${f.signature.slice(-8)}`],
  ];
}
