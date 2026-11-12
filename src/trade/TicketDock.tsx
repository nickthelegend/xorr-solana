/**
 * The order ticket's frame when it is docked in a page instead of rising as a sheet (2026-11-13, the desktop terminal).
 *
 * It takes the props `Sheet` takes, so `OrderSheet` keeps one body and one staged flow (enter, review, pending, done) and
 * only its frame changes: a title, the body that scrolls, and the footer with the one action pinned under it.
 */
import React from 'react';
import { ScrollView, View } from 'react-native';
import { Text, colors, space } from '@/ui';

export function TicketDock({
  title,
  subtitle,
  footer,
  children,
  testID,
}: {
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  footer?: React.ReactNode;
  children?: React.ReactNode;
  testID?: string;
  onClose?: () => void;
  dismissable?: boolean;
  maxHeight?: number;
}) {
  return (
    <View testID={testID} style={{ flex: 1, minHeight: 0 }}>
      {title || subtitle ? (
        <View
          style={{ paddingHorizontal: space.s16, paddingTop: space.s12, paddingBottom: space.s4 }}
        >
          {typeof title === 'string' ? (
            <Text variant="cardTitle" numberOfLines={1}>
              {title}
            </Text>
          ) : (
            title
          )}
          {typeof subtitle === 'string' ? (
            <Text variant="secondary" color={colors.ink55} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : (
            subtitle
          )}
        </View>
      ) : null}
      <ScrollView
        style={{ flex: 1, minHeight: 0 }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: space.s16,
          paddingTop: space.s10,
          paddingBottom: space.s16,
          gap: space.s12,
        }}
      >
        {children}
      </ScrollView>
      {footer ? (
        <View
          style={{
            paddingHorizontal: space.s16,
            paddingTop: space.s10,
            paddingBottom: space.s16,
            gap: space.s10,
            borderTopWidth: 1,
            borderTopColor: colors.hairline,
          }}
        >
          {footer}
        </View>
      ) : null}
    </View>
  );
}
