/**
 * A recurring buy's form, shared by the phone sheet and the desktop dialog (2026-11-13: lifted out of
 * `app/strategy/dca.tsx` unchanged). The symbols it can buy, the amount held to the ticket's rules, the cadence, the next
 * three runs to check before agreeing, and `create()`, which makes the live strategy and calls `onDone`.
 */
import { useMemo, useState } from 'react';
import { system } from '@/data/system';
import { useAsync } from '@/data/useAsync';
import { isSolana } from '@/chain';
import { money } from '@/ui';
import { useSignedOut } from '@/auth/useSignedOut';
import { repos } from '@/data';
import { nextRuns } from '@/strategies/schedule';
import { RECURRING_BUY_SYMBOLS, type RecurringBuySymbol } from '@/strategies/ladder';
import type { Cadence } from '@/data/types';
import { checkAmount } from '@/markets/amount';

export const CADENCES = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'biweekly', label: 'Every 2 wks' },
  { value: 'monthly', label: 'Monthly' },
] as const satisfies readonly { value: Cadence; label: string }[];

/**
 * What a recurring buy can actually buy. These are the Base tokens the executor can route
 * through 1inch and settle through XorrDelegation — offering a symbol it cannot route would
 * let a user schedule a strategy that can never execute.
 *
 * The list is `RECURRING_BUY_SYMBOLS`, kept with the ladder and shared with the backtest, which had
 * drifted into offering USDC — the case this screen removed. Why USDC is impossible is written there.
 */
const SYMBOLS = RECURRING_BUY_SYMBOLS.map((s) => ({ value: s, label: s }));

type Symbol = RecurringBuySymbol | string;

/** The cadence in the sentence the CTA and the label both speak. */
export function phrase(c: Cadence): string {
  return CADENCES.find((x) => x.value === c)!.label.toLowerCase();
}

export function useRecurringBuy(onDone: () => void) {
  const [amount, setAmount] = useState('50');
  const [cadence, setCadence] = useState<Cadence>('weekly');
  /*
   * On Solana (2026-09-19) a recurring buy buys an xStock the cluster can settle, read from the executor — the Base list
   * (WETH, cbBTC) does not exist here, and the executor refuses it.
   */
  const tradable = useAsync(() => (isSolana ? system.tradable() : Promise.resolve(null)), []);
  const solanaSymbols = (tradable.data ?? []).map((t) => t.symbol).filter((sym) => sym !== 'USDC');
  const options = isSolana ? solanaSymbols.map((sym) => ({ value: sym, label: sym })) : SYMBOLS;
  const [picked, setSymbol] = useState<Symbol>();
  const symbol: Symbol = picked ?? (isSolana ? (solanaSymbols[0] ?? '') : 'WETH');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const signedOut = useSignedOut();

  const usd = parseFloat(amount || '0') || 0;
  /*
   * The same rules the ticket holds an amount to, on the field that commits to REPEATING it.
   *
   * This screen had none: the only guard was `usd <= 0`, so `$0.001 of WETH, weekly` was a live green
   * button for a strategy every run of which would be refused by the route, and `$9,999,999` likewise. An
   * amount refused here is refused before it becomes a schedule.
   *
   * Not checked against the balance. A recurring buy is not spent today, so today's cash says nothing about
   * whether it can run — the daily cap is what governs it, and the executor answers that when it is created.
   */
  const bad = checkAmount({ text: amount });
  const runs = useMemo(() => nextRuns(cadence, 3), [cadence]);
  const sentence = `${money(usd, { decimals: 0 })} of ${symbol}, ${phrase(cadence)}`;

  async function create() {
    if (bad.state !== 'ok') return;
    setBusy(true);
    setError(undefined);
    try {
      await repos.strategies.create({
        kind: 'dca',
        state: 'live',
        label: sentence,
        symbol,
        params: { usd },
        cadence,
        nextRunAt: runs[0]!.getTime(),
        dailyAllocationUsd: usd,
      });
      onDone();
    } catch (e) {
      // Kept as the error it is: `FailureNote` reads the retry, the wait and the fix off it.
      setError(e);
    } finally {
      setBusy(false);
    }
  }

  return {
    amount,
    setAmount,
    cadence,
    setCadence,
    options,
    symbol,
    setSymbol,
    tradable,
    busy,
    error,
    signedOut,
    usd,
    bad,
    runs,
    sentence,
    create,
  };
}
