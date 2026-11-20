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
import { Image, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { useAuth } from '@/auth/useAuth';
import * as Clipboard from 'expo-clipboard';
import { LinearGradient } from 'expo-linear-gradient';
import {
  CloseButton,
  Fill,
  Placeholder,
  Press,
  Price,
  Screen,
  Segmented,
  Text,
  alpha,
  colors,
  radius,
  size,
  space,
  signIn,
  WalletMark,
} from '@/ui';
import { toast } from '@/ui/Toast';
import { Icon } from '@/design/Icon';
import { profileApi } from '@/profile/api';
import { avatarFor } from '@/profile/avatars';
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

  const short = wallet ? `${wallet.address.slice(0, 4)}…${wallet.address.slice(-4)}` : null;
  async function copyAddress() {
    if (!wallet) return;
    await Clipboard.setStringAsync(wallet.address);
    toast.success('Address copied', short ?? undefined);
  }

  /*
   * Clashy's settings arrangement (2026-11-20, Nick: "the settings page is not good … use Clashy stuff"): who you are on
   * one lavender card with Edit profile, then each group as one rounded card of rows under a small caps label, every row
   * a glass icon, a name and its value. No explanations; Sign out in red at the foot, the version under it.
   */
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="screenTitle">Settings</Text>
        <CloseButton onPress={() => goBack()} />
      </View>

      <Fill style={{ marginTop: space.s12 }}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: space.s22, paddingBottom: space.s30 }}>
          <Rise index={0}>{signedOut ? <SignInCard /> : <ProfileCard wallet={wallet?.address ?? null} />}</Rise>

          {signedOut ? null : (
            <Group title="Account" index={1}>
              <SettingRow
                first
                mark={wallet ? <WalletMark address={wallet.address} size={26} /> : <GlassIcon name="wallet" />}
                label="Wallet"
                value={short ?? (unreachable ? 'Unavailable' : 'None')}
                trailing={wallet ? <Icon name="copy" size={15} color={colors.ink45} /> : undefined}
                onPress={wallet ? () => void copyAddress() : undefined}
              />
              <SettingRow mark={<VenueLogo venue="solana" size={26} round />} label="Network" value={chainLabel} />
              <SettingRow
                mark={<GlassIcon name="lifebuoy" />}
                label="Recovery"
                value={recoveryBackedUp ? 'Done' : 'Review'}
                valueColor={recoveryBackedUp ? undefined : colors.warn}
                onPress={() => router.push('/recovery')}
              />
            </Group>
          )}

          {signedOut ? null : (
            <Group title="Agent & safety" index={2}>
              <SettingRow
                first
                mark={<GlassIcon name="shield" />}
                label="Agent permission"
                value={status.label}
                valueColor={status.color}
                onPress={() => router.push('/safety')}
              />
              <SettingRow
                mark={<GlassIcon name="gauge" />}
                label="Daily cap"
                value={delegation ? capLabel(delegation.dailyCapUsd) : '—'}
                figure
              />
              <SettingRow
                mark={<GlassIcon name="key" />}
                label="Allowlist"
                // The executor holds the list: a count it has not given is not zero addresses.
                value={
                  allowlistError ? '—' : allowlistLoading ? '· · ·' : addresses.length === 1 ? '1 address' : `${addresses.length} addresses`
                }
                onPress={() => router.push('/allowlist')}
              />
              <SettingRow mark={<GlassIcon name="pulse" />} label="Agent activity" onPress={() => router.push('/activity')} />
              {/* The agent's voice: picked in place. With no language model nothing speaks, and the row says so. */}
              <View style={{ paddingHorizontal: space.s14, paddingTop: space.s12, paddingBottom: space.s14, gap: space.s10 }}>
                <View style={{ position: 'absolute', top: 0, right: 0, left: DIVIDER_INSET, height: 1, backgroundColor: colors.hairline }} />
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Text variant="rowTitle">Agent voice</Text>
                  {voiceConfigured === false ? <Text variant="meta">Needs a language model</Text> : null}
                </View>
                <Segmented options={TONE_OPTIONS} value={tone} onChange={setTone} height={size.segThumbSm} />
              </View>
            </Group>
          )}

          <Group title="Notifications" index={3}>
            <SettingRow first mark={<GlassIcon name="bell" />} label="Push notifications" onPress={() => router.push('/notifications')} />
            <SettingRow mark={<GlassIcon name="star" />} label="Price alerts" onPress={() => router.push('/alerts')} />
          </Group>

          <Group title="Help" index={4}>
            <SettingRow first mark={<GlassIcon name="compass" />} label="Take the tour" onPress={() => router.push('/tour')} />
            <SettingRow mark={<GlassIcon name="book" />} label="How XORR works" onPress={() => router.push('/help' as never)} />
            <SettingRow mark={<GlassIcon name="chat" />} label="Send feedback" onPress={() => router.push('/feedback?from=%2Fsettings' as never)} />
            <SettingRow mark={<GlassIcon name="device" />} label="System status" onPress={() => router.push('/service-status')} />
            {/*
              One door to everything the app can show about itself (the verification report, the approvals, the runs):
              thirty-odd surfaces cannot each earn a row here, and a screen nobody can reach is worse than none.
            */}
            <SettingRow mark={<GlassIcon name="grid" />} label="Explore" value="Everything else" onPress={() => router.push('/explore')} />
          </Group>

          <Group title="Legal" index={5}>
            <SettingRow first mark={<GlassIcon name="document" />} label="Terms" onPress={() => router.push('/legal/terms')} />
            <SettingRow mark={<GlassIcon name="lock" />} label="Privacy policy" onPress={() => router.push('/legal/privacy')} />
            <SettingRow mark={<GlassIcon name="warning" />} label="Risk disclosure" onPress={() => router.push('/legal/risk')} />
          </Group>

          <Rise index={6} style={{ gap: space.s8 }}>
            <View style={{ borderRadius: radius.panelLg, backgroundColor: colors.surfaceAlt, overflow: 'hidden' }}>
              {signedOut ? (
                <SettingRow first mark={<GlassIcon name="key" />} label="Sign in" onPress={signIn} />
              ) : (
                <Press
                  accessibilityRole="button"
                  accessibilityLabel={confirmingSignOut ? 'Tap again to sign out' : 'Sign out'}
                  onPress={() => void signOut()}
                  style={{ minHeight: ROW_H, justifyContent: 'center', alignItems: 'center' }}
                >
                  <Text variant="rowTitle" color={colors.down}>
                    {confirmingSignOut ? 'Tap again to sign out' : 'Sign out'}
                  </Text>
                </Press>
              )}
            </View>
            {signOutError ? (
              <Text variant="meta" color={colors.down} align="center">
                {signOutError}
              </Text>
            ) : null}
            {/* Which code this is, and whether the server runs the same (FEATURES.md #53, `src/about/VersionRow.tsx`). */}
            <VersionRow height={SETTING_ROW} />
          </Rise>
        </ScrollView>
      </Fill>
    </Screen>
  );
}

