import { api } from '@/data/api';
import type { Order } from './model';
import type { VenueOnboarding } from './onboardingSteps';
export type Fee = { display: string; amount?: string | null; mint?: string | null };
export type Prepared = {
  tradeId: string;
  transaction: string;
  signing?: 'external' | 'message' | 'cosigned';
  messageToSign?: string;
  expiresAt?: number;
  simulation?: string;
  signWith: string;
  venue: string;
  fee: Fee;
  quote?: {
    fee?: number;
    openFeeUsd?: number | null;
    feeRaw?: string;
    liquidationPrice?: number | null;
    liquidationBasis?: string;
    collateralNote?: string;
    amountOutRaw?: string;
    minimumOutRaw?: string;
    outAmount?: string;
    inAmount?: string;
    venueFees?: string;
    order?: { estimatedTotalFeeUsd?: string };
  } | null;
  priorityFeeLamports: number;
  tipLamports: number;
  requiresClaim?: boolean;
  message?: string;
};
export type Receipt = { signature: string; timeToLandedMs: number; fee: Fee; transport: string };
export type MessageResult = {
  status: 'submitted' | 'unknown' | 'rejected' | 'reviewed';
  venue: string;
  clientOrderId: string;
  orderId?: string | null;
  message: string;
  fee?: Fee;
};
export type Compliance = {
  allowed: boolean;
  text: string;
  source: string;
  terms: string;
  eligibilitySource?: string;
};
export const eligibilityHeaders = (accepted: boolean) =>
  accepted ? { 'x-xorr-prediction-eligibility': 'accepted' } : undefined;
export const tradeApi = {
  sendMessage: (tradeId: string, signature: string) =>
    api.post<MessageResult>('/trade/message/send', { tradeId, signature }),
  messageStatus: (tradeId: string) =>
    api.get<MessageResult>(`/trade/message/status/${encodeURIComponent(tradeId)}`),
  prepare: (order: Order, accepted: boolean) =>
    api.post<Prepared>('/trade/prepare', order, undefined, eligibilityHeaders(accepted)),
  send: (tradeId: string, transaction: string, accepted: boolean) =>
    api.post<Receipt>(
      '/trade/send',
      { tradeId, transaction },
      undefined,
      eligibilityHeaders(accepted),
    ),
  status: (signature: string, cluster?: 'devnet' | 'mainnet-beta') =>
    api.get<{ status: 'pending' | 'confirmed' | 'failed'; receipt: Receipt | null }>(
      `/trade/status/${encodeURIComponent(signature)}${cluster === 'devnet' ? '?cluster=devnet' : ''}`,
    ),
  compliance: (venue: string, accepted: boolean) =>
    api.get<Compliance>(`/predict/${venue}/compliance`, eligibilityHeaders(accepted)),
};
export type PerpQuote = {
  entryPrice: number;
  fee: number;
  liquidationPrice: number | null;
  liquidationBasis: string;
  platformFee: Fee;
};
export type Comparison = {
  best: { venue: string; quote: PerpQuote } | null;
  /** With `owner`: the best venue this wallet can open on now (null when none can), and each venue's live onboarding. */
  bestReady?: { venue: string; quote: PerpQuote } | null;
  alternatives: {
    venue: string;
    ok: boolean;
    quote: PerpQuote | null;
    error?: string;
    onboarding?: VenueOnboarding | null;
  }[];
  basis: string;
};
