/** Start a crew: a name, a handle, one line about it, public or invite-only. You become its owner and first caller. */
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
import {
  Button,
  CloseButton,
  RadioCard,
  Screen,
  Text,
  border,
  colors,
  radius,
  size,
  space,
  typeScale,
} from '@/ui';

const field = [
  typeScale.bodyLg,
  border.input,
  {
    color: colors.ink,
    backgroundColor: colors.inputBg,
    borderRadius: radius.tile,
    paddingHorizontal: space.s14,
    minHeight: size.hit + 6,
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
        contentContainerStyle={{ gap: space.s18, paddingVertical: space.s20 }}
      >
        <View style={{ alignItems: 'center', gap: space.s8 }}>
          <CrewAvatar name={name || 'New crew'} size={84} />
          <Text variant="secondary" color={colors.ink45}>
            @{h || 'handle'}
          </Text>
        </View>
        <View style={{ gap: space.s8 }}>
          <Text variant="secondary" color={colors.ink55}>
            Name
          </Text>
          <TextInput
            accessibilityLabel="Crew name"
            placeholder="Solana Degens"
            placeholderTextColor={colors.ink38}
            value={name}
            maxLength={32}
            onChangeText={setName}
            style={field}
          />
        </View>
        <View style={{ gap: space.s8 }}>
          <Text variant="secondary" color={colors.ink55}>
            Handle
          </Text>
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
          <Text variant="footnote" color={colors.ink38}>
            3–20 letters, numbers or underscores.
          </Text>
        </View>
        <View style={{ gap: space.s8 }}>
          <Text variant="secondary" color={colors.ink55}>
            About
          </Text>
          <TextInput
            accessibilityLabel="About this crew"
            placeholder="Perps on SOL majors. Calls with a stop, always."
            placeholderTextColor={colors.ink38}
            value={about}
            maxLength={140}
            multiline
            onChangeText={setAbout}
            style={[field, { paddingTop: space.s12, minHeight: 84 }]}
          />
        </View>
        <View style={{ gap: space.s10 }}>
          <RadioCard
            title="Public"
            detail="Anyone can find it, join and copy calls."
            selected={privacy === 'public'}
            onPress={() => setPrivacy('public')}
          />
          <RadioCard
            title="Invite only"
            detail="Members join with a code you share."
            selected={privacy === 'invite'}
            onPress={() => setPrivacy('invite')}
          />
        </View>
        {problem ? (
          <Text variant="secondary" color={colors.down}>
            {problem}
          </Text>
        ) : null}
        <Button
          label="Create crew"
          variant="accent"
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
      </ScrollView>
    </Screen>
  );
}
