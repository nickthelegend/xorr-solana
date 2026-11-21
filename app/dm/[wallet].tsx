/**
 * A direct conversation (2026-11-19; the club chat kit since 2026-11-21): the other person across the top (tap for their
 * profile), the thread with bubbles, stickers, replies, reactions and read ticks, and the composer with the emoji and
 * sticker keyboard at the foot.
 *
 * Messages need a follow one of you has accepted (`server/src/routes/social.ts`). Until then the foot says so and offers
 * the follow instead of a composer that could only fail. The conversation is read every five seconds while open;
 * reading it marks their messages read.
 */
import React, { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { apiReason } from '@/data/apiError';
import { usePoll } from '@/data/usePoll';
import { useGoBack } from '@/nav/useGoBack';
import { FollowButtons } from '@/social/FollowButtons';
import { personName } from '@/social/api';
import { stickerPreview } from '@/stickers';
import { ChatComposer, ChatThread, PackSheet, toggled, type ThreadMessage, type ThreadReaction } from '@/chat-thread';
import { dmApi, type DmMessage } from '@/chat-thread/dmApi';
import { toast } from '@/ui/Toast';
import { BackButton, EmptyLine, InlineError, LoadingRows, Press, Screen, Text, WalletMark, colors, space } from '@/ui';

const EMPTY = require('../../assets/art/invite-rings.png');

export default function DirectThread() {
  const { wallet } = useLocalSearchParams<{ wallet: string }>();
  const router = useRouter();
  const back = useGoBack();
  const insets = useSafeAreaInsets();
  const thread = usePoll(() => dmApi.thread(wallet), 5_000);
  const [sent, setSent] = useState<DmMessage[]>([]);
  /** Reactions changed here and not yet read back from the server. */
  const [mine, setMine] = useState<Record<string, ThreadReaction[]>>({});
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();
  const [replyTo, setReplyTo] = useState<DmMessage>();
  const [pack, setPack] = useState<string | null>(null);

  const data = thread.data;
  const name = personName(data?.with, wallet);
  const handle = data?.with.handle ? `@${data.with.handle}` : `${wallet.slice(0, 4)}…${wallet.slice(-4)}`;

  // A sent message shows at once, until the next read carries it.
  const messages = useMemo(() => {
    const known = new Set(data?.messages.map((m) => m.id));
    return [...(data?.messages ?? []), ...sent.filter((m) => !known.has(m.id))];
  }, [data, sent]);
  const textOf = (m: Pick<DmMessage, 'kind' | 'body'>) => (m.kind === 'sticker' ? stickerPreview(m.body) : m.body);
  const items: ThreadMessage[] = useMemo(
    () =>
      messages.map((m) => ({
        id: m.id,
        kind: m.kind === 'sticker' ? 'sticker' : 'text',
        text: m.body,
        at: Date.parse(m.at),
        mine: m.fromMe,
        author: { key: m.fromMe ? 'me' : wallet, name: m.fromMe ? 'You' : name, wallet: m.fromMe ? undefined : wallet },
        replyTo: m.replyTo
          ? {
              id: m.replyTo.id,
              name: m.replyTo.fromMe ? 'You' : name,
              text: m.replyTo.kind === 'sticker' ? stickerPreview(m.replyTo.body) : m.replyTo.body,
              stickerId: m.replyTo.kind === 'sticker' ? m.replyTo.body : null,
            }
          : null,
        reactions: mine[m.id] ?? m.reactions ?? [],
        ticks: m.fromMe ? (m.readAt ? 'seen' : 'sent') : null,
      })),
    [messages, mine, name, wallet],
  );

  async function post(run: () => Promise<{ message: DmMessage }>, clear: () => void) {
    if (sending) return;
    setSending(true);
    setError(undefined);
    try {
      const { message } = await run();
      setSent((s) => [...s, message]);
      clear();
      setReplyTo(undefined);
      void thread.refresh();
    } catch (e) {
      setError(apiReason(e) ?? 'The message didn’t send.');
    } finally {
      setSending(false);
    }
  }

  const send = () => {
    const body = draft.trim();
    if (body) void post(() => dmApi.say(wallet, body, replyTo?.id), () => setDraft(''));
  };
  const sendSticker = (id: string) => void post(() => dmApi.sticker(wallet, id, replyTo?.id), () => undefined);

  const react = (t: ThreadMessage, emoji: string, add: boolean) => {
    const id = String(t.id);
    setMine((r) => ({ ...r, [id]: toggled(t.reactions, emoji, add) }));
    (add ? dmApi.react(wallet, id, emoji) : dmApi.unreact(wallet, id, emoji))
      .then((r) => {
        setMine((x) => ({ ...x, [id]: r.reactions }));
        return thread.refresh();
      })
      .then(() =>
        setMine((x) => {
          const { [id]: _, ...rest } = x;
          return rest;
        }),
      )
      .catch((e: unknown) => {
        setMine((x) => {
          const { [id]: _, ...rest } = x;
          return rest;
        });
        toast.error('No reaction', apiReason(e) ?? undefined);
      });
  };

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
        <BackButton onPress={back} />
        <Press
          accessibilityRole="link"
          accessibilityLabel={`${name}'s profile`}
          onPress={() => router.push(`/u/${wallet}`)}
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.s10 }}
        >
          <WalletMark address={wallet} size={38} />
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
        {thread.error && !data ? (
          <View style={{ padding: space.gutter }}>
            <InlineError error={thread.error} onRetry={() => void thread.refresh()} />
          </View>
        ) : null}
        {!data && !thread.error ? (
          <View style={{ padding: space.gutter }}>
            <LoadingRows count={4} />
          </View>
        ) : data && messages.length === 0 ? (
          <View style={{ flex: 1, justifyContent: 'center', padding: space.gutter }}>
            <EmptyLine title={data.canMessage ? 'Say gm' : 'No messages yet'} line={data.canMessage ? name : 'Follow each other to message'} art={EMPTY} />
          </View>
        ) : data ? (
          <ChatThread
            messages={items}
            ready={!!data}
            onReply={data.canMessage ? (t) => setReplyTo(messages.find((m) => m.id === String(t.id))) : undefined}
            onReact={data.canMessage ? react : undefined}
            onPack={setPack}
          />
        ) : null}

        {data && !data.canMessage ? (
          // Closed until a follow is accepted: say so, and offer the follow here.
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.s10,
              paddingHorizontal: space.s14,
              paddingTop: space.s8,
              paddingBottom: Math.max(insets.bottom, space.s10),
              borderTopWidth: 1,
              borderTopColor: colors.hairline,
            }}
          >
            <Text variant="meta" style={{ flex: 1 }}>
              Follow each other first to message.
            </Text>
            <FollowButtons wallet={wallet} />
          </View>
        ) : data ? (
          <ChatComposer
            value={draft}
            onChange={setDraft}
            onSend={send}
            onSticker={(s) => sendSticker(s.id)}
            placeholder={`Message ${name}`}
            maxLength={1000}
            busy={sending}
            reply={replyTo ? { id: replyTo.id, name: replyTo.fromMe ? 'You' : name, text: textOf(replyTo), stickerId: replyTo.kind === 'sticker' ? replyTo.body : null } : null}
            onCancelReply={() => setReplyTo(undefined)}
            above={
              error ? (
                <Text variant="meta" color={colors.down} align="center">
                  {error}
                </Text>
              ) : null
            }
          />
        ) : null}
      </KeyboardAvoidingView>
      <PackSheet packId={pack} onClose={() => setPack(null)} onSend={data?.canMessage ? (s) => sendSticker(s.id) : undefined} />
    </Screen>
  );
}
