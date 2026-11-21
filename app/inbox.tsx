/**
 * Inbox — everything that wanted your attention, newest first: calls from your crews, price alerts that went off and
 * what your agent did that would have pushed a notification (`src/inbox/useInbox.ts`). The bell on Home opens it; the
 * gear opens which pushes this phone gets.
 */
import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useDesktop } from '@/desktop/useDesktop';
import { useInbox, type InboxTab } from '@/inbox/useInbox';
import { Icon } from '@/design/Icon';
import { WebInbox } from '@/web/inbox/WebInbox';
import { useGoBack } from '@/nav/useGoBack';
import { useSignedOut } from '@/auth/useSignedOut';
import { callTitle, since } from '@/crew/api';
import { CrewAvatar } from '@/crew/CrewAvatar';
import {
  AgentMark,
  BackButton,
  EmptyLine,
  NoticeRow,
  LoadingRows,
  MiniBadge,
  Press,
  Screen,
  Segmented,
  SignInPrompt,
  TextTabs,
  size,
  Text,
  colors,
  divider,
  radius,
  space,
} from '@/ui';
import { useRefreshControl } from '@/ui/useRefreshControl';
import { ListRise } from '@/ui/ListRise';
import { TabFade } from '@/ui/TabFade';
import { HeaderIcon } from '@/trade/AssetDetail';
import { FollowRequests } from '@/social/InboxParts';
import { ChatList } from '@/chats/ChatList';

const BELL = require('../assets/art/notifications-bell.png');
/** No alert has gone off: the alerts scene (2026-11-19 ChatGPT art). */
const ALERTS_ART = require('../assets/art/scenes/alerts-empty.png');

