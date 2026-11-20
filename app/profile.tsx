/**
 * Profile — who you are, and where everything else lives (2026-09-13).
 *
 * Opened from the wallet header on Home, as a sheet. It used to be a dashboard — three counts, the full
 * address in a card, the last five audit events and two more buttons — and the product owner found it
 * too much. It is now the identity, the address one tap from the clipboard, and four rows to the
 * screens that carry the detail: Activity, Permissions, Approvals and Settings.
 *
 * The identity still comes from two places, each the authority on its half: Privy for the email the
 * account was made with, the executor for the wallet the app is using, with its Basename when it has
 * one. The address is shortened on screen and copied whole.
 */
import React, { useState } from 'react';
import { useDesktop } from '@/desktop/useDesktop';
import { WebSettings } from '@/web/settings/WebSettings';
import { isSolana } from '@/chain';
import { shownHere } from '@/nav/solanaRoutes';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import {
  BackButton,
  ErrorState,
  InfoButton,
  InfoSheet,
  Panel,
  PanelRow,
  Placeholder,
  Row,
  Screen,
  Text,
  colors,
  space,
} from '@/ui';
import { Icon } from '@/design/Icon';
import { ProfileView } from '@/profile/ProfileView';
import { GlassIcon, type GlassIconName } from '@/ui/GlassIcon';
import { usePrivyIdentity } from '@/auth/usePrivyIdentity';
import { useAsync } from '@/data/useAsync';
import { repos } from '@/data';
import { system } from '@/data/system';
import { errorText } from '@/data/apiError';
import { useStore } from '@/state/store';
import {
  SWITCH_CONSEQUENCE,
  kindLabel,
  shortAddress,
  switchedNote,
  walletSubtitle,
  worthSwitching,
} from '@/accounts/switcher';
import type { AccountWallet } from '@/data/repositories';

/** Where the detail went. Each row is a screen that already exists. */
/** Each row's glass icon (2026-11-20): one icon family on the sheet, as Settings has it. */
const ALL_LINKS: readonly { label: string; glass: GlassIconName; href: string; solanaOnly?: boolean }[] = [
  { label: 'Activity', glass: 'pulse', href: '/activity' },
  { label: 'Permissions', glass: 'shield', href: '/delegation' },
  { label: 'Approvals', glass: 'document', href: '/approvals' },
  { label: 'Settings', glass: 'gear', href: '/settings' },
  // Everything back to the wallet that funded this one (2026-09-26). Solana only: it reads Solana history.
  { label: 'Return funds', glass: 'wallet', href: '/return-funds', solanaOnly: true },
];
/** Approvals are ERC-20 allowances on Base; the Solana build does not list them. */
const LINKS = ALL_LINKS.filter((l) => shownHere(l.href) && (!l.solanaOnly || isSolana));

/** On a desktop window the account is a section of Settings (`src/web/settings`). */
export default function ProfileRoute() {
  return useDesktop() ? <WebSettings section="account" /> : <Profile />;
}