const ROW_H = 60;
/** Where a row's divider starts: past the icon tile, as Clashy's rows have it. */
const DIVIDER_INSET = space.s14 + 40 + space.s12;

/** A settings group: a small caps label over one rounded card of rows (Clashy's settings). */
function Group({ title, index = 0, children }: { title: string; index?: number; children: React.ReactNode }) {
  return (
    <Rise index={index} style={{ gap: space.s8 }}>
      <Text variant="label" style={{ marginLeft: space.s8, textTransform: 'uppercase', letterSpacing: 1.1 }}>
        {title}
      </Text>
      <View style={{ borderRadius: radius.panelLg, backgroundColor: colors.surfaceAlt, overflow: 'hidden' }}>{children}</View>
    </Rise>
  );
}

/** One row: a glass icon in a soft lavender tile, the name, its value, and a chevron when it opens something. */
function SettingRow({
  mark,
  label,
  value,
  valueColor,
  figure,
  trailing,
  first,
  onPress,
}: {
  mark: React.ReactNode;
  label: string;
  value?: string;
  valueColor?: string;
  /** The value is a figure (tabular digits). */
  figure?: boolean;
  trailing?: React.ReactNode;
  first?: boolean;
  onPress?: () => void;
}) {
  const body = (
    <>
      {first ? null : (
        <View style={{ position: 'absolute', top: 0, right: 0, left: DIVIDER_INSET, height: 1, backgroundColor: colors.hairline }} />
      )}
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: 13,
          backgroundColor: colors.accentBg,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {mark}
      </View>
      <Text variant="rowTitle" numberOfLines={1} style={{ flex: 1 }}>
        {label}
      </Text>
      {value ? (
        figure ? (
          <Price variant="rowValue" color={valueColor ?? colors.ink55}>
            {value}
          </Price>
        ) : (
          <Text variant="rowValue" color={valueColor ?? colors.ink55} numberOfLines={1} style={{ maxWidth: 170 }}>
            {value}
          </Text>
        )
      ) : null}
      {trailing ?? (onPress ? <Icon name="chevron" size={14} color={colors.ink38} /> : null)}
    </>
  );
  const style = {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: space.s12,
    minHeight: ROW_H,
    paddingHorizontal: space.s14,
    paddingVertical: space.s10,
  };
  return onPress ? (
    <Press accessibilityRole="button" accessibilityLabel={value ? `${label}, ${value}` : label} onPress={onPress} style={style}>
      {body}
    </Press>
  ) : (
    <View accessible accessibilityLabel={value ? `${label}, ${value}` : label} style={style}>
      {body}
    </View>
  );
}

