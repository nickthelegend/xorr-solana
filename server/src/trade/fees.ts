import { PublicKey } from '@solana/web3.js';

export type FeeLine = {
  label: 'XORR fee';
  bps: number;
  display: string;
  /** Raw units in mint; null until the venue has reported them. */
  amount: string | null;
  mint: string | null;
  reason: 'referral_unset' | 'disabled' | 'applied' | 'not_applied';
};

export function feeConfig(env: NodeJS.ProcessEnv = process.env): { bps: number; referralAccount?: string } {
  const referralAccount = env.XORR_REFERRAL_ACCOUNT?.trim();
  if (!referralAccount) return { bps: 0 };
  try { new PublicKey(referralAccount); } catch { throw new Error('Invalid XORR_REFERRAL_ACCOUNT'); }
  const rawBps = env.XORR_FEE_BPS ?? '50';
  const bps = Number(rawBps);
  // Swap V2's referral mechanism accepts 50–255 bps. Zero explicitly disables it.
  if (!/^\d+$/.test(rawBps) || !Number.isInteger(bps) || (bps !== 0 && (bps < 50 || bps > 255))) {
    throw new Error('XORR_FEE_BPS must be 0 or a whole number from 50 to 255');
  }
  return { bps, referralAccount };
}

export function feeLine(bps = 0, amount: string | null = null, mint: string | null = null,
  reason: FeeLine['reason'] = 'referral_unset'): FeeLine {
  return { label: 'XORR fee', bps, display: `${bps / 100}% fee`, amount, mint, reason };
}

/** Configuration is a request, not proof of collection. Require the venue's acknowledgement. */
export function appliedReferralFee(config: ReturnType<typeof feeConfig>, response: {
  referralAccount?: string; feeBps?: number; feeMint?: string;
  platformFee?: { amount: string; feeBps: number; feeMint?: string } | null;
}): FeeLine {
  if (!config.referralAccount) return feeLine();
  if (!config.bps) return feeLine(0, '0', null, 'disabled');
  if (response.referralAccount !== config.referralAccount || response.feeBps !== config.bps ||
      !response.platformFee || !/^\d+$/.test(response.platformFee.amount) ||
      BigInt(response.platformFee.amount) === 0n || !(response.feeMint ?? response.platformFee.feeMint)) {
    return feeLine(0, '0', null, 'not_applied');
  }
  return feeLine(config.bps, response.platformFee.amount,
    response.feeMint ?? response.platformFee.feeMint!, 'applied');
}
