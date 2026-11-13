/**
 * Withdraw everything's reads, its plan in words and its run, shared by the phone screen and the desktop page
 * (2026-11-13: lifted out of `app/withdraw-everything.tsx` unchanged).
 *
 * The destination is chosen, never defaulted; `press()` is the two-step confirm (the first press says exactly what the
 * second does), and the run sells, takes savings out and sends, each step waiting on the one before it.
 */
import { useState } from 'react';
import { money, quantity, type FigureKind } from '@/ui';
import { useSignedOut } from '@/auth/useSignedOut';
import { repos } from '@/data';
import { system } from '@/data/system';
import { useAsync } from '@/data/useAsync';
import { errorText } from '@/data/apiError';
import { withdrawals, type AavePosition, type SellPreview } from '@/data/withdrawals';
import { useStore } from '@/state/store';
import { delegationOrUnknown, delegationScope } from '@/accounts/delegationScope';
import { useAllowlist } from '@/wallet/allowlist';
import { useWithdrawEverything } from '@/wallet/useWithdrawEverything';
import { useWithdrawEverythingSolana } from '@/wallet/useWithdrawEverythingSolana';
import { walletTokens } from '@/data/walletTokens';
import { isSolana } from '@/chain';
import { sellBlocked } from '@/wallet/withdrawEverything';

/** What would sell on Solana: every xStock the wallet holds, from its own token accounts. */
async function solanaSellPreview(): Promise<SellPreview> {
  const { tokens } = await walletTokens();
  const legs = tokens
    .filter((t) => t.symbol !== 'USDC' && t.symbol !== 'SOL' && t.units > 0)
    .map((t) => ({ symbol: t.symbol, units: t.units, usd: t.usd ?? 0 }));
  return { legs, totalUsd: legs.reduce((sum, l) => sum + l.usd, 0) };
}

export function useWithdrawPlan() {
  const allowlist = useAllowlist();
  /*
   * Solana (2026-09-19): what would sell is read from the wallet's own token accounts, there is no savings step, and the
   * run is `useWithdrawEverythingSolana` — the owner's signed sales, then the owner's signed send. The Base reads
   * (`/panic/preview`, `/yield/position`) answered 502 here and the run crashed on its first step.
   */
  const preview = useAsync(() => (isSolana ? solanaSellPreview() : withdrawals.sellPreview()), []);
  const aave = useAsync(
    () => (isSolana ? Promise.resolve<AavePosition>({ suppliedUsd: 0, available: false }) : withdrawals.aavePosition()),
    [],
  );
  const evmRun = useWithdrawEverything();
  const solanaRun = useWithdrawEverythingSolana();
  const { steps, running, finished } = isSolana ? solanaRun : evmRun;
  const [chosen, setChosen] = useState<string>();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string>();
  const signedOut = useSignedOut();

  const destination = allowlist.usable.find((a) => a.address === chosen);
  const started = running || finished !== undefined;

  /*
   * Step 1 sells through `closePosition`, which reverts on a revoked or expired permission (XorrDelegation.sol). After
   * "Stop all agents" the run stopped one transaction in, with the reason in red on a card nobody had been warned about.
   * The chain is asked here; the store's copy stands in until it answers, and nothing read yet is no claim. Only a run
   * with something to sell needs the permission — and a preview not read yet might have something.
   */
  const permission = useAsync(() => repos.wallet.delegation(), []);
  // Every agent's own wallet, which "everything" includes (2026-09-23).
  const agentFunds = useAsync(() => (isSolana ? system.agentWallets() : Promise.resolve([])), []);
  const agentHeld = (agentFunds.data ?? []).filter((w) => w.exists && w.usdc > 0);
  /*
   * The cached permission ONLY when it belongs to the address in use.
   *
   * A switch re-points every executor call at another account; carrying the old grant across would
   * show one account's cap while the executor acts on another. `undefined` is "not read yet",
   * which is what every reader here already treats as still-loading — `null` is a claim that this
   * address has granted nothing, and must never stand in for not having looked.
   */
  const storedPermission = delegationOrUnknown(
    delegationScope({
      cached: useStore((s) => s.delegation),
      cachedFor: useStore((s) => s.delegationAddress),
      active: useStore((s) => s.wallet?.address),
    }),
  );
  // On Solana the owner signs each sale, so a stopped permission does not block selling.
  const blocked = isSolana ? undefined : sellBlocked(permission.data !== undefined ? permission.data : (storedPermission ?? undefined));
  const cannotSell = blocked !== undefined && (preview.data ? preview.data.legs.length > 0 : true);

  async function press() {
    if (!destination || running || cannotSell) return;
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setConfirming(false);
    setError(undefined);
    try {
      if (isSolana) await solanaRun.run(destination, allowlist.usable);
      else await evmRun.run({ address: destination.address, label: destination.label });
    } catch (e) {
      setError(errorText(e));
    } finally {
      // Everything these read has changed on chain; read it again rather than guess.
      preview.reload();
      aave.reload();
      allowlist.reload();
    }
  }

  const legs = preview.data?.legs ?? [];
  const sells = preview.error
    ? `Couldn’t load positions: ${errorText(preview.error)}`
    : preview.loading && !preview.data
      ? 'Loading…'
      : legs.length === 0
        ? 'Nothing to sell.'
        : `${legs.map((l) => `${quantity(l.units)} ${l.symbol}`).join(', ')} · about ${money(preview.data!.totalUsd)}`;
  const exits = aave.error
    ? `Couldn’t load savings: ${errorText(aave.error)}`
    : aave.loading && !aave.data
      ? 'Loading…'
      : !aave.data?.available
        ? // Not the executor's `reason`: it names the pool and its address, or is the identifier `no_wallet`.
          'Nothing to take out here.'
        : aave.data.suppliedUsd > 0
          ? `${money(aave.data.suppliedUsd)} earning. You sign this step.`
          : 'Nothing supplied.';
  /*
   * The plan names the person's money — what would sell, what is earning — so those figures hide while balances are
   * hidden (FEATURES.md #47). A read that failed is the executor's sentence instead, drawn as it came.
   */
  const sellsFigure: FigureKind | undefined = preview.error ? undefined : 'units';
  const exitsFigure: FigureKind | undefined = aave.error ? undefined : 'own';

  return {
    allowlist,
    preview,
    aave,
    steps,
    running,
    finished,
    chosen,
    setChosen,
    confirming,
    setConfirming,
    error,
    signedOut,
    destination,
    started,
    agentFunds,
    agentHeld,
    blocked,
    cannotSell,
    press,
    sells,
    exits,
    sellsFigure,
    exitsFigure,
  };
}

export type WithdrawPlan = ReturnType<typeof useWithdrawPlan>;
