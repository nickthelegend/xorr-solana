/**
 * Every sale, with what it cost and what it returned.
 *
 * `/pnl` aggregates by symbol, which answers "what have I made". This is the row-level record,
 * which answers "which sale was that" — the question an accountant asks first and the one the app
 * could only answer by emailing a CSV.
 *
 * `basisKnown` is per row, not folded into a footnote. A sale whose cost was never recorded has no
 * gain anyone can state — the executor books it as zero, and the truth could be either side of that
 * — and *which* sale that is matters more than the fact that some of them are. A summary line saying
 * "some figures may be incomplete" helps nobody.
 */
import React from 'react';
import { ScrollView, View } from 'react-native';
import { useGoBack } from '@/nav/useGoBack';
import {
  ArtHero,
  AssetMark,
  ErrorState,
  Fill,
  HeaderBar,
  LoadingRows,
  Panel,
  Price,
  Screen,
  Text,
  colors,
  pnlTone,
  radius,
  size,
  space,
  type FigureKind,
} from '@/ui';
import { money, quantity, signedMoney, when } from '@/format';
import { useAsync } from '@/data/useAsync';
import { system, type Disposal } from '@/data/system';
import { logoProps, useLogos } from '@/data/useLogos';
import { assetGradient } from '@/design/gradients';

const EMPTY_ART = require('../assets/art/empty-wallet.png');

export default function Disposals() {
  const goBack = useGoBack();
  const { data, loading, error, reload } = useAsync(() => system.disposals(), []);

  const rows = data ?? [];
  const logos = useLogos([...new Set(rows.map((d) => d.symbol))]);

  return (
    <Screen gutter="none">
      <View style={{ paddingHorizontal: space.gutter }}>
        <HeaderBar onBack={goBack} title={<Text variant="screenTitle">Disposals</Text>} />
        <Text variant="meta" style={{ marginTop: space.s4 }}>
          One card per sale, with the cost it was matched against.
        </Text>
      </View>

      <Fill style={{ marginTop: space.s14 }}>
        {error ? (
          <View style={{ paddingHorizontal: space.gutter }}>
            <ErrorState error={error} onRetry={reload} />
          </View>
        ) : loading && !data ? (
          <View style={{ paddingHorizontal: space.gutter }}>
            <LoadingRows count={6} height={size.rowLg} />
          </View>
        ) : rows.length === 0 ? (
          <View style={{ paddingHorizontal: space.gutter }}>
            <ArtHero art={EMPTY_ART} title="Nothing sold yet" line="Each sale lands here with the cost it was matched against." />
          </View>
        ) : (
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: space.gutter, paddingBottom: space.s30, gap: space.s10 }}
          >
            {rows.map((d) => (
              <DisposalRow key={d.id} disposal={d} logo={logoProps(logos, d.symbol)} />
            ))}
          </ScrollView>
        )}
      </Fill>
    </Screen>
  );
}

function DisposalRow({ disposal, logo }: { disposal: Disposal; logo: { uri: string | null; pending: boolean } }) {
  return (
    <Panel padding={space.s14}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10 }}>
        <AssetMark gradient={assetGradient(disposal.symbol)} {...logo} size={36} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="rowTitle" numberOfLines={1}>
            {disposal.symbol}
          </Text>
          <Text variant="meta" numberOfLines={1}>
            {when(new Date(disposal.at).getTime())}
          </Text>
        </View>
        {/* A dash for a gain nobody measured: "+$0.00" was the executor's zero, printed as if it were a result. */}
        {disposal.basisKnown ? (
          <Price variant="rowValue" tone={pnlTone(disposal.realised)}>
            {signedMoney(disposal.realised)}
          </Price>
        ) : (
          <Price variant="rowValue">—</Price>
        )}
      </View>

      <View style={{ flexDirection: 'row', marginTop: space.s12, gap: space.s8 }}>
        <Cell label="Sold" value={quantity(disposal.units)} figure="units" />
        <Cell label="Proceeds" value={money(disposal.proceeds)} figure="own" />
        <Cell label="Cost" value={disposal.basisKnown ? money(disposal.cost) : '—'} figure="own" />
      </View>

      {disposal.basisKnown ? null : (
        <Text variant="meta" color={colors.warn} style={{ marginTop: space.s10 }}>
          {/*
            Per card, because which sale is missing its cost is the actionable half. With the cost unknown the sale could
            have been a loss, and the totals on /pnl and in the file count it as neither, which is all this says.
          */}
          No recorded cost, so this counts as no gain or loss.
        </Text>
      )}
    </Panel>
  );
}

/** One figure of a sale, which says what it is: each of them is the person's money, in units or in dollars. */
function Cell({ label, value, figure }: { label: string; value: string; figure: FigureKind }) {
  return (
    <View style={{ flex: 1, gap: space.s2, padding: space.s10, borderRadius: radius.tile, backgroundColor: colors.control }}>
      <Text variant="meta">{label}</Text>
      <Text variant="rowValue" figure={figure} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}
