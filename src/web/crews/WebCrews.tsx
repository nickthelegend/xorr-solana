/**
 * Crews on the desktop (2026-11-13), in the three panes Discord and Telegram desktop use: your crews on the left, the
 * room in the middle, and on the right the pinned call with its live P&L and the members.
 *
 * The room runs the phone's held-read loop (`useCrewRoom`): one read held open, answered the moment anything is posted.
 * Hover a message for Reply, Pin, Copy text and Ask the agent. Copy on a call opens the order ticket docked in the right
 * pane at the caller's side and leverage, and a confirmed transaction is recorded against the call with its signature.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { NotSignedIn, apiReason } from '@/data/apiError';
import { useCachedAsync } from '@/data/cache';
import type { AsyncState } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { Icon, type IconName } from '@/design/Icon';
import { DEFAULT_AGENT } from '@/chat/agents';
import { useChatDrawer } from '@/chat/chatDrawer';
import {
  crewApi,
  callTitle,
  since,
  youIn,
  type CrewMember,
  type CrewMessage,
  type CrewSummary,
} from '@/crew/api';
import { CallCard, callMove } from '@/crew/CallCard';
import { CallComposer } from '@/crew/CallComposer';
import { CrewAvatar } from '@/crew/CrewAvatar';
import { preview, useCrewRoom } from '@/crew/useCrewRoom';
import { useStore } from '@/state/store';
import { OrderSheet } from '@/trade/OrderSheet';
import type { Action, Asset } from '@/trade/model';
import { colors, price, signIn, typeScale } from '@/ui';
import { toast } from '@/ui/Toast';
import {
  Badge,
  Btn,
  Hoverable,
  IconBtn,
  Panel,
  SkeletonRows,
  WEmpty,
  WError,
  WText,
  deltaColor,
} from '../kit';
import { wcolor, wradius, wspace } from '../theme';

export function WebCrews() {
  const router = useRouter();
  const { id: routeId } = useLocalSearchParams<{ id?: string }>();
  const mine = useCachedAsync('crews:mine', () => crewApi.list('mine'), []);
  useFreshOnReturn(mine);
  const id = routeId ?? mine.data?.crews[0]?.id;
  const open = (crew: string) => router.replace(`/crew/${crew}` as never);
  return (
    <View
      style={{ flex: 1, flexDirection: 'row', gap: wspace.x2, padding: wspace.x2, minHeight: 0 }}
    >
      <Panel flush style={{ width: 288 }}>
        <CrewList mine={mine} selected={id} onOpen={open} />
      </Panel>
      {id ? (
        <Room
          key={id}
          id={id}
          onLeft={() => {
            mine.reload();
            router.replace('/crew' as never);
          }}
        />
      ) : mine.loading ? (
        <Panel style={{ flex: 1 }}>
          <SkeletonRows count={10} height={44} />
        </Panel>
      ) : mine.error instanceof NotSignedIn ? (
        <Panel style={{ flex: 1 }} bodyStyle={{ justifyContent: 'center' }}>
          <WEmpty
            icon="users"
            title="Sign in to see your crews"
            action={{ label: 'Sign in', onPress: signIn }}
          />
        </Panel>
      ) : (
        <Panel style={{ flex: 1 }} bodyStyle={{ justifyContent: 'center' }}>
          <WEmpty
            icon="users"
            title="You are not in a crew yet"
            body="Join one from the list on the left, or start your own. Callers post trades; members copy them from their own wallets."
            action={{
              label: 'Create a crew',
              icon: 'plus',
              onPress: () => router.push('/crew/new'),
            }}
          />
        </Panel>
      )}
    </View>
  );
}

/* ------------------------------------------------------------------ left: your crews, then crews to join */

