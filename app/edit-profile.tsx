/**
 * Edit profile (2026-11-19, after Clashy v2's): the name, @handle and bio people find you by. One grey card of fields
 * and one Save pill; the server is the judge of a taken handle and says so (`server/src/routes/profiles.ts`), and a
 * handle that could never pass is caught before asking.
 */
import React, { useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { useGoBack } from '@/nav/useGoBack';
import { useAsync } from '@/data/useAsync';
import { errorText } from '@/data/apiError';
import { useStore } from '@/state/store';
import { profileApi, cleanHandle, handleProblem } from '@/profile/api';
import {
  BackButton,
  Button,
  ErrorState,
  Fill,
  LoadingRows,
  Panel,
  Screen,
  Text,
  WalletMark,
  colors,
  space,
  typeScale,
} from '@/ui';
import { toast } from '@/ui/Toast';

const NAME_MAX = 40;
const BIO_MAX = 160;

export default function EditProfile() {
  const goBack = useGoBack();
  const address = useStore((s) => s.wallet?.address);
  const current = useAsync(() => profileApi.me(), []);
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [bio, setBio] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();

  // The saved profile fills the fields once it arrives (noted while rendering, the way state follows a prop); typing
  // before then is not overwritten after.
  const [filled, setFilled] = useState(false);
  if (!filled && current.data) {
    setName(current.data.displayName ?? '');
    setHandle(current.data.handle ?? '');
    setBio(current.data.bio ?? '');
    setFilled(true);
  }

  const problem = handleProblem(handle);
  const saved = current.data;
  const changed =
    !!saved &&
    (name.trim() !== (saved.displayName ?? '') || cleanHandle(handle) !== (saved.handle ?? '') || bio.trim() !== (saved.bio ?? ''));

  async function save() {
    if (problem || saving) return;
    setSaving(true);
    setError(undefined);
    try {
      await profileApi.save({ displayName: name.trim() || null, handle: cleanHandle(handle) || null, bio: bio.trim() || null });
      toast.success('Profile saved');
      goBack();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
        <BackButton onPress={() => goBack()} />
        <Text variant="screenTitle">Edit profile</Text>
      </View>

      <Fill style={{ marginTop: space.s12 }}>
        {current.error && !saved ? (
          <ErrorState error={current.error} onRetry={current.reload} />
        ) : !saved ? (
          <LoadingRows count={3} />
        ) : (
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: space.s16, paddingBottom: space.s20 }}>
            {address ? (
              <View style={{ alignItems: 'center', paddingVertical: space.s8 }}>
                <WalletMark address={address} size={76} />
              </View>
            ) : null}
            <Panel padding={space.s16}>
              <Field label="Name" hint={`${name.trim().length}/${NAME_MAX}`}>
                <TextInput
                  value={name}
                  onChangeText={(v) => setName(v.slice(0, NAME_MAX))}
                  placeholder="What people call you"
                  placeholderTextColor={colors.ink30}
                  accessibilityLabel="Name"
                  autoCorrect={false}
                  style={[typeScale.body, { color: colors.ink, paddingVertical: space.s8 }]}
                />
              </Field>
              <Field label="Handle" hint={problem ?? 'Letters, digits and underscores'} bad={!!problem}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text variant="body" color={colors.ink55}>
                    @
                  </Text>
                  <TextInput
                    value={handle}
                    onChangeText={(v) => setHandle(v.replace(/^@/, '').slice(0, 21))}
                    placeholder="your_handle"
                    placeholderTextColor={colors.ink30}
                    accessibilityLabel="Handle"
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={[typeScale.body, { flex: 1, color: colors.ink, paddingVertical: space.s8 }]}
                  />
                </View>
              </Field>
              <Field label="Bio" hint={`${bio.trim().length}/${BIO_MAX}`} last>
                <TextInput
                  value={bio}
                  onChangeText={(v) => setBio(v.slice(0, BIO_MAX))}
                  placeholder="What you trade, and how"
                  placeholderTextColor={colors.ink30}
                  accessibilityLabel="Bio"
                  multiline
                  style={[typeScale.body, { color: colors.ink, minHeight: 72, paddingVertical: space.s8, textAlignVertical: 'top' }]}
                />
              </Field>
            </Panel>
            <Text variant="meta" style={{ paddingHorizontal: space.s4 }}>
              Anyone signed in to XORR can find you by your handle or name and see this profile.
            </Text>
          </ScrollView>
        )}
      </Fill>

      {error ? (
        <Text variant="meta" color={colors.down} align="center" style={{ marginBottom: space.s8 }}>
          {error}
        </Text>
      ) : null}
      <Button label="Save" loading={saving} disabled={!changed || !!problem || saving} onPress={() => void save()} />
    </Screen>
  );
}

function Field({ label, hint, bad, last, children }: { label: string; hint?: string; bad?: boolean; last?: boolean; children: React.ReactNode }) {
  return (
    <View style={{ paddingBottom: last ? 0 : space.s12, marginBottom: last ? 0 : space.s12, borderBottomWidth: last ? 0 : 1, borderBottomColor: colors.hairline }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.s8 }}>
        <Text variant="meta">{label}</Text>
        {hint ? (
          <Text variant="meta" color={bad ? colors.down : colors.ink40} numberOfLines={1} style={{ flexShrink: 1 }}>
            {hint}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}