/** Who you are, on the one lavender card: your avatar, your name and wallet, and Edit profile (Clashy's header card). */
function ProfileCard({ wallet }: { wallet: string | null }) {
  const router = useRouter();
  const me = useAsync(() => profileApi.me(), []);
  const p = me.data ?? null;
  const short = wallet ? `${wallet.slice(0, 4)}…${wallet.slice(-4)}` : null;
  const name = p?.displayName ?? (p?.handle ? `@${p.handle}` : null) ?? short ?? 'Your account';
  const avatar = avatarFor(p?.avatar);
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={`${name}. Open your profile`}
      onPress={() => router.push('/profile')}
      style={{ borderRadius: radius.panelLg, overflow: 'hidden' }}
    >
      <LinearGradient
        colors={[alpha(colors.accent, 0.3), colors.surfaceAlt]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.s14, padding: space.s16 }}
      >
        <View style={{ borderRadius: 34, borderWidth: 2, borderColor: colors.accent, padding: 2 }}>
          {avatar ? (
            <Image source={avatar} style={{ width: 56, height: 56, borderRadius: 28 }} accessibilityIgnoresInvertColors />
          ) : wallet ? (
            <WalletMark address={wallet} size={56} />
          ) : (
            <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: colors.control }} />
          )}
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
          {me.loading && !p ? (
            <Placeholder width={140} height={20} />
          ) : (
            <Text variant="section" numberOfLines={1}>
              {name}
            </Text>
          )}
          <Text variant="meta" numberOfLines={1}>
            {(p?.handle && name !== `@${p.handle}` ? `@${p.handle}` : short) ?? 'Signed in'}
          </Text>
        </View>
        <Press
          accessibilityRole="button"
          accessibilityLabel="Edit profile"
          onPress={() => router.push('/edit-profile')}
          hitHeight={size.hit}
          style={{ height: 36, paddingHorizontal: space.s14, borderRadius: radius.full, backgroundColor: colors.accent, justifyContent: 'center' }}
        >
          <Text variant="pill" color={colors.accentInk}>
            Edit profile
          </Text>
        </Press>
      </LinearGradient>
    </Press>
  );
}

/** Signed out: one card that signs you in. */
function SignInCard() {
  return (
    <View style={{ borderRadius: radius.panelLg, backgroundColor: colors.surfaceAlt, padding: space.s16, gap: space.s12 }}>
      <Text variant="section">Sign in to XORR</Text>
      <Press
        accessibilityRole="button"
        accessibilityLabel="Sign in"
        onPress={signIn}
        style={{ height: 48, borderRadius: radius.full, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}
      >
        <Text variant="button" color={colors.accentInk}>
          Sign in
        </Text>
      </Press>
    </View>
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
