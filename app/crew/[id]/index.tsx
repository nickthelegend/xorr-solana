/**
 * A club room (2026-11-21, rebuilt as a Telegram-style chat after Clashy): people and agents talking, stickers,
 * reactions, and calls anyone in the club can copy in one tap.
 *
 * The header is the club: back, its crest, its name and "N members · M online" (members with the room open this
 * minute); tap it for the club's info. The thread is the shared chat kit (`src/chat-thread`): bubbles with tails, swipe
 * to reply, press and hold for reactions, Reply, Copy text, Pin (owner and callers) and Ask the agent about a call. A
 * call is a trade card with a big Copy button that opens the person's own order sheet at the call's side and leverage;
 * a confirmed fill is recorded against the call. The composer has the emoji and sticker keyboard and an attach sheet
 * where callers share a trade or one of their open positions as a call.
 *
 * One read is held open at a time and the server answers it the moment anything is posted or reacted to
 * (`useCrewRoom`). A desktop window gets the three-pane crews page instead.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDesktop } from '@/desktop/useDesktop';
import { WebCrews } from '@/web/crews/WebCrews';
import { useChatDrawer } from '@/chat/chatDrawer';
import { DEFAULT_AGENT } from '@/chat/agents';
import { apiReason } from '@/data/apiError';
import { useGoBack } from '@/nav/useGoBack';
import { useStore } from '@/state/store';
import { OrderSheet } from '@/trade/OrderSheet';
import type { Action, Asset } from '@/trade/model';
import { stickerPreview } from '@/stickers';
import {
  ChatComposer,
  ChatThread,
  PackSheet,
  PinGlyph,
  PositionGlyph,
  TradeGlyph,
  type MenuAction,
  type ThreadMessage,
} from '@/chat-thread';
import { callTitle, crewApi, sideWord, since, youIn, type CrewMessage } from '@/crew/api';
import { callMove } from '@/crew/callMove';
import { CallCard, callSymbol } from '@/crew/CallCard';
import { CallComposer, SharePosition } from '@/crew/CallComposer';
import { CrewAvatar } from '@/crew/CrewAvatar';
import { RoomIntro } from '@/crew/RoomIntro';
import { preview, useCrewRoom } from '@/crew/useCrewRoom';
import { toast } from '@/ui/Toast';
import { Icon } from '@/design/Icon';
import {
  BackButton,
  Button,
  ChangePill,
  EmptyLine,
  InlineError,
  LoadingRows,
  Press,
  Screen,
  Text,
  WalletMark,
  colors,
  percent,
  pnlTone,
  radius,
  space,
} from '@/ui';

/** A room with no messages yet: the megaphone scene (2026-11-19 ChatGPT art). */
const NO_CALLS = require('../../../assets/art/scenes/call-megaphone.png');
const AGENT_ART = require('../../../assets/art/agent-avatar.png');

/** A desktop window gets the three-pane crews page (`src/web/crews`); a phone keeps this screen. */
export default function CrewRoomRoute() {
  return useDesktop() ? <WebCrews /> : <CrewRoom />;
}

const joinedLine = (m?: CrewMessage) => !!m && m.kind === 'system' && / joined\b/.test(m.text ?? '');