function Profile() {
  const goBack = useGoBack();
  const router = useRouter();
  const { email } = usePrivyIdentity();
  const wallet = useAsync(() => repos.wallet.current(), []);
  const address = wallet.data?.address;
  /*
   * Only once there is an address to resolve; most addresses have no Basename and answer null. Never on Solana
   * (2026-09-23): a Basename is an ENS name on Base, and asking the executor to reverse-resolve a base58 address was a
   * 400 in the network tab of every Profile visit.
   */
  const name = useAsync(
    async () => (address && !isSolana ? (await system.basenameOf(address)).name : null),
    [address],
  );

  /*
   * Every address on this account, not just the one in use.
   *
   * Web Privy lists any injected browser extension alongside the embedded wallet, so an account
   * that once connected through an extension has two rows — and everything here is scoped by
   * wallet, so the other one has its own permission, balance, strategies and trail that nothing in
   * the app could reach.
   */
  const accounts = useAsync(() => repos.wallet.all(), []);

  // Before you pick a name: your Basename or email, else the profile's own short wallet.
  const display = name.data ?? email ?? null;

  return (
    <Screen gutter="none" sheet>
      <View style={{ flexDirection: 'row', paddingHorizontal: space.gutter, paddingBottom: space.s8 }}>
        <BackButton onPress={goBack} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: space.s30 }}>
        {wallet.error ? (
          <View style={{ paddingHorizontal: space.gutter }}>
            <ErrorState error={wallet.error} onRetry={wallet.reload} />
          </View>
        ) : !address ? (
          <View style={{ alignItems: 'center', marginTop: space.s16, paddingHorizontal: space.gutter }}>
            {wallet.loading ? (
              <Placeholder width={180} height={26} />
            ) : (
              /*
                Nothing to call this account by: the executor has no wallet on file. This was a placeholder that never
                stopped pulsing, which reads as a name still on its way.
              */
              <Text variant="screenTitle" align="center" color={colors.ink55}>
                No wallet yet
              </Text>
            )}
          </View>
        ) : (
          /* One profile screen for you and everyone else (2026-11-19): `ProfileView`, with your account's extras under it. */
          // ProfileView arrives section by section itself, so the page is not wrapped in one rise.
          <View style={{ paddingHorizontal: space.gutter, marginTop: space.s6 }}>
            <ProfileView
              wallet={address}
              isMe
              fallbackName={display}
              footer={
                <View style={{ gap: space.s14 }}>
                  {worthSwitching(accounts.data ?? []) ? (
                    <AccountSwitcher
                      wallets={accounts.data!}
                      onSwitched={() => {
                        accounts.reload();
                        wallet.reload();
                      }}
                    />
                  ) : null}
                  {/*
                    Home's look (2026-11-20): icon rows on black with thin dividers. The kind of wallet is the last row's
                    value, in plain words: no vendor and no network on a main sheet (PLAN.md O3).
                  */}
                  <Panel plain>
                    {LINKS.map((link) => (
                      <PanelRow key={link.href} mark={<GlassIcon name={link.glass} />} label={link.label} onPress={() => router.push(link.href as never)} />
                    ))}
                    {wallet.data ? (
                      <PanelRow
                        mark={<GlassIcon name="key" />}
                        label="Wallet"
                        value={kindLabel(wallet.data.kind === 'connected' ? 'connected' : 'embedded')}
                        tone="muted"
                      />
                    ) : null}
                  </Panel>
                </View>
              }
            />
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}

/**
 * The addresses on this account, and which one everything resolves to.
 *
 * Switching is `POST /wallet/connect` — the call that already exists and already asks Privy whether
 * the address really belongs to the caller. A second endpoint that set the active flag directly
 * would be a second door into the same room, and the second door is the one nobody remembers to lock.
 *
 * The consequence is stated above the rows rather than under them: someone about to change which
 * permission and which history they are looking at should read that before the tap, not after.
 */
function AccountSwitcher({
  wallets,
  onSwitched,
}: {
  wallets: readonly AccountWallet[];
  onSwitched: () => void;
}) {
  const switchAccount = useStore((s) => s.switchAccount);
  const [busy, setBusy] = useState<string>();
  const [note, setNote] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [info, setInfo] = useState(false);

  async function switchTo(w: AccountWallet) {
    if (w.active || busy) return;
    setBusy(w.id);
    setNote(undefined);
    setFailed(false);
    try {
      const next = await repos.wallet.connect(w.address);
      /*
       * The store too, and everything account-scoped in it.
       *
       * `setWallet` alone left the previous account's permission, stop switch, caps and approvals
       * in place — so Safety would render account A's live grant while every executor call now
       * resolved to account B. `switchAccount` drops all of it and each is read again for the
       * account now in use; `accounts/delegationScope.ts` keeps "not read yet" distinct from "this
       * account granted nothing" so nothing renders a claim in the gap.
       */
      switchAccount(next);
      setNote(switchedNote(w));
      onSwitched();
    } catch (e) {
      // The executor refuses an address Privy does not list on this account, and says so. That
      // sentence is more useful than anything this screen could invent.
      setFailed(true);
      setNote(errorText(e));
    } finally {
      setBusy(undefined);
    }
  }

  return (
    <View>
      {/* What a switch changes is one tap away (2026-11-20), behind the (i), rather than a paragraph over the rows. */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8, paddingTop: space.s8 }}>
        <Text variant="section">Accounts</Text>
        <InfoButton accessibilityLabel="What switching changes" onPress={() => setInfo(true)} />
      </View>
      <Panel plain>
        {wallets.map((w) => (
          <Row
            key={w.id}
            onPress={w.active ? undefined : () => void switchTo(w)}
            // An address is not money and is not masked: hiding it would make the switcher unusable
            // in exactly the state — balances hidden — where someone most wants to check which one
            // they are on.
            title={shortAddress(w.address)}
            secondary={busy === w.id ? 'Switching…' : walletSubtitle(w)}
            right={
              w.active ? (
                <Icon name="check" size={16} color={colors.accent} />
              ) : (
                <Icon name="chevron" size={16} color={colors.ink28} />
              )
            }
          />
        ))}
      </Panel>
      <InfoSheet visible={info} title="Switching accounts" lines={[SWITCH_CONSEQUENCE]} onClose={() => setInfo(false)} />
      {note ? (
        <Text
          variant="footnote"
          color={failed ? colors.down : colors.ink55}
          style={{ marginTop: space.s10 }}
          accessibilityLiveRegion="polite"
        >
          {note}
        </Text>
      ) : null}
    </View>
  );
}
