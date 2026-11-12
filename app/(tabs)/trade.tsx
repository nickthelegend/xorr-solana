/** Discovery hub only: existing asset/order screens retain their wallet signing and fee flows. */
import React, { useEffect, useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useAsync } from '@/data/useAsync';
import { system } from '@/data/system';
import { memes } from '@/memes/api';
import { shellApi } from '@/shell/api';
import { PositionsStrip } from '@/shell/PositionsStrip';
import {
  Button,
  EmptyState,
  ErrorState,
  LoadingRows,
  Row,
  Screen,
  Segmented,
  Text,
  border,
  colors,
  price,
  radius,
  space,
  typeScale,
} from '@/ui';

const KINDS = [
  { value: 'stocks', label: 'Stocks' },
  { value: 'perps', label: 'Perps' },
  { value: 'predict', label: 'Predict' },
  { value: 'memes', label: 'Memes' },
] as const;
type Kind = (typeof KINDS)[number]['value'];
export default function Trade() {
  const params = useLocalSearchParams<{ kind?: string }>();
  const [kind, setKind] = useState<Kind>('stocks');
  const [search, setSearch] = useState('');
  useEffect(() => {
    if (KINDS.some((k) => k.value === params.kind)) setKind(params.kind as Kind);
  }, [params.kind]);
  return (
    <Screen tabBar>
      <Segmented
        options={KINDS}
        value={kind}
        onChange={(k) => {
          setKind(k);
          setSearch('');
        }}
      />
      <TextInput
        accessibilityLabel="Search trade markets"
        placeholder="Search"
        placeholderTextColor={colors.ink65}
        value={search}
        onChangeText={setSearch}
        autoCapitalize="none"
        autoCorrect={false}
        style={[
          typeScale.body,
          border.input,
          {
            color: colors.ink,
            backgroundColor: colors.inputBg,
            borderRadius: radius.tile,
            padding: space.s12,
            marginVertical: space.s16,
          },
        ]}
      />
      {kind === 'stocks' ? (
        <Stocks search={search} />
      ) : kind === 'memes' ? (
        <MemeList search={search} />
      ) : kind === 'perps' ? (
        <Perps search={search} />
      ) : (
        <Predict search={search} />
      )}
    </Screen>
  );
}
const matches = (name: string, search: string) =>
  name.toLowerCase().includes(search.trim().toLowerCase());
function Stocks({ search }: { search: string }) {
  const router = useRouter();
  const state = useAsync(() => system.xstocks(), []);
  const rows = state.data?.rows.filter((r) => matches(`${r.symbol} ${r.name}`, search)) ?? [];
  return (
    <ScrollView>
      {state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} />
      ) : state.loading ? (
        <LoadingRows count={6} />
      ) : rows.length ? (
        rows.map((r) => (
          <Row
            key={r.address}
            title={r.symbol}
            secondary={r.name}
            value={r.price === null ? 'No price' : price(r.price)}
            figure="market"
            onPress={() => router.push(`/asset/${r.symbol}`)}
          />
        ))
      ) : (
        <EmptyState text="No stocks found." />
      )}
    </ScrollView>
  );
}
function MemeList({ search }: { search: string }) {
  const router = useRouter();
  const [feed, setFeed] = useState<'trending' | 'new'>('trending');
  const state = useAsync(() => memes.feed(feed), [feed]);
  const rows =
    state.data?.pools.filter((r) => matches(`${r.symbol} ${r.name} ${r.mint}`, search)) ?? [];
  return (
    <View style={{ flex: 1, gap: space.s12 }}>
      <Segmented
        options={[
          { value: 'trending', label: 'Trending' },
          { value: 'new', label: 'New' },
        ]}
        value={feed}
        onChange={setFeed}
      />
      <ScrollView>
        {state.error ? (
          <ErrorState error={state.error} onRetry={state.reload} />
        ) : state.loading ? (
          <LoadingRows count={6} />
        ) : rows.length ? (
          rows.map((r) => (
            <Row
              key={r.pool}
              title={r.symbol}
              secondary={`Safety: ${r.safety.badge}`}
              value={r.priceUsd === null ? 'No price' : price(r.priceUsd)}
              figure="market"
              onPress={() =>
                router.push({ pathname: '/memes/[mint]', params: { mint: r.mint, pool: r.pool } })
              }
            />
          ))
        ) : (
          <EmptyState text="No tokens found." />
        )}
        <Button
          label="Search by token mint"
          variant="ghost"
          onPress={() => router.push('/memes')}
        />
      </ScrollView>
    </View>
  );
}
function Perps({ search }: { search: string }) {
  const router = useRouter();
  const [venue, setVenue] = useState<'phoenix' | 'jupperps'>('phoenix');
  const state = useAsync(() => shellApi.perps(venue), [venue]);
  const rows =
    state.data?.markets.filter((r) => matches(`${r.market} ${r.name ?? ''}`, search)) ?? [];
  return (
    <ScrollView contentContainerStyle={{ gap: space.s12 }}>
      <PositionsStrip only="perps" />
      <Segmented
        options={[
          { value: 'phoenix', label: 'Phoenix' },
          { value: 'jupperps', label: 'Jupiter' },
        ]}
        value={venue}
        onChange={setVenue}
      />
      {state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} />
      ) : state.loading ? (
        <LoadingRows count={6} />
      ) : rows.length ? (
        rows.map((r) => (
          <Row
            key={r.market}
            title={r.market}
            secondary={`Up to ${r.maxLeverage}×`}
            value={r.markPrice === null ? 'No price' : price(r.markPrice)}
            figure="market"
            onPress={() =>
              router.push({
                pathname: '/venue-market',
                params: { kind: 'perps', venue, market: r.market },
              })
            }
          />
        ))
      ) : (
        <EmptyState text="No perpetual markets found." />
      )}
    </ScrollView>
  );
}
function Predict({ search }: { search: string }) {
  const router = useRouter();
  const state = useAsync(() => shellApi.predictions(), []);
  const rows = state.data?.markets.filter((r) => matches(r.name, search)) ?? [];
  return (
    <ScrollView contentContainerStyle={{ gap: space.s12 }}>
      <PositionsStrip only="predict" />
      <Text variant="secondary" color={colors.ink55}>
        pm-AMM · Solana markets
      </Text>
      {state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} />
      ) : state.loading ? (
        <LoadingRows count={6} />
      ) : rows.length ? (
        rows.map((r) => (
          <Row
            key={r.market}
            title={r.name}
            secondary={`YES ${r.yesCents.toLocaleString('en-US', { maximumFractionDigits: 1 })}¢ · NO ${r.noCents.toLocaleString('en-US', { maximumFractionDigits: 1 })}¢`}
            figure="market"
            onPress={() =>
              router.push({
                pathname: '/venue-market',
                params: { kind: 'predict', venue: 'pmamm', market: r.market },
              })
            }
          />
        ))
      ) : (
        <EmptyState text="No live pm-AMM markets reported." />
      )}
    </ScrollView>
  );
}
