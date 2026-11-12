/**
 * Getting started on the desktop Home (2026-11-13): the five first steps across one panel, each ticked from real state
 * (`src/home/checklist.ts`), the next one drawn as the primary action, and a dismiss. Gone once every step is done.
 */
import React from 'react';
import { View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { Icon } from '@/design/Icon';
import { useChecklist } from '@/home/useChecklist';
import { colors } from '@/ui';
import { Btn, IconBtn, Panel, WText } from '../kit';
import { wcolor, wradius, wspace } from '../theme';

export function WebChecklist() {
  const router = useRouter();
  const list = useChecklist();
  if (!list.open) return null;
  const next = list.steps.find((s) => !s.done);
  return (
    <Panel
      testID="web-getting-started"
      title={
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x3 }}>
          <WText role="h2">Get started</WText>
          <WText role="small" color={colors.ink50}>{`${list.done} of ${list.steps.length} done`}</WText>
          <View style={{ flexDirection: 'row', gap: 3, width: 120 }}>
            {list.steps.map((s) => (
              <View
                key={s.key}
                style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: s.done ? colors.accent : colors.control }}
              />
            ))}
          </View>
        </View>
      }
      right={<IconBtn icon="close" label="Dismiss getting started" size={28} onPress={() => void list.dismiss()} />}
      bodyStyle={{ flexDirection: 'row', gap: wspace.x3 }}
    >
      {list.steps.map((s) => (
        <View
          key={s.key}
          style={{
            flex: 1,
            minWidth: 0,
            gap: wspace.x2,
            padding: wspace.x3,
            borderRadius: wradius.control,
            borderWidth: 1,
            borderColor: s === next ? colors.accent : wcolor.border,
            backgroundColor: s.done ? 'transparent' : colors.surfaceAlt,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2 }}>
            <View
              style={{
                width: 18,
                height: 18,
                borderRadius: 9,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: s.done ? colors.accent : 'transparent',
                borderWidth: s.done ? 0 : 1.5,
                borderColor: colors.ink28,
              }}
            >
              {s.done ? <Icon name="check" size={11} color={colors.accentInk} strokeWidth={2.6} /> : null}
            </View>
            <WText role="bodyStrong" color={s.done ? colors.ink45 : colors.ink} numberOfLines={1} style={{ flex: 1 }}>
              {s.title}
            </WText>
          </View>
          <WText role="small" color={colors.ink50} numberOfLines={3} style={{ minHeight: 48 }}>
            {s.done ? 'Done.' : s.detail}
          </WText>
          {s.done ? null : (
            <Btn
              size="sm"
              variant={s === next ? 'primary' : 'secondary'}
              label={s.action.label}
              onPress={() => router.push(s.action.href as Href)}
              style={{ alignSelf: 'flex-start' }}
            />
          )}
        </View>
      ))}
    </Panel>
  );
}
