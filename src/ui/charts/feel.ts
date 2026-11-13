/** The phone's answer to each scrub feel (scrub.ts): an edge knocks hardest, a round level a notch above a point. */
import { detentTap, edgeTap, selectionTick } from '../haptics';
import type { ScrubFeel } from './scrub';

export function feelTick(feel: ScrubFeel): void {
  if (feel === 'edge') edgeTap();
  else if (feel === 'level') detentTap();
  else selectionTick();
}
