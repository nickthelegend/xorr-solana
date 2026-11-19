/**
 * Settings — PLAN.md 10.3 [G14]. The Home gear had no destination.
 * Wallet, delegation status + revoke, security, notifications, the TONE DIAL, legal.
 *
 * Signed out, the rows that describe a wallet are left out rather than answered with "Unavailable" and
 * "Not granted", and the session row signs in.
 */
import React, { useState } from 'react';
import { useDesktop } from '@/desktop/useDesktop';
import { WebSettings, type SettingsSection } from '@/web/settings/WebSettings';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { useAuth } from '@/auth/useAuth';
import {
  CloseButton,
  Fill,
  Panel,
  PanelRow,
  Press,
  Price,
  Screen,
  Segmented,
  Text,
  colors,
  size,
  space,
  signIn,
  WalletMark,
} from '@/ui';
import { chainLabel } from '@/chain';
import { GlassIcon } from '@/ui/GlassIcon';
import { capLabel, delegateUnusable, delegationExpired, permissionUnreadable } from '@/state/derived';
import { useStore } from '@/state/store';
import { delegationOrUnknown, delegationScope } from '@/accounts/delegationScope';
import { useNow } from '@/state/useNow';
import { useAllowlist } from '@/wallet/allowlist';
import { repos } from '@/data';
import { useAsync } from '@/data/useAsync';
import { TONES, useTone } from '@/bot/tone';
import { useVoice } from '@/chat/voice';
import { NotSignedIn, errorText } from '@/data/apiError';
import { VersionRow } from '@/about/VersionRow';
import { VenueLogo } from '@/ui/VenueLogo';
import { Rise } from '@/ui/Rise';

const SETTING_ROW = 54;
const TONE_OPTIONS = TONES.map((t) => ({ value: t.id, label: t.label }));

