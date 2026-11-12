/**
 * A crew room: chat, calls and copies.
 *
 * The room holds one read open at a time and the server answers it the moment anything newer is posted (2026-11-13; it
 * polled every three seconds before). Press and hold a message to reply to it, pin it, copy it, or ask the agent about a
 * call. A call renders as a card with the live
 * price of its market (perps and xStocks from the lists the Trade tab already keeps warm); Copy opens the person's own
 * order sheet at the call's side and leverage, and a confirmed transaction is recorded against the call with its
 * signature. Callers (and the owner) get the Call button beside the composer; everyone can chat.
 */
import { toast } from '@/ui/Toast';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppState,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TextInput,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useChatDrawer } from '@/chat/chatDrawer';
import { DEFAULT_AGENT } from '@/chat/agents';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { apiReason } from '@/data/apiError';
import { useCachedAsync } from '@/data/cache';
import { system } from '@/data/system';
import { Icon } from '@/design/Icon';
import { useGoBack } from '@/nav/useGoBack';
import { shellApi } from '@/shell/api';
import { useStore } from '@/state/store';
import { OrderSheet } from '@/trade/OrderSheet';
import type { Action, Asset } from '@/trade/model';
import { callTitle, crewApi, since, youIn, type CrewCall, type CrewMessage } from '@/crew/api';
import { CallCard } from '@/crew/CallCard';
import { CallComposer } from '@/crew/CallComposer';
import { CrewAvatar } from '@/crew/CrewAvatar';
import { RoomIntro } from '@/crew/RoomIntro';
import {
  BackButton,
  Button,
  InlineError,
  LoadingRows,
  MiniBadge,
  NavRow,
  Press,
  Screen,
  Sheet,
  Text,
  border,
  colors,
  radius,
  size,
  space,
  typeScale,
} from '@/ui';

/** How long one read is held open waiting for a post. Under the server's cap and the client's read timeout. */
const WAIT_S = 25;
/** Pause after a failed read, and between checks while the app is in the background. */
const RETRY_MS = 3_000;
/** The shortest gap between two reads, whatever the server does. */
const MIN_TURN_MS = 1_500;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One line saying what a message is, for a reply preview or the pinned banner. */
function preview(m: {
  kind: CrewMessage['kind'] | null;
  text: string | null;
  call: CrewCall | null;
}) {
  if (m.kind === 'call' && m.call)
    return `Call: ${callTitle(m.call)}${m.text ? ` · ${m.text}` : ''}`;
  return m.text ?? '';
}

