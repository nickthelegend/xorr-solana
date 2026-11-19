/**
 * How XORR works (2026-11-19, after Clashy v2's Help screen, in XORR's look): one hero, a row of section chips, one card
 * per part of the product, and the questions people ask before they let an agent trade.
 *
 * Every sentence is what the app does today: the permission's promises are the ones the Permission screen makes
 * (app/(onboarding)/delegate.tsx), the fee line is docs/v2/FEES.md, the luck verdicts are the Strategy Market's.
 */
import React, { useRef, useState } from 'react';
import { ScrollView, View, type LayoutChangeEvent } from 'react-native';
import { useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { Icon, type IconName } from '@/design/Icon';
import { ArtHero, HeaderBar, Panel, PanelIcon, Press, Screen, Text, colors, radius, size, space } from '@/ui';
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
  const scroll = useRef<ScrollView>(null);
  const tops = useRef<Record<string, number>>({});
  const [open, setOpen] = useState<number | null>(0);

  return (
    <Screen>
      <HeaderBar onBack={goBack} title={<Text variant="screenTitle">Help</Text>} />
      <ScrollView ref={scroll} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: space.s30, gap: space.s14 }}>
        <Rise index={0}>
          <ArtHero art={ART} title="How XORR works" line="Stocks, perps, predictions and memes on Solana. An agent trades them inside limits you sign." />
        </Rise>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.s8 }}>
          {SECTIONS.map((s, i) => (
            <ListRise key={s.key} index={i} from={1}>
              <Press
                accessibilityRole="button"
                accessibilityLabel={`Jump to ${s.title}`}
                hitHeight={size.hit}
                onPress={() => scroll.current?.scrollTo({ y: Math.max(0, (tops.current[s.key] ?? 0) - space.s8), animated: true })}
                style={{ height: size.chipH, paddingHorizontal: space.s14, borderRadius: radius.full, backgroundColor: colors.control, justifyContent: 'center' }}
              >
                <Text variant="pill">{s.title}</Text>
              </Press>
            </ListRise>
          ))}
        </ScrollView>

        {SECTIONS.map((s, i) => (
          <View key={s.key} onLayout={(e: LayoutChangeEvent) => (tops.current[s.key] = e.nativeEvent.layout.y)}>
            <Rise index={2 + i}>
              <Panel title={s.title} mark={<PanelIcon name={s.icon} size={40} tone="accent" />} action={s.link ? { label: s.link.label, onPress: () => router.push(s.link!.href as never) } : undefined}>
                <Text variant="body" color={colors.ink70} style={{ marginTop: space.s4 }}>
                  {s.body}
                </Text>
                {s.key === 'markets' ? (
                  // The venues it names, by their own logos.
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s8, marginTop: space.s12 }}>
                    {['xstocks', 'jupiter', 'phoenix', 'jupperps', 'pacifica', 'adrena', 'triad', 'pumpfun', 'geckoterminal', 'solana'].map((v) => (
                      <VenueLogo key={v} venue={v} size={28} />
                    ))}
                  </View>
                ) : null}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s6, marginTop: space.s12 }}>
                  {s.tags.map((t) => (
                    <View key={t} style={{ paddingHorizontal: space.s10, paddingVertical: space.s4, borderRadius: radius.full, backgroundColor: colors.control }}>
                      <Text variant="label" color={colors.ink}>
                        {t}
                      </Text>
                    </View>
                  ))}
                </View>
              </Panel>
            </Rise>
          </View>
        ))}

        <Rise index={2 + SECTIONS.length} style={{ gap: space.s14 }}>
          <Text variant="section" style={{ marginTop: space.s8 }}>
            Questions
          </Text>
          <Panel padding={space.s8} style={{ paddingHorizontal: space.s16 }}>
            {FAQ.map(([q, a], i) => {
              const on = open === i;
              return (
                <View key={q}>
                  <Press
                    accessibilityRole="button"
                    accessibilityState={{ expanded: on }}
                    accessibilityLabel={q}
                    onPress={() => setOpen(on ? null : i)}
                    style={{ minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: space.s10 }}
                  >
                    <Text variant="rowTitle" style={{ flex: 1 }}>
                      {q}
                    </Text>
                    <Icon name={on ? 'chevronUp' : 'chevronDown'} size={16} color={colors.ink55} />
                  </Press>
                  {on ? (
                    <Text variant="body" color={colors.ink70} style={{ paddingBottom: space.s12 }}>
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
          style={{ alignSelf: 'center', marginTop: space.s4 }}
        >
          <Text variant="control" color={colors.accent}>
            Still stuck? Send feedback
          </Text>
        </Press>
      </ScrollView>
    </Screen>
  );
}
