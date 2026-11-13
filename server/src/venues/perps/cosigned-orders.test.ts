/**
 * Offline checks of the venue co-signed transport: the wallet must sign the reviewed message
 * unchanged. A throwaway local key stands in for the wallet; nothing touches a network.
 */
import { describe, expect, it } from 'vitest';
import {
  Keypair,
  PublicKey,
  SystemProgram,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js';
import { checkSigned, COSIGN_ENDPOINTS, type CosignedCandidate } from './cosigned-orders.js';

const wallet = Keypair.generate(),
  venueKey = Keypair.generate();
function venueTx(lamports: number) {
  // Two required signers, wallet first (fee payer), like Jupiter /v2 and Phoenix registration.
  return new VersionedTransaction(
    new TransactionMessage({
      payerKey: wallet.publicKey,
      recentBlockhash: PublicKey.default.toBase58(),
      instructions: [
        SystemProgram.transfer({
          fromPubkey: wallet.publicKey,
          toPubkey: venueKey.publicKey,
          lamports,
        }),
        SystemProgram.transfer({
          fromPubkey: venueKey.publicKey,
          toPubkey: wallet.publicKey,
          lamports: 1,
        }),
      ],
    }).compileToV0Message(),
  );
}
const candidate = (tx: VersionedTransaction): CosignedCandidate => ({
  signing: 'cosigned',
  venue: 'jupperps',
  signWith: wallet.publicKey.toBase58(),
  transaction: Buffer.from(tx.serialize()).toString('base64'),
  coSigners: [venueKey.publicKey.toBase58()],
  submit: {},
  expiresAt: Date.now() + 30_000,
  computeUnits: 1,
  simulation: { sigVerify: false, ok: true, unitsConsumed: 1 },
  action: 'increase-position',
});

describe('venue co-signed transactions', () => {
  it('accepts only the reviewed message with a valid wallet signature', () => {
    const reviewed = venueTx(5);
    const c = candidate(reviewed);
    const signed = VersionedTransaction.deserialize(Buffer.from(c.transaction, 'base64'));
    signed.sign([wallet]);
    expect(checkSigned(c, Buffer.from(signed.serialize()).toString('base64'))).toBeTruthy();

    const altered = venueTx(6);
    altered.sign([wallet]);
    expect(() => checkSigned(c, Buffer.from(altered.serialize()).toString('base64'))).toThrow(
      'differs',
    );
    expect(() => checkSigned(c, c.transaction)).toThrow('signature');
    const wrongKey = VersionedTransaction.deserialize(Buffer.from(c.transaction, 'base64'));
    wrongKey.signatures[0] = venueTx(5).signatures[0]!.map((_, i) => i);
    expect(() => checkSigned(c, Buffer.from(wrongKey.serialize()).toString('base64'))).toThrow(
      'signature',
    );
  });
  it('submits only to the documented venue endpoints', () => {
    expect(COSIGN_ENDPOINTS).toEqual({
      jupperps: 'https://perps-api.jup.ag/v2/transaction/execute',
      phoenix: 'https://perp-api.phoenix.trade/v1/exchange/send-register-ixs',
    });
  });
});
