/**
 * A crew's page: who is in it and their roles, the invite code for the owner, and leaving.
 *
 * Laid out as Sanctum's detail screens (2026-11-19, mono-proto): the crest on top, members and calls as two stat
 * cards, then one grey panel each for the invite code, the members and the crew's details.
 */
import { toast } from '@/ui/Toast';
import React, { useState } from 'react';
import { ScrollView, Share, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { apiReason } from '@/data/apiError';
import { useCachedAsync } from '@/data/cache';
import { useGoBack } from '@/nav/useGoBack';
import { useDesktop } from '@/desktop/useDesktop';
import { WebCrewInfo } from '@/web/crews/WebCrewInfo';
import { crewApi, type CrewMember } from '@/crew/api';
import { CrewAvatar } from '@/crew/CrewAvatar';
import { ListRise } from '@/ui/ListRise';
import { PopIn } from '@/ui/PopIn';
import { Rise } from '@/ui/Rise';
import { Icon } from '@/design/Icon';
import {
  BackButton,
  Button,
  InlineError,
  LoadingRows,
  MiniBadge,
  Panel,
  PanelRow,
  PickerSheet,
  Press,
  Screen,
  StatPair,
  StatPanel,
  Text,
  colors,
  space,
  WalletMark,
} from '@/ui';

/** A desktop window opens it as a dialog over the crew room (`src/web/crews`); a phone keeps this screen. */
export default function CrewInfoRoute() {
  return useDesktop() ? <WebCrewInfo /> : <CrewInfo />;
}

function CrewInfo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const back = useGoBack();
  const detail = useCachedAsync(`crew:${id}`, () => crewApi.get(id), [id]);
  const [member, setMember] = useState<CrewMember>();
  const [problem, setProblem] = useState('');
  const [copied, setCopied] = useState(false);
  const d = detail.data;
  const owner = d?.myRole === 'owner';
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12 }}>
        <BackButton onPress={back} />
        <Text variant="screenTitle" style={{ flex: 1 }}>
          Crew
        </Text>
      </View>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: space.s12, paddingVertical: space.s16 }}
      >
        {detail.error ? (
          <InlineError error={detail.error} onRetry={detail.reload} />
        ) : !d ? (
          <LoadingRows count={4} />
        ) : (
          <>
            <Rise index={0} style={{ alignItems: 'center', gap: space.s8 }}>
              {/* The crest settles in once, the page's first thing. */}
              <PopIn>
                <CrewAvatar name={d.crew.name} size={88} />
              </PopIn>
              <Text variant="title">{d.crew.name}</Text>
              <Text variant="meta">
                @{d.crew.handle} · {d.crew.privacy === 'invite' ? 'Invite only' : 'Public'}
              </Text>
              {d.crew.about ? (
                <Text variant="body" color={colors.ink55} align="center" style={{ maxWidth: 320 }}>
                  {d.crew.about}
                </Text>
              ) : null}
            </Rise>
            <Rise index={1}>
              <StatPair>
                <StatPanel label="Members" value={String(d.crew.memberCount)} rolling />
                <StatPanel label="Calls" value={String(d.crew.callCount)} rolling />
              </StatPair>
            </Rise>
            {owner && d.inviteCode ? (
              <Rise index={2}>
                <Panel
                  title="Invite code"
                  sub="Members join with it"
                  action={{
                    label: 'New code',
                    onPress: async () => {
                      try {
                        await crewApi.rotateInvite(id);
                        detail.reload();
                      } catch (e) {
                        setProblem(apiReason(e) ?? 'Could not make a new code');
                      }
                    },
                  }}
                >
                  <Text
                    variant="title"
                    selectable
                    figure="market"
                    style={{ marginVertical: space.s8 }}
                  >
                    {d.inviteCode}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: space.s10 }}>
                    <Button
                      style={{ flex: 1 }}
                      label={copied ? 'Copied' : 'Copy'}
                      variant="secondary"
                      onPress={async () => {
                        await Clipboard.setStringAsync(d.inviteCode!);
                        toast.success('Invite code copied');
                        setCopied(true);
                      }}
                    />
                    <Button
                      style={{ flex: 1 }}
                      label="Share"
                      variant="primary"
                      onPress={() =>
                        void Share.share({
                          message: `Join ${d.crew.name} on XORR: open Crews, tap Have an invite code, and enter ${d.inviteCode}`,
                        })
                      }
                    />
                  </View>
                </Panel>
              </Rise>
            ) : null}
            <Rise index={3}>
              <Panel
                title="Members"
                sub={d.members.length ? `${d.members.length} in this crew` : 'Visible to members'}
              >
                {d.members.map((m, i) => (
                  <ListRise key={m.userId} index={i} from={3}>
                    <Press
                      accessibilityRole="button"
                      accessibilityLabel={`${m.walletShort}, ${m.role}. Open their profile`}
                      accessibilityHint={
                        owner && m.role !== 'owner' ? 'Press and hold to change their role' : undefined
                      }
                      onPress={() => router.push(`/u/${m.wallet}`)}
                      onLongPress={owner && m.role !== 'owner' ? () => setMember(m) : undefined}
                      delayLongPress={320}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: space.s12,
                        minHeight: 52,
                      }}
                    >
                      <WalletMark address={m.wallet} size={34} />
                      <Text variant="rowTitle" figure="market" style={{ flex: 1 }}>
                        {m.walletShort}
                      </Text>
                      {m.role !== 'member' ? (
                        <MiniBadge label={m.role === 'owner' ? 'Owner' : 'Caller'} />
                      ) : null}
                      <Icon name="chevron" size={14} color={colors.ink40} />
                    </Press>
                  </ListRise>
                ))}
              </Panel>
            </Rise>
            <Rise index={4}>
              <Panel title="Details">
                <PanelRow label="Handle" value={`@${d.crew.handle}`} />
                <PanelRow
                  label="Who can join"
                  value={d.crew.privacy === 'invite' ? 'Invite only' : 'Anyone'}
                />
                <PanelRow label="Created" value={longDate(d.crew.createdAt)} />
              </Panel>
            </Rise>
            {problem ? (
              <Text variant="secondary" color={colors.down}>
                {problem}
              </Text>
            ) : null}
            {d.myRole ? (
              <Button
                label={owner ? 'Leave and close crew' : 'Leave crew'}
                variant="ghost"
                onPress={async () => {
                  setProblem('');
                  try {
                    await crewApi.leave(id);
                    router.replace('/agent');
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
          title={member.walletShort}
          value={member.role === 'caller' ? 'caller' : 'member'}
          options={[
            { value: 'caller', label: 'Caller', detail: 'Can post calls the crew copies' },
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
    </Screen>
  );
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "Nov 12, 2026": unambiguous wherever the reader lives, unlike 11/12/2026. */
function longDate(iso: string): string {
  const d = new Date(iso);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}
