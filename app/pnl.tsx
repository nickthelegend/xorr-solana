/**
 * What has actually been made, per symbol, on positions that are closed.
 *
 * Holdings show what a position is worth now. This shows what selling actually returned, which is
 * a different number and the only one that is real — an unrealised gain is a price, and a realised
 * one is money that moved.
 *
 * `basisIncomplete` is surfaced per row rather than hidden. A sale with no recorded cost is booked
 * as no gain or loss — `server/src/positions/index.ts` leaves its realised figure at zero — so the
 * total leaves that sale's real outcome out, whichever way it went, and a total that did not say so
 * would be a number nobody could reconcile. This said "understates", which holds only when the
 * unknown cost was below the price; `/disposals` said "upper bound", which holds only when it was
 * above. All three screens now say what the executor does.
 */
import React from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import {
  ArtHero,
  AssetMark,
  Button,
  ErrorState,
  Fill,
  HeaderBar,
  ListRow,
  LoadingRows,
  Panel,
  PanelIcon,
  Price,
  Screen,
  Text,
  colors,
  emptyList,
  pnlTone,
  size,
  space,
} from '@/ui';
import { logoProps, useLogos } from '@/data/useLogos';
import { assetGradient } from '@/design/gradients';
import { money, quantity, signedMoney } from '@/format';
import { useAsync } from '@/data/useAsync';
import { repos } from '@/data';

const EMPTY_ART = require('../assets/art/empty-wallet.png');

export default function Pnl() {
  const goBack = useGoBack();
  const router = useRouter();
  const { data, loading, error, reload } = useAsync(() => repos.portfolio.realised(), []);

  const rows = data?.bySymbol ?? [];
  const incomplete = rows.filter((r) => r.basisIncomplete).length;
  const logos = useLogos(rows.map((r) => r.symbol));

  return (
    <Screen gutter="none">
      <View style={{ paddingHorizontal: space.gutter }}>
        <HeaderBar onBack={goBack} title={<Text variant="screenTitle">Realised</Text>} />
      </View>

      <Fill style={{ marginTop: space.s8, paddingHorizontal: space.gutter }}>
        {error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : loading && !data ? (
          <LoadingRows count={5} height={size.rowLg} />
        ) : rows.length === 0 ? (
          // The shared empty copy (`emptyActions.ts` realised), drawn as Sanctum's art sheet with its one action.
          <ArtHero art={EMPTY_ART} title="Nothing sold yet" line={emptyList('realised').text}>
            <Button label={emptyList('realised').actionLabel} variant="secondary" onPress={() => router.push(emptyList('realised').href)} />
          </ArtHero>
        ) : (
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: space.s30, gap: space.s14 }}>
            {/* Sanctum's one big figure (2026-11-19): what selling returned, in green or red, over what the total leaves out. */}
            <View style={{ gap: space.s4, paddingTop: space.s8 }}>
              <Text variant="label">Total realised</Text>
              <Price variant="displayL" tone={pnlTone(data!.total)}>
                {signedMoney(data!.total)}
              </Price>
              {incomplete > 0 ? (
                <Text variant="meta" color={colors.warn}>
                  {/* Counted, not hand-waved: "some figures may be incomplete" helps nobody. */}
                  {incomplete === 1
                    ? 'One symbol had a sale with no recorded cost, counted as no gain or loss.'
                    : `${incomplete} symbols had sales with no recorded cost, counted as no gain or loss.`}
                </Text>
              ) : null}
            </View>

            <Panel title="By symbol" sub="Proceeds and what each sale made" mark={<PanelIcon name="receipt" />} padding={space.s14}>
              {rows.map((r, i) => (
                <ListRow
                  key={r.symbol}
                  mark={<AssetMark gradient={assetGradient(r.symbol)} {...logoProps(logos, r.symbol)} size={size.listMark} />}
                  title={r.symbol}
                  meta={
                    <Text variant="meta" figure="units" numberOfLines={1}>
                      {`${quantity(r.unitsSold)} sold${r.basisIncomplete ? ' · cost incomplete' : ''}`}
                    </Text>
                  }
                  value={money(r.proceeds)}
                  valueFigure="own"
                  change={{ label: signedMoney(r.realised), tone: pnlTone(r.realised) }}
                  divider={i < rows.length - 1}
                />
              ))}
            </Panel>
          </ScrollView>
        )}
      </Fill>
    </Screen>
  );
}
