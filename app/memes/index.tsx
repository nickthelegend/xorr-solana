import React, { useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { useAsync } from '@/data/useAsync';
import { memes } from '@/memes/api';
import {
  Screen,
  HeaderBar,
  Text,
  Segmented,
  ListRow,
  ErrorState,
  EmptyState,
  LoadingRows,
  Button,
  colors,
  percent,
  pnlTone,
  radius,
  size,
  space,
} from '@/ui';
import { type as typeScale } from '@/ui/type';
import { plainText, price } from '@/format';
import { MemeArt } from '@/home/HomeLists';
export default function Memes() {
  const back = useGoBack(),
    router = useRouter(),
    [kind, setKind] = useState<'trending' | 'new'>('trending');
  const [mint, setMint] = useState('');
  const { data, loading, error, reload } = useAsync(() => memes.feed(kind), [kind]);
  return (
    <Screen>
      <HeaderBar onBack={back} title={<Text variant="screenTitle">Memes</Text>} />
      <TextInput
        accessibilityLabel="Solana token mint"
        placeholder="Paste token mint"
        placeholderTextColor={colors.ink65}
        value={mint}
        onChangeText={setMint}
        autoCapitalize="none"
        style={{
          ...typeScale.rowPrimary,
          color: colors.ink,
          backgroundColor: colors.surfaceAlt,
          borderRadius: radius.full,
          height: size.search,
          paddingHorizontal: space.s16,
          marginTop: space.s8,
          marginBottom: space.s12,
        }}
      />
      {mint ? (
        <Button
          variant="ghost"
          label="Open token"
          disabled={!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint.trim())}
          onPress={() => router.push({ pathname: '/memes/[mint]', params: { mint: mint.trim() } })}
        />
      ) : null}
      <Segmented
        options={[
          { value: 'trending', label: 'Trending' },
          { value: 'new', label: 'New pools' },
        ]}
        value={kind}
        onChange={setKind}
      />
      <Text variant="meta" style={{ marginVertical: space.s10 }}>
        Solana · GeckoTerminal · 1-minute API cache. Check safety before trading.
      </Text>
      <ScrollView contentContainerStyle={{ paddingBottom: space.s30 }}>
        {error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : loading ? (
          <LoadingRows count={6} />
        ) : !data?.pools.length ? (
          <EmptyState text="No pools reported. Try again shortly." />
        ) : (
          // Markets' meme rows (2026-11-19): the art, the name over its symbol and safety read, the price over the 24h move.
          data.pools.map((p) => (
            <ListRow
              key={p.pool}
              mark={<MemeArt uri={p.imageUrl ?? null} name={p.name} />}
              title={plainText(p.name)}
              meta={`${p.symbol} · Safety: ${p.safety.badge}`}
              value={p.priceUsd === null ? 'No price' : price(p.priceUsd)}
              change={p.change24hPct != null ? { label: percent(p.change24hPct), tone: pnlTone(p.change24hPct, 1) } : null}
              onPress={() => router.push({ pathname: '/memes/[mint]', params: { mint: p.mint, pool: p.pool } })}
            />
          ))
        )}
        {data && !loading ? (
          <View style={{ marginTop: space.s16 }}>
            <Button variant="ghost" label="Refresh pools" onPress={reload} />
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
