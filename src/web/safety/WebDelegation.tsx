/**
 * The permission on the desktop (2026-11-13): what was granted, to whom, until when, as a page beside Safety.
 *
 * The phone screen's one read (`/delegation`) and its words (`permissionView`), so this page and Safety never describe a
 * grant differently. A grant that names a key the bot no longer signs with reads as healthy everywhere else and is said
 * here as disconnected. The venues it may reach are listed in full: a desk has the room the phone gave a second screen.
 *
 * The stop is not here. This page only opens Safety, where the stop is held and signed, so the app keeps one switch.
 */
import React from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { repos } from '@/data';
import { NotSignedIn } from '@/data/apiError';
import { useAsync } from '@/data/useAsync';
import { useNow } from '@/state/useNow';
import { useGoBack } from '@/nav/useGoBack';
import { shortAddress, when } from '@/format';
import { dollars, expiryPhrase, permissionView, venueName } from '@/wallet/permissionWords';
import { colors, signIn, type FigureKind } from '@/ui';
import { Btn, Page, PageHead, Panel, SkeletonRows, WEmpty, WError, WText } from '../kit';
import { WNote } from '../Dialog';
import { wcolor, wradius, wspace } from '../theme';

export function WebDelegation() {
  const router = useRouter();
  const back = useGoBack('/safety');
  const { data, loading, error, reload } = useAsync(() => repos.wallet.delegation(), []);
  const now = useNow();
  const { expired, live, state, leftToday, summary } = permissionView(data, now);
  const tone = live ? colors.up : colors.down;
  const venues = data?.venueAllowlist ?? [];

  const head = (
    <PageHead
      title="Permission"
      sub="What you granted the bot, to which key, and until when."
      back={{ label: 'Safety', onPress: back }}
    />
  );

  if (error instanceof NotSignedIn)
    return (
      <Page maxWidth={720}>
        {head}
        <Panel>
          <WEmpty icon="shield" title="Sign in to read your permission" action={{ label: 'Sign in', onPress: signIn }} />
        </Panel>
      </Page>
    );

  return (
    <Page maxWidth={1080}>
      {head}
      {error ? (
        <Panel>
          <WError error={error} onRetry={reload} />
        </Panel>
      ) : loading && !data ? (
        <Panel>
          <SkeletonRows count={6} height={40} />
        </Panel>
      ) : !data ? (
        <Panel>
          <WEmpty
            icon="shield"
            title="Nothing has been granted"
            body="The bot cannot place an order. Set a daily cap and a length to let it trade inside them."
            action={{ label: 'Set limits', onPress: () => router.push('/delegate') }}
          />
        </Panel>
      ) : (
        <View style={{ flexDirection: 'row', gap: wspace.x5, alignItems: 'flex-start' }}>
          <View style={{ flex: 1.4, minWidth: 0, gap: wspace.x5 }}>
            <Panel
              title="The grant"
              right={
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2 }}>
                  <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: tone }} />
                  <WText role="smallStrong" color={tone}>
                    {state}
                  </WText>
                </View>
              }
              testID="web-permission"
            >
              <WText role="h2" color={live ? colors.ink : colors.ink70} figure="own" style={{ fontSize: 15, lineHeight: 21 }}>
                {summary}
              </WText>
              <View style={{ marginTop: wspace.x3 }}>
                <Fact label="Daily cap" value={dollars(data.dailyCapUsd)} figure="own" />
                {leftToday !== undefined ? <Fact label="Left today" value={dollars(leftToday)} figure="own" /> : null}
                <Fact
                  label={expired ? 'Ended' : 'Ends'}
                  detail={expiryPhrase(data.expiresAt, now)}
                  value={when(data.expiresAt, now)}
                />
                <Fact
                  label="Your wallet"
                  detail={data.ownerName ? shortAddress(data.ownerPubkey) : undefined}
                  value={data.ownerName ?? shortAddress(data.ownerPubkey)}
                  selectable
                />
                <Fact
                  label="Bot key"
                  detail={data.delegateName ? shortAddress(data.delegatePubkey) : undefined}
                  value={data.delegateName ?? shortAddress(data.delegatePubkey)}
                  selectable
                  last
                />
              </View>
            </Panel>
            <Panel
              title={venues.length === 1 ? 'Venue it may reach' : 'Venues it may reach'}
              right={
                <WText role="micro" color={colors.ink45}>
                  {venues.length === 0 ? 'Every route is refused' : `${venues.length}`}
                </WText>
              }
            >
              {venues.length === 0 ? (
                <WText role="small" color={colors.ink55}>
                  None. Every route the bot tries under this grant is refused.
                </WText>
              ) : (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: wspace.x2 }}>
                  {venues.map((v) => (
                    <View
                      key={v}
                      style={{
                        paddingHorizontal: wspace.x3,
                        height: 30,
                        justifyContent: 'center',
                        borderRadius: wradius.control,
                        borderWidth: 1,
                        borderColor: wcolor.border,
                        backgroundColor: colors.surfaceAlt,
                      }}
                    >
                      <WText role="body" selectable>
                        {venueName(v)}
                      </WText>
                    </View>
                  ))}
                </View>
              )}
            </Panel>
          </View>
          <View style={{ flex: 1, minWidth: 300, gap: wspace.x5 }}>
            <Panel title={live ? 'Stop it' : 'Change it'} bodyStyle={{ gap: wspace.x3 }}>
              {live ? (
                <>
                  <WText role="small" color={colors.ink55}>
                    The stop lives on Safety, where you hold it and sign the revoke with your wallet. It stops every agent
                    and strategy, stop-losses too. Your funds stay in your wallet.
                  </WText>
                  <Btn variant="short" label="Stop all trading" icon="shield" onPress={() => router.push('/safety')} />
                  <WText role="micro" color={colors.ink45}>
                    Opens Safety, where you hold to stop.
                  </WText>
                </>
              ) : (
                <>
                  {data.delegateIsCurrent === false && !data.revoked && !expired ? (
                    <WNote tone="down">
                      Every order under this grant is refused. Reconnect on Safety to grant the key the bot signs with.
                    </WNote>
                  ) : null}
                  <WText role="small" color={colors.ink55}>
                    Resuming, reconnecting and granting again all live on Safety, beside the stop.
                  </WText>
                  <Btn label="Open Safety" onPress={() => router.push('/safety')} />
                </>
              )}
            </Panel>
          </View>
        </View>
      )}
    </Page>
  );
}

function Fact({
  label,
  value,
  detail,
  figure,
  selectable,
  last,
}: {
  label: string;
  value: string;
  detail?: string;
  figure?: FigureKind;
  selectable?: boolean;
  last?: boolean;
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: wspace.x3,
        minHeight: 44,
        paddingVertical: wspace.x2,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: colors.hairline,
      }}
    >
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <WText role="body">{label}</WText>
        {detail ? (
          <WText role="micro" color={colors.ink45}>
            {detail}
          </WText>
        ) : null}
      </View>
      <WText role="body" color={colors.ink55} figure={figure} selectable={selectable} numberOfLines={1}>
        {value}
      </WText>
    </View>
  );
}
