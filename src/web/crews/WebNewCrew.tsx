/**
 * Start a crew on the desktop (2026-11-13): a dialog over Crews. A name, a handle made from it until you type your own,
 * one line about it, and public or invite-only. You become its owner and first caller, and the room opens when it is
 * made. The same request as the phone screen (`crewApi.create`).
 */
import React, { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { apiReason } from '@/data/apiError';
import { crewApi, handleFrom, type CrewPrivacy } from '@/crew/api';
import { CrewAvatar } from '@/crew/CrewAvatar';
import { colors } from '@/ui';
import { toast } from '@/ui/Toast';
import { Btn, WText } from '../kit';
import { WChoice, WDialog, WField, WInput } from '../Dialog';
import { wcolor, wradius, wspace } from '../theme';

export function WebNewCrew() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [edited, setEdited] = useState(false);
  const [about, setAbout] = useState('');
  const [privacy, setPrivacy] = useState<CrewPrivacy>('public');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const h = edited ? handle : handleFrom(name);
  const handleOk = /^[a-z0-9_]{3,20}$/.test(h);
  const valid = name.trim().length >= 1 && handleOk;

  async function create() {
    setBusy(true);
    setProblem('');
    try {
      const d = await crewApi.create({ handle: h, name: name.trim(), about: about.trim(), privacy });
      toast.success(`${d.crew.name} is live`, 'Invite people and post the first call.');
      router.replace(`/crew/${d.crew.id}`);
    } catch (e) {
      setProblem(apiReason(e) ?? (e instanceof Error ? e.message : 'The crew was not created.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <WDialog
      title="New crew"
      sub="A room where you post trade calls and members copy them."
      width={560}
      testID="web-new-crew"
      footer={
        <>
          {problem ? (
            <WText role="small" color={colors.down}>
              {problem}
            </WText>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x3 }}>
            <WText role="micro" color={colors.ink45} style={{ flex: 1 }}>
              You become its owner and first caller.
            </WText>
            <Btn
              variant="primary"
              size="lg"
              icon="plus"
              label="Create crew"
              disabled={!valid}
              loading={busy}
              onPress={() => void create()}
            />
          </View>
        </>
      }
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: wspace.x4,
          padding: wspace.x3,
          borderRadius: wradius.panel,
          borderWidth: 1,
          borderColor: wcolor.border,
          backgroundColor: colors.surfaceAlt,
        }}
      >
        <CrewAvatar name={name || 'New crew'} size={56} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <WText role="h2" numberOfLines={1}>
            {name.trim() || 'Your crew'}
          </WText>
          <WText role="small" color={colors.ink45} numberOfLines={1}>
            {`@${h || 'handle'} · ${privacy === 'public' ? 'Public' : 'Invite only'}`}
          </WText>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: wspace.x3 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <WField label="Name">
            <WInput
              accessibilityLabel="Crew name"
              placeholder="Solana Degens"
              value={name}
              maxLength={32}
              onChangeText={setName}
              autoFocus
            />
          </WField>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <WField
            label="Handle"
            hint={
              <WText role="micro" color={h && !handleOk ? colors.down : colors.ink45}>
                3–20 letters, numbers or underscores.
              </WText>
            }
          >
            <WInput
              accessibilityLabel="Crew handle"
              placeholder="solana_degens"
              autoCapitalize="none"
              autoCorrect={false}
              value={h}
              maxLength={20}
              onChangeText={(t) => {
                setEdited(true);
                setHandle(t.toLowerCase().replace(/[^a-z0-9_]/g, ''));
              }}
            />
          </WField>
        </View>
      </View>
      <WField label="About" hint={`${about.length} / 140`}>
        <WInput
          accessibilityLabel="About this crew"
          placeholder="Perps on SOL majors. Calls with a stop, always."
          value={about}
          maxLength={140}
          multiline
          minHeight={72}
          onChangeText={setAbout}
        />
      </WField>
      <WField label="Who can join">
        <View style={{ flexDirection: 'row', gap: wspace.x2 }}>
          <WChoice
            title="Public"
            detail="Anyone can find it, join and copy calls."
            selected={privacy === 'public'}
            onPress={() => setPrivacy('public')}
          />
          <WChoice
            title="Invite only"
            detail="Members join with a code you share."
            selected={privacy === 'invite'}
            onPress={() => setPrivacy('invite')}
          />
        </View>
      </WField>
    </WDialog>
  );
}
