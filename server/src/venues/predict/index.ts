import * as jupiter from './jupiter.js';
import * as pmamm from './pmamm.js';
import * as triad from './triad.js';
import * as world from './world.js';
import { PredictionError } from './shared.js';
export { jupiter, pmamm, triad, world };
/** Every Solana mainnet prediction venue the /predict/:venue/* routes serve. */
export const venueIds = ['jupiter', 'pmamm', 'triad', 'world'] as const;
export type VenueId = (typeof venueIds)[number];
export function venueOf(value: string): VenueId {
  if (!(venueIds as readonly string[]).includes(value))
    throw new PredictionError('Unknown prediction venue');
  return value as VenueId;
}
