/**
 * A crew room: chat, calls and copies.
 *
 * Messages poll every three seconds for anything newer than the last one shown. A call renders as a card with the live
 * price of its market (perps and xStocks from the lists the Trade tab already keeps warm); Copy opens the person's own
 * order sheet at the call's side and leverage, and a confirmed transaction is recorded against the call with its
 * signature. Callers (and the owner) get the Call button beside the composer; everyone can chat.
 */
import { toast } from '@/ui/Toast';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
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
import { crewApi, since, type CrewCall, type CrewMessage } from '@/crew/api';
import { CallCard } from '@/crew/CallCard';
import { CallComposer } from '@/crew/CallComposer';
import { CrewAvatar } from '@/crew/CrewAvatar';
import {
  BackButton,
  Button,
  InlineError,
  LoadingRows,
  MiniBadge,
  Press,
  Screen,
  Text,
  border,
  colors,
  radius,
  size,
  space,
  typeScale,
} from '@/ui';

const POLL_MS = 3_000;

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

  const pull = useCallback(async () => {
    try {
      const r = await crewApi.messages(id, last.current || undefined);
      if (r.messages.length) {
        last.current = r.messages.at(-1)!.id;
        setMessages((prev) => {
          const seen = new Set(prev.map((m) => m.id));
          return [...prev, ...r.messages.filter((m) => !seen.has(m.id))];
        });
      }
      setError(undefined);
    } catch (e) {
      setError(e instanceof Error ? e : new Error('Messages unavailable'));
    } finally {
      setLoaded(true);
    }
  }, [id]);

  useEffect(() => {
    void pull();
    const t = setInterval(() => void pull(), POLL_MS);
    return () => clearInterval(t);
  }, [pull]);

  useEffect(() => {
    if (messages.length) setTimeout(() => scroller.current?.scrollToEnd({ animated: true }), 50);
  }, [messages.length]);

  async function send() {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      const { message } = await crewApi.say(id, text);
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
              !mine && m.kind !== 'system' && prev?.author.wallet !== m.author.wallet;
            if (m.kind === 'system')
              return (
                <Text
                  key={m.id}
                  variant="secondarySm"
                  color={colors.ink45}
                  align="center"
                  style={{ paddingVertical: space.s6 }}
                >
                  {m.text} · {since(m.createdAt)}
                </Text>
              );
            return (
              <View key={m.id} style={{ gap: space.s4, marginTop: showAuthor ? space.s8 : 0 }}>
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
                    <Text variant="body" color={mine ? colors.accentInk : colors.ink} selectable>
                      {m.text}
                    </Text>
                  </View>
                )}
              </View>
            );
          })}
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
    </Screen>
  );
}
