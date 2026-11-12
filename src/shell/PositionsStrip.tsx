import React from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { repos } from '@/data';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { useStore } from '@/state/store';
import { InlineError, Placeholder, Press, Price, SheetCard, Text, colors, money, space } from '@/ui';
import { venueName } from '@/trade/model';
import { shellApi } from './api';

export function PositionsStrip({ only }: { only?: 'perps' | 'predict' }) {
  const router = useRouter();
  const address = useStore((s) => s.wallet?.address);
  const positions = useAsync(async () => {
    if (!address) return null;
    // Each source settles independently: an unavailable venue never hides another one's holdings.
    const venues = (await shellApi.perpVenues()).venues.map((v) => v.id);
    const results = await Promise.allSettled([
      repos.portfolio.balance(),
      ...venues.map((v) => shellApi.perpPositions(v, address)),
      shellApi.predictionPositions(address),
    ]);
    return { results, venues };
  }, [address]);
  useFreshOnReturn(positions);
  const rows: { key: string; title: string; detail: string; href: string; value?: number }[] = [];
  const results = positions.loading ? undefined : positions.data?.results;
  if (!only && results?.[0]?.status === 'fulfilled') {
    const balance = results[0].value as Awaited<ReturnType<typeof repos.portfolio.balance>>;
    for (const h of (balance?.holdings ?? []).filter(
      (h) => h.units > 0 && !['USDC', 'SOL'].includes(h.symbol),
    ))
      rows.push({
        key: h.symbol,
        title: h.symbol,
        detail: h.symbol.endsWith('x') ? 'Stocks' : 'Tokens',
        href: '/portfolio',
        value: typeof h.usd === 'number' && Number.isFinite(h.usd) ? h.usd : undefined,
      });
  }
  if (only !== 'predict')
    for (const [offset, venue] of (positions.data?.venues ?? []).entries()) {
      const result = results?.[offset + 1];
      if (result?.status === 'fulfilled')
        for (const p of (
          result.value as {
            positions: { market: string; side: string; unrealizedPnlUsd: number | null }[];
          }
        ).positions) {
          rows.push({
            key: `${venue}:${p.market}:${rows.length}`,
            title: `${p.market} ${p.side}`,
            detail: `${venueName(venue)} · Perps`,
            href: '/trade?kind=perps',
            value: p.unrealizedPnlUsd ?? undefined,
          });
        }
    }
  const prediction = results?.[(positions.data?.venues.length ?? 0) + 1];
  if (only !== 'perps' && prediction?.status === 'fulfilled') {
    const data = prediction.value as Awaited<ReturnType<typeof shellApi.predictionPositions>>;
    for (const p of data.data)
      rows.push({
        key: p.market,
        title: p.name,
        detail: BigInt(p.claimableUsdcRaw) > 0n ? 'Predict · Claimable' : 'Predict',
        href: '/trade?kind=predict',
      });
  }
  // Which reads failed, by name, so the line says where to look rather than "some".
  const venues = positions.data?.venues ?? [];
  const failedNames = (results ?? []).flatMap((r, i) =>
    r.status !== 'rejected' ? [] : i === 0 ? ['Balance'] : i <= venues.length ? [venueName(venues[i - 1]!)] : ['Predict'],
  );
  const failed = failedNames.length > 0;
  // Nothing held and nothing failed: the strip takes no room. Home says what to do next instead.
  if (!address || (!positions.loading && !positions.error && !failed && rows.length === 0)) return null;
  return (
    <View style={{ gap: space.s10 }}>
      <Text variant="cardTitle">Positions</Text>
      {positions.loading ? <Placeholder height={86} /> : null}
      {positions.error ? <InlineError error={positions.error} onRetry={positions.reload} /> : null}
      {failed ? (
        <InlineError
          label={failedNames.join(', ')}
          error={new Error('Positions could not be read right now.')}
          onRetry={positions.reload}
        />
      ) : null}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.s10 }}>
        {rows.map((p) => (
          <Press
            key={p.key}
            accessibilityRole="button"
            accessibilityLabel={`${p.title}. ${p.detail}`}
            onPress={() => router.push(p.href as never)}
          >
            <SheetCard padding={space.s14} style={{ width: 150, gap: space.s4 }}>
              <Text variant="rowPrimary" numberOfLines={1}>
                {p.title}
              </Text>
              {p.value === undefined ? (
                <Text variant="value" color={colors.ink45}>
                  —
                </Text>
              ) : (
                <Price variant="value">{money(p.value)}</Price>
              )}
              <Text variant="secondarySm" color={colors.ink45} numberOfLines={1}>
                {p.detail}
              </Text>
            </SheetCard>
          </Press>
        ))}
      </ScrollView>
    </View>
  );
}
