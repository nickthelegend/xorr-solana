/**
 * Search across what you can see (2026-11-21), Telegram's: your chats whose name or last line match, then clubs, people
 * and messages from the server (`/chats/search`), and what your agents said on this phone.
 */
import React, { useMemo } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAsync } from '@/data/useAsync';
import { useDebounced } from '@/data/useDebounced';
import { listTime, searchMessages } from '@/chat/conversations';
import { useChatDrawer } from '@/chat/chatDrawer';
import { useThread } from '@/bot/thread';
import { LoadingRows, NoticeRow, Press, Text, colors, divider, space } from '@/ui';
import { chatsApi } from './api';
import { AgentFace, ClubFace, PersonFace } from './Faces';
import { clubLine, matches, type ChatRowModel } from './rows';

export function SearchResults({
  q,
  rows,
  faceOf,
  onOpenRow,
  now,
}: {
  q: string;
  rows: readonly ChatRowModel[];
  faceOf: (r: ChatRowModel, px: number) => React.ReactNode;
  onOpenRow: (r: ChatRowModel) => void;
  now: number;
}) {
  const router = useRouter();
  const showChat = useChatDrawer((s) => s.show);
  const query = useDebounced(q.trim());
  const found = useAsync(() => (query.length >= 2 ? chatsApi.search(query) : Promise.resolve(null)), [query]);
  const thread = useThread((s) => s.messages);
  const agentHits = useMemo(() => (query.length >= 2 ? searchMessages(thread, query).slice(0, 10) : []), [thread, query]);
  const mine = rows.filter((r) => matches(r, q));
  const myClubs = new Set(rows.filter((r) => r.kind === 'club').map((r) => r.club!.id));
  const myPeople = new Set(rows.filter((r) => r.kind === 'dm').map((r) => r.dm!.wallet));
  const clubs = (found.data?.clubs ?? []).filter((c) => !myClubs.has(c.id));
  const people = (found.data?.people ?? []).filter((p) => !myPeople.has(p.wallet));
  const messages = found.data?.messages ?? [];
  const nothing =
    !found.loading && !mine.length && !clubs.length && !people.length && !messages.length && !agentHits.length;

  return (
    <View>
      {mine.length ? (
        <Section title="Chats">
          {mine.map((r) => (
            <Hit key={r.key} face={faceOf(r, 44)} title={r.title} line={r.text} onPress={() => onOpenRow(r)} />
          ))}
        </Section>
      ) : null}
      {clubs.length ? (
        <Section title="Clubs">
          {clubs.map((c) => (
            <Hit
              key={c.id}
              face={<ClubFace name={c.name} size={44} />}
              title={c.name}
              line={`@${c.handle} · ${c.memberCount} member${c.memberCount === 1 ? '' : 's'}`}
              onPress={() => router.push(`/crew/${c.id}/info`)}
            />
          ))}
        </Section>
      ) : null}
      {people.length ? (
        <Section title="People">
          {people.map((p) => (
            <Hit
              key={p.wallet}
              face={<PersonFace wallet={p.wallet} avatar={p.avatar} size={44} />}
              title={p.name}
              line={p.handle ? `@${p.handle}` : `${p.wallet.slice(0, 4)}…${p.wallet.slice(-4)}`}
              onPress={() => router.push(`/u/${p.wallet}`)}
            />
          ))}
        </Section>
      ) : null}
      {messages.length || agentHits.length ? (
        <Section title="Messages">
          {messages.map((m) => {
            const line = clubLine(m.message);
            const face = m.clubId ? (
              <ClubFace name={m.title} size={44} />
            ) : (
              <PersonFace wallet={m.wallet!} size={44} />
            );
            return (
              <Hit
                key={`${m.chat}:${m.message.id}`}
                face={face}
                title={m.title}
                line={`${line.who ? `${line.who}: ` : ''}${line.text}`}
                time={listTime(Date.parse(m.message.createdAt), now)}
                onPress={() => router.push((m.clubId ? `/crew/${m.clubId}` : `/dm/${m.wallet}`) as never)}
              />
            );
          })}
          {agentHits.map((h) => (
            <Hit
              key={`agent:${h.id}`}
              face={<AgentFace size={44} />}
              title={h.agent}
              line={h.text}
              time={listTime(h.at, now)}
              onPress={() => showChat(h.agent)}
            />
          ))}
        </Section>
      ) : null}
      {found.error ? (
        <View style={{ paddingHorizontal: space.gutter, marginTop: space.s8 }}>
          <NoticeRow text="Search didn’t load" onAction={found.reload} />
        </View>
      ) : found.loading && query.length >= 2 ? (
        <View style={{ paddingHorizontal: space.gutter }}>
          <LoadingRows count={3} />
        </View>
      ) : nothing ? (
        <Text variant="meta" align="center" style={{ marginTop: space.s24 }}>
          {query.length < 2 ? 'Keep typing' : `Nothing for “${query}”`}
        </Text>
      ) : null}
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ marginBottom: space.s8 }}>
      <View style={{ paddingHorizontal: space.gutter, paddingVertical: space.s6, backgroundColor: colors.surfaceAlt }}>
        <Text variant="label">{title}</Text>
      </View>
      {children}
    </View>
  );
}

function Hit({
  face,
  title,
  line,
  time,
  onPress,
}: {
  face: React.ReactNode;
  title: string;
  line: string;
  time?: string;
  onPress: () => void;
}) {
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${line}`}
      onPress={onPress}
      style={[
        { flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 64, marginHorizontal: space.gutter },
        divider,
      ]}
    >
      {face}
      <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
        <View style={{ flexDirection: 'row', gap: space.s8 }}>
          <Text variant="rowTitle" numberOfLines={1} style={{ flex: 1 }}>
            {title}
          </Text>
          {time ? <Text variant="label">{time}</Text> : null}
        </View>
        {line ? (
          <Text variant="meta" numberOfLines={1}>
            {line}
          </Text>
        ) : null}
      </View>
    </Press>
  );
}
