/**
 * Invite friends: your personal beta codes, each to copy or send, with what is left and who joined.
 *
 * Every member gets a few single-use codes (`XORR_BETA_INVITES_PER_MEMBER` on the server). A used code does not come
 * back: the counts are read off the server each time, never kept here.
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
  EmptyState,
  NoticeCard,
  ErrorState,
  HeaderBar,
  LoadingRows,
  Press,
  Screen,
  SheetCard,
  Text,
  colors,
  radius,
  size,
  space,
} from '@/ui';
import { useRefreshControl } from '@/ui/useRefreshControl';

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
          d.gate ? (
            <NoticeCard
              tone="info"
              title="Join the beta first"
              body="Once you are in, you get codes of your own to share here."
              action={{ label: 'Enter a code', onPress: () => router.push('/beta') }}
            />
          ) : (
            <NoticeCard
              tone="info"
              title="Anyone can join right now"
              body="XORR is open, so friends sign up without a code. If the beta closes again, your codes appear here."
              action={{ label: 'Share XORR', onPress: () => void Share.share({ message: openInviteMessage() }) }}
            />
          )
        ) : (
          <>
            <SheetCard padding={space.s18} style={{ flexDirection: 'row', gap: space.s12 }}>
              <Stat value={String(left)} label={left === 1 ? 'code left' : 'codes left'} />
              <Stat value={String(d.joinedFromMyCodes)} label={d.joinedFromMyCodes === 1 ? 'friend joined' : 'friends joined'} />
            </SheetCard>
            <Text variant="secondary" color={colors.ink55}>
              Each code lets one person in. Send it to someone you’d trust with your feedback.
            </Text>
            {d.codes.length === 0 ? (
              <EmptyState text="No invite codes on your account yet. Pull to refresh." />
            ) : (
              d.codes.map((c) => <CodeRow key={c.code} code={c} />)
            )}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flex: 1, gap: space.s2 }}>
      <Text variant="screenTitle">{value}</Text>
      <Text variant="secondarySm" color={colors.ink55}>
        {label}
      </Text>
    </View>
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
    <SheetCard padding={space.s16} style={{ gap: space.s12, opacity: open ? 1 : 0.6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10 }}>
        <View style={{ flex: 1, gap: space.s2 }}>
          <Text variant="cardTitleLg" selectable style={{ letterSpacing: 1 }}>
            {code.display}
          </Text>
          <Text variant="secondarySm" color={colors.ink55}>
            {status}
          </Text>
        </View>
        {open ? null : <Icon name="check" size={18} color={colors.ink45} />}
      </View>
      {open ? (
        <View style={{ flexDirection: 'row', gap: space.s10 }}>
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
    </SheetCard>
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
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: space.s8,
        height: size.hit,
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
