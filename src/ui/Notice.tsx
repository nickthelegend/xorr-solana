/**
 * Notice.tsx — a card for a part of the app that has nothing to show for a reason the person should know.
 *
 * `ErrorState` is for a read that failed and might answer if asked again. This is for the two cases it handled badly:
 *
 *   - **Setup required.** The server says a key or account this part needs is not configured (a market keeper, a
 *     provider key). Rendered as a raw "Setup required: XORR_KEEPER_PUBLIC_KEY (provision …)" line it read as a crash
 *     and showed a person an operator's instructions. Here it is a plain sentence about what is missing for them, with
 *     the variable kept small underneath for whoever runs the server, never hidden and never faked.
 *   - **A source that is busy.** An upstream that is limiting requests is not broken; it is a wait.
 *
 * One component so the Trade tab, the market page and the crew screens say these things the same way.
 */
import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { Icon, type IconName } from '@/design/Icon';
import { Press } from './Press';
import { Text } from './Text';
import { colors, divider, radius, size, space } from './tokens';

export type NoticeTone = 'setup' | 'wait' | 'info';

const TONE: Record<NoticeTone, { icon: IconName; ink: string; bg: string }> = {
  setup: { icon: 'gear', ink: colors.warn, bg: colors.warnBg },
  wait: { icon: 'activity', ink: colors.ink65, bg: colors.control },
  info: { icon: 'sparkle', ink: colors.accent, bg: colors.control },
};

export type NoticeCardProps = {
  tone?: NoticeTone;
  title: string;
  body: string;
  /** Small print for an operator: the missing variable, the upstream's name. Selectable so it can be copied. */
  detail?: string;
  action?: { label: string; onPress: () => void };
  style?: StyleProp<ViewStyle>;
  testID?: string;
};

export function NoticeCard({ tone = 'info', title, body, detail, action, style, testID }: NoticeCardProps) {
  const t = TONE[tone];
  return (
    <View
      testID={testID}
      accessibilityLiveRegion="polite"
      style={[
        {
          flexDirection: 'row',
          gap: space.s14,
          // A row on the ground with a hairline under it (2026-11-18), not a boxed card.
          paddingVertical: space.s16,
        },
        divider,
        style,
      ]}
    >
      <View
        style={{
          width: 36,
          height: 36,
          borderRadius: radius.full,
          backgroundColor: t.bg,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Icon name={t.icon} size={18} color={t.ink} />
      </View>
      <View style={{ flex: 1, gap: space.s4 }}>
        <Text variant="rowPrimary">{title}</Text>
        <Text variant="secondary" color={colors.ink65}>
          {body}
        </Text>
        {detail ? (
          <Text variant="secondarySm" color={colors.ink40} selectable numberOfLines={2}>
            {detail}
          </Text>
        ) : null}
        {action ? (
          <Press
            onPress={action.onPress}
            accessibilityRole="button"
            accessibilityLabel={action.label}
            hitHeight={size.hit}
            style={{ alignSelf: 'flex-start', marginTop: space.s4 }}
          >
            <Text variant="control">{action.label} ›</Text>
          </Press>
        ) : null}
      </View>
    </View>
  );
}

/** The variables a "Setup required: A, B (why)" message names, or null when the message is not one. */
export function setupRequired(error: unknown): { names: string[] } | null {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const m = /Setup required:\s*([A-Z0-9_]+(?:\s*(?:,|and)\s*[A-Z0-9_]+)*)/.exec(message);
  if (!m?.[1]) return null;
  return { names: m[1].split(/\s*(?:,|and)\s*/).filter(Boolean) };
}

/**
 * A "Setup required" failure, said for the person: what is not available here, and where to see what works.
 * Falls back to nothing (null) when the error is not a setup failure, so callers render their usual error instead.
 */
export function SetupNotice({
  error,
  what,
  body,
  statusHref = '/service-status',
  style,
  testID,
}: {
  error: unknown;
  /** What is missing, as a title: "XORR Markets are not running here". */
  what: string;
  body: string;
  statusHref?: Href;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const router = useRouter();
  const setup = setupRequired(error);
  if (!setup) return null;
  return (
    <NoticeCard
      tone="setup"
      title={what}
      body={body}
      detail={`Setup required: ${setup.names.join(', ')}`}
      action={{ label: 'System status', onPress: () => router.push(statusHref) }}
      style={style}
      testID={testID}
    />
  );
}
