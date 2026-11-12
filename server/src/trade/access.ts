import { gate } from '../venues/predict/compliance.js';
import { PredictionError } from '../venues/predict/shared.js';
export type TradeAccess = { country?: string; predictionEligibility?: boolean };
/** A Jupiter order retains its eligibility requirement across every shared sender entry point. */
export function assertTradeAccess(predictionVenue: 'jupiter' | undefined, access?: TradeAccess) {
  if (!predictionVenue) return;
  gate(predictionVenue, access?.country);
  if (!access?.predictionEligibility)
    throw new PredictionError('Jupiter eligibility acceptance required before submission', 403);
}
