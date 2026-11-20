/**
 * XORR's marketplace fee on the Strategy Market (2026-11-20).
 *
 * Every fee a subscriber owes a creator is the creator's price, and XORR keeps a share of it: `XORR_MARKET_FEE_PCT`
 * percent (default 10, clamped to 0–50). The subscriber pays the price, nothing more; the creator nets the price less the
 * fee. The share in force when a fee accrues is written into that fee row's `basis`, so a later change of the setting
 * never rewrites what was already owed. Settlement pays the fee to `XORR_TREASURY_ADDRESS`, and refuses, by name, while
 * that is not set.
 */
import { PublicKey } from '@solana/web3.js';

export const DEFAULT_MARKET_FEE_PCT = 10;
export const MAX_MARKET_FEE_PCT = 50;

/** The marketplace's share of each creator fee, in percent. */
export function marketFeePct(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.XORR_MARKET_FEE_PCT;
  if (raw === undefined || raw.trim() === '') return DEFAULT_MARKET_FEE_PCT;
  const n = Number(raw);
  if (!Number.isFinite(n)) return DEFAULT_MARKET_FEE_PCT;
  return Math.min(MAX_MARKET_FEE_PCT, Math.max(0, n));
}

const r6 = (n: number) => Number(n.toFixed(6));

export type FeeSplit = { gross: number; marketFee: number; net: number; marketFeePct: number };

/** A creator fee split into XORR's share and the creator's. The two parts always add back to the gross. */
export function splitFee(gross: number, pct: number): FeeSplit {
  const g = r6(Math.max(0, gross));
  const marketFee = r6((g * pct) / 100);
  return { gross: g, marketFee, net: r6(g - marketFee), marketFeePct: pct };
}

/** The fee share a fee row was accrued under, or the current one for a row accrued before the share was recorded. */
export function pctOf(basis: unknown, current = marketFeePct()): number {
  const v = basis && typeof basis === 'object' ? (basis as Record<string, unknown>).marketFeePct : undefined;
  return typeof v === 'number' && Number.isFinite(v) ? v : current;
}

export class SetupRequired extends Error {
  readonly status = 503;
}

/** Where marketplace fees settle. Throws `SetupRequired` while it is unset or not a Solana address. */
export function treasuryAddress(env: NodeJS.ProcessEnv = process.env): string {
  const raw = env.XORR_TREASURY_ADDRESS?.trim();
  if (!raw) throw new SetupRequired('Setup required: XORR_TREASURY_ADDRESS is not set, so the marketplace fee has nowhere to settle. Nothing was prepared.');
  try {
    return new PublicKey(raw).toBase58();
  } catch {
    throw new SetupRequired('Setup required: XORR_TREASURY_ADDRESS is not a Solana address. Nothing was prepared.');
  }
}
