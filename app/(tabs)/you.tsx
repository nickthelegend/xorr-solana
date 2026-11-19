import React from 'react';
import { useDesktop } from '@/desktop/useDesktop';
import { WebSettings } from '@/web/settings/WebSettings';
import { toast } from '@/ui/Toast';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { repos } from '@/data';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { Icon, type IconName } from '@/design/Icon';
import { NotSignedIn } from '@/data/apiError';
import { appCommit, shortCommit } from '@/version';
import { isSolana } from '@/chain';
import { GlassIcon, type GlassIconName } from '@/ui/GlassIcon';
import { PopIn } from '@/ui/PopIn';
import { Rise } from '@/ui/Rise';
import {
  Button,
  InlineError,
  MiniBadge,
  Panel,
  PanelRow,
  Press,
  Screen,
  QuickAction,
  Text,
  colors,
  radius,
  size,
  signIn,
  space,
  WalletMark,
} from '@/ui';

/** §17a block 3: sentence-case sections of 56pt rows. Every link the tab had stays; Safety gathers the safety screens. */
const GROUPS: { title: string; links: [string, string, IconName, string?][] }[] = [
  {
    title: 'Money',
    links: [
      ['Portfolio', '/portfolio', 'pie'],
      ['Watchlist', '/watchlist', 'star'],
      ['Agent activity', '/activity', 'history'],
    ],
  },
  {
    title: 'Safety',
    links: [
      ['Kill switch', '/safety', 'shield'],
      // ERC-20 approvals exist on the Base build only; on Solana the route says "Not on this network".
      ...(isSolana ? [] : ([['Token approvals', '/approvals', 'key']] as [string, string, IconName][])),
      ['Recovery', '/recovery', 'eye'],
      ['Return funds', '/return-funds', 'withdraw'],
    ],
  },
  {
    title: 'App',
    links: [
      ['How XORR works', '/help', 'document'],
      ['Take the tour', '/tour', 'compass'],
      ['Notifications', '/notifications', 'bell'],
      ['Settings', '/settings', 'gear'],
      ['xorrpad', '/pad', 'device'],
      ['All tools', '/tools', 'more'],
      ['Send feedback', '/feedback?from=%2Fyou', 'chat'],
      ['System status', '/service-status', 'pulse'],
    ],
  },
  {
    title: 'Legal',
    links: [
      ['Terms', '/legal/terms', 'document'],
      ['Privacy', '/legal/privacy', 'shield'],
      ['Risk disclosure', '/legal/risk', 'warning'],
    ],
  },
];

/** Each link's glass icon (2026-11-19, src/ui/GlassIcon.tsx), by where it goes. */
const GLASS: Record<string, GlassIconName> = {
  '/portfolio': 'pie',
  '/watchlist': 'star',
  '/activity': 'clock',
  '/safety': 'shield',
  '/approvals': 'key',
  '/recovery': 'lifebuoy',
  '/return-funds': 'wallet',
  '/help': 'book',
  '/tour': 'compass',
  '/notifications': 'bell',
  '/settings': 'gear',
  '/pad': 'device',
  '/tools': 'grid',
  '/feedback?from=%2Fyou': 'chat',
  '/service-status': 'pulse',
  '/legal/terms': 'document',
  '/legal/privacy': 'lock',
  '/legal/risk': 'warning',
};

function PhoneYou() {
  const router = useRouter();
  const wallet = useAsync(() => repos.wallet.current(), []);
  useFreshOnReturn(wallet);
  const [copied, setCopied] = React.useState(false);
  const address = wallet.data?.address;
  const signedOut = wallet.error instanceof NotSignedIn;
  return (
    <Screen tabBar testID="you-screen">
      <ScrollView
        style={{ flex: 1, minHeight: 0 }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ gap: space.s20, paddingBottom: 60 + space.s12 + space.s26 }}
      >
        {/* §17a block 1, Phantom's identity head: the wallet's mark, its address with a copy chip, and its chain. */}
        <Rise index={0} style={{ alignItems: 'center', gap: space.s8, paddingTop: space.s16 }}>
          <Press accessibilityRole="button" accessibilityLabel="Open wallet" onPress={() => router.push('/profile')}>
            {address ? (
              // The wallet's own mark settles in once, the first thing on the page.
              <PopIn key={address}>
                <WalletMark address={address} size={64} />
              </PopIn>
            ) : (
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
                <Icon name="assets" size={26} color={colors.ink55} />
              </View>
            )}
          </Press>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
            <Text variant="rowTitle" figure="market" numberOfLines={1}>
              {wallet.loading
                ? 'Reading wallet\u2026'
                : signedOut
                  ? 'Not signed in'
                  : wallet.error
                    ? 'Wallet unavailable'
                    : address
                      ? `${address.slice(0, 4)}\u2026${address.slice(-4)}`
                      : 'Not connected'}
            </Text>
            {address ? (
              <Press
                testID="you-copy"
                accessibilityRole="button"
                accessibilityLabel="Copy wallet address"
                hitHeight={size.hit}
                onPress={async () => {
                  await Clipboard.setStringAsync(address);
                  toast.success('Address copied', `${address.slice(0, 6)}\u2026${address.slice(-6)}`);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1600);
                }}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: space.s4,
                  height: 28,
                  paddingHorizontal: space.s10,
                  borderRadius: radius.full,
                  backgroundColor: colors.chip,
                }}
              >
                <Icon name={copied ? 'check' : 'copy'} size={13} color={colors.ink} />
                <Text variant="pill">{copied ? 'Copied' : 'Copy'}</Text>
              </Press>
            ) : null}
          </View>
          <MiniBadge label="Solana" />
          {signedOut ? (
            <Button label="Sign in" variant="accent" onPress={signIn} style={{ alignSelf: 'stretch' }} />
          ) : wallet.error ? (
            <InlineError error={wallet.error} onRetry={wallet.reload} />
          ) : null}
        </Rise>
        {/* §17a block 2: the four money actions as round buttons, one row. */}
        <Rise index={1} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: space.s8 }}>
          <QuickAction icon="deposit" label="Deposit" onPress={() => router.push('/deposit')} />
          <QuickAction icon="withdraw" label="Withdraw" onPress={() => router.push('/send')} />
          <QuickAction icon="receipt" label="History" onPress={() => router.push('/trades')} />
          <QuickAction icon="gift" label="Invite" onPress={() => router.push('/invite')} />
        </Rise>
        {/* Sanctum's settings groups (2026-11-19): a section title over one grey card of icon rows. */}
        {GROUPS.map((group, i) => (
          <Rise key={group.title} index={2 + i} style={{ gap: space.s8 }}>
            <Text variant="section">{group.title}</Text>
            <Panel padding={space.s12} style={{ paddingHorizontal: space.s16 }}>
              {group.links.map(([label, href, icon, detail]) => (
                <PanelRow
                  key={href}
                  icon={icon}
                  mark={GLASS[href] ? <GlassIcon name={GLASS[href]} /> : undefined}
                  label={label}
                  value={detail}
                  tone="muted"
                  onPress={() => router.push(href as never)}
                />
              ))}
            </Panel>
          </Rise>
        ))}
        {appCommit ? (
          <Text variant="label" align="center">
            {`Version ${shortCommit(appCommit)}`}
          </Text>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

/** On a desktop window, this is a section of the Settings page (`src/web/settings`). */
export default function You() {
  const desktop = useDesktop();
  return desktop ? <WebSettings section={'account'} /> : <PhoneYou />;
}
