/**
 * A direct conversation (2026-11-19), in the crew room's chat look: the other person across the top (tap for their
 * profile), their messages on the left in grey and yours on the right in lavender, and the composer at the foot.
 *
 * Messages need a follow one of you has accepted (`server/src/routes/social.ts`). Until then the foot says so and offers
 * the follow instead of a composer that could only fail. The conversation is read every five seconds while open;
 * reading it marks their messages read.
 */
import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { apiReason } from '@/data/apiError';
import { usePoll } from '@/data/usePoll';
import { MessageIn, useArrivals } from '@/ui/MessageIn';
import { Icon } from '@/design/Icon';
import { useGoBack } from '@/nav/useGoBack';
import { since } from '@/crew/api';
import { HeaderIcon } from '@/trade/AssetDetail';
import { FollowButtons } from '@/social/FollowButtons';
import { personName, socialApi, type DirectMessage } from '@/social/api';
import {
  EmptyLine,
  InlineError,
  LoadingRows,
  Press,
  Screen,
  Text,
  WalletMark,
  border,
  colors,
  radius,
  size,
  space,
  typeScale,
} from '@/ui';

const EMPTY = require('../../assets/art/invite-rings.png');

export default function DirectThread() {
  const { wallet } = useLocalSearchParams<{ wallet: string }>();
  const router = useRouter();
  const back = useGoBack();
  const insets = useSafeAreaInsets();
  const thread = usePoll(() => socialApi.thread(wallet), 5_000);
  const [sent, setSent] = useState<DirectMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();
  const scroller = useRef<ScrollView>(null);

  const data = thread.data;
  // A sent message shows at once, until the next read carries it.
  const known = new Set(data?.messages.map((m) => m.id));
  const messages = [...(data?.messages ?? []), ...sent.filter((m) => !known.has(m.id))];
  const name = personName(data?.with, wallet);
  const handle = data?.with.handle ? `@${data.with.handle}` : `${wallet.slice(0, 4)}…${wallet.slice(-4)}`;

  useEffect(() => {
    scroller.current?.scrollToEnd({ animated: false });
  }, [messages.length]);
  // The conversation it opened with stays put; a message sent or received while it is open slides in.
  const isNew = useArrivals(messages.map((m) => m.id), !!data);

  async function send() {
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true);
    setError(undefined);
    try {
      const { message } = await socialApi.send(wallet, body);
      setSent((s) => [...s, message]);
      setDraft('');
      void thread.refresh();
    } catch (e) {
      setError(apiReason(e) ?? 'The message didn’t send.');
    } finally {
      setSending(false);
    }
  }

  return (
    <Screen gutter="none">
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.s10,
          paddingHorizontal: space.gutter,
          paddingBottom: space.s10,
          borderBottomWidth: 1,
          borderBottomColor: colors.hairline,
        }}
      >
        <HeaderIcon name="back" label="Back" onPress={back} />
        <Press
          accessibilityRole="link"
          accessibilityLabel={`${name}'s profile`}
          onPress={() => router.push(`/u/${wallet}`)}
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.s10 }}
        >
          <WalletMark address={wallet} size={36} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="rowTitle" numberOfLines={1}>
              {name}
            </Text>
            <Text variant="meta" numberOfLines={1}>
              {handle}
            </Text>
          </View>
        </Press>
      </View>

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={insets.top + 56}>
        <ScrollView
          ref={scroller}
          style={{ flex: 1 }}
          keyboardDismissMode="interactive"
          contentContainerStyle={{ padding: space.gutter, gap: space.s6 }}
        >
          {thread.error && !data ? <InlineError error={thread.error} onRetry={() => void thread.refresh()} /> : null}
          {!data && !thread.error ? (
            <LoadingRows count={4} />
          ) : data && messages.length === 0 ? (
            <EmptyLine
              title={data.canMessage ? 'Say hi' : 'No messages yet'}
              line={data.canMessage ? `This is the start of your conversation with ${name}.` : 'Follow each other first: a message needs a follow one of you has accepted.'}
              art={EMPTY}
            />
          ) : null}
          {messages.map((m, i) => {
            const next = messages[i + 1];
            // The time goes under the last message of a run from one side.
            const endOfRun = !next || next.fromMe !== m.fromMe;
            return (
              <MessageIn key={m.id} fresh={isNew(m.id)} style={{ alignItems: m.fromMe ? 'flex-end' : 'flex-start', gap: space.s2 }}>
                <View
                  style={{
                    maxWidth: 300,
                    paddingHorizontal: space.s14,
                    paddingVertical: space.s10,
                    borderRadius: radius.card,
                    borderBottomRightRadius: m.fromMe && endOfRun ? radius.glyph : radius.card,
                    borderBottomLeftRadius: !m.fromMe && endOfRun ? radius.glyph : radius.card,
                    backgroundColor: m.fromMe ? colors.accent : colors.surfaceAlt,
                  }}
                >
                  <Text variant="body" color={m.fromMe ? colors.accentInk : colors.ink} selectable>
                    {m.body}
                  </Text>
                </View>
                {endOfRun ? (
                  <Text variant="label" style={{ marginBottom: space.s6 }}>
                    {m.fromMe && m.readAt ? `Seen · ${since(m.at)}` : since(m.at)}
                  </Text>
                ) : null}
              </MessageIn>
            );
          })}
        </ScrollView>

        <View
          style={{
            paddingHorizontal: space.s14,
            paddingTop: space.s8,
            paddingBottom: Math.max(insets.bottom, space.s10),
            borderTopWidth: 1,
            borderTopColor: colors.hairline,
            gap: space.s8,
          }}
        >
          {error ? (
            <Text variant="meta" color={colors.down} align="center">
              {error}
            </Text>
          ) : null}
          {data && !data.canMessage ? (
            // Closed until a follow is accepted: say so, and offer the follow here.
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10 }}>
              <Text variant="meta" style={{ flex: 1 }}>
                Follow each other first to message.
              </Text>
              <FollowButtons wallet={wallet} />
            </View>
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.s8 }}>
              <TextInput
                accessibilityLabel={`Message ${name}`}
                placeholder="Message"
                placeholderTextColor={colors.ink45}
                value={draft}
                onChangeText={(t) => setDraft(t.slice(0, 1000))}
                multiline
                editable={!!data}
                style={[
                  typeScale.body,
                  border.input,
                  {
                    flex: 1,
                    color: colors.ink,
                    backgroundColor: colors.inputBg,
                    borderRadius: 22,
                    paddingHorizontal: space.s14,
                    paddingTop: 11,
                    paddingBottom: 11,
                    minHeight: 44,
                    maxHeight: 120,
                  },
                ]}
              />
              <Press
                accessibilityRole="button"
                accessibilityLabel="Send"
                disabled={!draft.trim() || sending}
                hitHeight={size.hit}
                onPress={() => void send()}
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 22,
                  backgroundColor: draft.trim() ? colors.accent : colors.control,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name="send" size={18} color={draft.trim() ? colors.accentInk : colors.ink38} />
              </Press>
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}
