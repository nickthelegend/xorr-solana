/**
 * A recurring buy's words, pure so they can be tested apart from the form (2026-11-19): the cadences, the cadence as the
 * sentence speaks it, which symbol is bought, and the sentence on the button.
 */
import type { Cadence } from '@/data/types';
import { money } from '@/ui/format';

export const CADENCES = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'biweekly', label: 'Every 2 wks' },
  { value: 'monthly', label: 'Monthly' },
] as const satisfies readonly { value: Cadence; label: string }[];

/** The cadence in the sentence the CTA and the label both speak. */
export function phrase(c: Cadence): string {
  return CADENCES.find((x) => x.value === c)!.label.toLowerCase();
}

/**
 * The symbol a recurring buy buys: the one picked while it is still offered, else the first offered, else none (2026-11-19).
 *
 * It fell back to an empty string, so on a network whose executor offers nothing to buy on a schedule (a local chain has
 * no xStock mints: `/market/tradable` answers USDC alone) the sheet read "Buy $50 of , weekly" with a live button. Pure.
 */
export function recurringSymbol(picked: string | undefined, offered: readonly string[]): string | null {
  if (picked && offered.includes(picked)) return picked;
  return offered[0] ?? null;
}

/** "$50 of NVDAx, weekly"; with nothing to buy, only what is known: "$50, weekly". Pure. */
export function recurringSentence(usd: number, symbol: string | null, cadence: Cadence): string {
  return symbol ? `${money(usd, { decimals: 0 })} of ${symbol}, ${phrase(cadence)}` : `${money(usd, { decimals: 0 })}, ${phrase(cadence)}`;
}
