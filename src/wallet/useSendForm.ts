/**
 * Everything Send reads and decides, for the phone screen (`app/send.tsx`) and the desktop dialog
 * (`src/web/money/WebSend.tsx`), lifted out of the phone screen unchanged (2026-11-13).
 *
 * PLAN.md §3.4: withdrawals may go ONLY to a user-allowlisted destination; there is no free-form address on purpose.
 * The owner signs with their own wallet, and `useWithdraw` asks the executor again immediately before a signature.
 */
import { PublicKey, SystemProgram, Transaction } from '@solana/web3.js';
import { getAccountLenForMint, getMint } from '@solana/spl-token';
import { parseUnits } from 'viem';
import { buildSplTransfer, prepareForSigning, solanaConnection, tokenProgramOf } from '@/wallet/solanaTx';
import { useSolanaSigner } from '@/wallet/solanaSigner';
import { useMemo, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { useSignedOut } from '@/auth/useSignedOut';
import { useAllowlist, sameAddress, isSolanaAddress } from '@/wallet/allowlist';
import { NATIVE_SOL, SOL_FEE_RESERVE, useWithdraw } from '@/wallet/useWithdraw';
import { walletTokens } from '@/data/walletTokens';
import { repos } from '@/data';
import { useAsync } from '@/data/useAsync';
import { useDebounced } from '@/data/useDebounced';
import { usePrice } from '@/data/usePrices';
import { system } from '@/data/system';
import { swapSpendable } from '@/state/derived';
import { transferCall } from '@/wallet/transfer';
import { useGrantDelegation } from '@/auth/useGrantDelegation';
import { formatEther, type Address } from 'viem';
import { isSolana } from '@/chain';

/*
 * Native SOL, sendable on the Solana build (2026-09-26) for Return funds. It is not on `/market/watchable` — that list
 * is mints — so it is added here, spelled the way `/wallet/tokens` spells it. A send of SOL leaves this much behind, so
 * the wallet can still pay for the transactions that follow it.
 */
const SOL_TOKEN = { symbol: 'SOL', address: NATIVE_SOL, decimals: 9 } as const;

/** A link's amount, when it is a plain positive decimal; anything else opens the field empty. */
function linkedAmount(raw: string | string[] | undefined): string {
  const v = typeof raw === 'string' ? raw.trim() : '';
  return /^\d+(\.\d+)?$/.test(v) && Number(v) > 0 ? v : '';
}

export function useSendForm() {
  const book = useAllowlist();
  const {
    addresses,
    usable,
    pending,
    serverTime,
    loading: listLoading,
    error: listError,
  } = book;
  /*
   * A link can open Send prefilled (2026-09-26): `/send?to=…&asset=USDC|SOL&amount=…`, which Return funds uses. `to`
   * only ever PRESELECTS — the destination still has to be a usable address on the allowlist, checked below and again
   * by the executor before anything is signed. A `to` that is not usable selects nothing rather than falling back to
   * another address.
   */
  const params = useLocalSearchParams<{ to?: string; asset?: string; amount?: string }>();
  const linkedTo = typeof params.to === 'string' && params.to.trim() ? params.to.trim() : undefined;
  const [chosen, setChosen] = useState<string | undefined>(linkedTo);
  const [amount, setAmount] = useState(() => linkedAmount(params.amount));
  const { withdraw, busy, error, txHash } = useWithdraw();

  const balance = useAsync(() => repos.portfolio.balance(), []);
  /*
   * What can be sent (PLAN.md 3.11): the tokens this chain knows, at this chain's own addresses and decimals — asked,
   * never assumed. Send moved only USDC, with six decimals written into the hook. Native ETH is left out: this sends
   * ERC-20 transfers.
   */
  const listed = useAsync(() => system.watchable(), []);
  const [symbol, setSymbol] = useState(() => (isSolana && params.asset === 'SOL' ? 'SOL' : 'USDC'));
  const sendable: { symbol: string; address: string; decimals: number }[] = [
    ...(listed.data ?? []).filter((t) => t.symbol !== 'ETH'),
    ...(isSolana && listed.data ? [SOL_TOKEN] : []),
  ];
  const token = sendable.find((t) => t.symbol === symbol);
  // The wallet's SOL, read from its own account (2026-09-26): the portfolio balance lists cash and stocks, not gas.
  const solHeld = useAsync(
    async () => (isSolana ? ((await walletTokens()).tokens.find((t) => t.native)?.units ?? 0) : undefined),
    [],
  );

  // Cash for USDC and the chain's holding for anything else; undefined while it is unknown, never a zero.
  const held = symbol === 'SOL' ? solHeld.data : swapSpendable(balance.data, symbol);
  const heldLoading = symbol === 'SOL' ? solHeld.loading : balance.loading;
  /*
   * Only a usable address can be the destination. Chosen by address, not by position, so a list read
   * again — an address that became usable, or one removed elsewhere — cannot move the selection onto
   * a different card.
   */
  const entry = chosen ? usable.find((a) => sameAddress(a.address, chosen)) : usable[0];
  const linkedNotUsable = Boolean(linkedTo && chosen === linkedTo && !entry && !listLoading);
  const typed = Number(amount);
  const overBalance = held !== undefined && typed > held;
  // Never send the last of the SOL: it pays for every transaction after this one.
  const solShort = symbol === 'SOL' && held !== undefined && !overBalance && typed > held - SOL_FEE_RESERVE + 1e-9;

  const problem = useMemo(() => {
    if (listLoading) return undefined;
    // A list that could not be read says so once, where the list goes. Saying it here as well printed it twice.
    if (listError && addresses.length === 0) return undefined;
    if (addresses.length === 0) return 'Add an address first.';
    if (usable.length === 0) return 'No address is unlocked yet.';
    if (linkedNotUsable) return 'That address is not usable on your allowlist yet.';
    if (!entry) return 'Choose a destination.';
    if (!amount) return undefined;
    // A token list that could not be read says so once, where the pills go; one that did has pills to choose from.
    if (listed.data && !sendable.some((t) => t.symbol === symbol)) return 'Choose a token.';
    if (!(typed > 0)) return 'Enter an amount above zero.';
    if (overBalance) return 'More than you hold.';
    if (solShort) return `Leave ${SOL_FEE_RESERVE} SOL behind to pay network fees.`;
    return undefined;
  }, [listLoading, listError, addresses.length, usable.length, entry, linkedNotUsable, amount, listed.data, symbol, typed, overBalance, solShort]);

  /*
   * What the send costs you in gas (PLAN.md 3.13), asked of your own wallet, which pays it — nothing here goes
   * through the executor. Estimated for the transfer as built, once typing settles.
   */
  const { estimateFee } = useGrantDelegation();
  const solanaSigner = useSolanaSigner();
  const settledAmount = useDebounced(amount);
  const feeFor =
    token && entry && Number(settledAmount) > 0
      ? `${token.address}:${entry.address}:${settledAmount}`
      : '';
  const fee = useAsync(async () => {
    if (!feeFor || !token || !entry) return undefined;
    if (isSolana || isSolanaAddress(entry.address)) {
      /*
       * The fee the cluster quotes for THIS transfer (2026-09-19), and the rent to open the recipient's token account
       * when the transfer has to create it. This was a flat 5,000 lamports shown as $0.001 — a number nobody measured,
       * which left out the account-opening rent that is most of the cost of a first send.
       */
      if (!solanaSigner.address) return undefined;
      const conn = solanaConnection();
      const owner = new PublicKey(solanaSigner.address);
      if (token.address === NATIVE_SOL) {
        // Native SOL (2026-09-26): one System transfer, no token account to open.
        const tx = new Transaction().add(
          SystemProgram.transfer({ fromPubkey: owner, toPubkey: new PublicKey(entry.address), lamports: parseUnits(settledAmount, 9) }),
        );
        await prepareForSigning(conn, tx, owner);
        const feeLamports = (await conn.getFeeForMessage(tx.compileMessage(), 'confirmed')).value;
        return feeLamports === null ? undefined : { solanaLamports: feeLamports, opensAccount: false };
      }
      const mint = new PublicKey(token.address);
      const program = await tokenProgramOf(conn, mint);
      const mintInfo = await getMint(conn, mint, 'confirmed', program);
      let tx;
      try {
        tx = await buildSplTransfer({
          conn,
          owner,
          mint,
          destination: new PublicKey(entry.address),
          amountRaw: parseUnits(settledAmount, token.decimals),
          decimals: token.decimals,
        });
      } catch {
        return undefined;
      }
      await prepareForSigning(conn, tx, owner);
      const feeLamports = (await conn.getFeeForMessage(tx.compileMessage(), 'confirmed')).value;
      if (feeLamports === null) return undefined;
      const opensAccount = tx.instructions.length > 1;
      const rent = opensAccount ? await conn.getMinimumBalanceForRentExemption(getAccountLenForMint(mintInfo)) : 0;
      return { solanaLamports: feeLamports + rent, opensAccount };
    }
    let call: ReturnType<typeof transferCall>;
    try {
      call = transferCall(token, entry.address as Address, settledAmount);
    } catch {
      return undefined;
    }
    return estimateFee(call.to, call.data);
  }, [feeFor]);
  const { quote: ethPrice } = usePrice('WETH');
  const { quote: solPrice } = usePrice('SOL');
  const feeUsd =
    fee.data && 'solanaLamports' in fee.data
      ? solPrice?.price !== undefined
        ? (fee.data.solanaLamports / 1e9) * solPrice.price
        : undefined
      : fee.data && ethPrice?.price !== undefined
        ? Number(formatEther(fee.data.gas * fee.data.gasPrice)) * ethPrice.price
        : undefined;

  const ready = Boolean(entry) && typed > 0 && !overBalance && !solShort && Boolean(token);
  const signedOut = useSignedOut();

  /** Sign and send; the balances on screen are read again once it lands. */
  function send() {
    if (!token) return;
    void withdraw({ token, entry, allowlist: usable, amount }).then(
      () => {
        balance.reload();
        solHeld.reload();
      },
      () => undefined,
    );
  }

  return {
    addresses,
    usable,
    pending,
    serverTime,
    listLoading,
    listError,
    linkedTo,
    linkedNotUsable,
    setChosen,
    entry,
    amount,
    setAmount,
    symbol,
    setSymbol,
    sendable,
    listed,
    held,
    heldLoading,
    problem,
    fee,
    feeUsd,
    ready,
    busy,
    error,
    txHash,
    signedOut,
    send,
    /** Add a destination to the allowlist; it becomes usable after the executor's cooling-off. */
    addAddress: book.add,
    coolingOffHours: book.coolingOffHours,
  };
}
