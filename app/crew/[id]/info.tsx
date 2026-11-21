/**
 * A club's profile (2026-11-21), Telegram's channel page: the crest large, the name, who is in it, one action (Join, or
 * Open chat once you are in), its record over the last 30 days of calls priced live, the pinned call, the agents in it
 * (the owner and callers add their own), the members with their roles, and the invite link.
 */
import { toast } from '@/ui/Toast';
import React, { useState } from 'react';
import { ScrollView, Share, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { apiReason } from '@/data/apiError';
import { useCachedAsync } from '@/data/cache';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { useGoBack } from '@/nav/useGoBack';
import { useDesktop } from '@/desktop/useDesktop';
import { WebCrewInfo } from '@/web/crews/WebCrewInfo';
import { crewApi, since, type CrewMember } from '@/crew/api';
import { useCallPrices } from '@/crew/useCallPrices';
import { JoinWithCodeSheet } from '@/crew/JoinWithCode';
import { chatsApi } from '@/chats/api';
import { AgentFace, ClubFace, PersonFace } from '@/chats/Faces';
import { AddAgentSheet } from '@/chats/club/AddAgentSheet';
import { clubRecord } from '@/chats/club/record';
import { callLine } from '@/chats/rows';
import { ListRise } from '@/ui/ListRise';
import { PopIn } from '@/ui/PopIn';
import { Rise } from '@/ui/Rise';
import { Icon } from '@/design/Icon';
import {
  BackButton,
  Button,
  EmptyLine,
  InlineError,
  LoadingRows,
  MiniBadge,
  NoticeRow,
  PickerSheet,
  Press,
  Price,
  Screen,
  Text,
  colors,
  divider,
  percent,
  pnlTone,
  price,
  radius,
  size,
  space,
} from '@/ui';

const NEW_AGENT = require('../../../assets/art/scenes/new-agent.png');

/** A desktop window opens it as a dialog over the crew room (`src/web/crews`); a phone keeps this screen. */
export default function ClubInfoRoute() {
  return useDesktop() ? <WebCrewInfo /> : <ClubInfo />;
}

function ClubInfo() {
  // `?add=agent` opens on Add agent, so the room and a link can send someone straight there.
  const { id, add } = useLocalSearchParams<{ id: string; add?: string }>();
  const router = useRouter();
  const back = useGoBack();
  const detail = useCachedAsync(`crew:${id}`, () => crewApi.get(id), [id]);
  const card = useCachedAsync(`club:card:${id}`, () => chatsApi.card(id), [id]);
  const agents = useCachedAsync(`club:agents:${id}`, () => chatsApi.agents(id), [id]);
  useFreshOnReturn(detail, card, agents);
  const priceOf = useCallPrices();
  const [member, setMember] = useState<CrewMember>();
  const [adding, setAdding] = useState(add === 'agent');
  const [joining, setJoining] = useState(false);
  const [codeSheet, setCodeSheet] = useState(false);
  const [problem, setProblem] = useState('');
  const d = detail.data;
  const owner = d?.myRole === 'owner';
  const record = card.data ? clubRecord(card.data.calls30d, priceOf) : null;
  const people = card.data?.people ?? {};
  const nameOf = (m: CrewMember) => people[m.userId]?.name ?? m.walletShort;
  const link = d ? `xorr:///crew/${d.crew.id}` : '';

  async function join() {
    if (!d) return;
    if (d.crew.privacy === 'invite') return setCodeSheet(true);
    setJoining(true);
    try {
      await crewApi.join(d.crew.id);
      toast.success(`Joined ${d.crew.name}`);
      router.replace(`/crew/${d.crew.id}`);
    } catch (e) {
      toast.error('Could not join', apiReason(e) ?? undefined);
    } finally {
      setJoining(false);
    }
  }

  return (
    <Screen>
      <View style={{ height: size.headerStack, flexDirection: 'row', alignItems: 'center' }}>
        <BackButton onPress={back} />
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: space.s20, paddingBottom: space.s44 }}>
        {detail.error ? (
          <InlineError error={detail.error} onRetry={detail.reload} />
        ) : !d ? (
          <LoadingRows count={5} />
        ) : (
          <>
            <Rise index={0} style={{ alignItems: 'center', gap: space.s6 }}>
              <PopIn>
                <ClubFace name={d.crew.name} size={104} />
              </PopIn>
              <Text variant="title" align="center" style={{ marginTop: space.s6 }}>
                {d.crew.name}
              </Text>
              <Text variant="meta" align="center">
                {[
                  `${d.crew.memberCount} member${d.crew.memberCount === 1 ? '' : 's'}`,
                  d.crew.onlineCount ? `${d.crew.onlineCount} online` : null,
                  d.crew.privacy === 'invite' ? 'Invite only' : 'Public',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              {d.crew.about ? (
                <Text variant="body" color={colors.ink55} align="center" style={{ maxWidth: 320, marginTop: space.s4 }}>
                  {d.crew.about}
                </Text>
              ) : null}
            </Rise>

            <Rise index={1}>
              {d.myRole ? (
                <Button testID="club-open-chat" label="Open chat" variant="primary" onPress={() => router.push(`/crew/${d.crew.id}`)} />
              ) : (
                <Button
                  testID="club-join"
                  label={d.crew.privacy === 'invite' ? 'Join with code' : 'Join'}
                  variant="primary"
                  loading={joining}
                  onPress={join}
                />
              )}
            </Rise>

            <Rise index={2}>
              <View style={{ flexDirection: 'row', gap: space.s10 }}>
                <Stat
                  label="30d calls"
                  value={
                    record?.avgPct != null ? (
                      <Price variant="title" tone={pnlTone(record.avgPct)} figure="market">
                        {percent(record.avgPct)}
                      </Price>
                    ) : (
                      <Text variant="title" color={colors.ink55}>
                        —
                      </Text>
                    )
                  }
                  caption={record ? `${record.calls} call${record.calls === 1 ? '' : 's'}` : ' '}
                />
                <Stat
                  label="Hit rate"
                  value={
                    <Text variant="title" color={record?.hitPct != null ? colors.ink : colors.ink55}>
                      {record?.hitPct != null ? `${Math.round(record.hitPct)}%` : '—'}
                    </Text>
                  }
                  caption={record?.priced ? `${record.up} of ${record.priced} up` : 'No priced calls'}
                />
                <Stat
                  label="Copied"
                  value={<Text variant="title">{String(card.data?.copies30d ?? 0)}</Text>}
                  caption={`${card.data?.copiers30d ?? 0} member${card.data?.copiers30d === 1 ? '' : 's'}`}
                />
              </View>
              {card.error ? <NoticeRow text="The record didn’t load" onAction={card.reload} style={{ marginTop: space.s8 }} /> : null}
            </Rise>

            {card.data?.pinned ? (
              <Rise index={3}>
                <SectionTitle title="Pinned" />
                <Press
                  accessibilityRole="button"
                  accessibilityLabel="Open the pinned message in the chat"
                  disabled={!d.myRole && d.crew.privacy === 'invite'}
                  onPress={() => router.push(`/crew/${d.crew.id}`)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: space.s12,
                    padding: space.s14,
                    borderRadius: radius.panel,
                    backgroundColor: colors.surfaceAlt,
                  }}
                >
                  <View style={{ width: 3, alignSelf: 'stretch', borderRadius: 2, backgroundColor: colors.accent }} />
                  <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
                    <Text variant="rowTitle" numberOfLines={1}>
                      {card.data.pinned.kind === 'call'
                        ? `${callLine(card.data.pinned.call)}${card.data.pinned.call?.entryPrice ? ` at ${price(card.data.pinned.call.entryPrice)}` : ''}`
                        : card.data.pinned.text}
                    </Text>
                    <Text variant="meta" numberOfLines={1}>
                      {`${card.data.pinned.sender.name} · ${since(card.data.pinned.createdAt)}`}
                    </Text>
                  </View>
                  <Icon name="chevron" size={14} color={colors.ink55} />
                </Press>
              </Rise>
            ) : null}

            <Rise index={4}>
              <SectionTitle
                title="Agents"
                action={agents.data?.canAdd ? { label: 'Add agent', onPress: () => setAdding(true), testID: 'club-add-agent' } : undefined}
              />
              {agents.error ? (
                <NoticeRow text="Agents didn’t load" onAction={agents.reload} />
              ) : !agents.data ? (
                <LoadingRows count={1} />
              ) : agents.data.agents.length ? (
                agents.data.agents.map((a, i) => (
                  <ListRise key={a.id} index={i}>
                    <View style={[{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 64 }, divider]}>
                      <AgentFace size={44} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s6 }}>
                          <Text variant="rowTitle" numberOfLines={1} style={{ flexShrink: 1 }}>
                            {a.name}
                          </Text>
                          <MiniBadge label="Agent" />
                        </View>
                        <Text variant="meta" numberOfLines={1}>
                          {`${a.mine ? 'Yours' : a.owner.name} · ${a.calls ? `${a.calls} call${a.calls === 1 ? '' : 's'}` : 'No calls yet'}`}
                        </Text>
                      </View>
                      {a.mine || owner ? (
                        <Press
                          accessibilityRole="button"
                          accessibilityLabel={`Take ${a.name} out of the club`}
                          hitHeight={size.hit}
                          onPress={async () => {
                            try {
                              await chatsApi.removeAgent(d.crew.id, a.id);
                              agents.reload();
                            } catch (e) {
                              toast.error('Not removed', apiReason(e) ?? undefined);
                            }
                          }}
                        >
                          <Text variant="pill" color={colors.ink55}>
                            Remove
                          </Text>
                        </Press>
                      ) : null}
                    </View>
                  </ListRise>
                ))
              ) : (
                <EmptyLine
                  title="No agents yet"
                  action={agents.data.canAdd ? 'Add agent' : undefined}
                  onAction={agents.data.canAdd ? () => setAdding(true) : undefined}
                  art={NEW_AGENT}
                />
              )}
            </Rise>

            <Rise index={5}>
              <SectionTitle title={`${d.members.length} member${d.members.length === 1 ? '' : 's'}`} />
              {d.members.length ? (
                d.members.map((m, i) => (
                  <ListRise key={m.userId} index={i} from={3}>
                    <Press
                      accessibilityRole="button"
                      accessibilityLabel={`${nameOf(m)}, ${m.role}. Open their profile`}
                      accessibilityHint={owner && m.role !== 'owner' ? 'Press and hold to change their role' : undefined}
                      onPress={() => router.push(`/u/${m.wallet}`)}
                      onLongPress={owner && m.role !== 'owner' ? () => setMember(m) : undefined}
                      delayLongPress={320}
                      style={[{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 58 }, divider]}
                    >
                      <PersonFace wallet={m.wallet} avatar={people[m.userId]?.avatar} size={38} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text variant="rowTitle" numberOfLines={1}>
                          {nameOf(m)}
                        </Text>
                        <Text variant="meta" numberOfLines={1}>
                          {people[m.userId]?.handle ? `@${people[m.userId]!.handle}` : m.walletShort}
                        </Text>
                      </View>
                      {m.role !== 'member' ? <MiniBadge label={m.role === 'owner' ? 'Owner' : 'Caller'} /> : null}
                    </Press>
                  </ListRise>
                ))
              ) : (
                <Text variant="meta">Visible to members</Text>
              )}
            </Rise>

            {d.crew.privacy === 'public' || (owner && d.inviteCode) ? (
              <Rise index={6}>
                <SectionTitle title="Invite link" />
                <View style={{ padding: space.s14, borderRadius: radius.panel, backgroundColor: colors.surfaceAlt, gap: space.s12 }}>
                  <Text variant="rowTitle" selectable numberOfLines={1} color={colors.accent}>
                    {link}
                  </Text>
                  {owner && d.inviteCode ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
                      <Text variant="meta" style={{ flex: 1 }}>
                        Code
                      </Text>
                      <Text variant="rowValue" selectable>
                        {d.inviteCode}
                      </Text>
                      <Press
                        accessibilityRole="button"
                        accessibilityLabel="Make a new code"
                        hitHeight={size.hit}
                        onPress={async () => {
                          try {
                            await crewApi.rotateInvite(id);
                            detail.reload();
                          } catch (e) {
                            setProblem(apiReason(e) ?? 'Could not make a new code');
                          }
                        }}
                      >
                        <Text variant="pill" color={colors.accent}>
                          New
                        </Text>
                      </Press>
                    </View>
                  ) : null}
                  <View style={{ flexDirection: 'row', gap: space.s10 }}>
                    <Button
                      style={{ flex: 1 }}
                      height={size.chipH + space.s8}
                      label="Copy"
                      variant="secondary"
                      onPress={async () => {
                        await Clipboard.setStringAsync(d.inviteCode ? `${link} · code ${d.inviteCode}` : link);
                        toast.success('Invite link copied');
                      }}
                    />
                    <Button
                      style={{ flex: 1 }}
                      height={size.chipH + space.s8}
                      label="Share"
                      variant="secondary"
                      onPress={() =>
                        void Share.share({
                          message: d.inviteCode
                            ? `Join ${d.crew.name} on XORR: ${link} · code ${d.inviteCode}`
                            : `Join ${d.crew.name} on XORR: ${link}`,
                        })
                      }
                    />
                  </View>
                </View>
              </Rise>
            ) : null}

            {problem ? (
              <Text variant="meta" color={colors.down}>
                {problem}
              </Text>
            ) : null}
            {d.myRole ? (
              <Button
                label={owner ? 'Leave and close club' : 'Leave club'}
                variant="ghost"
                onPress={async () => {
                  setProblem('');
                  try {
                    await crewApi.leave(id);
                    router.replace('/chats' as never);
                  } catch (e) {
                    setProblem(apiReason(e) ?? 'Could not leave');
                  }
                }}
              />
            ) : null}
          </>
        )}
      </ScrollView>
      {member ? (
        <PickerSheet
          title={nameOf(member)}
          value={member.role === 'caller' ? 'caller' : 'member'}
          options={[
            { value: 'caller', label: 'Caller', detail: 'Can post calls the club copies' },
            { value: 'member', label: 'Member', detail: 'Chats and copies calls' },
          ]}
          onChange={async (role) => {
            try {
              await crewApi.setRole(id, member.userId, role);
              detail.reload();
            } catch (e) {
              setProblem(apiReason(e) ?? 'Role not changed');
            }
          }}
          onClose={() => setMember(undefined)}
        />
      ) : null}
      {adding && d && agents.data?.canAdd ? (
        <AddAgentSheet
          club={d.crew.id}
          clubName={d.crew.name}
          agents={agents.data}
          onAdded={() => agents.reload()}
          onClose={() => setAdding(false)}
        />
      ) : null}
      {codeSheet ? <JoinWithCodeSheet onClose={() => setCodeSheet(false)} /> : null}
    </Screen>
  );
}

function SectionTitle({ title, action }: { title: string; action?: { label: string; onPress: () => void; testID?: string } }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: space.s6 }}>
      <Text variant="section" style={{ flex: 1 }}>
        {title}
      </Text>
      {action ? (
        <Press testID={action.testID} accessibilityRole="button" accessibilityLabel={action.label} hitHeight={size.hit} onPress={action.onPress}>
          <Text variant="pill" color={colors.accent}>
            {action.label}
          </Text>
        </Press>
      ) : null}
    </View>
  );
}

function Stat({ label, value, caption }: { label: string; value: React.ReactNode; caption: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.surfaceAlt, borderRadius: radius.panel, padding: space.s12, gap: space.s2 }}>
      <Text variant="label" numberOfLines={1}>
        {label}
      </Text>
      {value}
      <Text variant="label" numberOfLines={1}>
        {caption}
      </Text>
    </View>
  );
}
