/**
 * The getting-started card on the phone's Home (2026-11-13): the five first steps, each ticked from real state, the
 * next one to do drawn as the card's action, and a dismiss. Gone once every step is done.
 */
import React from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { Icon } from '@/design/Icon';
import { Press, Text, colors, divider, radius, size, space } from '@/ui';
import type { useChecklist } from './useChecklist';

export function GettingStarted({ list }: { list: ReturnType<typeof useChecklist> }) {
  const router = useRouter();
  if (!list.open) return null;
  const next = list.steps.find((s) => !s.done);
  return (
    <View style={{ gap: space.s14 }} testID="getting-started">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10 }}>
        <View style={{ flex: 1, gap: space.s4 }}>
          <Text variant="sheetTitle">Get started</Text>
          <Text variant="secondary" color={colors.ink55}>
            {`${list.done} of ${list.steps.length} done`}
          </Text>
        </View>
        <Press
          accessibilityRole="button"
          accessibilityLabel="Dismiss getting started"
          hitHeight={size.hit}
          hitWidth={size.hit}
          onPress={() => void list.dismiss()}
        >
          <Icon name="close" size={16} color={colors.ink45} />
        </Press>
      </View>
      <View style={{ flexDirection: 'row', gap: space.s4 }}>
        {list.steps.map((s) => (
          <View
            key={s.key}
            style={{ flex: 1, height: 3, borderRadius: 2, backgroundColor: s.done ? colors.accent : colors.switchOff }}
          />
        ))}
      </View>
      <View>
      {list.steps.map((s, i) => (
        <Press
          key={s.key}
          accessibilityRole="button"
          accessibilityLabel={`${s.title}${s.done ? ', done' : ''}`}
          accessibilityState={{ checked: s.done }}
          onPress={() => router.push(s.action.href as never)}
          style={[
            { flexDirection: 'row', alignItems: 'center', gap: space.s14, minHeight: size.row, paddingVertical: space.s12 },
            i === list.steps.length - 1 ? null : divider,
          ]}
        >
          {/* The reference's checkbox: a rounded square, filled lavender with a deep-ink tick once done. */}
          <View
            style={{
              width: 22,
              height: 22,
              borderRadius: radius.glyph,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: s.done ? colors.accent : colors.control,
              borderWidth: s.done ? 0 : 1,
              borderColor: colors.ghostBorder,
            }}
          >
            {s.done ? <Icon name="check" size={13} color={colors.accentInk} strokeWidth={2.6} /> : null}
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              variant="rowPrimary"
              color={s.done ? colors.ink45 : colors.ink}
              style={s.done ? { textDecorationLine: 'line-through' } : undefined}
            >
              {s.title}
            </Text>
            {s === next ? (
              <Text variant="secondarySm" color={colors.ink55}>
                {s.detail}
              </Text>
            ) : null}
          </View>
          {s.done ? null : (
            <Text variant="control" color={s === next ? colors.accent : colors.ink55}>
              {s.action.label}
            </Text>
          )}
        </Press>
      ))}
      </View>
    </View>
  );
}
