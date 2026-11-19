/**
 * How XORR works (2026-11-19, after Clashy v2's Help screen, in XORR's look): one hero, a row of section chips, one card
 * per part of the product, and the questions people ask before they let an agent trade.
 *
 * Every sentence is what the app does today: the permission's promises are the ones the Permission screen makes
 * (app/(onboarding)/delegate.tsx), the fee line is docs/v2/FEES.md, the luck verdicts are the Strategy Market's.
 *
 * 2026-11-20 (Home's look): the screen is a list. Each part of the product is one row whose explanation, venues and
 * link open in a sheet; the questions are collapsed rows on black.
 */
import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { Icon, type IconName } from '@/design/Icon';
import { ArtHero, Button, HeaderBar, InfoSheet, Panel, PanelIcon, PanelRow, Press, Screen, Text, colors, divider, radius, size, space } from '@/ui';
import { VenueLogo } from '@/ui/VenueLogo';
import { ListRise } from '@/ui/ListRise';
import { Rise } from '@/ui/Rise';

const ART = require('../assets/art/scenes/help.png');

type Section = { key: string; icon: IconName; title: string; body: string; tags: string[]; link?: { label: string; href: string } };

const SECTIONS: readonly Section[] = [
  {
    key: 'agents',
    icon: 'sparkle',
    title: 'Agents',
    body: 'Your agent trades inside limits you sign. You set its daily cap, run time and USDC. Stop it from Safety in one tap.',
    tags: ['You set the cap', 'One-tap stop', 'You sign the limits'],
    link: { label: 'Open your agent', href: '/agent-home' },
  },
  {
    key: 'strategies',
    icon: 'candles',
    title: 'Strategies',
    body: 'Each strategy shows its live record since listing. A luck check says whether that record is skill. Every signal is sealed on Solana. Copy one with a budget.',
    tags: ['Proven live', 'Luck verdict', 'Copy with a budget'],
    link: { label: 'Browse strategies', href: '/market' },
  },
  {
    key: 'crews',
    icon: 'users',
    title: 'Crews',
    body: 'Groups that chat and post trade calls. Copy any call at your own size, or start a crew.',
    tags: ['Calls', 'Copy at your size', 'Public or invite only'],
    link: { label: 'Find a crew', href: '/crew' },
  },
  {
    key: 'markets',
    icon: 'markets',
    title: 'Markets',
    body: 'Stocks are xStocks through Jupiter. Perps are quoted across Phoenix, Jupiter Perps and the other Solana venues. Predictions come from Triad and other venues. Memes swap through Jupiter, with safety reads on every token.',
    tags: ['Stocks', 'Perps', 'Predict', 'Memes'],
    link: { label: 'Open Markets', href: '/trade' },
  },
  {
    key: 'safety',
    icon: 'shield',
    title: 'Safety',
    body: 'Your money stays in your own Solana wallet. Withdrawals go only to addresses you allow. A new address unlocks after a waiting period. xStocks are not offered to US persons.',
    tags: ['Your own wallet', 'Allowlist', 'Kill switch'],
    link: { label: 'Open Safety', href: '/safety' },
  },
  {
    key: 'fees',
    icon: 'receipt',
    title: 'Fees',
    body: 'Every order and receipt shows its fee line. Where XORR takes no fee, the order says 0% XORR fee. Venue, pool and network costs are shown on their own lines.',
    tags: ['Shown before you sign', 'Network costs apart'],
  },
];

