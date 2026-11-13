/**
 * The person's own signature on a Solana transaction — iOS and Android (2026-09-19). See `solanaSigner.web.ts`.
 *
 * Privy's Expo SDK keeps the embedded Solana wallet in its secure enclave flow; its provider signs a web3.js
 * `Transaction` and hands it back signed. The app broadcasts it to the cluster this build settles on.
 */
import { useCallback } from 'react';
import { Buffer } from 'buffer';
import bs58 from 'bs58';
import { PublicKey, type Transaction, VersionedTransaction } from '@solana/web3.js';
import { useEmbeddedSolanaWallet } from '@privy-io/expo';
import {
  SIGN_ATTEMPTS,
  broadcastSigned,
  isStaleBlockhash,
  prepareForSigning,
  solanaConnection,
  untilFresh,
  type Prepared,
} from './solanaTx';

export type SolanaSigner = {
  address?: string;
  ready: boolean;
  /** Privy's own word for where the wallet is (`connecting`, `needs-recovery`, …), so a wait can say what it waits on. */
  status?: string;
  /** What Privy said when the wallet failed to load — shown, not swallowed, so a stuck wallet says why. */
  error?: string;
  /** Pass `prepared` for a transaction the executor built and co-signed; see solanaSigner.web.ts. */
  signAndSend: (tx: Transaction, prepared?: Prepared) => Promise<string>;
  /** Sign the exact simulated v0 message; the shared server sender broadcasts it. */
  signPrepared: (base64: string) => Promise<string>;
  signVenueMessage: (base64: string) => Promise<string>;
  /**
   * Sign a venue co-signed transaction exactly as built (Jupiter Perps /v2, Phoenix registration): the wallet is the fee
   * payer in the first slot, which must still be empty; the venue's own slots may already be signed and are kept.
   */
  signCosigned: (base64: string) => Promise<string>;
};

export function useSolanaSigner(): SolanaSigner {
  const solana = useEmbeddedSolanaWallet();
  const wallet = solana.wallets?.[0];
  const address = wallet?.address;

  const signAndSend = useCallback(
    async (tx: Transaction, already?: Prepared) => {
      if (!wallet || !address) throw new Error('Your wallet is not ready yet. Give it a moment.');
      const conn = solanaConnection();
      const once = async () => {
        const prepared = already ?? (await prepareForSigning(conn, tx, new PublicKey(address)));
        const provider = await wallet.getProvider();
        const { signedTransaction } = await provider.request({
          method: 'signTransaction',
          params: { transaction: tx },
        });
        return broadcastSigned(conn, new Uint8Array(signedTransaction.serialize()), prepared);
      };
      /* Again with a fresh blockhash while the cluster says the old one aged out — see the web
       * signer for why. Never for a prepared transaction: that one is the executor's, and
       * re-stamping would void its signature. */
      return await untilFresh(once, isStaleBlockhash, already ? 1 : SIGN_ATTEMPTS);
    },
    [wallet, address],
  );

  const signPrepared = useCallback(
    async (base64: string) => {
      if (!wallet || !address) throw new Error('Your wallet is not ready yet.');
      const tx = VersionedTransaction.deserialize(Buffer.from(base64, 'base64'));
      if (
        tx.message.staticAccountKeys[0]?.toBase58() !== address ||
        tx.message.header.numRequiredSignatures !== 1 ||
        tx.signatures.some((s) => s.some((b) => b !== 0))
      )
        throw new Error('Trade signer does not match your wallet.');
      const provider = await wallet.getProvider();
      const { signedTransaction } = await provider.request({
        method: 'signTransaction',
        params: { transaction: tx },
      });
      return Buffer.from(signedTransaction.serialize()).toString('base64');
    },
    [wallet, address],
  );

  const signCosigned = useCallback(
    async (base64: string) => {
      if (!wallet || !address) throw new Error('Your wallet is not ready yet.');
      const tx = VersionedTransaction.deserialize(Buffer.from(base64, 'base64'));
      if (tx.message.staticAccountKeys[0]?.toBase58() !== address || tx.signatures[0]?.some((b) => b !== 0))
        throw new Error('Venue transaction does not name your wallet as its payer.');
      const provider = await wallet.getProvider();
      const { signedTransaction } = await provider.request({
        method: 'signTransaction',
        params: { transaction: tx },
      });
      return Buffer.from(signedTransaction.serialize()).toString('base64');
    },
    [wallet, address],
  );

  return {
    signCosigned,
    signVenueMessage: async (base64: string) => {
      if (!wallet || !address) throw new Error('Your wallet is not ready yet.');
      const provider = await wallet.getProvider();
      const result = await provider.request({ method: 'signMessage', params: { message: base64 } });
      return bs58.encode(Buffer.from(result.signature, 'base64'));
    },
    signPrepared,
    address,
    ready: solana.status === 'connected' && !!wallet,
    status: solana.status,
    error: solana.status === 'error' ? solana.error : undefined,
    signAndSend,
  };
}