function CrewList({
  mine,
  selected,
  onOpen,
}: {
  mine: AsyncState<{ crews: CrewSummary[] }>;
  selected?: string;
  onOpen: (id: string) => void;
}) {
  const router = useRouter();
  const me = useStore((s) => s.wallet?.address);
  const [q, setQ] = useState('');
  const discover = useCachedAsync(`crews:discover:${q.trim()}`, () => crewApi.list('discover', q), [
    q,
  ]);
  const [joining, setJoining] = useState<string>();
  const t = q.trim().toLowerCase();
  const crews = (mine.data?.crews ?? []).filter(
    (c) => !t || `${c.name} ${c.handle}`.toLowerCase().includes(t),
  );
  const others = (discover.data?.crews ?? []).filter((c) => !c.myRole).slice(0, 8);
  return (
    <View style={{ flex: 1 }}>
      <View
        style={{
          padding: wspace.x3,
          gap: wspace.x2 + 2,
          borderBottomWidth: 1,
          borderBottomColor: colors.hairline,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <WText role="h2" style={{ flex: 1 }} accessibilityRole="header">
            Crews
          </WText>
          <IconBtn
            icon="target"
            label="Top callers and every public crew"
            onPress={() => router.push('/crew/leaderboard' as Href)}
            size={28}
          />
          <IconBtn
            icon="plus"
            label="Create a crew"
            onPress={() => router.push('/crew/new')}
            size={28}
          />
        </View>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: wspace.x2,
            height: 32,
            paddingHorizontal: wspace.x2 + 2,
            borderRadius: wradius.control,
            backgroundColor: colors.inputBg,
            borderWidth: 1,
            borderColor: colors.inputBorder,
          }}
        >
          <Icon name="search" size={14} color={colors.ink40} />
          <TextInput
            accessibilityLabel="Search crews"
            placeholder="Search crews"
            placeholderTextColor={colors.ink38}
            value={q}
            onChangeText={setQ}
            style={[typeScale.body, { flex: 1, color: colors.ink, fontSize: 13, height: 30 }]}
          />
        </View>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingVertical: wspace.x1 }}>
        <WText
          role="label"
          color={colors.ink38}
          style={{ paddingHorizontal: wspace.x3, paddingTop: wspace.x2, paddingBottom: wspace.x1 }}
        >
          Your crews
        </WText>
        {mine.error && !(mine.error instanceof NotSignedIn) ? (
          <WError compact error={mine.error} onRetry={mine.reload} />
        ) : mine.loading ? (
          <SkeletonRows count={4} height={52} />
        ) : crews.length ? (
          crews.map((c) => {
            const on = c.id === selected;
            return (
              <Hoverable
                key={c.id}
                accessibilityRole="button"
                accessibilityLabel={`${c.name}${c.lastMessage ? `. ${c.lastMessage.text ?? ''}` : ''}`}
                accessibilityState={{ selected: on }}
                onPress={() => onOpen(c.id)}
                hoverStyle={on ? null : { backgroundColor: wcolor.hover }}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: wspace.x2 + 2,
                  height: 56,
                  marginHorizontal: wspace.x2,
                  paddingHorizontal: wspace.x2,
                  borderRadius: wradius.control,
                  backgroundColor: on ? wcolor.selected : 'transparent',
                }}
              >
                <CrewAvatar name={c.name} size={36} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x1 + 2 }}>
                    <WText role="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
                      {c.name}
                    </WText>
                    {c.myRole === 'owner' || c.myRole === 'caller' ? (
                      <Badge label={c.myRole === 'owner' ? 'Owner' : 'Caller'} tone="brand" />
                    ) : null}
                  </View>
                  <WText role="micro" color={colors.ink45} numberOfLines={1}>
                    {c.lastMessage
                      ? c.lastMessage.kind === 'call'
                        ? `Call · ${c.lastMessage.text ?? ''}`
                        : youIn(c.lastMessage.text ?? '', me)
                      : `${c.memberCount} members`}
                  </WText>
                </View>
                {c.lastMessage ? (
                  <WText role="micro" color={colors.ink38}>
                    {since(c.lastMessage.createdAt)}
                  </WText>
                ) : null}
              </Hoverable>
            );
          })
        ) : (
          <WText
            role="small"
            color={colors.ink45}
            style={{ paddingHorizontal: wspace.x3, paddingVertical: wspace.x2 }}
          >
            {t ? 'None of your crews match.' : 'None yet. Join one below.'}
          </WText>
        )}
        <WText
          role="label"
          color={colors.ink38}
          style={{ paddingHorizontal: wspace.x3, paddingTop: wspace.x4, paddingBottom: wspace.x1 }}
        >
          Public crews
        </WText>
        {discover.error ? (
          <WError compact error={discover.error} onRetry={discover.reload} />
        ) : discover.loading ? (
          <SkeletonRows count={3} height={52} />
        ) : others.length ? (
          others.map((c) => (
            <View
              key={c.id}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: wspace.x2 + 2,
                minHeight: 56,
                marginHorizontal: wspace.x2,
                paddingHorizontal: wspace.x2,
              }}
            >
              <Hoverable
                accessibilityRole="button"
                accessibilityLabel={`Preview ${c.name}`}
                onPress={() => onOpen(c.id)}
                hoverStyle={{ opacity: 0.85 }}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: wspace.x2 + 2,
                  flex: 1,
                  minWidth: 0,
                }}
              >
                <CrewAvatar name={c.name} size={32} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <WText role="bodyStrong" numberOfLines={1}>
                    {c.name}
                  </WText>
                  <WText role="micro" color={colors.ink45} numberOfLines={1}>
                    {`${c.memberCount} members · ${c.callCount} calls`}
                  </WText>
                </View>
              </Hoverable>
              <Btn
                size="sm"
                label="Join"
                loading={joining === c.id}
                onPress={async () => {
                  setJoining(c.id);
                  try {
                    await crewApi.join(c.id);
                    toast.success(`Joined ${c.name}`);
                    mine.reload();
                    discover.reload();
                    onOpen(c.id);
                  } catch (e) {
                    toast.error('Could not join', apiReason(e) ?? undefined);
                  } finally {
                    setJoining(undefined);
                  }
                }}
              />
            </View>
          ))
        ) : (
          <WText
            role="small"
            color={colors.ink45}
            style={{ paddingHorizontal: wspace.x3, paddingVertical: wspace.x2 }}
          >
            {t ? 'No public crews match.' : 'You are in every public crew.'}
          </WText>
        )}
      </ScrollView>
    </View>
  );
}

