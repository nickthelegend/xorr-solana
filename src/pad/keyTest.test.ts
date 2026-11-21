import { describe, expect, it } from 'vitest';
import { isLit, LIT_MS, PAD_ACTIONS, PAD_ROWS, pressedAction } from './keyTest';

describe('pad key test', () => {
  it('lays out the 14 caps and the knob slot', () => {
    expect(PAD_ROWS.flat().filter(Boolean)).toHaveLength(14);
    expect(PAD_ACTIONS.has('buy') && PAD_ACTIONS.has('kill') && PAD_ACTIONS.has('mic')).toBe(true);
  });
  it('maps key-down records, context keys and the first voice frame to a cap', () => {
    expect(pressedAction({ type: 'key', id: 'k1', action: 'buy', edge: 'down' })).toBe('buy');
    expect(pressedAction({ type: 'key', id: 'k2', action: 'flatten:yes', edge: 'down' })).toBe('yes');
    expect(pressedAction({ type: 'key', id: 'k3', action: 'predict:close', edge: 'down' })).toBe('predict');
    expect(pressedAction({ type: 'voice', seq: 0 })).toBe('mic');
    expect(pressedAction({ type: 'voice', seq: 3 })).toBeNull();
    expect(pressedAction({ type: 'hello' })).toBeNull();
  });
  it('lights a cap briefly after its press', () => {
    expect(isLit('yes', { yes: 1000 }, 1000 + LIT_MS - 1)).toBe(true);
    expect(isLit('yes', { yes: 1000 }, 1000 + LIT_MS)).toBe(false);
    expect(isLit('no', { yes: 1000 }, 1001)).toBe(false);
  });
});
