import * as jupiter from './jupiter.js';
import * as pmamm from './pmamm.js';
import { PredictionError } from './shared.js';
export { jupiter, pmamm };
export function venueOf(value: string): 'jupiter' | 'pmamm' {
  if (value !== 'jupiter' && value !== 'pmamm')
    throw new PredictionError('Unknown prediction venue');
  return value;
}
