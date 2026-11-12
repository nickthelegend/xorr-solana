/**
 * One bar split by asset class, the share of each drawn to scale (2026-11-13). Categorical colours from the allocation
 * palette, never the green and red that mean profit and loss. Shared by the phone and the desktop Portfolio.
 */
import React from 'react';
import { View } from 'react-native';
import { allocationPalette, colors } from '@/ui';
import type { AssetClass, ClassKey } from './useAllocation';

const ORDER: ClassKey[] = ['cash', 'stocks', 'memes', 'predictions', 'sol', 'perps'];

export function classColor(key: ClassKey): string {
  return allocationPalette[ORDER.indexOf(key) % allocationPalette.length]!;
}

export function AllocationBar({
  classes,
  total,
  height = 12,
}: {
  classes: readonly AssetClass[];
  total: number;
  height?: number;
}) {
  const parts = classes.filter((c) => c.value != null && c.value > 0);
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={
        total > 0
          ? parts.map((c) => `${c.label} ${Math.round((c.value! / total) * 100)}%`).join(', ')
          : 'Nothing held yet'
      }
      style={{
        flexDirection: 'row',
        height,
        borderRadius: height / 2,
        overflow: 'hidden',
        backgroundColor: colors.control,
        gap: total > 0 ? 2 : 0,
      }}
    >
      {total > 0
        ? parts.map((c) => (
            <View key={c.key} style={{ flex: c.value! / total, backgroundColor: classColor(c.key) }} />
          ))
        : null}
    </View>
  );
}
