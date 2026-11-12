import React from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { repos } from '@/data';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { useStore } from '@/state/store';
import { Button, ErrorState, Press, Price, Text, colors, money, space } from '@/ui';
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
  const failed = results?.some((r) => r.status === 'rejected');
  return (
    <View style={{ gap: space.s10 }}>
      <Text variant="cardTitle">Positions</Text>
      {positions.loading ? (
        <Text variant="secondary" color={colors.ink55}>
          Reading positions…
        </Text>
      ) : null}
      {positions.error ? <ErrorState error={positions.error} onRetry={positions.reload} /> : null}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: space.s20 }}
      >
        {rows.map((p) => (
          <Press
            key={p.key}
            style={{ minHeight: space.s44, justifyContent: 'center' }}
            accessibilityRole="button"
            accessibilityLabel={`${p.title}. ${p.detail}`}
            onPress={() => router.push(p.href as never)}
          >
            <Text variant="rowPrimary" numberOfLines={1}>
              {p.title}
            </Text>
            <Text variant="secondarySm" color={colors.ink55}>
              {p.detail}
            </Text>
            {p.value === undefined ? null : <Price variant="secondary">{money(p.value)}</Price>}
          </Press>
        ))}
      </ScrollView>
      {!positions.loading && !positions.error && rows.length === 0 ? (
        <Text variant="secondary" color={colors.ink55}>
          {!address
            ? 'Connect a wallet to see positions.'
            : failed
              ? 'Some positions could not be read.'
              : 'No positions reported.'}
        </Text>
      ) : null}
      {failed ? (
        <Text variant="secondarySm" color={colors.ink55}>
          Some positions are unavailable.
        </Text>
      ) : null}
      {failed ? (
        <Button variant="ghost" label="Retry unavailable positions" onPress={positions.reload} />
      ) : null}
    </View>
  );
}
