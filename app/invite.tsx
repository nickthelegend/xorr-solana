/**
 * Invite friends: your personal beta codes, each to copy or send, with what is left and who joined.
 *
 * Every member gets a few single-use codes (`XORR_BETA_INVITES_PER_MEMBER` on the server). A used code does not come
 * back: the counts are read off the server each time, never kept here.
 *
 * 2026-11-20 (Home's look): no paragraphs. Each code is a row on black, its status under it and two round buttons.
 */
import React from 'react';
import { useDesktop } from '@/desktop/useDesktop';
import { WebSettings } from '@/web/settings/WebSettings';
import { ScrollView, Share, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { toast } from '@/ui/Toast';
import { beta, type InviteCode } from '@/data/beta';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { useGoBack } from '@/nav/useGoBack';
import { Icon } from '@/design/Icon';
import { inviteMessage, openInviteMessage } from '@/beta/gate';
import {
  ArtHero,
  Button,
  EmptyState,
  ErrorState,
  HeaderBar,
  LoadingRows,
  Press,
  Screen,
  StatPair,
  StatPanel,
  Text,
  colors,
  divider,
  radius,
  size,
  space,
} from '@/ui';

import { useRefreshControl } from '@/ui/useRefreshControl';
import { ListRise } from '@/ui/ListRise';
import { Rise } from '@/ui/Rise';

const INVITE_ART = require('../assets/art/scenes/rewards.png');

function PhoneInvite() {
  const router = useRouter();
  const back = useGoBack();
  const me = useAsync(() => beta.me(), []);
  useFreshOnReturn(me);
  const refresh = useRefreshControl(me.reload);
  const d = me.data;
  const left = d ? d.codes.filter((c) => c.left > 0).length : 0;

  return (
    <Screen testID="invite-screen">
      <HeaderBar onBack={back} title={<Text variant="screenTitle">Invite friends</Text>} />
      <ScrollView
        refreshControl={refresh.control}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: space.s14, paddingTop: space.s16, paddingBottom: space.s30 }}
      >
        {refresh.notice}
        {me.error && !d ? (
          <ErrorState error={me.error} onRetry={me.reload} />
        ) : !d ? (
          <LoadingRows count={3} height={size.row} />
        ) : !d.member ? (
          // Sanctum's reward sheet (2026-11-19): the art, one title, one line and the one thing to do.
          d.gate ? (
            <ArtHero art={INVITE_ART} title="Join the beta first" line="Then share codes of your own">
              <Button label="Enter a code" onPress={() => router.push('/beta')} />
            </ArtHero>
          ) : (
            <ArtHero art={INVITE_ART} title="Anyone can join right now" line="No code needed">
              <Button label="Share XORR" onPress={() => void Share.share({ message: openInviteMessage() })} />
            </ArtHero>
          )
        ) : (
          <>
            <Rise index={0}>
              <StatPair>
                <StatPanel label={left === 1 ? 'Code left' : 'Codes left'} value={String(left)} rolling />
                <StatPanel label={d.joinedFromMyCodes === 1 ? 'Friend joined' : 'Friends joined'} value={String(d.joinedFromMyCodes)} tone={d.joinedFromMyCodes > 0 ? 'up' : 'ink'} rolling />
              </StatPair>
            </Rise>
            {d.codes.length === 0 ? (
              <EmptyState text="No invite codes yet" art={INVITE_ART} />
            ) : (
              <View>
                {d.codes.map((c, i) => (
                  <ListRise key={c.code} index={i} from={1}>
                    <CodeRow code={c} />
                  </ListRise>
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

function CodeRow({ code }: { code: InviteCode }) {
  const open = code.left > 0;
  const status = code.revoked
    ? 'Turned off'
    : !open
      ? code.joined > 0
        ? 'Used, a friend joined'
        : 'Used'
      : code.maxUses > 1
        ? `${code.left} of ${code.maxUses} uses left`
        : 'Not used yet';
  return (
    <View style={[{ minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: space.s10, opacity: open ? 1 : 0.6 }, divider]}>
      <View style={{ flex: 1, gap: space.s2 }}>
        <Text variant="cardTitleLg" selectable style={{ letterSpacing: 1 }}>
          {code.display}
        </Text>
        <Text variant="meta">{status}</Text>
      </View>
      {open ? null : <Icon name="check" size={18} color={colors.ink45} />}
      {open ? (
        <View style={{ flexDirection: 'row', gap: space.s8 }}>
          <Action
            icon="copy"
            label="Copy"
            a11y={`Copy code ${code.display}`}
            onPress={async () => {
              await Clipboard.setStringAsync(code.display);
              toast.success('Code copied', code.display);
            }}
          />
          <Action
            icon="send"
            label="Share"
            a11y={`Share code ${code.display}`}
            onPress={async () => {
              try {
                await Share.share({ message: inviteMessage(code.code) });
              } catch (e) {
                toast.error('Couldn’t open sharing', e instanceof Error ? e.message : undefined);
              }
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

function Action({
  icon,
  label,
  a11y,
  onPress,
}: {
  icon: 'copy' | 'send';
  label: string;
  a11y: string;
  onPress: () => void;
}) {
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={a11y}
      hitHeight={size.hit}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: space.s6,
        height: 40,
        paddingHorizontal: space.s14,
        borderRadius: radius.full,
        backgroundColor: colors.control,
      }}
    >
      <Icon name={icon} size={16} color={colors.ink} />
      <Text variant="control">{label}</Text>
    </Press>
  );
}

/** On a desktop window, this is a section of the Settings page (`src/web/settings`). */
export default function Invite() {
  const desktop = useDesktop();
  return desktop ? <WebSettings section={'invite'} /> : <PhoneInvite />;
}
