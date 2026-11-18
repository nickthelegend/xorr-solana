/** A crew's page: who is in it and their roles, the invite code for the owner, and leaving. */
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
import {
  BackButton,
  Button,
  DetailRow,
  InlineError,
  LoadingRows,
  MiniBadge,
  PickerSheet,
  Press,
  Screen,
  SheetCard,
  Text,
  colors,
  divider,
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
      <ScrollView contentContainerStyle={{ gap: space.s22, paddingVertical: space.s20 }}>
        {detail.error ? (
          <InlineError error={detail.error} onRetry={detail.reload} />
        ) : !d ? (
          <LoadingRows count={4} />
        ) : (
          <>
            <View style={{ alignItems: 'center', gap: space.s8 }}>
              <CrewAvatar name={d.crew.name} size={88} />
              <Text variant="titleLg">{d.crew.name}</Text>
              <Text variant="secondary" color={colors.ink45}>
                @{d.crew.handle} · {d.crew.privacy === 'invite' ? 'Invite only' : 'Public'}
              </Text>
              {d.crew.about ? (
                <Text variant="body" color={colors.ink65} align="center">
                  {d.crew.about}
                </Text>
              ) : null}
            </View>
            <View style={{ flexDirection: 'row', gap: space.s10 }}>
              {[
                ['Members', d.crew.memberCount],
                ['Calls', d.crew.callCount],
              ].map(([label, value]) => (
                <SheetCard key={label} padding={space.s14} style={{ flex: 1, gap: space.s4 }}>
                  <Text variant="secondary" color={colors.ink45}>
                    {label}
                  </Text>
                  <Text variant="amountMd">{String(value)}</Text>
                </SheetCard>
              ))}
            </View>
            {owner && d.inviteCode ? (
              <SheetCard padding={space.s16} style={{ gap: space.s10 }}>
                <Text variant="secondary" color={colors.ink55}>
                  Invite code
                </Text>
                <Text variant="priceSm" selectable figure="market">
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
                    variant="accent"
                    onPress={() =>
                      void Share.share({
                        message: `Join ${d.crew.name} on XORR: open Crews, tap Have an invite code, and enter ${d.inviteCode}`,
                      })
                    }
                  />
                </View>
                <Press
                  accessibilityRole="button"
                  accessibilityLabel="Make a new code"
                  onPress={async () => {
                    try {
                      await crewApi.rotateInvite(id);
                      detail.reload();
                    } catch (e) {
                      setProblem(apiReason(e) ?? 'Could not make a new code');
                    }
                  }}
                >
                  <Text variant="control" color={colors.ink55}>
                    Make a new code
                  </Text>
                </Press>
              </SheetCard>
            ) : null}
            <View>
              <Text variant="eyebrow" color={colors.ink45} style={{ marginBottom: space.s4 }}>
                Members
              </Text>
              {d.members.map((m) => (
                <Press
                  key={m.userId}
                  accessibilityRole="button"
                  accessibilityLabel={`${m.walletShort}, ${m.role}. Open their profile`}
                  accessibilityHint={
                    owner && m.role !== 'owner' ? 'Press and hold to change their role' : undefined
                  }
                  onPress={() => router.push(`/u/${m.wallet}`)}
                  onLongPress={owner && m.role !== 'owner' ? () => setMember(m) : undefined}
                  delayLongPress={320}
                  style={[
                    { flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 56 },
                    divider,
                  ]}
                >
                  <WalletMark address={m.wallet} size={34} />
                  <Text variant="rowPrimary" figure="market" style={{ flex: 1 }}>
                    {m.walletShort}
                  </Text>
                  {m.role !== 'member' ? (
                    <MiniBadge label={m.role === 'owner' ? 'Owner' : 'Caller'} />
                  ) : null}
                </Press>
              ))}
              {d.members.length === 0 ? (
                <Text variant="secondary" color={colors.ink45}>
                  Members are visible to members.
                </Text>
              ) : null}
            </View>
            <DetailRow
              label="Created"
              value={longDate(d.crew.createdAt)}
            />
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
