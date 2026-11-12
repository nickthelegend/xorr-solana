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
import {
  Button,
  InlineError,
  MiniBadge,
  NavRow,
  Press,
  Screen,
  SheetCard,
  Text,
  colors,
  radius,
  size,
  signIn,
  space,
} from '@/ui';

const GROUPS: { title: string; links: [string, string, IconName, string?][] }[] = [
  {
    title: 'Money',
    links: [
      ['Deposit', '/deposit', 'plus'],
      ['Withdraw', '/send', 'send'],
      ['Trade history', '/trades', 'activity', 'Every fill, with its receipt'],
      ['Portfolio', '/portfolio', 'assets', 'Value over time, allocation and P&L'],
      ['Watchlist', '/watchlist', 'star'],
      ['Agent activity', '/activity', 'bot'],
    ],
  },
  {
    title: 'App',
    links: [
      ['Invite friends', '/invite', 'send', 'Codes to share for the beta'],
      ['Notifications', '/notifications', 'bell'],
      ['Settings', '/settings', 'gear'],
      ['Device', '/pad', 'grid', 'xorrpad · desk mode'],
      ['All tools', '/tools', 'more'],
    ],
  },
  {
    title: 'Help',
    links: [
      ['Send feedback', '/feedback?from=%2Fyou', 'chat'],
      ['System status', '/service-status', 'activity'],
    ],
  },
  {
    title: 'Legal',
    links: [
      ['Terms', '/legal/terms', 'assets'],
      ['Privacy', '/legal/privacy', 'shield'],
      ['Risk disclosure', '/legal/risk', 'activity'],
    ],
  },
];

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
        contentContainerStyle={{ gap: space.s26, paddingBottom: space.s26 }}
      >
        <SheetCard padding={space.s18} style={{ gap: space.s14 }}>
          <Press
            accessibilityRole="button"
            accessibilityLabel="Open wallet"
            onPress={() => router.push('/profile')}
            style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12 }}
          >
            <View
              style={{
                width: 48,
                height: 48,
                borderRadius: radius.full,
                backgroundColor: colors.control,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Icon name="assets" size={22} color={colors.ink70} />
            </View>
            <View style={{ flex: 1, gap: space.s2 }}>
              <Text variant="cardTitleLg">Wallet</Text>
              <Text variant="secondary" color={colors.ink55} figure="market" numberOfLines={1}>
                {wallet.loading
                  ? 'Reading wallet…'
                  : signedOut
                    ? 'Not signed in'
                    : wallet.error
                      ? 'Wallet unavailable'
                      : address
                        ? `${address.slice(0, 6)}…${address.slice(-6)}`
                        : 'Not connected'}
              </Text>
            </View>
            <MiniBadge label="Solana" />
          </Press>
          {address ? (
            <Press
              accessibilityRole="button"
              accessibilityLabel="Copy wallet address"
              hitHeight={size.hit}
              onPress={async () => {
                await Clipboard.setStringAsync(address);
                toast.success('Address copied', `${address.slice(0, 6)}…${address.slice(-6)}`);
                setCopied(true);
                setTimeout(() => setCopied(false), 1600);
              }}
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
              <Icon name={copied ? 'check' : 'copy'} size={16} color={colors.ink} />
              <Text variant="control">{copied ? 'Copied' : 'Copy address'}</Text>
            </Press>
          ) : null}
          {signedOut ? (
            <Button label="Sign in" variant="accent" onPress={signIn} />
          ) : wallet.error ? (
            <InlineError error={wallet.error} onRetry={wallet.reload} />
          ) : null}
        </SheetCard>
        {GROUPS.map((group) => (
          <View key={group.title}>
            <Text variant="eyebrow" color={colors.ink45} style={{ marginBottom: space.s4 }}>
              {group.title}
            </Text>
            {group.links.map(([label, href, icon, detail]) => (
              <NavRow
                key={href}
                icon={icon}
                title={label}
                detail={detail}
                onPress={() => router.push(href as never)}
              />
            ))}
          </View>
        ))}
        <SheetCard
          padding={space.s16}
          style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12 }}
        >
          <Icon name="sparkle" size={20} color={colors.rankFirst} />
          <View style={{ flex: 1 }}>
            <Text variant="rowPrimary">XORR Pro</Text>
            <Text variant="secondarySm" color={colors.ink45}>
              Coming soon · no billing yet
            </Text>
          </View>
        </SheetCard>
      </ScrollView>
    </Screen>
  );
}

/** On a desktop window, this is a section of the Settings page (`src/web/settings`). */
export default function You() {
  const desktop = useDesktop();
  return desktop ? <WebSettings section={'account'} /> : <PhoneYou />;
}
