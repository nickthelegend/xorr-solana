import { describe, expect, it } from 'vitest';
import { PublicKey, TransactionMessage, VersionedTransaction } from '@solana/web3.js';
import { assertUnsigned, slippage, triggers, walletKey } from './shared.js';
import { SENDER_TIP_ACCOUNT } from '../../trade/pipeline.js';

// Public addresses and local messages; no signer material or external API substitutions.
describe('perps signing and input boundaries', () => {
  const owner = SENDER_TIP_ACCOUNT.toBase58();
  it('requires an explicit on-curve public wallet', () => {
    expect(() => walletKey(undefined, 'PHOENIX_AUTHORITY')).toThrow(
      'Setup required: PHOENIX_AUTHORITY',
    );
    expect(() => walletKey('not a key', 'PHOENIX_AUTHORITY')).toThrow('invalid wallet');
    const [pda] = PublicKey.findProgramAddressSync([Buffer.from('perps')], PublicKey.default);
    expect(() => walletKey(pda.toBase58(), 'PHOENIX_AUTHORITY')).toThrow('on-curve');
    expect(walletKey(owner, 'PHOENIX_AUTHORITY')).toBe(owner);
  });
  it('rejects wrong payers and already-signed messages', () => {
    const tx = new VersionedTransaction(
      new TransactionMessage({
        payerKey: SENDER_TIP_ACCOUNT,
        recentBlockhash: PublicKey.default.toBase58(),
        instructions: [],
      }).compileToV0Message(),
    );
    expect(() => assertUnsigned(tx, owner)).not.toThrow();
    expect(() => assertUnsigned(tx, PublicKey.default.toBase58())).toThrow('only the owner');
    tx.signatures[0]![0] = 1;
    expect(() => assertUnsigned(tx, owner)).toThrow('unsigned');
  });
  it('bounds slippage instead of allowing an unbounded close', () => {
    expect(slippage()).toBe(100);
    for (const invalid of [-1, 1001, 0.5, NaN, Infinity]) expect(() => slippage(invalid)).toThrow();
  });
  it('places TP/SL on the correct sides of the current mark', () => {
    expect(
      triggers({ takeProfit: 110, stopLoss: 90 }, 'long', 100).map((l) => l.requestType),
    ).toEqual(['tp', 'sl']);
    expect(triggers({ takeProfit: 90, stopLoss: 110 }, 'short', 100)).toHaveLength(2);
    for (const side of ['long', 'short'] as const) {
      expect(() => triggers({}, side, 100)).toThrow('required');
      expect(() => triggers({ stopLoss: 100 }, side, 100)).toThrow('invalid');
      expect(() => triggers({ takeProfit: NaN }, side, 100)).toThrow('invalid');
    }
  });
});
