/**
 * Pick your name and look (2026-11-19, Clashy's onboarding name step in XORR's look): after signing in and before
 * funding, a person chooses the @handle their calls, crews and profile show and one of the agent avatars. Saved to their
 * profile (`PUT /profile`, server/src/routes/profiles.ts); a taken handle says so. Skippable: the profile can be set
 * any time from Edit profile.
 */
import React, { useState } from 'react';
import { Image, ScrollView, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { errorText } from '@/data/apiError';
import { profileApi, cleanHandle, handleProblem } from '@/profile/api';
import { AVATARS, AVATAR_KEYS, type AvatarKey } from '@/profile/avatars';
import { BackButton, Press, Screen, Text, colors, radius, size, space, typeScale } from '@/ui';
import { selectionTick } from '@/ui/haptics';
import { ListRise } from '@/ui/ListRise';
import { PopIn } from '@/ui/PopIn';
import { Rise } from '@/ui/Rise';

const HANDLE_MAX = 20;

export default function PickName() {
  const router = useRouter();
  const goBack = useGoBack();
  const [handle, setHandle] = useState('');
  const [avatar, setAvatar] = useState<AvatarKey>('classic');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const clean = cleanHandle(handle);
  const problem = clean ? handleProblem(clean) : null;
  const ready = clean.length >= 3 && !problem && !busy;
  const next = () => router.push('/fund');

  async function save() {
    if (!ready) return;
    setBusy(true);
    setError(undefined);
    try {
      await profileApi.save({ handle: clean, avatar });
      next();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <BackButton onPress={() => goBack()} />
        <Press accessibilityRole="button" accessibilityLabel="Skip for now" hitHeight={size.hit} onPress={next}>
          <Text variant="control" color={colors.ink}>
            Skip
          </Text>
        </Press>
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: space.s20 }}>
        <Rise index={0} style={{ alignItems: 'center', marginTop: space.s8 }}>
          {/* The look you just picked settles in, each time you pick one. */}
          <PopIn key={avatar}>
            <Image source={AVATARS[avatar]} style={{ width: 128, height: 128, borderRadius: 64 }} accessibilityLabel="Your avatar" />
          </PopIn>
          <Text variant="title" align="center" style={{ marginTop: space.s16, fontSize: 30, lineHeight: 36, letterSpacing: -0.6 }}>
            Pick your name
          </Text>
          <Text variant="body" color={colors.ink55} align="center" style={{ marginTop: space.s6, maxWidth: 320 }}>
            It shows on your calls, your crews and your profile.
          </Text>
        </Rise>

        <Rise
          index={1}
          style={{
            marginTop: space.s20,
            flexDirection: 'row',
            alignItems: 'center',
            height: 54,
            paddingHorizontal: space.s16,
            borderRadius: radius.card,
            backgroundColor: colors.surfaceAlt,
          }}
        >
          <Text variant="rowTitle" color={colors.ink55} style={{ fontSize: 18 }}>
            @
          </Text>
          <TextInput
            value={handle}
            onChangeText={(t) => setHandle(t.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, HANDLE_MAX))}
            placeholder="your_name"
            placeholderTextColor={colors.ink30}
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus
            accessibilityLabel="Your handle"
            style={[typeScale.rowTitle, { flex: 1, color: colors.ink, fontSize: 18, marginLeft: space.s4, padding: 0 }]}
          />
          <Text variant="meta">{`${clean.length}/${HANDLE_MAX}`}</Text>
        </Rise>
        {problem ? (
          <Text variant="meta" color={colors.down} style={{ marginTop: space.s6 }}>
            {problem}
          </Text>
        ) : null}

        <Rise index={2}>
          <Text variant="section" style={{ marginTop: space.s22 }}>
            Pick your look
          </Text>
        </Rise>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s12, marginTop: space.s12, justifyContent: 'space-between' }}>
          {AVATAR_KEYS.map((k, i) => {
            const on = k === avatar;
            return (
              <ListRise key={k} index={i} from={2}>
                <Press
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${k} look`}
                  onPress={() => {
                    selectionTick();
                    setAvatar(k);
                  }}
                  style={{ padding: 3, borderRadius: 40, borderWidth: 3, borderColor: on ? colors.accent : 'transparent' }}
                >
                  <Image source={AVATARS[k]} style={{ width: 64, height: 64, borderRadius: 32 }} />
                </Press>
              </ListRise>
            );
          })}
        </View>
        {error ? (
          <Text variant="meta" color={colors.down} align="center" style={{ marginTop: space.s14 }}>
            {error}
          </Text>
        ) : null}
      </ScrollView>

      <Press
        accessibilityRole="button"
        accessibilityLabel={clean.length >= 3 ? `Continue as @${clean}` : 'Pick a name first'}
        accessibilityState={{ disabled: !ready }}
        disabled={!ready}
        onPress={() => void save()}
        style={{
          height: 54,
          borderRadius: radius.full,
          backgroundColor: ready ? colors.ink : colors.control,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text variant="button" color={ready ? colors.bg : colors.ink40}>
          {busy ? 'Saving…' : clean.length >= 3 ? `Continue as @${clean}` : 'At least 3 characters'}
        </Text>
      </Press>
      <Text variant="footnote" color={colors.ink38} align="center" style={{ marginTop: space.s8 }}>
        You can change both any time in Edit profile.
      </Text>
    </Screen>
  );
}
