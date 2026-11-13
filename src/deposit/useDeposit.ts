/**
 * Everything Deposit reads and does, for the phone screen (`app/deposit.tsx`) and the desktop dialog
 * (`src/web/money/WebDeposit.tsx`): the wallet's address, its balances polled every few seconds so a deposit is seen
 * landing, card deposits where a card can reach this network, and the test-funds faucet where this network has one.
 *
 * Lifted out of the phone screen unchanged (2026-11-13) so both layouts make the same reads and the same claim.
 */
import { useEffect, useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import { useAuth } from '@/auth/useAuth';
import { chainMoney } from '@/chain';
import { useStore } from '@/state/store';
import { useNow } from '@/state/useNow';
import { useAsync } from '@/data/useAsync';
import { usePoll } from '@/data/usePoll';
import { errorText } from '@/data/apiError';
import { faucetStatus, requestFaucet, walletFunds, type FaucetOutcome } from '@/data/deposit';
import { useIntentKeys } from '@/data/useIntentKeys';
import { fetchMoonPayConfig, openMoonPayBuy } from '@/deposit/moonpay';

/** Often enough to see a deposit land while you wait for it. Each read is two balance calls against the executor's node. */
export const DEPOSIT_POLL_MS = 5_000;
/** The longest delay a timer takes on every platform: 2³¹ − 1 ms, a little under 25 days. */
const MAX_TIMER_MS = 2_147_483_647;

/**
 * When the faucet opens again, in a person's words: "in 22 h", "in 5 min", or a day and a time once it is more than a
 * day off. It printed `toLocaleString()` — "9/15/2026, 2:07:08 AM", seconds and all. Rounded up, so it never says
 * sooner than the executor will allow.
 */
export function againIn(at: number, now: number): string {
  const ms = at - now;
  if (ms < 60_000) return 'in under a minute';
  const minutes = Math.ceil(ms / 60_000);
  if (minutes < 60) return `in ${minutes} min`;
  const hours = Math.ceil(minutes / 60);
  if (hours < 24) return `in ${hours} h`;
  return new Date(at).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });
}

/** A time to the minute. Seconds on "last read 2:07:08 AM" were precision nobody reads. */
export const depositClock = (at: number | undefined) =>
  at === undefined ? 'unknown' : new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

export function useDeposit() {
  const auth = useAuth();
  const signedOut = auth.ready && !auth.authenticated;
  // The store's wallet is set by onboarding. A session that never ran it still has Privy's embedded wallet.
  const address = useStore((s) => s.wallet)?.address ?? auth.address;
  const funds = usePoll(walletFunds, DEPOSIT_POLL_MS);
  const faucet = useAsync(() => faucetStatus(), []);
  /*
   * On a copy of a network (a fork) a card cannot pay in at all: MoonPay delivers to the real chain, never to the copy.
   * So nothing is asked, and the screen says that, rather than "no MoonPay key is configured" — a fault that is not the
   * reason (2026-09-23). Elsewhere, with no MoonPay key the executor answers 503 and no card button is drawn.
   */
  const cardsReachHere = chainMoney !== 'copy';
  const moonPay = useAsync(() => (cardsReachHere ? fetchMoonPayConfig() : Promise.resolve(null)), [cardsReachHere]);
  const now = useNow();
  const [copied, setCopied] = useState(false);
  const [asking, setAsking] = useState(false);
  const [openingMoonPay, setOpeningMoonPay] = useState(false);
  const [moonPayError, setMoonPayError] = useState<string>();
  const [outcome, setOutcome] = useState<FaucetOutcome>();

  /*
   * Ask again when the window opens, so a disabled button does not go on saying "in under a minute" about a wallet the
   * executor would already serve. The moment is the executor's; this device's clock only runs the timer.
   */
  const nextAt = faucet.data?.wallet?.nextAt ?? undefined;
  const reloadFaucet = faucet.reload;
  useEffect(() => {
    if (nextAt === undefined) return;
    const timer = setTimeout(reloadFaucet, Math.min(Math.max(nextAt - Date.now(), 0) + 1_000, MAX_TIMER_MS));
    return () => clearTimeout(timer);
  }, [nextAt, reloadFaucet]);

  async function copy() {
    if (!address) return;
    await Clipboard.setStringAsync(address);
    setCopied(true);
  }

  async function buyWithMoonPay() {
    if (!address || openingMoonPay) return;
    setOpeningMoonPay(true);
    setMoonPayError(undefined);
    try {
      await openMoonPayBuy({ walletAddress: address });
    } catch (e) {
      setMoonPayError(errorText(e));
    } finally {
      setOpeningMoonPay(false);
    }
  }

  /*
   * The claim's Idempotency-Key (FEATURES.md #29). A claim that timed out may have been sent; the button tapped again
   * carries the same key, so the executor answers with what that claim did instead of sending again.
   */
  const keys = useIntentKeys();

  async function ask() {
    if (asking) return;
    setAsking(true);
    try {
      const result = await keys.send('faucet', (idempotencyKey) => requestFaucet({ idempotencyKey }));
      setOutcome(result);
      // The balances changed on chain; read them now rather than at the next tick.
      if (result.status === 'sent') void funds.refresh();
    } catch (e) {
      setOutcome({ status: 'failed', error: errorText(e) });
    } finally {
      setAsking(false);
      // Whether this wallet may ask again changed with the answer, whatever it was: read it rather than guess it.
      faucet.reload();
    }
  }

  return {
    signedOut,
    address,
    funds,
    faucet,
    cardsReachHere,
    moonPay,
    now,
    copied,
    copy,
    asking,
    ask,
    outcome,
    openingMoonPay,
    moonPayError,
    buyWithMoonPay,
  };
}
