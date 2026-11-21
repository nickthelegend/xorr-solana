/**
 * The key test: the pad's 14 caps as you see them from the front (xorrpad firmware `agents.h` KEYMAP, placed by the
 * CAD's key positions), and which one the last `key` record from the pad belongs to. MIC has no action of its own; it
 * lights on the first voice frame the pad streams while it is held.
 */
export type PadKey = { action: string; label: string; wide?: boolean };

/** Four rows, back to front. The empty slot top left is the knob. */
export const PAD_ROWS: readonly (readonly (PadKey | null)[])[] = [
  [null, { action: 'dca', label: 'DCA' }, { action: 'grid', label: 'GRID' }, { action: 'momentum', label: 'MOMENTUM' }],
  [
    { action: 'rebalance', label: 'REBALANCE' },
    { action: 'yield', label: 'YIELD' },
    { action: 'risk', label: 'RISK' },
    { action: 'base', label: 'SCAN' },
  ],
  [
    { action: 'buy', label: 'BUY' },
    { action: 'sell', label: 'SELL' },
    { action: 'yes', label: 'YES' },
    { action: 'no', label: 'NO' },
  ],
  [{ action: 'portfolio', label: 'PORTFOLIO' }, { action: 'mic', label: 'MIC', wide: true }, { action: 'kill', label: 'KILL' }],
];

export const PAD_ACTIONS = new Set(PAD_ROWS.flat().flatMap((k) => (k ? [k.action] : [])));

/** The action a pad record presses, or null for records that are not a key going down. */
export function pressedAction(record: { type?: unknown; action?: unknown; edge?: unknown; seq?: unknown; [field: string]: unknown }): string | null {
  if (record.type === 'key' && record.edge === 'down' && typeof record.action === 'string' && record.action) {
    // Context presses name the screen first: "flatten:yes" is the YES cap; "predict:close" has no cap of its own.
    const [head, tail] = record.action.split(':');
    return tail && PAD_ACTIONS.has(tail) ? tail : head || null;
  }
  if (record.type === 'voice' && record.seq === 0) return 'mic';
  return null;
}

/** How long a cap stays lit after its press arrives. */
export const LIT_MS = 900;

export function isLit(action: string, presses: Record<string, number>, now: number): boolean {
  const at = presses[action];
  return at !== undefined && now - at < LIT_MS;
}
