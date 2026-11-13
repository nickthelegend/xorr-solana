/**
 * A crew's settings on the desktop (2026-11-13): a dialog over the crew room, opened from its members pane.
 *
 * What the pane has no room for: when the crew was made, the owner's invite as a message to paste and a new code that
 * retires the old one, each member's join date and role, and leaving, which asks first. An owner cannot leave while
 * others are in the crew (the server refuses it, and the page says so before anyone tries); an owner alone closes the
 * crew, and its messages and copies go with it, which is said in the confirmation.
 */
import React, { useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { apiReason } from '@/data/apiError';
import { useCachedAsync } from '@/data/cache';
import { crewApi, type CrewMember } from '@/crew/api';
import { CrewAvatar } from '@/crew/CrewAvatar';
import { useStore } from '@/state/store';
import { colors } from '@/ui';
import { toast } from '@/ui/Toast';
import { Badge, Btn, Hoverable, SkeletonRows, WError, WText } from '../kit';
import { WDialog, WField, WNote } from '../Dialog';
import { wcolor, wradius, wspace } from '../theme';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "Nov 12, 2026": unambiguous wherever the reader lives. */
function longDate(iso: string): string {
  const d = new Date(iso);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

export function WebCrewInfo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const me = useStore((s) => s.wallet?.address);
  // The room's own cached read, so the dialog opens on what the room already shows.
  const detail = useCachedAsync(`crew:${id}`, () => crewApi.get(id), [id]);
  const [problem, setProblem] = useState('');
  const [confirmRotate, setConfirmRotate] = useState(false);
  const [rotating, setRotating] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const d = detail.data;
  const owner = d?.myRole === 'owner';
  const others = d ? d.members.filter((m) => m.role !== 'owner').length : 0;
  const ownerAlone = owner && d ? d.crew.memberCount <= 1 && others === 0 : false;

  async function rotate() {
    setProblem('');
    setRotating(true);
    try {
      await crewApi.rotateInvite(id);
      toast.success('New invite code made', 'The old code no longer works.');
      setConfirmRotate(false);
      detail.reload();
    } catch (e) {
      setProblem(apiReason(e) ?? 'Could not make a new code');
    } finally {
      setRotating(false);
    }
  }

  async function leave() {
    setProblem('');
    setLeaving(true);
    try {
      const out = await crewApi.leave(id);
      toast.success(out.crewDeleted ? 'Crew closed' : 'You left the crew');
      router.replace('/crew');
    } catch (e) {
      setProblem(apiReason(e) ?? 'Could not leave');
      setLeaving(false);
    }
  }

  async function setRole(m: CrewMember) {
    setProblem('');
    try {
      await crewApi.setRole(id, m.userId, m.role === 'caller' ? 'member' : 'caller');
      detail.reload();
    } catch (e) {
      setProblem(apiReason(e) ?? 'Role not changed');
    }
  }

  return (
    <WDialog
      title={d ? d.crew.name : 'Crew'}
      sub={
        d
          ? `@${d.crew.handle} · ${d.crew.privacy === 'invite' ? 'Invite only' : 'Public'} · made ${longDate(d.crew.createdAt)}`
          : undefined
      }
      width={560}
      testID="web-crew-info"
      footer={
        d?.myRole ? (
          <>
            {confirmLeave ? (
              <WNote tone={ownerAlone ? 'down' : 'warn'}>
                {ownerAlone
                  ? 'You are the only one in this crew. Leaving closes it for good: its messages and copies are deleted.'
                  : 'You leave the room and stop seeing its calls. You can join again if it is public, or with a new code.'}
              </WNote>
            ) : null}
            {owner && !ownerAlone ? (
              <WText role="small" color={colors.ink55}>
                The owner cannot leave while the crew has other members.
              </WText>
            ) : (
              <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: wspace.x2 }}>
                {confirmLeave ? <Btn variant="ghost" label="Cancel" onPress={() => setConfirmLeave(false)} /> : null}
                <Btn
                  variant={confirmLeave ? 'short' : 'secondary'}
                  label={
                    confirmLeave
                      ? ownerAlone
                        ? 'Close crew for good'
                        : 'Leave crew'
                      : ownerAlone
                        ? 'Leave and close crew'
                        : 'Leave crew'
                  }
                  loading={leaving}
                  onPress={() => (confirmLeave ? void leave() : setConfirmLeave(true))}
                />
              </View>
            )}
          </>
        ) : undefined
      }
    >
      {detail.error ? (
        <WError error={detail.error} onRetry={detail.reload} />
      ) : !d ? (
        <SkeletonRows count={5} height={40} />
      ) : (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x4 }}>
            <CrewAvatar name={d.crew.name} size={56} />
            <View style={{ flexDirection: 'row', gap: wspace.x5 }}>
              <Count label="Members" value={d.crew.memberCount} />
              <Count label="Calls" value={d.crew.callCount} />
            </View>
          </View>
          {d.crew.about ? (
            <WText role="body" color={colors.ink70}>
              {d.crew.about}
            </WText>
          ) : null}

          {owner && d.inviteCode ? (
            <WField label="Invite code" hint="Anyone with the code can join. A new code retires this one.">
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2 }}>
                <View
                  style={{
                    flex: 1,
                    height: 36,
                    justifyContent: 'center',
                    paddingHorizontal: wspace.x3,
                    borderRadius: wradius.control,
                    borderWidth: 1,
                    borderColor: colors.inputBorder,
                    backgroundColor: colors.inputBg,
                  }}
                >
                  <WText role="bodyStrong" selectable style={{ letterSpacing: 1 }}>
                    {d.inviteCode}
                  </WText>
                </View>
                <Btn
                  icon="copy"
                  label="Copy code"
                  onPress={async () => {
                    await Clipboard.setStringAsync(d.inviteCode!);
                    toast.success('Invite code copied');
                  }}
                />
                <Btn
                  label="Copy invite"
                  tooltip="A message with the code, to paste anywhere"
                  onPress={async () => {
                    await Clipboard.setStringAsync(
                      `Join ${d.crew.name} on XORR: open Crews, choose Have an invite code, and enter ${d.inviteCode}`,
                    );
                    toast.success('Invite message copied');
                  }}
                />
              </View>
              {confirmRotate ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2 }}>
                  <WText role="small" color={colors.warn} style={{ flex: 1 }}>
                    The old code stops working for anyone who has not joined yet.
                  </WText>
                  <Btn size="sm" variant="ghost" label="Cancel" onPress={() => setConfirmRotate(false)} />
                  <Btn size="sm" label="Make a new code" loading={rotating} onPress={() => void rotate()} />
                </View>
              ) : (
                <Btn
                  size="sm"
                  variant="ghost"
                  label="Make a new code"
                  onPress={() => setConfirmRotate(true)}
                  style={{ alignSelf: 'flex-start' }}
                />
              )}
            </WField>
          ) : null}

          <WField label={`Members · ${d.members.length}`}>
            {d.members.length === 0 ? (
              <WText role="small" color={colors.ink45}>
                Members are visible to members.
              </WText>
            ) : (
              <View style={{ borderRadius: wradius.control, borderWidth: 1, borderColor: wcolor.border }}>
                {d.members.map((m, i) => (
                  <View
                    key={m.userId}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: wspace.x3,
                      minHeight: 48,
                      paddingHorizontal: wspace.x3,
                      borderTopWidth: i === 0 ? 0 : 1,
                      borderTopColor: colors.hairline,
                    }}
                  >
                    <Hoverable
                      accessibilityRole="link"
                      accessibilityLabel={`${m.walletShort}'s profile`}
                      onPress={() => router.push(`/u/${m.wallet}` as Href)}
                      hoverStyle={{ opacity: 0.75 }}
                      style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: wspace.x3 }}
                    >
                      <CrewAvatar name={m.walletShort} size={28} />
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <WText
                          role="body"
                          figure="market"
                          numberOfLines={1}
                          color={m.wallet === me ? colors.brandLavender : colors.ink}
                        >
                          {m.wallet === me ? `${m.walletShort} (you)` : m.walletShort}
                        </WText>
                        <WText role="micro" color={colors.ink45}>
                          {`Joined ${longDate(m.joinedAt)}`}
                        </WText>
                      </View>
                    </Hoverable>
                    {owner && m.role !== 'owner' ? (
                      <Btn
                        size="sm"
                        variant="ghost"
                        label={m.role === 'caller' ? 'Caller' : 'Make caller'}
                        tooltip={m.role === 'caller' ? 'Click to make a member' : 'Let them post calls'}
                        onPress={() => void setRole(m)}
                      />
                    ) : m.role !== 'member' ? (
                      <Badge label={m.role === 'owner' ? 'Owner' : 'Caller'} tone="brand" />
                    ) : null}
                  </View>
                ))}
              </View>
            )}
          </WField>
          {problem ? (
            <WText role="small" color={colors.down} accessibilityRole="alert">
              {problem}
            </WText>
          ) : null}
        </>
      )}
    </WDialog>
  );
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <View style={{ gap: 2 }}>
      <WText role="label" color={colors.ink45}>
        {label}
      </WText>
      <WText role="numLg">{String(value)}</WText>
    </View>
  );
}
