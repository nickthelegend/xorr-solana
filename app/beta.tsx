/**
 * The closed-beta door: enter the invite code a friend sent you.
 *
 * Reached by `BetaGuard` when the executor answers `beta_required`, and only then: with the gate off nobody is sent
 * here, and opening it says no code is needed. The code is checked by the server alone; the shape check here only
 * keeps the button off until there is something worth sending.
 */
import React, { useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { toast } from '@/ui/Toast';
import { useAuth } from '@/auth/useAuth';
import { beta } from '@/data/beta';
import { ApiError, errorText } from '@/data/apiError';
import { useAsync } from '@/data/useAsync';
import { Icon } from '@/design/Icon';
import {
  REDEEM_COPY,
  clearBetaRequired,
  cleanCode,
  codeIn,
  formatCode,
  looksLikeCode,
  redeemProblem,
} from '@/beta/gate';
import {
  Button,
  LoadingRows,
  Press,
  Screen,
  SheetCard,
  Text,
  border,
  colors,
  radius,
  signIn,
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
    minHeight: size.hit + 10,
    letterSpacing: 2,
    textAlign: 'center' as const,
  },
];

export default function Beta() {
  const router = useRouter();
  const { ready, authenticated, logout } = useAuth();
  const me = useAsync(() => (authenticated ? beta.me() : Promise.resolve(null)), [authenticated]);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const enter = () => {
    clearBetaRequired();
    router.replace('/');
  };

  const submit = async () => {
    setBusy(true);
    setProblem('');
    try {
      await beta.redeem(cleanCode(code));
      clearBetaRequired();
      toast.success('You’re in', 'Welcome to the XORR beta.');
      router.replace('/');
    } catch (e) {
      const kind = e instanceof ApiError ? redeemProblem(e.status, e.body) : 'other';
      setProblem(kind === 'other' ? errorText(e) : REDEEM_COPY[kind]);
    } finally {
      setBusy(false);
    }
  };

  const paste = async () => {
    const text = await Clipboard.getStringAsync().catch(() => '');
    const found = codeIn(text);
    if (found) {
      setCode(formatCode(found));
      setProblem('');
    } else {
      setProblem(text.trim() ? 'There’s no invite code on your clipboard.' : 'Your clipboard is empty.');
    }
  };

  const state = !ready || (authenticated && me.loading && !me.data)
    ? 'loading'
    : !authenticated
      ? 'signed-out'
      : me.data?.member
        ? 'member'
        : me.data && !me.data.gate
          ? 'open'
          : 'gated';

  return (
    <Screen testID="beta-screen">
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: space.s20, paddingTop: space.s30, paddingBottom: space.s30 }}
      >
        <View style={{ alignItems: 'center', gap: space.s12 }}>
          <View
            style={{
              width: 64,
              height: 64,
              borderRadius: radius.full,
              backgroundColor: colors.control,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="shield" size={28} color={colors.ink} />
          </View>
          <Text variant="screenTitle" align="center">
            {state === 'member' ? 'You’re in' : state === 'open' ? 'No code needed' : 'Enter your invite code'}
          </Text>
          <Text variant="body" color={colors.ink55} align="center">
            {state === 'member'
              ? 'Your account is already part of the beta.'
              : state === 'open'
                ? 'XORR is open right now, so you can go straight in.'
                : 'XORR is in closed beta. Use the code a friend sent you.'}
          </Text>
        </View>

        {state === 'loading' ? (
          <LoadingRows count={2} height={size.hit} />
        ) : state === 'signed-out' ? (
          <Button label="Sign in" variant="accent" onPress={signIn} />
        ) : state === 'member' || state === 'open' ? (
          <Button label="Continue" variant="accent" onPress={enter} />
        ) : (
          <SheetCard padding={space.s18} style={{ gap: space.s14 }}>
            <TextInput
              accessibilityLabel="Invite code"
              testID="beta-code-input"
              placeholder="ABCDE-FGHJK"
              placeholderTextColor={colors.ink38}
              autoCapitalize="characters"
              autoCorrect={false}
              autoComplete="off"
              spellCheck={false}
              maxLength={12}
              value={code}
              editable={!busy}
              onChangeText={(t) => {
                setCode(formatCode(t));
                setProblem('');
              }}
              onSubmitEditing={() => (looksLikeCode(code) && !busy ? void submit() : undefined)}
              returnKeyType="go"
              style={field}
            />
            <Press
              accessibilityRole="button"
              accessibilityLabel="Paste code from clipboard"
              hitHeight={size.hit}
              onPress={paste}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: space.s8,
                height: size.hit,
                borderRadius: radius.full,
                backgroundColor: colors.control,
              }}
            >
              <Icon name="copy" size={16} color={colors.ink} />
              <Text variant="control">Paste</Text>
            </Press>
            {problem ? (
              <Text variant="secondary" color={colors.warn} accessibilityLiveRegion="polite" testID="beta-problem">
                {problem}
              </Text>
            ) : null}
            <Button
              label="Get in"
              variant="accent"
              testID="beta-submit"
              disabled={!looksLikeCode(code) || busy}
              loading={busy}
              onPress={submit}
            />
          </SheetCard>
        )}

        {state === 'gated' && me.error ? (
          <Text variant="footnote" color={colors.ink45} align="center">
            {`Couldn’t check your account: ${errorText(me.error)}`}
          </Text>
        ) : null}

        {authenticated ? (
          <View style={{ gap: space.s4 }}>
            <Press
              accessibilityRole="button"
              accessibilityLabel="Send feedback"
              hitHeight={size.hit}
              onPress={() => router.push({ pathname: '/feedback', params: { from: '/beta' } })}
              style={{ minHeight: size.hit, alignItems: 'center', justifyContent: 'center' }}
            >
              <Text variant="control" color={colors.ink70}>
                No code, or stuck? Tell us
              </Text>
            </Press>
            <Press
              accessibilityRole="button"
              accessibilityLabel="Sign out"
              hitHeight={size.hit}
              onPress={async () => {
                clearBetaRequired();
                await logout().catch(() => undefined);
                router.replace('/');
              }}
              style={{ minHeight: size.hit, alignItems: 'center', justifyContent: 'center' }}
            >
              <Text variant="control" color={colors.ink45}>
                Sign out
              </Text>
            </Press>
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
