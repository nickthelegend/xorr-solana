/**
 * Start a crew: a name, a handle, one line about it, public or invite-only. You become its owner and first caller.
 *
 * Laid out as a Sanctum form (2026-11-19, mono-proto): the crest on top, the three fields in one grey panel, who can
 * join as two radio rows in a second, and Create crew docked at the bottom.
 */
import { toast } from '@/ui/Toast';
import React, { useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { apiReason } from '@/data/apiError';
import { useGoBack } from '@/nav/useGoBack';
import { crewApi, handleFrom, type CrewPrivacy } from '@/crew/api';
import { CrewAvatar } from '@/crew/CrewAvatar';
import { useDesktop } from '@/desktop/useDesktop';
import { WebNewCrew } from '@/web/crews/WebNewCrew';
import { Icon } from '@/design/Icon';
import {
  Button,
  CloseButton,
  Panel,
  Press,
  Screen,
  Text,
  colors,
  radius,
  size,
  space,
  typeScale,
} from '@/ui';
import { PopIn } from '@/ui/PopIn';
import { Rise } from '@/ui/Rise';

const field = [
  typeScale.body,
  {
    color: colors.ink,
    backgroundColor: colors.control,
    borderRadius: radius.tile,
    paddingHorizontal: space.s14,
    minHeight: size.hit + 4,
  },
];

export default function NewCrewRoute() {
  return useDesktop() ? <WebNewCrew /> : <NewCrew />;
}

function NewCrew() {
  const router = useRouter();
  const back = useGoBack();
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [edited, setEdited] = useState(false);
  const [about, setAbout] = useState('');
  const [privacy, setPrivacy] = useState<CrewPrivacy>('public');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const h = edited ? handle : handleFrom(name);
  const valid = name.trim().length >= 1 && /^[a-z0-9_]{3,20}$/.test(h);

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12 }}>
        <Text variant="screenTitle" style={{ flex: 1 }}>
          New crew
        </Text>
        <CloseButton onPress={back} />
      </View>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: space.s12, paddingVertical: space.s16 }}
      >
        <Rise index={0} style={{ alignItems: 'center', gap: space.s8, paddingBottom: space.s8 }}>
          {/* The crest settles in once; it then follows the name as it is typed, without popping on every letter. */}
          <PopIn>
            <CrewAvatar name={name} size={84} />
          </PopIn>
          <Text variant="meta">@{h || 'handle'}</Text>
        </Rise>
        <Rise index={1}>
          <Panel>
            <View style={{ gap: space.s14 }}>
              <Field label="Name">
                <TextInput
                  accessibilityLabel="Crew name"
                  placeholder="Solana Degens"
                  placeholderTextColor={colors.ink38}
                  value={name}
                  maxLength={32}
                  onChangeText={setName}
                  style={field}
                />
              </Field>
              <Field label="Handle" hint="3–20 letters, numbers or underscores">
                <TextInput
                  accessibilityLabel="Crew handle"
                  placeholder="solana_degens"
                  placeholderTextColor={colors.ink38}
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={h}
                  maxLength={20}
                  onChangeText={(t) => {
                    setEdited(true);
                    setHandle(t.toLowerCase().replace(/[^a-z0-9_]/g, ''));
                  }}
                  style={field}
                />
              </Field>
              <Field label="About">
                <TextInput
                  accessibilityLabel="About this crew"
                  placeholder="Perps on SOL majors. Calls with a stop, always."
                  placeholderTextColor={colors.ink38}
                  value={about}
                  maxLength={140}
                  multiline
                  onChangeText={setAbout}
                  style={[field, { paddingTop: space.s12, minHeight: 84, textAlignVertical: 'top' }]}
                />
              </Field>
            </View>
          </Panel>
        </Rise>
        <Rise index={2}>
          <Panel title="Who can join">
            <Choice
              title="Public"
              detail="Anyone can find it, join and copy calls"
              selected={privacy === 'public'}
              onPress={() => setPrivacy('public')}
            />
            <Choice
              title="Invite only"
              detail="Members join with a code you share"
              selected={privacy === 'invite'}
              onPress={() => setPrivacy('invite')}
            />
          </Panel>
        </Rise>
        {problem ? (
          <Text variant="meta" color={colors.down}>
            {problem}
          </Text>
        ) : null}
      </ScrollView>
      <Button
        label="Create crew"
        variant="primary"
        disabled={!valid || busy}
        loading={busy}
        onPress={async () => {
          setBusy(true);
          setProblem('');
          try {
            const d = await crewApi.create({
              handle: h,
              name: name.trim(),
              about: about.trim(),
              privacy,
            });
            toast.success(`${d.crew.name} is live`, 'Invite people and post the first call.');
            router.replace(`/crew/${d.crew.id}`);
          } catch (e) {
            setProblem(
              apiReason(e) ?? (e instanceof Error ? e.message : 'The crew was not created.'),
            );
          } finally {
            setBusy(false);
          }
        }}
      />
    </Screen>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: space.s6 }}>
      <Text variant="meta">{label}</Text>
      {children}
      {hint ? (
        <Text variant="label" color={colors.ink45}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

/** One radio row inside a panel: the title over one grey line, and a filled mark when chosen. */
function Choice({
  title,
  detail,
  selected,
  onPress,
}: {
  title: string;
  detail: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Press
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${title}. ${detail}`}
      onPress={onPress}
      style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: space.s12 }}
    >
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="rowTitle">{title}</Text>
        <Text variant="meta" numberOfLines={1}>
          {detail}
        </Text>
      </View>
      <View
        style={{
          width: 24,
          height: 24,
          borderRadius: 12,
          backgroundColor: selected ? colors.accent : colors.control,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {selected ? <Icon name="check" size={14} color={colors.accentInk} strokeWidth={3} /> : null}
      </View>
    </Press>
  );
}
