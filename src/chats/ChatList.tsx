/**
 * The chat list (2026-11-21), Telegram's: a search, your agents and clubs in a row at the top, the folders All · Clubs ·
 * DMs · Agents, then one row per conversation with the XORR agent pinned first. Every row is read from the server
 * (`/chats`) or, for an agent's conversation, from the thread this phone keeps; nothing is filled in.
 *
 * `embedded` draws the list without the screen around it, for Inbox's Messages side.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { repos } from '@/data';
import { NotSignedIn } from '@/data/apiError';
import { useCachedAsync } from '@/data/cache';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { Icon } from '@/design/Icon';
import { useChatDrawer } from '@/chat/chatDrawer';
import { listTime, summaries } from '@/chat/conversations';
import { useThread } from '@/bot/thread';
import { useAgentStatus } from '@/shell/AgentStatus';
import { useNow } from '@/state/useNow';
import { useStore } from '@/state/store';
import { toast } from '@/ui/Toast';
import { ListRise } from '@/ui/ListRise';
import { EmptyLine, LoadingRows, NoticeRow, Press, Text, colors, radius, signIn, size, space, typeScale } from '@/ui';
import { chatsApi, type ChatPref } from './api';
import { ChatRow, FACE } from './ChatRow';
import { AgentFace, ClubFace, PersonFace } from './Faces';
import { SearchResults } from './SearchResults';
import { TopRow, type TopItem } from './TopRow';
import {
  agentRow,
  clubRow,
  countLabel,
  dmRow,
  folderUnread,
  inFolder,
  ordered,
  type ChatRowModel,
  type Folder,
} from './rows';

const EMPTY_INBOX = require('../../assets/art/scenes/empty-inbox.png');
const EMPTY_CREW = require('../../assets/art/scenes/crew.png');
const NEW_AGENT = require('../../assets/art/scenes/new-agent.png');

const FOLDERS: { value: Folder; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'clubs', label: 'Clubs' },
  { value: 'dms', label: 'DMs' },
  { value: 'agents', label: 'Agents' },
];

/** The club whose room the list last opened, read again when the list is back in view. */
let lastOpened: string | null = null;
function noteOpened(club: string) {
  lastOpened = club;
}
function takeOpened(): string | null {
  const club = lastOpened;
  lastOpened = null;
  return club;
}

/** How often an open list asks again, beside reading again whenever it comes back into view. */
const REFRESH_MS = 15_000;