const FAQ: readonly [string, string][] = [
  ['Who holds my money?', 'You do. It sits in your own Solana wallet and XORR never holds your key. The agent can spend only the USDC you approve.'],
  [
    'What can the agent do with my permission?',
    'Place trades up to your daily cap. It can also sell your stock tokens when a stop-loss or take-profit fires. That sale only ever pays you USDC. Nothing else in your wallet is reachable.',
  ],
  ['How do I stop it?', 'Safety → Kill switch takes the permission back. XORR also stops using it on its own after the run time you chose.'],
  [
    'What is the luck verdict?',
    'A check on whether a strategy’s record could be luck. Its skill score discounts the record for how many versions were tried. Each one is labelled Likely luck, Fragile or Robust.',
  ],
  ['Can I withdraw any time?', 'Yes, to an address on your allowlist. A new address unlocks after a cooling-off period.'],
  ['Is this real money?', 'Not on the test network: test USDC is free there and the network starts over. On mainnet, yes.'],
];

export default function Help() {
  const router = useRouter();
  const goBack = useGoBack();
  const [open, setOpen] = useState<number | null>(null);
  /** The part of the product whose explanation is open in a sheet. */
  const [part, setPart] = useState<Section | null>(null);

  return (
    <Screen>
      <HeaderBar onBack={goBack} title={<Text variant="screenTitle">Help</Text>} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: space.s30, gap: space.s8 }}>
        <Rise index={0}>
          <ArtHero art={ART} title="How XORR works" line="Your agent trades inside your limits" />
        </Rise>

        {/* One row per part of the product (2026-11-20, Home's look); its explanation opens in a sheet. */}
        <Rise index={1}>
          <Panel plain>
            {SECTIONS.map((s, i) => (
              <ListRise key={s.key} index={i} from={1}>
                <PanelRow mark={<PanelIcon name={s.icon} tone="accent" />} label={s.title} onPress={() => setPart(s)} />
              </ListRise>
            ))}
          </Panel>
        </Rise>

        <Rise index={2}>
          <Panel plain title="Questions">
            {FAQ.map(([q, a], i) => {
              const on = open === i;
              return (
                <View key={q} style={divider}>
                  <Press
                    accessibilityRole="button"
                    accessibilityState={{ expanded: on }}
                    accessibilityLabel={q}
                    onPress={() => setOpen(on ? null : i)}
                    style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: space.s10 }}
                  >
                    <Text variant="body" style={{ flex: 1 }}>
                      {q}
                    </Text>
                    <Icon name={on ? 'chevronUp' : 'chevronDown'} size={16} color={colors.ink55} />
                  </Press>
                  {on ? (
                    <Text variant="body" color={colors.ink70} style={{ paddingBottom: space.s14 }}>
                      {a}
                    </Text>
                  ) : null}
                </View>
              );
            })}
          </Panel>
        </Rise>

        <Press
          accessibilityRole="button"
          accessibilityLabel="Send feedback"
          hitHeight={size.hit}
          onPress={() => router.push('/feedback?from=%2Fhelp' as never)}
          style={{ alignSelf: 'center', marginTop: space.s12 }}
        >
          <Text variant="control" color={colors.accent}>
            Send feedback
          </Text>
        </Press>
      </ScrollView>

      <InfoSheet visible={!!part} title={part?.title ?? ''} lines={part ? [part.body] : []} onClose={() => setPart(null)}>
        {part?.key === 'markets' ? (
          // The venues it names, by their own logos.
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s8 }}>
            {['xstocks', 'jupiter', 'phoenix', 'jupperps', 'pacifica', 'adrena', 'triad', 'pumpfun', 'geckoterminal', 'solana'].map((v) => (
              <VenueLogo key={v} venue={v} size={28} />
            ))}
          </View>
        ) : null}
        {part ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s6 }}>
            {part.tags.map((t) => (
              <View key={t} style={{ paddingHorizontal: space.s10, paddingVertical: space.s4, borderRadius: radius.full, backgroundColor: colors.control }}>
                <Text variant="label" color={colors.ink}>
                  {t}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
        {part?.link ? (
          <Button
            label={part.link.label}
            onPress={() => {
              const href = part.link!.href;
              setPart(null);
              router.push(href as never);
            }}
          />
        ) : null}
      </InfoSheet>
    </Screen>
  );
}
