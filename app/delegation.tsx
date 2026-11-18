/**
 * The permission itself: what was granted, to whom, until when.
 *
 * `/safety` shows whether the bot is on and gives you the switch. This is the underlying grant —
 * the contract, the key it names, the venues it may reach, the cap and the expiry. Two different
 * questions, and the second one had no screen.
 *
 * `delegateIsCurrent` is the field that earns this screen its place. A permission granted to a key
 * the executor no longer signs with is unusable and reads as perfectly healthy: not revoked, cap
 * intact, unexpired. Saying LIVE in that state is the one mistake this surface must never make.
 *
 * One grant, laid out as one (2026-09-25). It was six bordered cards stacked — STATE, Daily cap,
 * Expiry, Owner, Delegate, VENUES IT MAY REACH — each a label over a single value, so five facts
 * ran the screen to its foot and read as unfinished. Now the state is Safety's chip and one sentence
 * saying what the grant allows, the facts are rows in one card, and under them is the way to stop
 * it. The stop itself stays on Safety, where it is held and signed: this button only takes you
 * there, so the app has one switch and not two that could disagree.
 */
import React from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import {
  ArtHero,
  Panel,
  Button,
  ErrorState,
  Fill,
  HeaderBar,
  Placeholder,
  Row,
  Screen,
  Text,
  colors,
  radius,
  size,
  space,
  type FigureKind,
} from '@/ui';
import { shortAddress, when } from '@/format';
import { dollars, expiryPhrase, permissionView, venueName } from '@/wallet/permissionWords';
import { useDesktop } from '@/desktop/useDesktop';
import { WebDelegation } from '@/web/safety/WebDelegation';
import { useAsync } from '@/data/useAsync';
import { repos } from '@/data';
import { useNow } from '@/state/useNow';

const PERMISSION_ART = require('../assets/art/verified.png');

/** The state chip's dot — Safety's, so the chip reads the same on both screens. */
const DOT = 7;

/** A desktop window gets the permission as a page in the desktop app's parts (`src/web/safety`). */
export default function DelegationRoute() {
  return useDesktop() ? <WebDelegation /> : <DelegationDetail />;
}

function DelegationDetail() {
  const router = useRouter();
  const goBack = useGoBack();
  const { data, loading, error, reload } = useAsync(() => repos.wallet.delegation(), []);
  /*
   * A minute, not a second. This screen compares against an expiry days away; the one-second tick
   * the proposal countdown uses would be a wakeup per second for a number that changes daily.
   */
  const now = useNow();

  // The grant's state, its sentence and what is left today, worded once for this screen and the desktop page.
  const { expired, live, state, leftToday, summary } = permissionView(data, now);
  const tone = live ? colors.accent : colors.down;

  const venues = data?.venueAllowlist ?? [];

  return (
    <Screen gutter="none">
      <View style={{ paddingHorizontal: space.gutter }}>
        <HeaderBar onBack={goBack} title={<Text variant="screenTitle">Permission</Text>} />
      </View>

      <Fill style={{ marginTop: space.s16 }}>
        {error ? (
          <View style={{ paddingHorizontal: space.gutter }}>
            <ErrorState error={error} onRetry={reload} />
          </View>
        ) : loading && !data ? (
          <View style={{ paddingHorizontal: space.gutter, gap: space.s12 }}>
            <Placeholder width={72} height={24} style={{ borderRadius: radius.card }} />
            <Placeholder width={260} height={20} />
            <Placeholder height={300} style={{ borderRadius: radius.panel, marginTop: space.s8 }} />
          </View>
        ) : !data ? (
          <View style={{ paddingHorizontal: space.gutter }}>
            <ArtHero art={PERMISSION_ART} title="Nothing granted yet" line="The bot cannot place an order until you sign a permission with your limits.">
              <Button label="Set your limits" onPress={() => router.push('/delegate')} />
            </ArtHero>
          </View>
        ) : (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: space.gutter, paddingBottom: space.s30 }}
          >
            <StateChip label={state} color={tone} />
            <Text
              variant="bodyLg"
              color={live ? colors.ink : colors.ink70}
              style={{ marginTop: space.s12 }}
              figure="own"
            >
              {summary}
            </Text>

            <Panel padding={space.s16} style={{ marginTop: space.s20 }}>
              <Row title="Daily cap" value={<Fact figure="own">{dollars(data.dailyCapUsd)}</Fact>} height={size.row} />
              {leftToday !== undefined ? (
                <Row title="Left today" value={<Fact figure="own">{dollars(leftToday)}</Fact>} height={size.row} />
              ) : null}
              <Row
                title={expired ? 'Ended' : 'Ends'}
                secondary={expiryPhrase(data.expiresAt, now)}
                value={<Fact>{when(data.expiresAt, now)}</Fact>}
                height={size.row}
              />
              <Row
                title="Your wallet"
                secondary={data.ownerName ? shortAddress(data.ownerPubkey) : undefined}
                value={<Fact selectable>{data.ownerName ?? shortAddress(data.ownerPubkey)}</Fact>}
                height={size.row}
              />
              <Row
                title="Bot key"
                secondary={data.delegateName ? shortAddress(data.delegatePubkey) : undefined}
                value={<Fact selectable>{data.delegateName ?? shortAddress(data.delegatePubkey)}</Fact>}
                height={size.row}
              />
              <Row
                title={venues.length > 1 ? 'Venues' : 'Venue'}
                secondary={venues.length === 0 ? 'Every route is refused' : undefined}
                value={
                  <Fact>
                    {venues.length === 0
                      ? 'None'
                      : venues.length === 1
                        ? venueName(venues[0]!)
                        : `${venues.length} venues`}
                  </Fact>
                }
                // More than one does not fit a row; the venues screen lists them in full.
                onPress={venues.length > 1 ? () => router.push('/venues') : undefined}
                height={size.row}
                divider={false}
              />
            </Panel>
          </ScrollView>
        )}
      </Fill>

      {data && !error ? (
        <View style={{ paddingHorizontal: space.gutter, paddingTop: space.s12 }}>
          {live ? (
            <>
              <Button label="Stop all trading" variant="destructive" onPress={() => router.push('/safety')} />
              <Text variant="footnote" color={colors.ink55} align="center" style={{ marginTop: space.s12 }}>
                Opens Safety, where you hold to stop.
              </Text>
            </>
          ) : (
            // Resuming, reconnecting and granting again all live on Safety beside the stop.
            <Button label="Open Safety" variant="secondary" onPress={() => router.push('/safety')} />
          )}
        </View>
      ) : null}
    </Screen>
  );
}

/** The state, as Safety draws it: a dot and a word on a chip. */
function StateChip({ label, color }: { label: string; color: string }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.s8,
        alignSelf: 'flex-start',
        backgroundColor: colors.surfaceAlt,
        borderRadius: radius.card,
        paddingHorizontal: space.s12,
        paddingVertical: space.s6,
      }}
    >
      <View style={{ width: DOT, height: DOT, borderRadius: radius.full, backgroundColor: color }} />
      <Text variant="tagSm" color={color}>
        {label}
      </Text>
    </View>
  );
}

/** One fact's value, in the row's muted ink. The cap is the person's money; the rest are not figures. */
function Fact({ children, figure, selectable }: { children: string; figure?: FigureKind; selectable?: boolean }) {
  return (
    <Text variant="rowPrimary" color={colors.ink55} numberOfLines={1} figure={figure} selectable={selectable}>
      {children}
    </Text>
  );
}
