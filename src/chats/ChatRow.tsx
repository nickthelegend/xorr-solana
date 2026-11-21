/**
 * One row of the chat list, Telegram's (2026-11-21): the face, the name with its badges and the time, then who said the
 * last thing and what, with the unread count on the right. Swipe left for Pin and Mute, swipe right for Read.
 */
import React, { useRef } from 'react';
import { View } from 'react-native';
import ReanimatedSwipeable, { type SwipeableMethods } from 'react-native-gesture-handler/ReanimatedSwipeable';
import { selectionTick } from '@/ui/haptics';
import { MiniBadge, Press, Text, colors, radius, space } from '@/ui';
import { MutedGlyph, PinGlyph, ReadGlyph } from './glyphs';
import { countLabel, type ChatRowModel } from './rows';

export const ROW_H = 76;
export const FACE = 56;
const ACTION_W = 74;

export type RowActions = {
  onPin?: () => void;
  onMute?: () => void;
  onRead?: () => void;
};

export function ChatRow({
  row,
  face,
  time,
  badge,
  onPress,
  actions,
  testID,
}: {
  row: ChatRowModel;
  face: React.ReactNode;
  time: string;
  badge?: string | null;
  onPress: () => void;
  actions?: RowActions;
  testID?: string;
}) {
  const swipe = useRef<SwipeableMethods>(null);
  const run = (f?: () => void) => () => {
    selectionTick();
    swipe.current?.close();
    f?.();
  };
  const pinned = row.pinnedAt != null;
  const body = (
    <Press
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${row.title}${row.unread ? `, ${row.unread} unread` : ''}${row.text ? `. ${row.who ? `${row.who}: ` : ''}${row.text}` : ''}`}
      onPress={onPress}
      style={{
        height: ROW_H,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.s12,
        paddingHorizontal: space.gutter,
        backgroundColor: colors.bg,
      }}
    >
      {face}
      <View style={{ flex: 1, minWidth: 0, alignSelf: 'stretch', justifyContent: 'center', gap: space.s4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
          <Text variant="rowTitle" numberOfLines={1} style={{ flexShrink: 1 }}>
            {row.title}
          </Text>
          {badge ? <MiniBadge label={badge} /> : null}
          {row.muted ? <MutedGlyph size={14} color={colors.ink55} /> : null}
          <View style={{ flex: 1 }} />
          <Text variant="label" color={row.unread && !row.muted ? colors.accent : colors.ink55}>
            {time}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
          <Text variant="meta" numberOfLines={1} style={{ flex: 1, minWidth: 0 }}>
            {row.who ? <Text variant="meta" color={colors.ink}>{`${row.who}: `}</Text> : null}
            <Text variant={row.isCall ? 'pill' : 'meta'} color={colors.ink55}>
              {row.text}
            </Text>
          </Text>
          {row.unread ? (
            <View
              style={{
                minWidth: 22,
                height: 22,
                paddingHorizontal: space.s6,
                borderRadius: radius.full,
                backgroundColor: row.muted ? colors.control : colors.accent,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Text variant="pill" color={row.muted ? colors.ink55 : colors.accentInk}>
                {countLabel(row.unread)}
              </Text>
            </View>
          ) : pinned ? (
            <PinGlyph size={15} color={colors.ink55} />
          ) : null}
        </View>
      </View>
      <View
        style={{
          position: 'absolute',
          left: space.gutter + FACE + space.s12,
          right: 0,
          bottom: 0,
          height: 1,
          backgroundColor: colors.hairline,
        }}
      />
    </Press>
  );
  if (!actions) return body;
  return (
    <ReanimatedSwipeable
      ref={swipe}
      friction={1.6}
      overshootLeft={false}
      overshootRight={false}
      leftThreshold={ACTION_W / 2}
      rightThreshold={ACTION_W / 2}
      renderLeftActions={
        actions.onRead && row.unread
          ? () => <Action label="Read" tone="accent" onPress={run(actions.onRead)} glyph={<ReadGlyph color={colors.accentInk} />} />
          : undefined
      }
      renderRightActions={() => (
        <View style={{ flexDirection: 'row' }}>
          {actions.onMute ? (
            <Action
              label={row.muted ? 'Unmute' : 'Mute'}
              onPress={run(actions.onMute)}
              glyph={<MutedGlyph size={20} color={colors.ink} />}
            />
          ) : null}
          {actions.onPin ? (
            <Action
              label={pinned ? 'Unpin' : 'Pin'}
              tone="raised"
              onPress={run(actions.onPin)}
              glyph={<PinGlyph size={20} color={colors.ink} />}
            />
          ) : null}
        </View>
      )}
    >
      {body}
    </ReanimatedSwipeable>
  );
}

function Action({
  label,
  glyph,
  onPress,
  tone = 'control',
}: {
  label: string;
  glyph: React.ReactNode;
  onPress: () => void;
  tone?: 'control' | 'raised' | 'accent';
}) {
  const bg = tone === 'accent' ? colors.accent : tone === 'raised' ? colors.glassTop : colors.control;
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{ width: ACTION_W, height: ROW_H, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', gap: space.s4 }}
    >
      {glyph}
      <Text variant="label" color={tone === 'accent' ? colors.accentInk : colors.ink}>
        {label}
      </Text>
    </Press>
  );
}