function PhoneSettings() {
  const router = useRouter();
  const goBack = useGoBack();
  // The store's `wallet` is only ever set by the onboarding screen, so deep-linking here —
  // or opening Settings in a session that did not run onboarding — showed "Address: None"
  // and "Network: —" for a user who has a wallet. Read the source of truth, like every
  // other screen does, and fall back to the store only while that request is in flight.
  const stored = useStore((s) => s.wallet);
  const { data: fetched, error: walletError } = useAsync(() => repos.wallet.current(), []);
  const wallet = fetched ?? stored;
  // "None" and "—" are claims about the wallet. If we could not reach the executor we have
  // no claim to make, so say that instead.
  const unreachable = walletError !== undefined && !wallet;
  const recoveryBackedUp = useStore((s) => s.recoveryBackedUp);
  const { addresses, loading: allowlistLoading, error: allowlistError } = useAllowlist();
  const { tone, setTone } = useTone();
  // Whether anything in this build can speak in that tone (`src/chat/voice.ts`, read as the tab shell mounts).
  const voiceConfigured = useVoice((s) => s.configured);

  /*
   * The permission, read from the chain when the screen opens — and judged the way Safety judges it.
   *
   * Status was `killed || delegation?.revoked` over whatever the store happened to hold: no expiry
   * check, no delegate-key check, and the `killed` flag that drifts from the chain. So a grant that
   * had run out, or that named a key the executor no longer signs with, read "Live" here while
   * Safety, one tap away, said Expired or Disconnected. The same helpers now decide both rows, in the
   * same order, and the stored delegation is only the answer until the read lands.
   */
  /*
   * The cached permission ONLY when it belongs to the address in use.
   *
   * A switch re-points every executor call at another account; carrying the old grant across would
   * show one account's cap while the executor acts on another. `undefined` is "not read yet",
   * which is what every reader here already treats as still-loading — `null` is a claim that this
   * address has granted nothing, and must never stand in for not having looked.
   */
  const storedDelegation = delegationOrUnknown(
    delegationScope({
      cached: useStore((s) => s.delegation),
      cachedFor: useStore((s) => s.delegationAddress),
      active: useStore((s) => s.wallet?.address),
    }),
  );
  const storedKilled = useStore((s) => s.killed);
  const permission = useAsync(() => repos.wallet.delegation(), []);
  const delegation = permission.data !== undefined ? permission.data : storedDelegation;
  const now = useNow();
  const killed = delegation ? delegation.revoked : storedKilled;
  const unusable = delegateUnusable(delegation, killed);
  const expired = delegationExpired(delegation, killed, now);
  // Signed out is not a failed read: the whole section is left out then, below.
  const readError = permission.error instanceof NotSignedIn ? undefined : permission.error;
  const unreadable = permissionUnreadable(readError, delegation);
  const reading = permission.loading && permission.data === undefined && !storedDelegation;

  const status = reading
    ? { label: '· · ·', color: colors.ink55 }
    : unreadable
      ? { label: '—', color: colors.ink55 }
      : unusable
        ? { label: 'Disconnected', color: colors.down }
        : !delegation
          ? { label: 'Not granted', color: colors.ink55 }
          : expired
            ? { label: 'Expired', color: colors.down }
            : killed
              ? { label: 'Stopped', color: colors.ink55 }
              : { label: 'Live', color: colors.accent };

  /*
   * Sign out. There was no way to.
   *
   * `useAuth` has exposed `logout` since it was written and not one screen called it, so a
   * signed-in session could only be ended by deleting the app — which does not even work, because
   * Privy keeps the session in the iOS keychain and it survives a reinstall. On a shared or lost
   * phone that is the whole account, and for anyone testing it means one account, forever.
   *
   * Two taps rather than a dialog: the app has no modal confirm of its own, and the row saying
   * what the second tap does is clearer than inventing one. Biometrics gate what the BOT may do —
   * signing out changes none of that, and the on-chain permission is untouched by it, which the
   * row says out loud so nobody reads this as a kill switch.
   */
  const { logout, ready, authenticated } = useAuth();
  const signedOut = ready && !authenticated;
  const forgetAccount = useStore((s) => s.forgetAccount);
  const [confirmingSignOut, setConfirmingSignOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string>();

  async function signOut() {
    if (!confirmingSignOut) {
      setConfirmingSignOut(true);
      return;
    }
    setSignOutError(undefined);
    try {
      await logout();
      // The persisted store outlives the session, and the entry gate reads `wallet` to choose
      // between onboarding and the tab shell. Leaving it set signs you out into a signed-in shell,
      // and the rest of what it keeps about the person went to whoever signed in next.
      forgetAccount();
      router.replace('/welcome');
    } catch (e) {
      setConfirmingSignOut(false);
      setSignOutError(errorText(e));
    }
  }

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="screenTitle">Settings</Text>
        <CloseButton onPress={() => goBack()} />
      </View>

      <Fill style={{ marginTop: space.s12 }}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: space.s20, paddingBottom: space.s30 }}>
          {signedOut ? null : (
            <Group title="Wallet" index={0}>
              <PanelRow
                icon={wallet ? undefined : 'assets'}
                mark={wallet ? <WalletMark address={wallet.address} size={22} /> : undefined}
                label="Address"
                value={
                  <Price variant="rowValue" color={colors.ink55}>
                    {wallet
                      ? `${wallet.address.slice(0, 4)}…${wallet.address.slice(-4)}`
                      : unreachable
                        ? 'Unavailable'
                        : 'None'}
                  </Price>
                }
              />
              {/* The network this wallet is on, under Solana's own mark (the token logo every market row uses). */}
              <PanelRow
                mark={<VenueLogo venue="solana" size={24} round />}
                label="Network"
                value={chainLabel}
                tone="muted"
              />
              <PanelRow
                mark={<GlassIcon name="lifebuoy" />}
                label="Recovery"
                value={
                  <Text variant="rowValue" color={recoveryBackedUp ? colors.ink55 : colors.warn}>
                    {recoveryBackedUp ? 'Done' : 'Review'}
                  </Text>
                }
                onPress={() => router.push('/recovery')}
              />
              {/*
                One door to everything the app can show about itself (the verification report, the approvals, the runs):
                thirty-odd surfaces cannot each earn a row here, and a screen nobody can reach is worse than none.
              */}
              <PanelRow mark={<GlassIcon name="compass" />} label="Explore" value="Everything else" tone="muted" onPress={() => router.push('/explore')} />
            </Group>
          )}
          {signedOut ? (
            <Group title="Explore" index={0}>
              <PanelRow mark={<GlassIcon name="compass" />} label="Explore" value="Everything else" tone="muted" onPress={() => router.push('/explore')} />
            </Group>
          ) : null}

          {signedOut ? null : (
            <>
              {/*
                The permission as the chain has it: "Not granted" before any grant, never the slider's unsigned cap, and
                the cap that was signed (`dailyCapUsd` off the delegation itself).
              */}
              <Group title="Permission" index={1}>
                <PanelRow
                  mark={<GlassIcon name="shield" />}
                  label="Status"
                  value={
                    <Text variant="rowValue" color={status.color}>
                      {status.label}
                    </Text>
                  }
                  onPress={() => router.push('/safety')}
                />
                <PanelRow
                  mark={<GlassIcon name="gauge" />}
                  label="Daily cap"
                  value={
                    delegation ? (
                      <Price variant="rowValue" color={colors.ink55}>
                        {capLabel(delegation.dailyCapUsd)}
                      </Price>
                    ) : (
                      '—'
                    )
                  }
                  tone="muted"
                />
                <PanelRow
                  mark={<GlassIcon name="key" />}
                  label="Allowlist"
                  // The executor holds the list: a count it has not given is not zero addresses.
                  value={
                    allowlistError
                      ? '—'
                      : allowlistLoading
                        ? '· · ·'
                        : addresses.length === 1
                          ? '1 address'
                          : `${addresses.length} addresses`
                  }
                  tone="muted"
                  onPress={() => router.push('/allowlist')}
                />
              </Group>

              <Group title="Voice" index={2}>
                <Segmented options={TONE_OPTIONS} value={tone} onChange={setTone} height={size.segThumbSm} />
                <Text variant="meta" style={{ marginTop: space.s12 }}>
                  {/* With no language model nothing speaks in any tone: the choice is kept for when one exists, and says so. */}
                  {voiceConfigured === false
                    ? 'Used once this build has a language model.'
                    : TONES.find((t) => t.id === tone)?.description}
                </Text>
              </Group>
            </>
          )}

          <Group title="Notifications" index={3}>
            {/* Named for where it goes. It read "Notifications" and opened Alerts. */}
            <PanelRow mark={<GlassIcon name="bell" />} label="Alerts" value="Manage" tone="muted" onPress={() => router.push('/alerts')} />
            <PanelRow mark={<GlassIcon name="gem" />} label="XORR Pro" value="Coming soon · no billing yet" tone="muted" />
          </Group>

          <Group title="Help" index={4}>
            <PanelRow mark={<GlassIcon name="book" />} label="How XORR works" onPress={() => router.push('/help' as never)} />
            <PanelRow mark={<GlassIcon name="chat" />} label="Send feedback" onPress={() => router.push('/feedback?from=%2Fsettings' as never)} />
          </Group>

          <Group title="Legal" index={5}>
            <PanelRow mark={<GlassIcon name="document" />} label="Terms" onPress={() => router.push('/legal/terms')} />
            <PanelRow mark={<GlassIcon name="lock" />} label="Privacy policy" onPress={() => router.push('/legal/privacy')} />
            <PanelRow mark={<GlassIcon name="warning" />} label="Risk disclosure" onPress={() => router.push('/legal/risk')} />
          </Group>

          <Group title="Session" index={6}>
            {signedOut ? (
              <PanelRow mark={<GlassIcon name="key" />} label="Sign in" onPress={signIn} />
            ) : (
              <Press
                accessibilityRole="button"
                accessibilityLabel={confirmingSignOut ? 'Tap again to sign out' : 'Sign out'}
                onPress={() => void signOut()}
                style={{ minHeight: 52, justifyContent: 'center', gap: space.s2 }}
              >
                <Text variant="rowTitle" color={confirmingSignOut ? colors.down : colors.ink}>
                  {confirmingSignOut ? 'Tap again to sign out' : 'Sign out'}
                </Text>
                <Text variant="meta">
                  {confirmingSignOut ? 'You’ll need an email code to sign back in.' : 'Your permission stays on. Stop it in Safety.'}
                </Text>
              </Press>
            )}
            {signOutError ? (
              <Text variant="meta" color={colors.down} style={{ marginTop: space.s8 }}>
                {signOutError}
              </Text>
            ) : null}
          </Group>

          {/* Which code this is, and whether the server runs the same (FEATURES.md #53, `src/about/VersionRow.tsx`). */}
          <Group title="About" index={7}>
            <VersionRow height={SETTING_ROW} />
          </Group>
        </ScrollView>
      </Fill>
    </Screen>
  );
}

/** Sanctum's settings group (2026-11-19): a section title over one grey card, rising in on its beat. */
function Group({ title, index = 0, children }: { title: string; index?: number; children: React.ReactNode }) {
  return (
    <Rise index={index} style={{ gap: space.s8 }}>
      <Text variant="section">{title}</Text>
      <Panel padding={space.s12} style={{ paddingHorizontal: space.s16 }}>
        {children}
      </Panel>
    </Rise>
  );
}

/** On a desktop window, the Settings page with its sections (`src/web/settings`); `?section=` picks one. */
export default function Settings() {
  const desktop = useDesktop();
  const { section } = useLocalSearchParams<{ section?: string }>();
  return desktop ? (
    <WebSettings section={(section as SettingsSection | undefined) ?? 'account'} />
  ) : (
    <PhoneSettings />
  );
}
