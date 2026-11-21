import { describe, expect, it } from 'vitest';
import { freshPads, padLabel, signalBars, STALE_MS, upsertPad } from './scanList';

describe('Bluetooth scan list', () => {
  it('keeps one row per radio id with its latest signal, strongest first', () => {
    let list = upsertPad([], { id: 'AA:01', name: 'xorrpad', rssi: -80, seenAt: 1000 });
    list = upsertPad(list, { id: 'BB:02', name: 'xorrpad', rssi: -60, seenAt: 1000 });
    list = upsertPad(list, { id: 'AA:01', name: 'xorrpad', rssi: -50, seenAt: 1500 });
    expect(freshPads(list, 2000).map((p) => [p.id, p.rssi])).toEqual([
      ['AA:01', -50],
      ['BB:02', -60],
    ]);
  });
  it('drops a pad that stopped advertising and sorts an unknown signal last', () => {
    const list = [
      { id: 'old', name: 'xorrpad', rssi: -40, seenAt: 0 },
      { id: 'quiet', name: 'xorrpad', rssi: null, seenAt: 9000 },
      { id: 'near', name: 'xorrpad', rssi: -70, seenAt: 9000 },
    ];
    expect(freshPads(list, STALE_MS + 1).map((p) => p.id)).toEqual(['near', 'quiet']);
  });
  it('turns dBm into bars and names pads apart', () => {
    expect([-50, -60, -70, -90, null].map(signalBars)).toEqual([4, 3, 2, 1, 0]);
    expect(padLabel({ id: 'c3:9a:11:4f:2a:7e', name: 'xorrpad' })).toBe('xorrpad · 2A7E');
  });
});