function PhoneInbox() {
  const router = useRouter();
  const goBack = useGoBack();
  const signedOut = useSignedOut();
  // Instagram's inbox (2026-11-19, after Clashy v2's Chats): your conversations first, then what happened.
  const [side, setSide] = useState<'messages' | 'notifications'>('messages');
  const [tab, setTab] = useState<InboxTab>('all');
  const { items, errors, loading, reload } = useInbox(tab);
  const refresh = useRefreshControl(reload);

  return (
    <Screen>
      {/* §19, GMGN and pump.fun's notification rows under OKX's text tabs. */}
      <View style={{ height: size.headerStack, flexDirection: 'row', alignItems: 'center', gap: space.s12 }}>
        <BackButton onPress={() => goBack()} />
        <Text variant="title" style={{ flex: 1 }}>
          Inbox
        </Text>
        <HeaderIcon name="gear" label="Notification settings" onPress={() => router.push('/notifications')} />
      </View>
      <Segmented
        options={[
          { value: 'messages', label: 'Messages' },
          { value: 'notifications', label: 'Notifications' },
        ]}
        value={side}
        onChange={setSide}
        height={size.segThumbSm}
        style={{ marginTop: space.s4, marginBottom: space.s8 }}
      />
      {side === 'notifications' ? (
        <View>
          <TextTabs
            options={[
              { value: 'all', label: 'All' },
              { value: 'calls', label: 'Calls' },
              { value: 'alerts', label: 'Alerts' },
              { value: 'agent', label: 'Agent' },
            ]}
            value={tab}
            onChange={setTab}
          />
        </View>
      ) : null}
      {/* Messages and Notifications fade between each other; each one's rows arrive one after another. */}
      <TabFade tab={side} style={{ flex: 1 }}>
        {side === 'messages' ? (
          // The same Telegram-style list as Chats (2026-11-21): clubs, conversations and agents, the XORR agent first.
          <ChatList embedded />
        ) : signedOut ? (
          <SignInPrompt />
        ) : (
          <ScrollView
            refreshControl={refresh.control}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingTop: space.s10, paddingBottom: space.s30 }}
          >
            {refresh.notice}
            <FollowRequests />
            {errors.length ? (
              <NoticeRow
                text={`${errors.map((e) => e.label).join(', ')} didn’t load`}
                onAction={() => errors.forEach((e) => e.retry?.())}
                style={{ marginBottom: space.s8 }}
              />
            ) : null}
            {loading ? (
              <LoadingRows count={6} />
            ) : items.length === 0 ? (
              <EmptyLine
                title={tab === 'calls' ? 'No calls yet' : tab === 'alerts' ? 'No alert has gone off' : 'Nothing needs you'}
                line={
                  tab === 'calls'
                    ? 'Calls from your crews land here'
                    : tab === 'alerts'
                      ? 'Set one on any stock or perp'
                      : 'Calls, alerts and asks land here'
                }
                action={tab === 'agent' ? 'Open your agent' : tab === 'alerts' ? 'Your alerts' : 'Find a crew'}
                onAction={() => router.push(tab === 'agent' ? '/agent-home' : tab === 'alerts' ? '/alerts' : '/crew')}
                art={tab === 'alerts' ? ALERTS_ART : BELL}
              />
            ) : (
              items.map((it, i) => (
                <ListRise key={it.key} index={i}>
                  {it.type === 'call' && it.call.call ? (
                    <Press
                      key={it.key}
                      accessibilityRole="button"
                      accessibilityLabel={`${callTitle(it.call.call)} in ${it.call.crew.name}`}
                      onPress={() => router.push(`/crew/${it.call.crew.id}`)}
                      style={[
                        { flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 68 },
                        divider,
                      ]}
                    >
                      <CrewAvatar name={it.call.crew.name} size={40} />
                      <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
                          <View
                            style={{
                              paddingHorizontal: space.s6,
                              paddingVertical: space.s2,
                              borderRadius: radius.glyph,
                              backgroundColor: ['long', 'buy', 'yes'].includes(it.call.call.side)
                                ? colors.accentBg
                                : colors.neutralBg,
                            }}
                          >
                            <Text
                              variant="tagSm"
                              color={
                                ['long', 'buy', 'yes'].includes(it.call.call.side)
                                  ? colors.accent
                                  : colors.ink
                              }
                            >
                              {it.call.call.side}
                            </Text>
                          </View>
                          <Text variant="rowPrimary" numberOfLines={1} style={{ flexShrink: 1 }}>
                            {callTitle(it.call.call).replace(/^\S+\s/, '')}
                          </Text>
                        </View>
                        <Text variant="secondarySm" color={colors.ink45} numberOfLines={1}>
                          {it.call.crew.name} · {it.call.author.walletShort}
                        </Text>
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: space.s4 }}>
                        <Text variant="secondarySm" color={colors.ink45}>
                          {since(it.call.createdAt)}
                        </Text>
                        {it.call.copiedByMe ? <MiniBadge label="Copied" /> : null}
                      </View>
                    </Press>
                  ) : it.type === 'alert' ? (
                    <Press
                      key={it.key}
                      accessibilityRole="button"
                      accessibilityLabel={`Alert went off: ${it.alert.name}`}
                      onPress={() => router.push('/alerts')}
                      style={[
                        { flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 68 },
                        divider,
                      ]}
                    >
                      <View
                        style={{
                          width: 40,
                          height: 40,
                          borderRadius: 20,
                          backgroundColor: colors.control,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Icon name="bell" size={18} color={colors.accent} />
                      </View>
                      <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
                        <Text variant="rowPrimary" numberOfLines={1}>
                          {it.alert.name}
                        </Text>
                        <Text variant="secondarySm" color={colors.ink45} numberOfLines={1}>
                          {it.alert.fireCount && it.alert.fireCount > 1
                            ? `Went off ${it.alert.fireCount} times`
                            : 'Went off'}
                          {it.alert.armed === false ? ' · quiet until it clears' : ' · watching again'}
                        </Text>
                      </View>
                      <Text variant="secondarySm" color={colors.ink45}>
                        {since(new Date(it.at).toISOString())}
                      </Text>
                    </Press>
                  ) : it.type === 'agent' ? (
                    <Press
                      key={it.key}
                      accessibilityRole="button"
                      accessibilityLabel={it.title}
                      onPress={() => router.push(it.route as never)}
                      style={[
                        { flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 68 },
                        divider,
                      ]}
                    >
                      <View>
                        <AgentMark size={40} />
                        <View
                          style={{
                            position: 'absolute',
                            right: -1,
                            bottom: -1,
                            width: 12,
                            height: 12,
                            borderRadius: 6,
                            borderWidth: 2,
                            borderColor: colors.bg,
                            backgroundColor: it.dot,
                          }}
                        />
                      </View>
                      <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
                        <Text variant="rowPrimary" numberOfLines={1}>
                          {it.title}
                        </Text>
                        <Text variant="secondarySm" color={colors.ink45} numberOfLines={1}>
                          {it.detail}
                        </Text>
                      </View>
                      <Text variant="secondarySm" color={colors.ink45}>
                        {it.when}
                      </Text>
                    </Press>
                  ) : null}
                </ListRise>
              ))
            )}
          </ScrollView>
        )}
      </TabFade>
    </Screen>
  );
}

/** On a desktop window, the list and the item side by side (`src/web/inbox`). */
export default function Inbox() {
  const desktop = useDesktop();
  return desktop ? <WebInbox /> : <PhoneInbox />;
}