function CrewRoom() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const back = useGoBack();
  const insets = useSafeAreaInsets();
  const me = useStore((s) => s.wallet?.address);
  const room = useCrewRoom(id);
  const { detail, messages, loaded, error, setError, pinned, setPinned, nowOf, pull } = room;
  const role = detail.data?.myRole ?? null;
  const canCall = role === 'owner' || role === 'caller';
  const crew = detail.data?.crew;
  const askAgent = useChatDrawer((s) => s.ask);

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<CrewMessage>();
  const [sharing, setSharing] = useState<'trade' | 'position'>();
  const [copy, setCopy] = useState<CrewMessage>();
  const [joinBusy, setJoinBusy] = useState(false);
  const [pack, setPack] = useState<string | null>(null);

  // Who is here changes while the room is open: read the club again every half minute for the header's online count.
  const reloadDetail = detail.reload;
  useEffect(() => {
    const t = setInterval(reloadDetail, 30_000);
    return () => clearInterval(t);
  }, [reloadDetail]);

  const byId = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);
  const nameOf = (m: Pick<CrewMessage, 'author' | 'agent'>) =>
    m.agent ? m.agent.name : me && m.author.wallet === me ? 'You' : m.author.walletShort;
  const thread: ThreadMessage[] = useMemo(
    () =>
      messages.map((m) => {
        const mine = !m.agent && !!me && m.author.wallet === me;
        const reply = m.replyTo;
        return {
          id: m.id,
          kind: m.kind,
          text: m.text ?? '',
          at: Date.parse(m.createdAt),
          mine,
          author: {
            key: m.agent ? `agent:${m.agent.id}` : m.author.wallet,
            name: m.agent ? m.agent.name : m.author.walletShort,
            wallet: m.author.wallet,
            badge: m.agent ? 'Agent' : m.author.role === 'owner' ? 'Owner' : m.author.role === 'caller' ? 'Caller' : null,
            agent: !!m.agent,
          },
          replyTo: reply
            ? {
                id: reply.id,
                name: byId.get(reply.id) ? nameOf(byId.get(reply.id)!) : reply.walletShort,
                text: reply.kind === 'sticker' ? stickerPreview(reply.text) : preview(reply),
                stickerId: reply.kind === 'sticker' ? reply.text : null,
              }
            : null,
          reactions: m.reactions ?? [],
          ticks: mine ? 'sent' : null,
        } satisfies ThreadMessage;
      }),
    // nameOf reads only `me`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [messages, me, byId],
  );

  async function send() {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      await room.say(text, replyTo?.id);
      setReplyTo(undefined);
      setDraft('');
    } catch (e) {
      setError(e instanceof Error ? e : new Error('Not sent'));
    } finally {
      setSending(false);
    }
  }

  async function sendSticker(stickerId: string) {
    try {
      await room.sendSticker(stickerId, replyTo?.id);
      setReplyTo(undefined);
    } catch (e) {
      setError(e instanceof Error ? e : new Error('Not sent'));
    }
  }

  const react = (m: ThreadMessage, emoji: string, add: boolean) => {
    room.react(Number(m.id), emoji, add).catch((e: unknown) => toast.error('No reaction', e instanceof Error ? e.message : undefined));
  };

  const copyAsset: Asset | undefined = copy?.call
    ? {
        kind: copy.call.kind,
        market: copy.call.market,
        name: copy.call.kind === 'memes' ? copy.call.market.slice(0, 6) : copy.call.market,
        venue: copy.call.venue,
      }
    : undefined;

  /** Several people joining in a row fold into one line. */
  const renderSystem = (_: ThreadMessage, i: number) => {
    const m = messages[i];
    if (!m) return null;
    if (joinedLine(m) && joinedLine(messages[i + 1])) return null;
    let text = youIn(m.text ?? '', me);
    if (joinedLine(m) && joinedLine(messages[i - 1])) {
      let start = i;
      while (joinedLine(messages[start - 1])) start -= 1;
      const names = messages.slice(start, i + 1).map((x) => youIn((x.text ?? '').replace(/ joined.*$/, ''), me));
      text = `${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''} joined`;
    }
    return (
      <View style={{ alignItems: 'center', marginVertical: space.s6 }}>
        <View style={{ backgroundColor: colors.control, borderRadius: 10, paddingHorizontal: 11, paddingVertical: 5, maxWidth: '86%' }}>
          <Text variant="label" color={colors.ink70} numberOfLines={2} align="center">
            {`${text} · ${since(m.createdAt)}`}
          </Text>
        </View>
      </View>
    );
  };

  const onlineLine = crew
    ? `${crew.memberCount} member${crew.memberCount === 1 ? '' : 's'}${crew.onlineCount != null ? ` · ${crew.onlineCount} online` : ''}`
    : ' ';

  return (
    <Screen gutter="none">
      {/* The club: back, crest, name and who is here. Tap for its info. */}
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
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.s10 }}
          accessibilityRole="button"
          accessibilityLabel={`${crew?.name ?? 'Club'} info`}
          onPress={() => router.push(`/crew/${id}/info`)}
        >
          <CrewAvatar name={crew?.name ?? '…'} size={38} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="rowTitle" numberOfLines={1}>
              {crew?.name ?? ' '}
            </Text>
            <Text variant="meta" numberOfLines={1}>
              {onlineLine}
            </Text>
          </View>
        </Press>
      </View>

      {pinned ? (
        <Press
          accessibilityRole="button"
          accessibilityLabel={`Pinned: ${preview(pinned)}`}
          onPress={() => (pinned.kind === 'call' && role && !pinned.copiedByMe && pinned.author.wallet !== me ? setCopy(pinned) : undefined)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.s10,
            minHeight: 48,
            paddingHorizontal: space.gutter,
            paddingVertical: space.s8,
            backgroundColor: colors.surfaceAlt,
            borderBottomWidth: 1,
            borderBottomColor: colors.hairline,
          }}
        >
          <View style={{ width: 3, alignSelf: 'stretch', borderRadius: 2, backgroundColor: colors.accent }} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="label" color={colors.accent}>
              Pinned
            </Text>
            <Text variant="meta" color={colors.ink} numberOfLines={1}>
              {pinned.kind === 'call' && pinned.call ? callTitle(pinned.call) : preview(pinned)}
            </Text>
          </View>
          {pinned.kind === 'call' && pinned.call
            ? (() => {
                const move = callMove(pinned.call, nowOf(pinned.call));
                return move == null ? null : <ChangePill label={percent(move)} tone={pnlTone(move, 1)} />;
              })()
            : null}
          {pinned.kind === 'call' && role && !pinned.copiedByMe && pinned.author.wallet !== me ? (
            <Text variant="pill" color={colors.accent}>
              Copy
            </Text>
          ) : null}
        </Press>
      ) : null}

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={insets.top + 56}>
        {detail.error ? <InlineError error={detail.error} onRetry={detail.reload} /> : null}
        {!loaded ? (
          <View style={{ padding: space.gutter }}>
            <LoadingRows count={4} />
          </View>
        ) : messages.length === 0 && !error ? (
          <View style={{ flex: 1, justifyContent: 'center', padding: space.gutter }}>
            <EmptyLine title="No messages yet" line="Say gm, or share the first trade" art={NO_CALLS} />
          </View>
        ) : (
          <ChatThread
            messages={thread}
            ready={loaded}
            group
            avatar={(m) =>
              m.author.agent ? (
                <View style={{ width: 30, height: 30, borderRadius: 15, overflow: 'hidden', backgroundColor: colors.control }}>
                  <Image source={AGENT_ART} style={{ width: 30, height: 30 }} contentFit="cover" />
                </View>
              ) : (
                <WalletMark address={m.author.wallet ?? m.author.key} size={30} />
              )
            }
            onAuthor={(m) => (m.author.agent || !m.author.wallet ? undefined : router.push(`/u/${m.author.wallet}`))}
            renderSystem={renderSystem}
            renderCall={(t) => {
              const m = byId.get(Number(t.id));
              if (!m?.call) return null;
              return <CallCard message={m} now={nowOf(m.call)} mine={t.mine} onCopy={() => setCopy(m)} />;
            }}
            menuPreview={(t) => {
              const m = byId.get(Number(t.id));
              if (!m?.call) return undefined;
              return (
                <View style={{ backgroundColor: colors.surfaceAlt, borderRadius: radius.note, paddingHorizontal: space.s14, paddingVertical: space.s10 }}>
                  <Text variant="rowTitle">{`${sideWord(m.call.side)} ${callSymbol(m.call)}${m.call.leverage ? ` ${m.call.leverage}×` : ''}`}</Text>
                  <Text variant="meta">{nameOf(m)}</Text>
                </View>
              );
            }}
            onReply={role ? (t) => setReplyTo(byId.get(Number(t.id))) : undefined}
            onReact={role ? react : undefined}
            onPack={setPack}
            actions={(t) => {
              const m = byId.get(Number(t.id));
              if (!m) return [];
              const out: MenuAction[] = [];
              if (canCall)
                out.push({
                  key: 'pin',
                  label: pinned?.id === m.id ? 'Unpin' : 'Pin',
                  icon: <PinGlyph size={18} color={colors.ink} />,
                  onPress: async () => {
                    const target = pinned?.id === m.id ? null : m.id;
                    try {
                      await crewApi.pin(id, target);
                      setPinned(target == null ? null : m);
                    } catch (e) {
                      toast.error('Not pinned', apiReason(e) ?? undefined);
                    }
                  },
                });
              if (m.kind === 'call' && m.call) {
                const c = m.call;
                out.push({
                  key: 'ask',
                  label: 'Ask the agent',
                  icon: <Icon name="sparkle" size={18} color={colors.ink} />,
                  onPress: () =>
                    askAgent(
                      DEFAULT_AGENT.name,
                      `My club called ${sideWord(c.side).toLowerCase()} ${c.kind === 'memes' ? 'a memecoin' : c.kind === 'perps' ? `${c.market.replace(/[-/].*$/, '')} perps` : c.market}. What do you make of it right now?`,
                    ),
                });
              }
              return out;
            }}
            footer={
              <>
                {loaded && messages.length > 0 && messages.every((m) => m.kind === 'system') && detail.data ? (
                  <RoomIntro about={detail.data.crew.about} role={role} />
                ) : null}
                {error && loaded ? <InlineError error={error} onRetry={() => void pull()} /> : null}
              </>
            }
          />
        )}

        {detail.data && !role ? (
          <View style={{ paddingHorizontal: space.s14, paddingTop: space.s8, paddingBottom: Math.max(insets.bottom, space.s10), borderTopWidth: 1, borderTopColor: colors.hairline }}>
            {detail.data.crew.privacy === 'invite' ? (
              <Text variant="meta" align="center">
                Invite only · ask the owner
              </Text>
            ) : (
              <Button
                label={`Join ${detail.data.crew.name}`}
                variant="accent"
                loading={joinBusy}
                onPress={async () => {
                  setJoinBusy(true);
                  try {
                    await crewApi.join(id);
                    toast.success(`Joined ${detail.data?.crew.name ?? 'the club'}`);
                    detail.reload();
                    void pull();
                  } catch (e) {
                    setError(new Error(apiReason(e) ?? 'Could not join'));
                  } finally {
                    setJoinBusy(false);
                  }
                }}
              />
            )}
          </View>
        ) : detail.data ? (
          <ChatComposer
            value={draft}
            onChange={setDraft}
            onSend={() => void send()}
            onSticker={(s) => void sendSticker(s.id)}
            placeholder="Message"
            busy={sending}
            reply={
              replyTo
                ? {
                    id: replyTo.id,
                    name: nameOf(replyTo),
                    text: replyTo.kind === 'sticker' ? stickerPreview(replyTo.text ?? '') : preview(replyTo),
                    stickerId: replyTo.kind === 'sticker' ? replyTo.text : null,
                  }
                : null
            }
            onCancelReply={() => setReplyTo(undefined)}
            attach={
              canCall
                ? [
                    { key: 'trade', label: 'Share a trade', icon: <TradeGlyph size={24} color={colors.accentInk} />, onPress: () => setSharing('trade') },
                    { key: 'position', label: 'Share a position', icon: <PositionGlyph size={24} color={colors.accentInk} />, onPress: () => setSharing('position') },
                  ]
                : []
            }
          />
        ) : null}
      </KeyboardAvoidingView>

      {sharing === 'trade' ? (
        <CallComposer
          onClose={() => setSharing(undefined)}
          onPost={async (call) => {
            await room.postCall(call);
            toast.success('Trade shared');
          }}
        />
      ) : null}
      {sharing === 'position' ? (
        <SharePosition
          onClose={() => setSharing(undefined)}
          onPost={async (call) => {
            await room.postCall(call);
            toast.success('Position shared');
          }}
        />
      ) : null}
      {copy?.call && copyAsset ? (
        <OrderSheet
          asset={copyAsset}
          action={copy.call.side as Action}
          initialAmount={copy.call.kind === 'memes' ? undefined : copy.call.sizeUsd ? String(copy.call.sizeUsd) : undefined}
          initialLeverage={copy.call.leverage}
          onClose={() => setCopy(undefined)}
          onDone={(receipt, sized) => {
            if (!receipt) return;
            const mid = copy.id;
            void room
              .recordCopy(mid, receipt.signature, sized?.usd && sized.amount > 0 ? sized.amount : null)
              .then(() => toast.success('Copy recorded'))
              .catch((e) => setError(new Error(apiReason(e) ?? 'Copy was sent but not recorded in the club')));
          }}
        />
      ) : null}
      <PackSheet packId={pack} onClose={() => setPack(null)} onSend={role ? (s) => void sendSticker(s.id) : undefined} />
    </Screen>
  );
}
