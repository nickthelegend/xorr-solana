/**
 * Paying the fees you owe a creator (2026-11-20): the executor builds the transfers unsigned — the creator's share to the
 * creator, XORR's marketplace fee to its treasury — and you sign them in your own wallet. The app broadcasts what you
 * signed, then asks the executor to read it back from the chain before it marks the fees settled. Nothing is ever sent
 * for you; a refusal at any step is said in the executor's words ("Setup required: XORR_TREASURY_ADDRESS", "BLOCKED …").
 */
import { useState } from 'react';
import { Buffer } from 'buffer';
import { apiReason } from '@/data/apiError';
import { useSolanaSigner } from '@/wallet/solanaSigner';
import { broadcastSigned, solanaConnection } from '@/wallet/solanaTx';
import { strategyMarket, type PreparedSettlement } from './api';

export type SettleState =
  | { phase: 'idle' }
  | { phase: 'preparing' }
  | { phase: 'signing'; prepared: PreparedSettlement }
  | { phase: 'settled'; signature: string; gross: number; marketFee: number; net: number }
  | { phase: 'failed'; message: string; prepared?: PreparedSettlement };

export function useSettle(onSettled: () => void) {
  const signer = useSolanaSigner();
  const [state, setState] = useState<SettleState>({ phase: 'idle' });

  async function settle(feeIds: string[]) {
    setState({ phase: 'preparing' });
    let prepared: PreparedSettlement;
    try {
      prepared = await strategyMarket.prepareSettlement(feeIds);
    } catch (e) {
      setState({ phase: 'failed', message: apiReason(e) ?? (e instanceof Error ? e.message : 'The executor did not prepare the payment.') });
      return;
    }
    setState({ phase: 'signing', prepared });
    try {
      const signedB64 = await signer.signPrepared(prepared.prepared.transaction);
      const signature = await broadcastSigned(solanaConnection(), new Uint8Array(Buffer.from(signedB64, 'base64')), {
        blockhash: prepared.prepared.blockhash,
        lastValidBlockHeight: prepared.prepared.lastValidBlockHeight,
      });
      const done = await strategyMarket.confirmSettlement(feeIds, signature);
      setState({ phase: 'settled', signature, gross: done.gross, marketFee: done.marketFee, net: done.net });
      onSettled();
    } catch (e) {
      setState({ phase: 'failed', prepared, message: apiReason(e) ?? (e instanceof Error ? e.message : 'The payment was not sent.') });
    }
  }

  return { state, settle, reset: () => setState({ phase: 'idle' }), walletReady: signer.ready };
}