export default function CrewRoom() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const back = useGoBack();
  const insets = useSafeAreaInsets();
  const me = useStore((s) => s.wallet?.address);
  const detail = useCachedAsync(`crew:${id}`, () => crewApi.get(id), [id]);
  const [messages, setMessages] = useState<CrewMessage[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<Error>();
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  /** Bumped on send: a fresh input drops the height a multi-line draft grew to. */
  const [composerKey, setComposerKey] = useState(0);
  const [composing, setComposing] = useState(false);
  const [copy, setCopy] = useState<CrewMessage>();
  const [joinBusy, setJoinBusy] = useState(false);
  const [pinned, setPinned] = useState<CrewMessage | null>(null);
  /** The message whose actions are open (press and hold). */
  const [acting, setActing] = useState<CrewMessage>();
  const [replyTo, setReplyTo] = useState<CrewMessage>();
  const askAgent = useChatDrawer((s) => s.ask);
  const scroller = useRef<ScrollView>(null);
  const last = useRef(0);
  const role = detail.data?.myRole ?? null;

  // Live prices for call cards, from the lists Trade already keeps warm.
  const perps = useCachedAsync('perps:all', () => shellApi.allPerps(), []);
  const stocks = useCachedAsync('xstocks', () => system.xstocks(), []);
  const nowOf = useMemo(() => {
    const map = new Map<string, number>();
    for (const { row } of perps.data?.rows ?? [])
      if (row.markPrice != null) map.set(`perps:${row.market}`, row.markPrice);
    for (const r of stocks.data?.rows ?? [])
      if (r.price != null) map.set(`stocks:${r.symbol}`, r.price);
    return (call: CrewCall) => map.get(`${call.kind}:${call.market}`) ?? null;
  }, [perps.data, stocks.data]);

  /** One read; true when it answered. With `wait`, the server holds it until something newer is posted. */
  const pull = useCallback(
    async (wait = 0): Promise<boolean> => {
      try {
        const r = await crewApi.messages(id, last.current || undefined, wait);
        if (r.messages.length) {
          last.current = Math.max(last.current, r.messages.at(-1)!.id);
          setMessages((prev) => {
            const seen = new Set(prev.map((m) => m.id));
            return [...prev, ...r.messages.filter((m) => !seen.has(m.id))];
          });
        }
        if (r.pinned !== undefined) setPinned(r.pinned);
        setError(undefined);
        return true;
      } catch (e) {
        setError(e instanceof Error ? e : new Error('Messages unavailable'));
        return false;
      } finally {
        setLoaded(true);
      }
    },
    [id],
  );

  // One held read after another while the room is open and the app is in front; a failure waits before trying again.
  useEffect(() => {
    let alive = true;
    void (async () => {
      await pull();
      while (alive) {
        if (AppState.currentState !== 'active' || !last.current) {
          await sleep(RETRY_MS);
          if (alive && AppState.currentState === 'active') await pull();
          continue;
        }
        const t0 = Date.now();
        const ok = await pull(WAIT_S);
        if (!alive) break;
        if (!ok) await sleep(RETRY_MS);
        // A server that answers at once instead of holding (an older build, a proxy) must not turn this into a spin.
        else if (Date.now() - t0 < MIN_TURN_MS) await sleep(MIN_TURN_MS);
      }
    })();
    return () => {
      alive = false;
    };
  }, [pull]);

  useEffect(() => {
    if (messages.length) setTimeout(() => scroller.current?.scrollToEnd({ animated: true }), 50);
  }, [messages.length]);

  async function send() {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      const { message } = await crewApi.say(id, text, replyTo?.id);
      setReplyTo(undefined);
      setDraft('');
      setComposerKey((k) => k + 1);
      last.current = Math.max(last.current, message.id);
      setMessages((prev) => [...prev, message]);
    } catch (e) {
      setError(new Error(apiReason(e) ?? (e instanceof Error ? e.message : 'Not sent')));
    } finally {
      setSending(false);
    }
  }

  const crew = detail.data?.crew;
  const copyAsset: Asset | undefined = copy?.call
    ? {
        kind: copy.call.kind,
        market: copy.call.market,
        name: copy.call.kind === 'memes' ? copy.call.market.slice(0, 6) : copy.call.market,
        venue: copy.call.venue,
      }
    : undefined;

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
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.s10 }}
          accessibilityRole="button"
          accessibilityLabel="Crew info and members"
          onPress={() => router.push(`/crew/${id}/info`)}
        >
          <CrewAvatar name={crew?.name ?? '…'} size={38} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="cardTitle" numberOfLines={1}>
              {crew?.name ?? ' '}
            </Text>
            <Text variant="secondarySm" color={colors.ink45} numberOfLines={1}>
              {crew
                ? `${crew.memberCount} member${crew.memberCount === 1 ? '' : 's'} · ${crew.callCount} call${crew.callCount === 1 ? '' : 's'}`
                : ' '}
            </Text>
          </View>
        </Press>
        <Press
          accessibilityRole="button"
          accessibilityLabel="Crew info"
          hitHeight={size.hit}
          onPress={() => router.push(`/crew/${id}/info`)}
        >
          <Icon name="more" size={20} color={colors.ink65} />
        </Press>
      </View>

      {pinned ? (
        <Press
          accessibilityRole="button"
          accessibilityLabel={`Pinned: ${preview(pinned)}`}
          onLongPress={() => setActing(pinned)}
          onPress={() => setActing(pinned)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.s10,
            minHeight: 44,
            paddingHorizontal: space.gutter,
            paddingVertical: space.s8,
            backgroundColor: colors.surfaceAlt,
            borderBottomWidth: 1,
            borderBottomColor: colors.hairline,
          }}
        >
          <View
            style={{
              width: 3,
              alignSelf: 'stretch',
              borderRadius: 2,
              backgroundColor: colors.accent,
            }}
          />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="secondarySm" color={colors.accent}>
              Pinned · {pinned.author.walletShort}
            </Text>
            <Text variant="secondarySm" color={colors.ink} numberOfLines={1}>
              {preview(pinned)}
            </Text>
          </View>
        </Press>
      ) : null}

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={insets.top + 56}
      >
        <ScrollView
          ref={scroller}
          style={{ flex: 1 }}
          keyboardDismissMode="interactive"
          contentContainerStyle={{ padding: space.gutter, gap: space.s8 }}
        >
          {detail.error ? <InlineError error={detail.error} onRetry={detail.reload} /> : null}
          {!loaded ? (
            <LoadingRows count={4} />
          ) : messages.length === 0 && !error ? (
            <Text
              variant="secondary"
              color={colors.ink45}
              align="center"
              style={{ paddingVertical: space.s30 }}
            >
              No messages yet. Say hi, or post the first call.
            </Text>
          ) : null}
          {messages.map((m, i) => {
            const mine = !!me && m.author.wallet === me;
            const prev = messages[i - 1];
            const showAuthor =
              !mine &&
              m.kind !== 'system' &&
              (prev?.kind === 'system' || prev?.author.wallet !== m.author.wallet);
            if (m.kind === 'system')
              return (
                <Text
                  key={m.id}
                  variant="secondarySm"
                  color={colors.ink45}
                  align="center"
                  style={{ paddingVertical: space.s6 }}
                >
                  {youIn(m.text ?? '', me)} · {since(m.createdAt)}
                </Text>
              );
            return (
              <Press
                key={m.id}
                accessibilityHint="Press and hold for reply, pin and copy"
                onLongPress={() => setActing(m)}
                delayLongPress={320}
                style={{ gap: space.s4, marginTop: showAuthor ? space.s8 : 0 }}
              >
                {showAuthor ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
                    <Text variant="secondarySm" color={colors.ink55} figure="market">
                      {m.author.walletShort}
                    </Text>
                    {m.author.role === 'owner' || m.author.role === 'caller' ? (
                      <MiniBadge label={m.author.role === 'owner' ? 'Owner' : 'Caller'} />
                    ) : null}
                  </View>
                ) : null}
                {m.kind === 'call' && m.call ? (
                  <CallCard message={m} now={nowOf(m.call)} mine={mine} onCopy={() => setCopy(m)} />
                ) : (
                  <View
                    style={{
                      alignSelf: mine ? 'flex-end' : 'flex-start',
                      maxWidth: '82%',
                      paddingHorizontal: space.s14,
                      paddingVertical: space.s10,
                      borderRadius: radius.card,
                      borderBottomRightRadius: mine ? radius.glyph : radius.card,
                      borderBottomLeftRadius: mine ? radius.card : radius.glyph,
                      backgroundColor: mine ? colors.accent : colors.surfaceAlt,
                    }}
                  >
                    {m.replyTo ? (
                      <View
                        style={{
                          borderLeftWidth: 2,
                          borderLeftColor: mine ? colors.accentInk : colors.accent,
                          paddingLeft: space.s8,
                          marginBottom: space.s6,
                          opacity: 0.85,
                        }}
                      >
                        <Text variant="secondarySm" color={mine ? colors.accentInk : colors.accent}>
                          {m.replyTo.walletShort}
                        </Text>
                        <Text
                          variant="secondarySm"
                          color={mine ? colors.accentInk : colors.ink55}
                          numberOfLines={2}
                        >
                          {preview(m.replyTo)}
                        </Text>
                      </View>
                    ) : null}
                    <Text variant="body" color={mine ? colors.accentInk : colors.ink}>
                      {m.text}
                    </Text>
                  </View>
                )}
              </Press>
            );
          })}
          {loaded && messages.length > 0 && messages.every((m) => m.kind === 'system') && detail.data ? (
            <RoomIntro about={detail.data.crew.about} role={role} />
          ) : null}
          {error && loaded ? <InlineError error={error} onRetry={() => void pull()} /> : null}
        </ScrollView>

        <View
          style={{
            paddingHorizontal: space.s14,
            paddingTop: space.s8,
            paddingBottom: Math.max(insets.bottom, space.s10),
            borderTopWidth: 1,
            borderTopColor: colors.hairline,
          }}
        >
          {detail.data && !role ? (
            detail.data.crew.privacy === 'invite' ? (
              <Text variant="secondary" color={colors.ink55} align="center">
                This crew is invite only. Ask its owner for the code.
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
                    toast.success(`Joined ${detail.data?.crew.name ?? 'the crew'}`);
                    detail.reload();
                    void pull();
                  } catch (e) {
                    setError(new Error(apiReason(e) ?? 'Could not join'));
                  } finally {
                    setJoinBusy(false);
                  }
                }}
              />
            )
          ) : (
            <View style={{ gap: space.s8 }}>
              {replyTo ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10 }}>
                  <View
                    style={{
                      width: 3,
                      alignSelf: 'stretch',
                      borderRadius: 2,
                      backgroundColor: colors.accent,
                    }}
                  />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text variant="tagSm" color={colors.accent}>
                      Replying to {replyTo.author.walletShort}
                    </Text>
                    <Text variant="secondarySm" color={colors.ink55} numberOfLines={1}>
                      {preview(replyTo)}
                    </Text>
                  </View>
                  <Press
                    accessibilityRole="button"
                    accessibilityLabel="Cancel reply"
                    hitHeight={size.hit}
                    hitWidth={size.hit}
                    onPress={() => setReplyTo(undefined)}
                  >
                    <Icon name="close" size={16} color={colors.ink55} />
                  </Press>
                </View>
              ) : null}
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.s8 }}>
                {role === 'owner' || role === 'caller' ? (
                  <Press
                    accessibilityRole="button"
                    accessibilityLabel="Post a call"
                    onPress={() => setComposing(true)}
                    style={{
                      height: 44,
                      paddingHorizontal: space.s14,
                      borderRadius: radius.full,
                      backgroundColor: colors.upBg,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: space.s6,
                    }}
                  >
                    <Icon name="plus" size={16} color={colors.up} strokeWidth={2.6} />
                    <Text variant="control" color={colors.up}>
                      Call
                    </Text>
                  </Press>
                ) : null}
                <TextInput
                  key={composerKey}
                  accessibilityLabel="Message"
                  placeholder="Message"
                  placeholderTextColor={colors.ink45}
                  value={draft}
                  onChangeText={(t) => setDraft(t.slice(0, 500))}
                  multiline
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
                  onPress={send}
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 22,
                    backgroundColor: draft.trim() ? colors.accent : colors.control,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Icon
                    name="send"
                    size={18}
                    color={draft.trim() ? colors.accentInk : colors.ink38}
                  />
                </Press>
              </View>
            </View>
          )}
        </View>
      </KeyboardAvoidingView>

      {composing ? (
        <CallComposer
          onClose={() => setComposing(false)}
          onPost={async (call) => {
            try {
              const { message } = await crewApi.call(id, call);
              toast.success('Call posted', 'Your crew sees it now.');
              last.current = Math.max(last.current, message.id);
              setMessages((prev) => [...prev, message]);
            } catch (e) {
              throw new Error(
                apiReason(e) ?? (e instanceof Error ? e.message : 'The call was not posted.'),
              );
            }
          }}
        />
      ) : null}
      {copy?.call && copyAsset ? (
        <OrderSheet
          asset={copyAsset}
          action={copy.call.side as Action}
          initialAmount={
            copy.call.kind === 'memes'
              ? undefined
              : copy.call.sizeUsd
                ? String(copy.call.sizeUsd)
                : undefined
          }
          initialLeverage={copy.call.leverage}
          onClose={() => setCopy(undefined)}
          onDone={(receipt, sized) => {
            if (!receipt) return;
            const mid = copy.id;
            void crewApi
              .copied(
                id,
                mid,
                receipt.signature,
                sized?.usd && sized.amount > 0 ? sized.amount : null,
              )
              .then((r) => {
                toast.success('Copy recorded', 'Your crew sees you followed this call.');
                return setMessages((prev) =>
                  prev.map((m) =>
                    m.id === mid ? { ...m, copyCount: r.copyCount, copiedByMe: true } : m,
                  ),
                );
              })
              .catch((e) =>
                setError(new Error(apiReason(e) ?? 'Copy was sent but not recorded in the crew')),
              );
          }}
        />
      ) : null}
      <Sheet
        visible={!!acting}
        onClose={() => setActing(undefined)}
        title={acting?.kind === 'call' ? 'Call' : 'Message'}
        subtitle={acting ? `${acting.author.walletShort} · ${since(acting.createdAt)}` : undefined}
      >
        {acting ? (
          <View>
            {role ? (
              <NavRow
                icon="chat"
                title="Reply"
                onPress={() => {
                  setReplyTo(acting);
                  setActing(undefined);
                }}
              />
            ) : null}
            {role === 'owner' || role === 'caller' ? (
              <NavRow
                icon="star"
                title={pinned?.id === acting.id ? 'Unpin' : 'Pin to the top'}
                onPress={async () => {
                  const target = pinned?.id === acting.id ? null : acting.id;
                  setActing(undefined);
                  try {
                    await crewApi.pin(id, target);
                    setPinned(target == null ? null : acting);
                    toast.success(target == null ? 'Unpinned' : 'Pinned for the crew');
                  } catch (e) {
                    toast.error('Not pinned', apiReason(e) ?? undefined);
                  }
                }}
              />
            ) : null}
            {acting.kind === 'call' && acting.call ? (
              <NavRow
                icon="sparkle"
                title="Ask the agent about this call"
                detail="Opens the chat with the question ready to send"
                onPress={() => {
                  const c = acting.call!;
                  setActing(undefined);
                  askAgent(
                    DEFAULT_AGENT.name,
                    `My crew called ${c.side} ${c.kind === 'memes' ? 'a memecoin' : c.kind === 'perps' ? `${c.market.replace(/[-/].*$/, '')} perps` : c.market}. What do you make of it right now?`,
                  );
                }}
              />
            ) : null}
            {acting.text ? (
              <NavRow
                icon="copy"
                title="Copy text"
                onPress={async () => {
                  await Clipboard.setStringAsync(acting.text ?? '');
                  setActing(undefined);
                  toast.success('Copied');
                }}
              />
            ) : null}
          </View>
        ) : null}
      </Sheet>
    </Screen>
  );
}
