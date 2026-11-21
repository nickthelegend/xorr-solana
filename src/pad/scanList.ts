/**
 * The Bluetooth scan list: every advertising xorrpad heard, with its latest signal strength. A pad that stops
 * advertising drops off after `STALE_MS`, so the list only ever shows pads that are really nearby now.
 */
export type FoundPad = { id: string; name: string; rssi: number | null; seenAt: number };

export const STALE_MS = 8000;

export function upsertPad(list: FoundPad[], pad: FoundPad): FoundPad[] {
  const rest = list.filter((p) => p.id !== pad.id);
  return [...rest, pad];
}

/** Drop pads not heard for `STALE_MS`, strongest signal first (an unknown signal sorts last). */
export function freshPads(list: FoundPad[], now: number): FoundPad[] {
  return list
    .filter((p) => now - p.seenAt <= STALE_MS)
    .sort((a, b) => (b.rssi ?? -999) - (a.rssi ?? -999) || a.id.localeCompare(b.id));
}

/** 0–4 bars from an RSSI in dBm: −55 and stronger is four bars, −85 and weaker one, no reading none. */
export function signalBars(rssi: number | null | undefined): 0 | 1 | 2 | 3 | 4 {
  if (rssi === null || rssi === undefined || !Number.isFinite(rssi)) return 0;
  if (rssi >= -55) return 4;
  if (rssi >= -67) return 3;
  if (rssi >= -78) return 2;
  return 1;
}

/** "xorrpad · 3F2A": the advertised name plus the last four characters of the radio id, so two pads read apart. */
export function padLabel(pad: Pick<FoundPad, 'id' | 'name'>): string {
  const tail = pad.id.replace(/[^A-Za-z0-9]/g, '').slice(-4).toUpperCase();
  return tail ? `${pad.name} · ${tail}` : pad.name;
}
