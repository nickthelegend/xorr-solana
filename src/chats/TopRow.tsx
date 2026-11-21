/**
 * "At the top" (2026-11-21): your agents and clubs as round faces in one sideways row, like Telegram's stories. A club
 * with a call you have not opened, or an agent that said something new, wears the lavender ring.
 */
import React from 'react';
import { ScrollView, View } from 'react-native';
import { Press, Text, colors, radius, space } from '@/ui';
import { countLabel } from './rows';

export type TopItem = {
  key: string;
  label: string;
  face: (size: number) => React.ReactNode;
  ring: boolean;
  count?: number;
  onPress: () => void;
};

const FACE = 58;
const RING = 2.5;
const GAP = 3;

export function TopRow({ items }: { items: readonly TopItem[] }) {
  if (!items.length) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: space.s14, paddingHorizontal: space.gutter, paddingVertical: space.s4 }}
    >
      {items.map((it) => {
        const outer = FACE + 2 * (RING + GAP);
        return (
          <Press
            key={it.key}
            accessibilityRole="button"
            accessibilityLabel={`${it.label}${it.ring ? ', new call' : ''}${it.count ? `, ${it.count} unread` : ''}`}
            onPress={it.onPress}
            style={{ width: outer + space.s4, alignItems: 'center', gap: space.s6 }}
          >
            <View
              style={{
                width: outer,
                height: outer,
                borderRadius: outer / 2,
                borderWidth: RING,
                borderColor: it.ring ? colors.accent : colors.hairlineStrong,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {it.face(FACE)}
              {it.count ? (
                <View
                  style={{
                    position: 'absolute',
                    top: -RING,
                    right: -RING,
                    minWidth: 20,
                    height: 20,
                    paddingHorizontal: space.s4,
                    borderRadius: radius.full,
                    borderWidth: 2,
                    borderColor: colors.bg,
                    backgroundColor: colors.accent,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text variant="label" color={colors.accentInk}>
                    {countLabel(it.count)}
                  </Text>
                </View>
              ) : null}
            </View>
            <Text variant="label" color={it.ring ? colors.ink : colors.ink55} numberOfLines={1} style={{ maxWidth: outer + space.s4 }}>
              {it.label}
            </Text>
          </Press>
        );
      })}
    </ScrollView>
  );
}