/* ------------------------------------------------------------------ middle: the room; right: pinned call and members */

function Room({ id, onLeft }: { id: string; onLeft: () => void }) {
  const me = useStore((s) => s.wallet?.address);
  const room = useCrewRoom(id);
  const { detail, messages, loaded, error, pinned, nowOf, role } = room;
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<CrewMessage>();
  const [composing, setComposing] = useState(false);
  const [copy, setCopy] = useState<CrewMessage>();
  const [joinBusy, setJoinBusy] = useState(false);
  const scroller = useRef<ScrollView>(null);
  const askAgent = useChatDrawer((s) => s.ask);
  const crew = detail.data?.crew;
  const canCall = role === 'owner' || role === 'caller';

  useEffect(() => {
    if (messages.length) setTimeout(() => scroller.current?.scrollToEnd({ animated: false }), 30);
  }, [messages.length]);

  async function send() {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      await room.say(text, replyTo?.id);
      setReplyTo(undefined);
      setDraft('');
    } catch (e) {
      room.setError(e instanceof Error ? e : new Error('Not sent'));
    } finally {
      setSending(false);
    }
  }

  const act = (m: CrewMessage): { icon: IconName; label: string; onPress: () => void }[] => [
    ...(role ? [{ icon: 'chat' as IconName, label: 'Reply', onPress: () => setReplyTo(m) }] : []),
    ...(canCall
      ? [
          {
            icon: 'star' as IconName,
            label: pinned?.id === m.id ? 'Unpin' : 'Pin for the crew',
            onPress: async () => {
              try {
                await room.pin(pinned?.id === m.id ? null : m);
                toast.success(pinned?.id === m.id ? 'Unpinned' : 'Pinned for the crew');
              } catch (e) {
                toast.error('Not pinned', apiReason(e) ?? undefined);
              }
            },
          },
        ]
      : []),
    ...(m.kind === 'call' && m.call
      ? [
          {
            icon: 'sparkle' as IconName,
            label: 'Ask the agent about this call',
            onPress: () => {
              const c = m.call!;
              askAgent(
                DEFAULT_AGENT.name,
                `My crew called ${c.side} ${c.kind === 'memes' ? 'a memecoin' : c.kind === 'perps' ? `${c.market.replace(/[-/].*$/, '')} perps` : c.market}. What do you make of it right now?`,
              );
            },
          },
        ]
      : []),
    ...(m.text
      ? [
          {
            icon: 'copy' as IconName,
            label: 'Copy text',
            onPress: async () => {
              await Clipboard.setStringAsync(m.text ?? '');
              toast.success('Copied');
            },
          },
        ]
      : []),
  ];

  const copyAsset: Asset | undefined = copy?.call
    ? {
        kind: copy.call.kind,
        market: copy.call.market,
        name: copy.call.kind === 'memes' ? copy.call.market.slice(0, 6) : copy.call.market,
        venue: copy.call.venue,
      }
    : undefined;

  return (
    <>
      <Panel flush style={{ flex: 1 }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: wspace.x3,
            height: 60,
            paddingHorizontal: wspace.x4,
            borderBottomWidth: 1,
            borderBottomColor: colors.hairline,
          }}
        >
          <CrewAvatar name={crew?.name ?? '…'} size={36} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <WText role="h2" numberOfLines={1} style={{ fontSize: 15 }}>
              {crew?.name ?? ' '}
            </WText>
            <WText role="micro" color={colors.ink45} numberOfLines={1}>
              {crew
                ? `@${crew.handle} · ${crew.memberCount} member${crew.memberCount === 1 ? '' : 's'} · ${crew.callCount} call${crew.callCount === 1 ? '' : 's'}${crew.privacy === 'invite' ? ' · invite only' : ''}`
                : ' '}
            </WText>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x1 + 2 }}>
            <View
              style={{
                width: 7,
                height: 7,
                borderRadius: 4,
                backgroundColor: error ? colors.warn : colors.brandMint,
              }}
            />
            <WText role="micro" color={colors.ink45}>
              {error ? 'Reconnecting' : 'Live'}
            </WText>
          </View>
        </View>
        {pinned ? (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: wspace.x3,
              minHeight: 40,
              paddingHorizontal: wspace.x4,
              paddingVertical: wspace.x2,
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
                backgroundColor: colors.brandLavender,
              }}
            />
            <Icon name="star" size={13} color={colors.brandLavender} />
            <WText role="small" numberOfLines={1} style={{ flex: 1 }}>
              <WText
                role="smallStrong"
                color={colors.brandLavender}
              >{`Pinned by ${pinned.author.walletShort}  `}</WText>
              {preview(pinned)}
            </WText>
          </View>
        ) : null}
        <ScrollView
          ref={scroller}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingVertical: wspace.x3 }}
        >
          {detail.error ? (
            <WError error={detail.error} onRetry={detail.reload} label="Crew" />
          ) : null}
          {!loaded ? (
            <SkeletonRows count={6} height={48} />
          ) : messages.length === 0 && !error ? (
            <WEmpty
              icon="chat"
              title="No messages yet"
              body={
                canCall
                  ? 'Say hi, or post the first call.'
                  : 'Say hi. Calls from the crew’s callers show here with their live P&L.'
              }
            />
          ) : null}
          {messages.map((m, i) => {
            const prev = messages[i - 1];
            if (m.kind === 'system')
              return (
                <WText
                  key={m.id}
                  role="micro"
                  color={colors.ink40}
                  align="center"
                  style={{ paddingVertical: wspace.x2 }}
                >
                  {`${youIn(m.text ?? '', me)} · ${since(m.createdAt)}`}
                </WText>
              );
            const grouped =
              prev &&
              prev.kind !== 'system' &&
              prev.author.wallet === m.author.wallet &&
              Date.parse(m.createdAt) - Date.parse(prev.createdAt) < 5 * 60_000;
            return (
              <MessageRow
                key={m.id}
                m={m}
                grouped={!!grouped}
                mine={!!me && m.author.wallet === me}
                actions={act(m)}
                now={m.call ? nowOf(m.call) : null}
                onCopy={() => setCopy(m)}
              />
            );
          })}
          {error && loaded ? (
            <View style={{ paddingHorizontal: wspace.x4 }}>
              <WError compact error={error} onRetry={() => void room.pull()} label="Messages" />
            </View>
          ) : null}
        </ScrollView>
        <View
          style={{
            padding: wspace.x3,
            gap: wspace.x2,
            borderTopWidth: 1,
            borderTopColor: colors.hairline,
          }}
        >
          {detail.data && !role ? (
            detail.data.crew.privacy === 'invite' ? (
              <WText role="small" color={colors.ink55} align="center">
                This crew is invite only. Ask its owner for the code.
              </WText>
            ) : (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x3 }}>
                <WText role="small" color={colors.ink55} style={{ flex: 1 }}>
                  You are previewing this crew. Join to chat and copy its calls.
                </WText>
                <Btn
                  variant="primary"
                  label={`Join ${detail.data.crew.name}`}
                  loading={joinBusy}
                  onPress={async () => {
                    setJoinBusy(true);
                    try {
                      await crewApi.join(id);
                      toast.success(`Joined ${detail.data?.crew.name ?? 'the crew'}`);
                      detail.reload();
                      void room.pull();
                    } catch (e) {
                      room.setError(new Error(apiReason(e) ?? 'Could not join'));
                    } finally {
                      setJoinBusy(false);
                    }
                  }}
                />
              </View>
            )
          ) : (
            <>
              {replyTo ? (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: wspace.x2 + 2,
                    paddingHorizontal: wspace.x1,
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
                    <WText
                      role="micro"
                      color={colors.accent}
                    >{`Replying to ${replyTo.author.walletShort}`}</WText>
                    <WText role="small" color={colors.ink55} numberOfLines={1}>
                      {preview(replyTo)}
                    </WText>
                  </View>
                  <IconBtn
                    icon="close"
                    label="Cancel reply"
                    onPress={() => setReplyTo(undefined)}
                    size={26}
                  />
                </View>
              ) : null}
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: wspace.x2 }}>
                {canCall ? (
                  <Btn
                    variant="long"
                    icon="plus"
                    label="Call"
                    tooltip="Post a trade call"
                    onPress={() => setComposing(true)}
                    style={{ height: 38 }}
                  />
                ) : null}
                <TextInput
                  accessibilityLabel="Message"
                  placeholder={crew ? `Message ${crew.name}` : 'Message'}
                  placeholderTextColor={colors.ink38}
                  value={draft}
                  onChangeText={(t) => setDraft(t.slice(0, 500))}
                  multiline
                  onKeyPress={(e) => {
                    const ne = e.nativeEvent as { key: string; shiftKey?: boolean };
                    if (ne.key === 'Enter' && !ne.shiftKey) {
                      (e as unknown as { preventDefault?: () => void }).preventDefault?.();
                      void send();
                    }
                  }}
                  style={[
                    typeScale.body,
                    {
                      flex: 1,
                      color: colors.ink,
                      backgroundColor: colors.inputBg,
                      borderRadius: wradius.control,
                      borderWidth: 1,
                      borderColor: colors.inputBorder,
                      paddingHorizontal: wspace.x3,
                      paddingTop: 9,
                      paddingBottom: 9,
                      minHeight: 38,
                      maxHeight: 120,
                      fontSize: 13,
                    },
                  ]}
                />
                <Btn
                  variant="primary"
                  icon="send"
                  label="Send"
                  disabled={!draft.trim()}
                  loading={sending}
                  onPress={send}
                  style={{ height: 38 }}
                />
              </View>
              <WText role="micro" color={colors.ink38} style={{ paddingHorizontal: wspace.x1 }}>
                Enter sends, Shift Enter adds a line. Hover a message to reply, pin or ask the
                agent.
              </WText>
            </>
          )}
        </View>
      </Panel>
      <Panel flush style={{ width: 320 }}>
        {copy?.call && copyAsset ? (
          <View style={{ flex: 1 }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: wspace.x2,
                height: 48,
                paddingHorizontal: wspace.x3,
                borderBottomWidth: 1,
                borderBottomColor: colors.hairline,
              }}
            >
              <IconBtn
                icon="back"
                label="Back to the crew"
                onPress={() => setCopy(undefined)}
                size={28}
              />
              <WText
                role="h2"
                numberOfLines={1}
                style={{ flex: 1 }}
              >{`Copy ${callTitle(copy.call)}`}</WText>
            </View>
            <OrderSheet
              key={copy.id}
              docked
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
                void room
                  .recordCopy(
                    copy.id,
                    receipt.signature,
                    sized?.usd && sized.amount > 0 ? sized.amount : null,
                  )
                  .then(() =>
                    toast.success('Copy recorded', 'Your crew sees you followed this call.'),
                  )
                  .catch((e) =>
                    room.setError(
                      new Error(apiReason(e) ?? 'Copy was sent but not recorded in the crew'),
                    ),
                  );
              }}
            />
          </View>
        ) : (
          <SidePane
            id={id}
            pinned={pinned}
            nowOf={nowOf}
            members={detail.data?.members ?? []}
            about={crew?.about}
            role={role}
            inviteCode={detail.data?.inviteCode ?? null}
            loading={detail.loading}
            onLeft={onLeft}
            reload={detail.reload}
          />
        )}
      </Panel>
      {composing ? (
        <CallComposer
          onClose={() => setComposing(false)}
          onPost={async (call) => {
            await room.postCall(call);
            toast.success('Call posted', 'Your crew sees it now.');
          }}
        />
      ) : null}
    </>
  );
}

