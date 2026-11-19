/**
 * Edit profile (2026-11-19, after Clashy v2's): the name, @handle and bio people find you by. One grey card of fields
 * and one Save pill; the server is the judge of a taken handle and says so (`server/src/routes/profiles.ts`), and a
 * handle that could never pass is caught before asking.
 *
 * The look too (2026-11-19): onboarding's "you can change both any time in Edit profile" was a promise this screen did not
 * keep — it showed the wallet's identity mark and no way to change the avatar picked there.
 */
import React, { useState } from 'react';
import { Image, ScrollView, TextInput, View } from 'react-native';
import { useGoBack } from '@/nav/useGoBack';
import { useAsync } from '@/data/useAsync';
import { errorText } from '@/data/apiError';
import { useStore } from '@/state/store';
import { profileApi, cleanHandle, handleProblem } from '@/profile/api';
import { AVATARS, AVATAR_KEYS, avatarFor, type AvatarKey } from '@/profile/avatars';
import { selectionTick } from '@/ui/haptics';
import {
  BackButton,
  Button,
  ErrorState,
  Fill,
  InfoButton,
  InfoSheet,
  LoadingRows,
  Panel,
  Press,
  Screen,
  Text,
  WalletMark,
  colors,
  space,
  typeScale,
} from '@/ui';
import { toast } from '@/ui/Toast';
import { PopIn } from '@/ui/PopIn';
import { Rise } from '@/ui/Rise';

const NAME_MAX = 40;
const BIO_MAX = 160;

export default function EditProfile() {
  const goBack = useGoBack();
  const address = useStore((s) => s.wallet?.address);
  const current = useAsync(() => profileApi.me(), []);
  const [name, setName] = useState('');
  const [handle, setHandle] = useState('');
  const [bio, setBio] = useState('');
  const [avatar, setAvatar] = useState<AvatarKey | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const [info, setInfo] = useState(false);

  // The saved profile fills the fields once it arrives (noted while rendering, the way state follows a prop); typing
  // before then is not overwritten after.
  const [filled, setFilled] = useState(false);
  if (!filled && current.data) {
    setName(current.data.displayName ?? '');
    setHandle(current.data.handle ?? '');
    setBio(current.data.bio ?? '');
    setAvatar(avatarFor(current.data.avatar) ? (current.data.avatar as AvatarKey) : null);
    setFilled(true);
  }

  const problem = handleProblem(handle);
  const saved = current.data;
  const changed =
    !!saved &&
    (name.trim() !== (saved.displayName ?? '') ||
      cleanHandle(handle) !== (saved.handle ?? '') ||
      bio.trim() !== (saved.bio ?? '') ||
      (avatar ?? null) !== (saved.avatar ?? null));

  async function save() {
    if (problem || saving) return;
    setSaving(true);
    setError(undefined);
    try {
      await profileApi.save({
        displayName: name.trim() || null,
        handle: cleanHandle(handle) || null,
        bio: bio.trim() || null,
        ...(avatar ? { avatar } : {}),
      });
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
        <Text variant="screenTitle" style={{ flex: 1 }}>
          Edit profile
        </Text>
        {/* Who can see this, one tap away rather than a footnote under the form (2026-11-20). */}
        <InfoButton accessibilityLabel="Who can see your profile" onPress={() => setInfo(true)} />
      </View>
      <InfoSheet
        visible={info}
        title="Who sees your profile"
        lines={['Anyone signed in to XORR can find you and see this profile.']}
        onClose={() => setInfo(false)}
      />

      <Fill style={{ marginTop: space.s12 }}>
        {current.error && !saved ? (
          <ErrorState error={current.error} onRetry={current.reload} />
        ) : !saved ? (
          <LoadingRows count={3} />
        ) : (
          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ gap: space.s16, paddingBottom: space.s20 }}
          >
            <Rise index={0} style={{ alignItems: 'center', paddingVertical: space.s8 }}>
              {/* The look you just picked settles in, each time you pick one. */}
              <PopIn key={avatar ?? 'wallet'}>
                {avatar ? (
                  <Image
                    source={AVATARS[avatar]}
                    style={{ width: 96, height: 96, borderRadius: 48 }}
                    accessibilityLabel="Your look"
                  />
                ) : address ? (
                  <WalletMark address={address} size={76} />
                ) : null}
              </PopIn>
            </Rise>
            <Rise index={1}>
              <Panel plain title="Your look">
                <View
                  style={{
                    flexDirection: 'row',
                    flexWrap: 'wrap',
                    rowGap: space.s10,
                    marginTop: space.s10,
                  }}
                >
                  {AVATAR_KEYS.map((k) => {
                    const on = k === avatar;
                    return (
                      <View key={k} style={{ width: '25%', alignItems: 'center' }}>
                        <Press
                          accessibilityRole="radio"
                          accessibilityState={{ selected: on }}
                          accessibilityLabel={`${k} look`}
                          onPress={() => {
                            selectionTick();
                            setAvatar(k);
                          }}
                          style={{
                            padding: 2,
                            borderRadius: 34,
                            borderWidth: 2,
                            borderColor: on ? colors.accent : 'transparent',
                          }}
                        >
                          <Image
                            source={AVATARS[k]}
                            style={{ width: 56, height: 56, borderRadius: 28 }}
                          />
                        </Press>
                      </View>
                    );
                  })}
                </View>
              </Panel>
            </Rise>
            <Rise index={2}>
              <Panel plain>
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
                <Field
                  label="Handle"
                  hint={problem ?? `${cleanHandle(handle).length}/20`}
                  bad={!!problem}
                >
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
                      style={[
                        typeScale.body,
                        { flex: 1, color: colors.ink, paddingVertical: space.s8 },
                      ]}
                    />
                  </View>
                </Field>
                <Field label="Bio" hint={`${bio.trim().length}/${BIO_MAX}`}>
                  <TextInput
                    value={bio}
                    onChangeText={(v) => setBio(v.slice(0, BIO_MAX))}
                    placeholder="What you trade, and how"
                    placeholderTextColor={colors.ink30}
                    accessibilityLabel="Bio"
                    multiline
                    style={[
                      typeScale.body,
                      {
                        color: colors.ink,
                        minHeight: 72,
                        paddingVertical: space.s8,
                        textAlignVertical: 'top',
                      },
                    ]}
                  />
                </Field>
              </Panel>
            </Rise>
          </ScrollView>
        )}
      </Fill>

      {error ? (
        <Text variant="meta" color={colors.down} align="center" style={{ marginBottom: space.s8 }}>
          {error}
        </Text>
      ) : null}
      <Button
        label="Save"
        loading={saving}
        disabled={!changed || !!problem || saving}
        onPress={() => void save()}
      />
    </Screen>
  );
}

function Field({
  label,
  hint,
  bad,
  last,
  children,
}: {
  label: string;
  hint?: string;
  bad?: boolean;
  last?: boolean;
  children: React.ReactNode;
}) {
  return (
    <View
      style={{
        paddingBottom: last ? 0 : space.s12,
        marginBottom: last ? 0 : space.s12,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: colors.hairline,
      }}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.s8 }}>
        <Text variant="meta">{label}</Text>
        {hint ? (
          <Text
            variant="meta"
            color={bad ? colors.down : colors.ink40}
            numberOfLines={1}
            style={{ flexShrink: 1 }}
          >
            {hint}
          </Text>
        ) : null}
      </View>
      {children}
    </View>
  );
}
