/**
 * The new price alert form's state, for the phone screen (`app/alerts/new.tsx`) and the desktop dialog
 * (`src/web/watch/WebNewAlert.tsx`), lifted out of the phone screen unchanged (2026-11-13). It builds a price alert
 * only: the executor fires it each time the price crosses the level, and it never trades.
 */
import { useEffect, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { createPriceAlert } from '@/watch/quickAlert';
import { DEFAULT_BUY, priceableSymbols, resolvePriceable } from '@/data/tradable';
import { usePrice } from '@/data/usePrices';
import { errorText } from '@/data/apiError';

export function useNewAlert(onCreated: () => void) {
  /*
   * Opened on a symbol, when something already knows which one.
   *
   * The watchlist is where someone is already looking at a market and thinking about a level, and
   * sending them here to type its ticker again is asking them to re-enter what they just tapped.
   * Without a param this is the ordinary blank alert, on the default buy as it always was.
   */
  const { symbol: fromRoute } = useLocalSearchParams<{ symbol?: string }>();
  const [symbol, setSymbol] = useState<string>(
    // NOT uppercased, and not resolved here: rule 3 in `venues/oneinch.ts`. The field's own
    // `resolvePriceable` does that below, against the list of what can actually be priced.
    typeof fromRoute === 'string' && fromRoute.trim() ? fromRoute.trim() : DEFAULT_BUY,
  );

  /*
   * The symbols something can put a price on, so an alert that can never fire is refused HERE —
   * while the user is still looking at the field they typed it into.
   *
   * The server refuses it too, and says so well: "nothing prices NOTATOKEN, so this alert could
   * never fire". But that costs a round trip to learn something the client can know instantly, and
   * the whole point of the rule is to tell someone while there is still someone to tell.
   *
   * `undefined` means the list has not arrived or could not be fetched — the field stays permissive
   * and the server has the final word, which is the same posture `settleableSymbols` takes.
   */
  const [known, setKnown] = useState<Set<string> | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void priceableSymbols().then((s) => {
      if (alive) setKnown(s);
    });
    return () => {
      alive = false;
    };
  }, []);

  /*
   * NOT `.toUpperCase()`. Rule 3 in `venues/oneinch.ts`: no boundary may uppercase a caller's
   * symbol, because the tokenized equities carry a lowercase suffix and `NVDAc` becoming `NVDAC`
   * is how three separate production bugs started. `resolvePriceable` returns the canonical
   * spelling from the list, so typing `nvdac` produces `NVDAc`.
   */
  const sym = resolvePriceable(symbol, known) ?? symbol.trim();
  const unpriceable = known !== undefined && symbol.trim().length > 0 && !resolvePriceable(symbol, known);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  /*
   * Start the level near the price, not at 95.
   *
   * `useState('95')` was a fixture from when the default symbol was a cheap one. Against WETH at
   * $2,490 the screen opened offering "Alert me when WETH is above $95" — an alert that fires the
   * instant it is created, which is the opposite of what an alert is for. Five percent above the
   * live price is a level worth waiting for, and it is a starting point the user edits anyway.
   *
   * With no price to work from there is no sensible number to invent, so the field stays empty and
   * the CTA says "Enter a symbol and a price" — which it already knew how to do.
   */
  const { quote } = usePrice(sym || undefined);
  const [typed, setTyped] = useState<string>();
  const [direction, setDirection] = useState<'above' | 'below'>('above');
  // Seeded 5% from the live price on the chosen side, until the person types a level of their own.
  const suggestion =
    quote?.price === undefined
      ? undefined
      : +(quote.price * (direction === 'above' ? 1.05 : 0.95)).toPrecision(5);
  const level = typed ?? (suggestion === undefined ? '' : String(suggestion));
  const setLevel = (v: string) => setTyped(v);

  const value = parseFloat(level);
  const valid = sym.length > 0 && !unpriceable && Number.isFinite(value) && value > 0;

  async function create() {
    if (!valid) return;
    setBusy(true);
    setError(undefined);
    try {
      // Named as the button says it ("NVDAx below $170.00"), and once per crossing, not once ever: see the note below.
      await createPriceAlert(sym, direction, value);
      onCreated();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return { symbol, setSymbol, sym, unpriceable, direction, setDirection, level, setLevel, valid, busy, error, create, quote };
}
