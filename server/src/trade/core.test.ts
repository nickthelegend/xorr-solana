import { describe, expect, it } from 'vitest';
import { Keypair, SystemProgram, TransactionMessage, VersionedTransaction } from '@solana/web3.js';
import { appliedReferralFee, feeConfig, feeLine } from './fees.js';
import { computeUnitLimit, MAX_COMPUTE_UNITS, priorityPrice, type PreparedTrade } from './pipeline.js';
import { signedTradeSignature } from './sender.js';
import bs58 from 'bs58';

describe('XORR referral configuration', () => {
  it('charges nothing and explicitly says 0% fee without a referral account', () => {
    expect(feeConfig({})).toEqual({ bps: 0 });
    expect(feeConfig({ XORR_FEE_BPS: '50' })).toEqual({ bps: 0 });
    expect(feeLine()).toMatchObject({ bps: 0, display: '0% fee', reason: 'referral_unset' });
  });
  const account = SystemProgram.programId.toBase58();
  it('defaults to 50 bps only with a valid referral account', () => {
    expect(feeConfig({ XORR_REFERRAL_ACCOUNT: account })).toEqual({ bps: 50, referralAccount: account });
    expect(feeConfig({ XORR_REFERRAL_ACCOUNT: account, XORR_FEE_BPS: '0' }).bps).toBe(0);
  });
  it.each(['-1', '1', '49', '256', '1.5', 'NaN', 'Infinity', ''])('rejects unsupported fee %s', (value) => {
    expect(() => feeConfig({ XORR_REFERRAL_ACCOUNT: account, XORR_FEE_BPS: value })).toThrow('XORR_FEE_BPS');
  });
  it('rejects an invalid address without repeating its contents', () => {
    expect(() => feeConfig({ XORR_REFERRAL_ACCOUNT: 'invalid' })).toThrow(/^Invalid XORR_REFERRAL_ACCOUNT$/);
  });
  it('does not claim collection from configuration alone', () => {
    expect(appliedReferralFee({ bps: 50, referralAccount: account }, {})).toMatchObject({ bps: 0, reason: 'not_applied' });
    expect(appliedReferralFee({ bps: 0 }, {})).toEqual(feeLine());
  });
});

describe('simulation budgets and recent fees', () => {
  it('adds 20% compute headroom and respects the network maximum', () => {
    expect(computeUnitLimit(100_001)).toBe(120_002);
    expect(computeUnitLimit(1_300_000)).toBe(MAX_COMPUTE_UNITS);
  });
  it.each([undefined, 0, -1, NaN, Infinity, 1.5, 1_400_001])('refuses missing or invalid CU %s', (units) => {
    expect(() => computeUnitLimit(units)).toThrow('compute units');
  });
  it('uses the 75th percentile and caps the total priority fee', () => {
    expect(priorityPrice([10, 0, 40, 30, 20], 120_000)).toBe(30);
    expect(priorityPrice([0, 0], 120_000)).toBe(1);
    expect(priorityPrice([Number.MAX_SAFE_INTEGER], MAX_COMPUTE_UNITS) * MAX_COMPUTE_UNITS / 1e6).toBeLessThanOrEqual(1_000_000);
    expect(() => priorityPrice([], 120_000)).toThrow('unavailable');
    expect(() => priorityPrice([NaN, -1], 120_000)).toThrow('unavailable');
  });
});

describe('wallet message and signature verification (real local cryptography, no broadcasts)', () => {
  for (const legacy of [false, true]) {
    it(`accepts only all valid signatures over the prepared ${legacy ? 'legacy' : 'v0'} message`, () => {
      const wallet = Keypair.generate();
      const blockhash = Keypair.generate().publicKey.toBase58();
      const message = new TransactionMessage({ payerKey: wallet.publicKey, recentBlockhash: blockhash,
        instructions: [SystemProgram.transfer({ fromPubkey: wallet.publicKey, toPubkey: wallet.publicKey, lamports: 0 })] });
      const unsigned = new VersionedTransaction(legacy ? message.compileToLegacyMessage() : message.compileToV0Message());
      const prepared: PreparedTrade = { transaction: Buffer.from(unsigned.serialize()).toString('base64'),
        blockhash, lastValidBlockHeight: 1, fee: feeLine(), computeUnits: 1, simulatedUnits: 1,
        microLamports: 0, priorityFeeLamports: 0, tipLamports: 0, transport: 'rpc' };
      expect(() => signedTradeSignature(unsigned.serialize(), prepared)).toThrow('valid wallet signatures');
      unsigned.sign([wallet]);
      expect(signedTradeSignature(unsigned.serialize(), prepared)).toBe(bs58.encode(unsigned.signatures[0]!));
      unsigned.signatures[0]![0] = unsigned.signatures[0]![0]! ^ 1;
      expect(() => signedTradeSignature(unsigned.serialize(), prepared)).toThrow('valid wallet signatures');
      unsigned.message.recentBlockhash = Keypair.generate().publicKey.toBase58();
      unsigned.sign([wallet]);
      expect(() => signedTradeSignature(unsigned.serialize(), prepared)).toThrow('different trade');
    });
  }
});