export function ChatList({
  embedded = false,
  header,
  initialFolder = 'all',
}: {
  embedded?: boolean;
  header?: React.ReactNode;
  /** The folder it opens on (`/chats?folder=clubs`). */
  initialFolder?: Folder;
}) {
  const router = useRouter();
  const showChat = useChatDrawer((s) => s.show);
  const now = useNow(30_000);
  const me = useStore((s) => s.wallet?.address);
  const status = useAgentStatus();
  const list = useCachedAsync('chats:list', () => chatsApi.list(), []);
  const roster = useCachedAsync('chats:agents', () => repos.bot.listAgents(), []);
  useFreshOnReturn(list, roster);
  const signedOut = list.error instanceof NotSignedIn;

  // The agents' conversations live in the thread on this phone.
  const messages = useThread((s) => s.messages);
  const read = useThread((s) => s.read);
  useEffect(() => {
    void useThread.getState().hydrate();
  }, []);

  const [folder, setFolder] = useState<Folder>(initialFolder);
  const [q, setQ] = useState('');
  /** Pins, mutes and reads already sent, shown at once rather than after the next read. */
  const [local, setLocal] = useState<Record<string, Partial<ChatPref> & { read?: boolean }>>({});

  // Back from a club's room: what was in it has been seen, so it is read up to now.
  const { refreshIfStale, reload } = list;
  useFocusEffect(
    useCallback(() => {
      const club = takeOpened();
      if (club) void chatsApi.read(`club:${club}`).then(reload, () => undefined);
      const t = setInterval(refreshIfStale, REFRESH_MS);
      return () => clearInterval(t);
    }, [refreshIfStale, reload]),
  );

  const hired = useMemo(() => (roster.data ?? []).filter((a) => a.hired).map((a) => a.name), [roster.data]);
  const agentSummaries = useMemo(() => summaries(messages, hired, read), [messages, hired, read]);

  const rows = useMemo(() => {
    const data = list.data;
    if (!data) return [] as ChatRowModel[];
    const all = [
      ...data.clubs.map((c) => clubRow(c, me)),
      ...data.dms.map(dmRow),
      ...agentSummaries.map((s) => agentRow(s, data.agents[s.agent])),
    ];
    return all.map((r) => {
      const o = local[r.key];
      if (!o) return r;
      return {
        ...r,
        ...(o.pinnedAt !== undefined ? { pinnedAt: o.pinnedAt ? Date.parse(o.pinnedAt) : null } : null),
        ...(o.muted !== undefined ? { muted: o.muted } : null),
        ...(o.read ? { unread: 0, unseenCall: false } : null),
      };
    });
  }, [list.data, agentSummaries, local, me]);

  // The XORR agent, always first: the last thing any agent said, or what it is doing.
  const newest = agentSummaries.filter((s) => s.last).sort((a, b) => b.last!.at - a.last!.at)[0];
  const xorr: ChatRowModel = {
    key: 'xorr',
    kind: 'xorr',
    title: 'XORR Agent',
    who: newest?.last ? (newest.last.fromYou ? 'You' : newest.agent) : null,
    text: newest?.last?.text ?? (status.label === 'Running' ? 'Agent running' : `Agent ${status.label.toLowerCase()}`),
    isCall: false,
    at: newest?.last?.at ?? null,
    unread: 0,
    unseenCall: false,
    pinnedAt: null,
    muted: false,
  };
  const shown = [xorr, ...ordered(rows.filter((r) => inFolder(r, folder)))].filter((r) => inFolder(r, folder));

  const openRow = (r: ChatRowModel) => {
    if (r.kind === 'xorr') return showChat(null);
    if (r.kind === 'agent') {
      useThread.getState().markReadFor(r.agent!);
      return showChat(r.agent!);
    }
    if (r.kind === 'club') {
      noteOpened(r.club!.id);
      setLocal((l) => ({ ...l, [r.key]: { ...l[r.key], read: true } }));
      void chatsApi.read(r.key).catch(() => undefined);
      return router.push(`/crew/${r.club!.id}`);
    }
    setLocal((l) => ({ ...l, [r.key]: { ...l[r.key], read: true } }));
    router.push(`/dm/${r.dm!.wallet}` as never);
  };

  async function setPref(r: ChatRowModel, change: { pinned?: boolean; muted?: boolean }) {
    const before = local[r.key];
    setLocal((l) => ({
      ...l,
      [r.key]: {
        ...l[r.key],
        ...(change.pinned !== undefined ? { pinnedAt: change.pinned ? new Date().toISOString() : null } : null),
        ...(change.muted !== undefined ? { muted: change.muted } : null),
      },
    }));
    try {
      await chatsApi.prefs(r.key, change);
    } catch {
      setLocal((l) => ({ ...l, [r.key]: before ?? {} }));
      toast.error(change.pinned !== undefined ? 'Not pinned' : 'Not muted', 'Check your connection and try again.');
    }
  }

  async function markRead(r: ChatRowModel) {
    setLocal((l) => ({ ...l, [r.key]: { ...l[r.key], read: true } }));
    if (r.kind === 'agent') return useThread.getState().markReadFor(r.agent!);
    try {
      await chatsApi.read(r.key);
    } catch {
      setLocal((l) => ({ ...l, [r.key]: { ...l[r.key], read: false } }));
      toast.error('Not marked read', 'Check your connection and try again.');
    }
  }

  const faceOf = (r: ChatRowModel, px: number) =>
    r.kind === 'xorr' ? (
      <AgentFace size={px} xorr />
    ) : r.kind === 'agent' ? (
      <AgentFace size={px} />
    ) : r.kind === 'club' ? (
      <ClubFace name={r.title} size={px} />
    ) : (
      <PersonFace wallet={r.dm!.wallet} avatar={r.dm!.avatar} size={px} />
    );

  const top: TopItem[] = [
    { key: 'xorr', label: 'XORR', face: (px) => <AgentFace size={px} xorr />, ring: false, onPress: () => showChat(null) },
    ...rows
      .filter((r) => r.kind === 'agent')
      .map((r) => ({
        key: r.key,
        label: r.title.split(' ')[0]!,
        face: (px: number) => <AgentFace size={px} />,
        ring: r.unread > 0,
        onPress: () => openRow(r),
      })),
    ...ordered(rows.filter((r) => r.kind === 'club'))
      .sort((a, b) => Number(b.unseenCall) - Number(a.unseenCall))
      .map((r) => ({
        key: r.key,
        label: r.title,
        face: (px: number) => <ClubFace name={r.title} size={px} />,
        ring: r.unseenCall,
        onPress: () => openRow(r),
      })),
  ];

  const searching = q.trim().length > 0;
  const body = (
    <ScrollView
      style={{ flex: 1, minHeight: 0 }}
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{ paddingBottom: space.s44 }}
    >
      {header}
      <View style={{ paddingHorizontal: space.gutter, paddingTop: space.s4, paddingBottom: space.s10 }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: space.s8,
            height: size.search,
            paddingHorizontal: space.s14,
            borderRadius: radius.card,
            backgroundColor: colors.control,
          }}
        >
          <Icon name="search" size={15} color={colors.ink55} />
          <TextInput
            testID="chats-search"
            accessibilityLabel="Search chats, clubs, people and messages"
            placeholder="Search"
            placeholderTextColor={colors.ink55}
            autoCapitalize="none"
            autoCorrect={false}
            value={q}
            onChangeText={setQ}
            returnKeyType="search"
            style={[typeScale.body, { flex: 1, color: colors.ink, height: size.search }]}
          />
          {searching ? (
            <Press accessibilityRole="button" accessibilityLabel="Clear search" hitHeight={size.hit} hitWidth={size.hit} onPress={() => setQ('')}>
              <Icon name="close" size={14} color={colors.ink55} />
            </Press>
          ) : null}
        </View>
      </View>

      {signedOut ? (
        <View style={{ paddingHorizontal: space.gutter }}>
          <EmptyLine title="Chats" line="Sign in to join clubs and message traders" action="Sign in" onAction={signIn} art={EMPTY_INBOX} />
        </View>
      ) : searching ? (
        <SearchResults q={q} rows={[xorr, ...rows]} faceOf={faceOf} onOpenRow={openRow} now={now} />
      ) : (
        <>
          <TopRow items={top} />
          <FolderTabs
            value={folder}
            onChange={setFolder}
            counts={{
              all: folderUnread(rows, 'all'),
              clubs: folderUnread(rows, 'clubs'),
              dms: folderUnread(rows, 'dms'),
              agents: folderUnread(rows, 'agents'),
            }}
          />
          {list.error ? (
            <View style={{ paddingHorizontal: space.gutter, paddingTop: space.s8 }}>
              <NoticeRow text="Your chats didn’t load" onAction={list.reload} />
            </View>
          ) : null}
          {list.loading && !list.data ? (
            <View style={{ paddingHorizontal: space.gutter }}>
              <LoadingRows count={6} />
            </View>
          ) : (
            shown.map((r, i) => (
              <ListRise key={r.key} index={i}>
                <ChatRow
                  testID={`chat-row-${r.key}`}
                  row={r}
                  face={faceOf(r, FACE)}
                  time={r.at ? listTime(r.at, now) : ''}
                  badge={
                    r.kind === 'club'
                      ? r.club!.role === 'owner'
                        ? 'Owner'
                        : r.club!.role === 'caller'
                          ? 'Caller'
                          : null
                      : r.kind === 'agent' || r.kind === 'xorr'
                        ? 'Agent'
                        : null
                  }
                  onPress={() => openRow(r)}
                  actions={
                    r.kind === 'xorr'
                      ? undefined
                      : {
                          onPin: () => void setPref(r, { pinned: r.pinnedAt == null }),
                          onMute: () => void setPref(r, { muted: !r.muted }),
                          onRead: () => void markRead(r),
                        }
                  }
                />
              </ListRise>
            ))
          )}
          {list.data && !list.error ? <FolderEmpty folder={folder} rows={rows} /> : null}
        </>
      )}
    </ScrollView>
  );

  return (
    <View style={[{ flex: 1 }, embedded ? { marginHorizontal: -space.gutter } : null]}>
      {body}
    </View>
  );
}

