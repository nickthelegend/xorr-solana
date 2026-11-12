/**
 * The getting-started card on the phone's Home (2026-11-13): the five first steps, each ticked from real state, the
 * next one to do drawn as the card's action, and a dismiss. Gone once every step is done.
 */
import React from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { Icon } from '@/design/Icon';
import { Press, SheetCard, Text, colors, radius, size, space } from '@/ui';
import type { useChecklist } from './useChecklist';

export function GettingStarted({ list }: { list: ReturnType<typeof useChecklist> }) {
  const router = useRouter();
  if (!list.open) return null;
  const next = list.steps.find((s) => !s.done);
  return (
    <SheetCard padding={space.s16} style={{ gap: space.s12 }} testID="getting-started">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10 }}>
        <View style={{ flex: 1, gap: space.s2 }}>
          <Text variant="cardTitleLg">Get started</Text>
          <Text variant="secondarySm" color={colors.ink55}>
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
            style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: s.done ? colors.accent : colors.control }}
          />
        ))}
      </View>
      {list.steps.map((s) => (
        <Press
          key={s.key}
          accessibilityRole="button"
          accessibilityLabel={`${s.title}${s.done ? ', done' : ''}`}
          accessibilityState={{ checked: s.done }}
          onPress={() => router.push(s.action.href as never)}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: size.hit }}
        >
          <View
            style={{
              width: 22,
              height: 22,
              borderRadius: radius.full,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: s.done ? colors.accent : 'transparent',
              borderWidth: s.done ? 0 : 1.5,
              borderColor: colors.ink28,
            }}
          >
            {s.done ? <Icon name="check" size={13} color={colors.accentInk} strokeWidth={2.4} /> : null}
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
            <Text variant="control" color={s === next ? colors.accent : colors.ink45}>
              {s.action.label}
            </Text>
          )}
        </Press>
      ))}
    </SheetCard>
  );
}
