import { describe, expect, it } from 'vitest';
import { Keypair, SystemProgram, TransactionMessage, VersionedTransaction } from '@solana/web3.js';
import { appliedReferralFee, feeConfig, feeLine } from './fees.js';
import { computeUnitLimit, MAX_COMPUTE_UNITS, priorityPrice, type PreparedTrade } from './pipeline.js';
import { signedTradeSignature } from './sender.js';
import bs58 from 'bs58';
import { registerTrade } from './orders.js';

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
  it('requires matching referral, total fee rate, fee mint, and a positive reported amount', () => {
    const config = { bps: 50, referralAccount: account };
    // Input validation only; no API is replaced and no transaction/fill is invented.
    const fields = { referralAccount: account, feeBps: 50, feeMint: account, platformFee: { amount: '1', feeBps: 50 } };
    expect(appliedReferralFee(config, fields)).toMatchObject({ bps: 50, amount: '1', reason: 'applied' });
    expect(appliedReferralFee(config, { ...fields, referralAccount: undefined }).bps).toBe(0);
    expect(appliedReferralFee(config, { ...fields, feeBps: 10 }).bps).toBe(0);
    expect(appliedReferralFee(config, { ...fields, feeMint: undefined }).bps).toBe(0);
    expect(appliedReferralFee(config, { ...fields, platformFee: { amount: '0', feeBps: 50 } }).bps).toBe(0);
  });
});

describe('simulation budgets and recent fees', () => {
  it('adds 20% compute headroom and respects the network maximum', () => {
    expect(computeUnitLimit(100_001)).toBe(120_002);
    expect(computeUnitLimit(1_300_000)).toBe(MAX_COMPUTE_UNITS);
  });
  it('takes a larger margin for order-book matching, never less than 20% or above 4x', () => {
    expect(computeUnitLimit(100_000, 2.5)).toBe(250_000);
    expect(computeUnitLimit(800_000, 2.5)).toBe(MAX_COMPUTE_UNITS);
    expect(() => computeUnitLimit(100_000, 1.1)).toThrow('compute margin');
    expect(() => computeUnitLimit(100_000, 5)).toThrow('compute margin');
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
  it('requires every signer and binds the trade handle to the wallet', async () => {
    const payer = Keypair.generate();
    const second = Keypair.generate();
    const blockhash = Keypair.generate().publicKey.toBase58();
    const transaction = new VersionedTransaction(new TransactionMessage({ payerKey: payer.publicKey, recentBlockhash: blockhash,
      instructions: [SystemProgram.transfer({ fromPubkey: second.publicKey, toPubkey: payer.publicKey, lamports: 0 })],
    }).compileToV0Message());
    const prepared: PreparedTrade = { transaction: Buffer.from(transaction.serialize()).toString('base64'),
      blockhash, lastValidBlockHeight: 1, fee: feeLine(), computeUnits: 1, simulatedUnits: 1,
      microLamports: 0, priorityFeeLamports: 0, tipLamports: 0, transport: 'rpc' };
    transaction.sign([payer]);
    expect(() => signedTradeSignature(transaction.serialize(), prepared)).toThrow('valid wallet signatures');
    transaction.sign([second]);
    expect(signedTradeSignature(transaction.serialize(), prepared)).toBe(bs58.encode(transaction.signatures[0]!));
    await expect(registerTrade(second.publicKey.toBase58(), prepared)).rejects.toThrow('payer does not match');
    // Binding the stored handle to its wallet reads Postgres: trade/prepared-orders.live.test.ts
    // ("binds this two-signer handle to the wallet that prepared it").
  });
});