/** Telegram's folders: the name, and its unread count in a small pill. */
function FolderTabs({
  value,
  onChange,
  counts,
}: {
  value: Folder;
  onChange: (f: Folder) => void;
  counts: Record<Folder, number>;
}) {
  return (
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: 'row',
        gap: space.s20,
        paddingHorizontal: space.gutter,
        marginTop: space.s10,
        borderBottomWidth: 1,
        borderBottomColor: colors.hairline,
      }}
    >
      {FOLDERS.map((f) => {
        const on = f.value === value;
        const n = counts[f.value];
        return (
          <Press
            key={f.value}
            testID={`chats-folder-${f.value}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${f.label}${n ? `, ${n} unread` : ''}`}
            onPress={() => onChange(f.value)}
            hitHeight={size.hit}
            style={{ height: size.hit, justifyContent: 'center' }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
              <Text variant="rowTitle" color={on ? colors.ink : colors.ink55}>
                {f.label}
              </Text>
              {n ? (
                <View
                  style={{
                    minWidth: 20,
                    height: 18,
                    paddingHorizontal: space.s6,
                    borderRadius: radius.full,
                    backgroundColor: on ? colors.accent : colors.control,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text variant="label" color={on ? colors.accentInk : colors.ink55}>
                    {countLabel(n)}
                  </Text>
                </View>
              ) : null}
            </View>
            <View
              style={{
                position: 'absolute',
                left: 0,
                right: 0,
                bottom: -1,
                height: 3,
                borderTopLeftRadius: 3,
                borderTopRightRadius: 3,
                backgroundColor: on ? colors.accent : 'transparent',
              }}
            />
          </Press>
        );
      })}
    </View>
  );
}

/** Under a folder with nothing of its kind yet: the one way to get something there. */
function FolderEmpty({ folder, rows }: { folder: Folder; rows: readonly ChatRowModel[] }) {
  const router = useRouter();
  const has = (kind: ChatRowModel['kind']) => rows.some((r) => r.kind === kind);
  const empty =
    folder === 'clubs' && !has('club')
      ? { title: 'No clubs yet', action: 'Find a club', go: () => router.push('/crew'), art: EMPTY_CREW }
      : folder === 'dms' && !has('dm')
        ? { title: 'No messages yet', action: 'Find people', go: () => router.push('/find'), art: EMPTY_INBOX }
        : folder === 'agents' && !has('agent')
          ? { title: 'No agents hired', action: 'Hire an agent', go: () => router.push('/agent-home'), art: NEW_AGENT }
          : folder === 'all' && !rows.length
            ? { title: 'Trade with a club', action: 'Find a club', go: () => router.push('/crew'), art: EMPTY_CREW }
            : null;
  if (!empty) return null;
  return (
    <View style={{ paddingHorizontal: space.gutter }}>
      <EmptyLine title={empty.title} action={empty.action} onAction={empty.go} art={empty.art} />
    </View>
  );
}
