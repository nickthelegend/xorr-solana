/**
 * Getting started on the phone's Home (2026-11-13; folded to one row 2026-11-18, LAYOUT-BLUEPRINT §1 block 4).
 *
 * The five first steps, each ticked from real state. On Home they take one 64pt row, a segmented progress bar over
 * "Get started · 2 of 5" with the next step's button on the right, so the first screen still shows the market. Tapping
 * the row opens all five steps in a sheet, with the dismiss. Gone once every step is done or it is dismissed.
 */
import React, { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { Icon } from '@/design/Icon';
import { Press, Sheet, Text, colors, divider, radius, size, space } from '@/ui';
import type { useChecklist } from './useChecklist';

export function GettingStarted({ list }: { list: ReturnType<typeof useChecklist> }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  if (!list.open) return null;
  const next = list.steps.find((s) => !s.done);
  return (
    <>
      <Press
        testID="getting-started"
        accessibilityRole="button"
        accessibilityLabel={`Get started, ${list.done} of ${list.steps.length} done. Open the steps`}
        onPress={() => setOpen(true)}
        style={[{ minHeight: size.listRow, flexDirection: 'row', alignItems: 'center', gap: space.s12 }, divider]}
      >
        <View style={{ flex: 1, gap: space.s8 }}>
          <View style={{ flexDirection: 'row', gap: space.s4 }}>
            {list.steps.map((s) => (
              <View
                key={s.key}
                style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: s.done ? colors.accent : colors.switchOff }}
              />
            ))}
          </View>
          <Text variant="rowTitle">{`Get started · ${list.done} of ${list.steps.length}`}</Text>
        </View>
        {next ? (
          <Press
            testID="getting-started-next"
            accessibilityRole="button"
            accessibilityLabel={next.action.label}
            hitHeight={size.chipH}
            onPress={() => router.push(next.action.href as never)}
            style={{
              height: size.chipH,
              paddingHorizontal: space.s12,
              borderRadius: radius.tile,
              justifyContent: 'center',
              backgroundColor: colors.accentBg,
            }}
          >
            <Text variant="pill" color={colors.accent}>
              {next.action.label}
            </Text>
          </Press>
        ) : null}
      </Press>
      <Sheet
        visible={open}
        onClose={() => setOpen(false)}
        title="Get started"
        subtitle={`${list.done} of ${list.steps.length} done`}
        testID="getting-started-sheet"
      >
        <View>
          {list.steps.map((s, i) => (
            <Press
              key={s.key}
              accessibilityRole="button"
              accessibilityLabel={`${s.title}${s.done ? ', done' : ''}`}
              accessibilityState={{ checked: s.done }}
              onPress={() => {
                setOpen(false);
                router.push(s.action.href as never);
              }}
              style={[
                { flexDirection: 'row', alignItems: 'center', gap: space.s14, minHeight: size.listRow, paddingVertical: space.s10 },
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
                }}
              >
                {s.done ? <Icon name="check" size={13} color={colors.accentInk} strokeWidth={2.6} /> : null}
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
                <Text
                  variant="rowTitle"
                  color={s.done ? colors.ink55 : colors.ink}
                  style={s.done ? { textDecorationLine: 'line-through' } : undefined}
                >
                  {s.title}
                </Text>
                {s === next ? (
                  <Text variant="meta" numberOfLines={2}>
                    {s.detail}
                  </Text>
                ) : null}
              </View>
              {s.done ? null : (
                <Text variant="pill" color={s === next ? colors.accent : colors.ink55}>
                  {s.action.label}
                </Text>
              )}
            </Press>
          ))}
        </View>
        <Press
          testID="getting-started-dismiss"
          accessibilityRole="button"
          accessibilityLabel="Hide getting started"
          hitHeight={size.hit}
          onPress={() => {
            setOpen(false);
            void list.dismiss();
          }}
          style={{ alignSelf: 'center', marginTop: space.s16, paddingVertical: space.s8 }}
        >
          <Text variant="pill" color={colors.ink55}>
            Hide from Home
          </Text>
        </Press>
      </Sheet>
    </>
  );
}
