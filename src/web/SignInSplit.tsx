/**
 * The way in, on a desktop window: what xorr is on the left, the phone's own sign-in steps in a column on the right.
 * Every line on the left is something the app does today; nothing here is a figure.
 */
import React from 'react';
import { View } from 'react-native';
import { Icon, type IconName } from '@/design/Icon';
import { PanelScope } from '@/desktop/useDesktop';
import { chainLabel } from '@/chain';
import { alpha, colors } from '@/ui';
import { WText } from './kit';
import { WebMark } from './Mark';
import { wcolor, wspace } from './theme';

const POINTS: { icon: IconName; title: string; body: string }[] = [
  {
    icon: 'candles',
    title: 'One terminal for every market',
    body: 'Tokenized US stocks through Jupiter, perps on SOL, BTC, ETH and HYPE across venues, memecoins and prediction markets.',
  },
  {
    icon: 'users',
    title: 'Crews that trade together',
    body: 'Callers post a trade; members copy it from their own wallets, and every copy is recorded with its signature.',
  },
  {
    icon: 'sparkle',
    title: 'An agent that reads, not guesses',
    body: 'Ask about anything you hold or watch. Live quote cards appear under the names it mentions; it never writes a number itself.',
  },
  {
    icon: 'shield',
    title: 'Your keys sign every order',
    body: 'Each trade is prepared, reviewed and signed in your own wallet. Nothing moves without you.',
  },
];

export function SignInSplit({ children }: { children: React.ReactNode }) {
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: wcolor.page }}>
      <View
        pointerEvents="none"
        style={{ position: 'absolute', inset: 0, overflow: 'hidden' } as never}
      >
        <View
          style={
            {
              position: 'absolute',
              left: '18%',
              top: '-20%',
              width: 820,
              height: 820,
              borderRadius: 410,
              backgroundColor: alpha(colors.brandLavender, 0.07),
              filter: 'blur(120px)',
            } as never
          }
        />
      </View>
      <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 72, gap: wspace.x8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x3 }}>
          <WebMark size={36} />
          <WText role="title" style={{ fontSize: 24 }}>
            XORR
          </WText>
        </View>
        <View style={{ gap: wspace.x4, maxWidth: 600 }}>
          <WText
            role="display"
            style={{ fontSize: 46, lineHeight: 52, letterSpacing: -1.4 }}
            accessibilityRole="header"
          >
            Stocks, perps, memes and predictions. One wallet, one screen.
          </WText>
          <WText
            role="body"
            color={colors.ink55}
            style={{ fontSize: 15, lineHeight: 22, maxWidth: 520 }}
          >
            XORR is a Solana trading app. Trade from the terminal, follow your crew&apos;s calls,
            and ask the agent what is moving.
          </WText>
        </View>
        <View style={{ gap: wspace.x4, maxWidth: 560 }}>
          {POINTS.map((p) => (
            <View key={p.title} style={{ flexDirection: 'row', gap: wspace.x3 }}>
              <View
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: wcolor.borderStrong,
                  backgroundColor: colors.surfaceAlt,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name={p.icon} size={15} color={colors.brandLavender} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <WText role="bodyStrong">{p.title}</WText>
                <WText role="small" color={colors.ink50}>
                  {p.body}
                </WText>
              </View>
            </View>
          ))}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2 }}>
          <View
            style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors.brandMint }}
          />
          <WText role="small" color={colors.ink45}>
            {chainLabel}
          </WText>
        </View>
      </View>
      <View style={{ width: 560, paddingHorizontal: wspace.x8, paddingVertical: wspace.x6 }}>
        <View
          style={{
            flex: 1,
            borderRadius: 24,
            overflow: 'hidden',
            backgroundColor: colors.bg,
            borderWidth: 1,
            borderColor: wcolor.border,
          }}
        >
          <PanelScope value>{children}</PanelScope>
        </View>
      </View>
    </View>
  );
}