/** One message, Discord-style: avatar and name on the first of a run, a toolbar on hover. */
function MessageRow({
  m,
  grouped,
  mine,
  actions,
  now,
  onCopy,
}: {
  m: CrewMessage;
  grouped: boolean;
  mine: boolean;
  actions: { icon: IconName; label: string; onPress: () => void }[];
  now: number | null;
  onCopy: () => void;
}) {
  const router = useRouter();
  const [hover, setHover] = useState(false);
  return (
    <View
      // Hover only shows the toolbar; every action in it is also a real button for the keyboard.
      {...({ onMouseEnter: () => setHover(true), onMouseLeave: () => setHover(false) } as object)}
      style={{
        flexDirection: 'row',
        gap: wspace.x3,
        paddingHorizontal: wspace.x4,
        paddingTop: grouped ? 2 : wspace.x3,
        paddingBottom: 2,
        backgroundColor: hover ? wcolor.hover : 'transparent',
      }}
    >
      <View style={{ width: 32 }}>
        {grouped ? null : <CrewAvatar name={m.author.walletShort} size={32} />}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
        {grouped ? null : (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2 }}>
            <Hoverable
              accessibilityRole="link"
              accessibilityLabel={`${mine ? 'Your' : `${m.author.walletShort}'s`} profile`}
              onPress={() => router.push(`/u/${m.author.wallet}` as Href)}
              hoverStyle={{ opacity: 0.75 }}
              style={{ borderRadius: 4 }}
            >
              <WText
                role="smallStrong"
                figure="market"
                color={mine ? colors.brandLavender : colors.ink}
              >
                {mine ? 'You' : m.author.walletShort}
              </WText>
            </Hoverable>
            {m.author.role === 'owner' || m.author.role === 'caller' ? (
              <Badge label={m.author.role === 'owner' ? 'Owner' : 'Caller'} tone="brand" />
            ) : null}
            <WText role="micro" color={colors.ink38}>
              {new Date(m.createdAt).toLocaleTimeString('en-US', {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </WText>
          </View>
        )}
        {m.replyTo ? (
          <View
            style={{
              flexDirection: 'row',
              gap: wspace.x2,
              paddingLeft: wspace.x2,
              borderLeftWidth: 2,
              borderLeftColor: colors.ink28,
            }}
          >
            <WText role="micro" color={colors.ink55} numberOfLines={1}>
              <WText role="micro" color={colors.ink70}>{`${m.replyTo.walletShort} `}</WText>
              {preview(m.replyTo)}
            </WText>
          </View>
        ) : null}
        {m.kind === 'call' && m.call ? (
          <View style={{ maxWidth: 380 }}>
            <CallCard message={m} now={now} mine={mine} onCopy={onCopy} />
          </View>
        ) : (
          <WText
            role="body"
            color={colors.ink}
            selectable
            style={{ fontSize: 13.5, lineHeight: 20 }}
          >
            {m.text}
          </WText>
        )}
      </View>
      {hover && actions.length ? (
        <View
          style={{
            position: 'absolute',
            right: wspace.x4,
            top: -12,
            flexDirection: 'row',
            gap: 2,
            padding: 2,
            borderRadius: wradius.control,
            backgroundColor: colors.surfaceAlt,
            borderWidth: 1,
            borderColor: wcolor.borderStrong,
            zIndex: 5,
          }}
        >
          {actions.map((a) => (
            <IconBtn
              key={a.label}
              icon={a.icon}
              label={a.label}
              onPress={a.onPress}
              size={28}
              tooltipSide="top"
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function SidePane({
  id,
  pinned,
  nowOf,
  members,
  about,
  role,
  inviteCode,
  loading,
  onLeft,
  reload,
}: {
  id: string;
  pinned: CrewMessage | null;
  nowOf: (c: NonNullable<CrewMessage['call']>) => number | null;
  members: CrewMember[];
  about?: string;
  role: CrewMember['role'] | null;
  inviteCode: string | null;
  loading: boolean;
  onLeft: () => void;
  reload: () => void;
}) {
  const router = useRouter();
  const me = useStore((s) => s.wallet?.address);
  const call = pinned?.kind === 'call' ? pinned.call : null;
  const now = call ? nowOf(call) : null;
  const move = call ? callMove(call, now) : null;
  const sorted = useMemo(() => {
    const rank = { owner: 0, caller: 1, member: 2 } as const;
    return members
      .slice()
      .sort((a, b) => rank[a.role] - rank[b.role] || a.joinedAt.localeCompare(b.joinedAt));
  }, [members]);
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: wspace.x4, gap: wspace.x5 }}>
      <View style={{ gap: wspace.x2 }}>
        <WText role="label" color={colors.ink40}>
          Pinned call
        </WText>
        {call ? (
          <View
            style={{
              padding: wspace.x3,
              gap: wspace.x2 + 2,
              borderRadius: wradius.panel,
              backgroundColor: colors.surfaceAlt,
              borderWidth: 1,
              borderColor: wcolor.border,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2 }}>
              <Badge
                label={call.side.toUpperCase()}
                tone={['long', 'buy', 'yes'].includes(call.side) ? 'up' : 'down'}
              />
              <WText role="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>
                {`${call.market}${call.leverage ? ` ${call.leverage}×` : ''}`}
              </WText>
              <WText role="micro" color={colors.ink45}>
                {pinned!.author.walletShort}
              </WText>
            </View>
            <View style={{ flexDirection: 'row' }}>
              <Stat label="Entry" value={call.entryPrice == null ? '—' : price(call.entryPrice)} />
              <Stat label="Now" value={now == null ? '—' : price(now)} />
            </View>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'baseline',
                justifyContent: 'space-between',
              }}
            >
              <WText role="small" color={colors.ink50}>
                {call.kind === 'perps' && call.leverage
                  ? `P&L since call at ${call.leverage}×`
                  : 'Move since call'}
              </WText>
              <WText role="numLg" figure="market" color={deltaColor(move)}>
                {move == null
                  ? '—'
                  : `${move >= 0 ? '+' : '−'}${Math.abs(move).toLocaleString('en-US', { maximumFractionDigits: 1 })}%`}
              </WText>
            </View>
            {call.tp != null || call.sl != null ? (
              <View style={{ flexDirection: 'row', gap: wspace.x2 }}>
                {call.tp != null ? <Badge label={`TP ${price(call.tp)}`} /> : null}
                {call.sl != null ? <Badge label={`SL ${price(call.sl)}`} tone="warn" /> : null}
              </View>
            ) : null}
            <WText role="micro" color={colors.ink38}>
              {now == null
                ? 'No live price for this market in the lists the app reads.'
                : 'Live from the venue list; refreshed as you trade.'}
            </WText>
          </View>
        ) : (
          <View
            style={{
              padding: wspace.x3,
              borderRadius: wradius.panel,
              borderWidth: 1,
              borderColor: wcolor.border,
              borderStyle: 'dashed',
            }}
          >
            <WText role="small" color={colors.ink45}>
              {pinned
                ? 'The pinned message is not a call.'
                : role === 'owner' || role === 'caller'
                  ? 'Hover a call and pin it; the crew sees its live P&L here.'
                  : 'When a caller pins a call, its live P&L shows here.'}
            </WText>
          </View>
        )}
      </View>
      {about ? (
        <View style={{ gap: wspace.x1 + 2 }}>
          <WText role="label" color={colors.ink40}>
            About
          </WText>
          <WText role="small" color={colors.ink70}>
            {about}
          </WText>
        </View>
      ) : null}
      {inviteCode && role === 'owner' ? (
        <View style={{ gap: wspace.x1 + 2 }}>
          <WText role="label" color={colors.ink40}>
            Invite code
          </WText>
          <Hoverable
            accessibilityRole="button"
            accessibilityLabel="Copy invite code"
            tooltip="Copy"
            onPress={async () => {
              await Clipboard.setStringAsync(inviteCode);
              toast.success('Invite code copied');
            }}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: wspace.x2,
              height: 32,
              paddingHorizontal: wspace.x3,
              borderRadius: wradius.control,
              backgroundColor: colors.inputBg,
              borderWidth: 1,
              borderColor: colors.inputBorder,
            }}
          >
            <WText role="bodyStrong" style={{ flex: 1, letterSpacing: 1 }} selectable>
              {inviteCode}
            </WText>
            <Icon name="copy" size={13} color={colors.ink55} />
          </Hoverable>
        </View>
      ) : null}
      <View style={{ gap: wspace.x1 }}>
        <WText role="label" color={colors.ink40}>{`Members · ${members.length}`}</WText>
        {loading ? <SkeletonRows count={4} height={36} /> : null}
        {sorted.map((mem) => (
          <View
            key={mem.userId}
            style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2 + 2, height: 38 }}
          >
            <Hoverable
              accessibilityRole="link"
              accessibilityLabel={`${mem.walletShort}'s profile`}
              onPress={() => router.push(`/u/${mem.wallet}` as Href)}
              hoverStyle={{ opacity: 0.75 }}
              style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: wspace.x2 + 2, borderRadius: 4 }}
            >
              <CrewAvatar name={mem.walletShort} size={26} />
              <WText
                role="body"
                figure="market"
                numberOfLines={1}
                style={{ flex: 1 }}
                color={mem.wallet === me ? colors.brandLavender : colors.ink}
              >
                {mem.wallet === me ? `${mem.walletShort} (you)` : mem.walletShort}
              </WText>
            </Hoverable>
            {role === 'owner' && mem.role !== 'owner' ? (
              <Btn
                size="sm"
                variant="ghost"
                label={mem.role === 'caller' ? 'Caller' : 'Make caller'}
                tooltip={mem.role === 'caller' ? 'Click to make a member' : 'Let them post calls'}
                onPress={async () => {
                  try {
                    await crewApi.setRole(
                      id,
                      mem.userId,
                      mem.role === 'caller' ? 'member' : 'caller',
                    );
                    reload();
                  } catch (e) {
                    toast.error('Role not changed', apiReason(e) ?? undefined);
                  }
                }}
              />
            ) : mem.role !== 'member' ? (
              <Badge label={mem.role === 'owner' ? 'Owner' : 'Caller'} tone="brand" />
            ) : null}
          </View>
        ))}
      </View>
      {role ? (
        <Btn
          variant="ghost"
          label="Leave crew"
          onPress={async () => {
            try {
              await crewApi.leave(id);
              toast.success('You left the crew');
              onLeft();
            } catch (e) {
              toast.error('Could not leave', apiReason(e) ?? undefined);
            }
          }}
        />
      ) : null}
    </ScrollView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <WText role="micro" color={colors.ink45}>
        {label}
      </WText>
      <WText role="num" figure="market">
        {value}
      </WText>
    </View>
  );
}
