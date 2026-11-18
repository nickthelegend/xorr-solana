/**
 * Make a call: pick a market from the live lists, a side, leverage for a perp, a suggested size and a line of why.
 * The entry price is the market's price at the moment of posting, read from the same live list — never typed.
 */
import React, { useState } from 'react';
import { TextInput, View } from 'react-native';
import { useCachedAsync } from '@/data/cache';
import { system } from '@/data/system';
import { memes } from '@/memes/api';
import { shellApi } from '@/shell/api';
import { LeverageSlider } from '@/trade/LeverageSlider';
import { venueName } from '@/trade/model';
import { logoProps, perpLogoProps, useLogos } from '@/data/useLogos';
import { assetGradient } from '@/design/gradients';
import {
  AssetMark,
  Button,
  InlineError,
  Pill,
  Press,
  Segmented,
  Sheet,
  Text,
  border,
  colors,
  divider,
  price,
  radius,
  size,
  space,
  typeScale,
} from '@/ui';
import type { CallKind, CallSide, CrewCall } from './api';

type Option = {
  market: string;
  venue: string;
  label: string;
  detail: string;
  price: number | null;
  maxLeverage?: number;
  /** A memecoin's own logo from the feed; perps and stocks resolve theirs by symbol. */
  image?: string | null;
};

/** What people call most, first. */
const MAJORS = ['SOL', 'BTC', 'ETH', 'NVDA', 'TSLA', 'AAPL', 'JUP', 'BONK', 'WIF', 'HYPE'];

function useOptions(kind: CallKind) {
  const perps = useCachedAsync('perps:all', () => shellApi.allPerps(), []);
  const stocks = useCachedAsync('xstocks', () => system.xstocks(), []);
  const hot = useCachedAsync('memes:trending:', () => memes.feed('trending'), []);
  if (kind === 'perps')
    return {
      state: perps,
      options: (perps.data?.rows ?? []).map(({ row, venues }): Option => ({
        market: row.market,
        venue: venues[0]!,
        label: row.market,
        detail: `${venueName(venues[0]!)} · up to ${row.maxLeverage}×`,
        price: row.markPrice,
        maxLeverage: row.maxLeverage,
      })),
    };
  if (kind === 'stocks')
    return {
      state: stocks,
      options: (stocks.data?.rows ?? []).map((r): Option => ({
        market: r.symbol,
        venue: 'jupiter',
        label: r.symbol,
        detail: r.name,
        price: r.price,
      })),
    };
  const pools =
    (
      hot.data as {
        pools?: { mint: string; symbol: string; name: string; priceUsd: number | null; imageUrl?: string | null }[];
      }
    )?.pools ?? [];
  return {
    state: hot,
    options: pools.map((p): Option => ({
      market: p.mint,
      venue: 'jupiter',
      label: p.symbol,
      detail: p.name,
      price: p.priceUsd,
      image: p.imageUrl ?? null,
    })),
  };
}

export function CallComposer({
  onPost,
  onClose,
}: {
  onPost: (call: CrewCall) => Promise<void>;
  onClose: () => void;
}) {
  const [kind, setKind] = useState<CallKind>('perps');
  const [q, setQ] = useState('');
  const [pick, setPick] = useState<Option>();
  const [side, setSide] = useState<CallSide>('long');
  const [leverage, setLeverage] = useState(3);
  const [sizeUsd, setSizeUsd] = useState<number | undefined>(100);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const { state, options } = useOptions(kind);
  const logos = useLogos(kind === 'memes' ? [] : options.slice(0, 40).map((o) => o.label));
  const markFor = (o: Option) =>
    kind === 'memes'
      ? { uri: o.image ?? null }
      : kind === 'perps'
        ? perpLogoProps(logos, o.label)
        : logoProps(logos, o.label);
  const rank = (o: Option) => {
    const i = MAJORS.indexOf(
      o.label
        .replace(/[-/].*$/, '')
        .replace(/x$/, '')
        .toUpperCase(),
    );
    return i < 0 ? MAJORS.length : i;
  };
  const shown = options
    .filter((o) => `${o.label} ${o.detail}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => rank(a) - rank(b))
    .slice(0, 6);
  const sides: [CallSide, CallSide] = kind === 'perps' ? ['long', 'short'] : ['buy', 'sell'];

  return (
    <Sheet
      title="New call"
      subtitle="Your crew copies it from their own wallets"
      onClose={onClose}
      dismissable={!busy}
      footer={
        <>
          {problem ? (
            <Text variant="secondary" color={colors.down} align="center">
              {problem}
            </Text>
          ) : null}
          <Button
            label={pick ? `Post ${side} ${pick.label}` : 'Pick a market'}
            variant={sides[0] === side ? 'long' : 'short'}
            disabled={!pick || busy}
            loading={busy}
            onPress={async () => {
              if (!pick) return;
              setBusy(true);
              setProblem('');
              try {
                await onPost({
                  kind,
                  market: pick.market,
                  venue: pick.venue,
                  side,
                  ...(kind === 'perps' ? { leverage } : {}),
                  ...(sizeUsd ? { sizeUsd } : {}),
                  entryPrice: pick.price,
                  ...(note.trim() ? { note: note.trim() } : {}),
                });
                onClose();
              } catch (e) {
                setProblem(e instanceof Error ? e.message : 'The call was not posted.');
              } finally {
                setBusy(false);
              }
            }}
          />
        </>
      }
    >
      <Segmented
        options={[
          { value: 'perps', label: 'Perps' },
          { value: 'stocks', label: 'Stocks' },
          { value: 'memes', label: 'Memes' },
        ]}
        value={kind}
        onChange={(k) => {
          setKind(k);
          setPick(undefined);
          setQ('');
          setSide(k === 'perps' ? 'long' : 'buy');
        }}
      />
      {pick ? (
        <Press
          accessibilityRole="button"
          accessibilityLabel={`Change market, ${pick.label} selected`}
          onPress={() => setPick(undefined)}
          style={[
            border.card,
            {
              flexDirection: 'row',
              alignItems: 'center',
              padding: space.s14,
              borderRadius: radius.tile,
              backgroundColor: colors.surfaceAlt,
            },
          ]}
        >
          <View style={{ flex: 1 }}>
            <Text variant="cardTitle">{pick.label}</Text>
            <Text variant="secondarySm" color={colors.ink45} numberOfLines={1}>
              {pick.detail}
            </Text>
          </View>
          <Text variant="value" figure="market">
            {pick.price == null ? '—' : price(pick.price)}
          </Text>
          <Text variant="control" color={colors.accent} style={{ marginLeft: space.s12 }}>
            Change
          </Text>
        </Press>
      ) : (
        <View>
          <TextInput
            accessibilityLabel="Search markets"
            placeholder={kind === 'memes' ? 'Search hot tokens' : 'Search markets'}
            placeholderTextColor={colors.ink45}
            value={q}
            onChangeText={setQ}
            autoCapitalize="characters"
            autoCorrect={false}
            style={[
              typeScale.body,
              border.input,
              {
                color: colors.ink,
                backgroundColor: colors.inputBg,
                borderRadius: radius.tile,
                paddingHorizontal: space.s12,
                height: size.hit,
                marginBottom: space.s4,
              },
            ]}
          />
          {state.error ? <InlineError error={state.error} onRetry={state.reload} /> : null}
          {shown.map((o) => (
            <Press
              key={`${o.venue}:${o.market}`}
              accessibilityRole="button"
              accessibilityLabel={`${o.label}, ${o.detail}`}
              onPress={() => {
                setPick(o);
                if (o.maxLeverage) setLeverage((l) => Math.min(l, o.maxLeverage!));
              }}
              style={[
                { flexDirection: 'row', alignItems: 'center', minHeight: 48, gap: space.s10 },
                divider,
              ]}
            >
              <AssetMark gradient={assetGradient(o.label)} {...markFor(o)} size={size.markSm} />
              <View style={{ flex: 1 }}>
                <Text variant="rowPrimary">{o.label}</Text>
                <Text variant="secondarySm" color={colors.ink45} numberOfLines={1}>
                  {o.detail}
                </Text>
              </View>
              <Text variant="value" figure="market">
                {o.price == null ? '—' : price(o.price)}
              </Text>
            </Press>
          ))}
        </View>
      )}
      <View style={{ flexDirection: 'row', gap: space.s10 }}>
        {sides.map((s, i) => (
          <Press
            key={s}
            accessibilityRole="button"
            accessibilityState={{ selected: side === s }}
            accessibilityLabel={s}
            onPress={() => setSide(s)}
            style={{
              flex: 1,
              height: 46,
              borderRadius: radius.full,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor:
                side === s
                  ? i === 0
                    ? colors.accent
                    : colors.ink
                  : i === 0
                    ? colors.accentBg
                    : colors.neutralBg,
            }}
          >
            <Text
              variant="button"
              color={
                side === s
                  ? i === 0
                    ? colors.accentInk
                    : colors.bg
                  : i === 0
                    ? colors.accent
                    : colors.ink
              }
            >
              {s.charAt(0).toUpperCase() + s.slice(1)}
            </Text>
          </Press>
        ))}
      </View>
      {kind === 'perps' ? (
        <LeverageSlider
          value={leverage}
          max={Math.min(50, pick?.maxLeverage ?? 20)}
          onChange={setLeverage}
        />
      ) : null}
      <View style={{ gap: space.s8 }}>
        <Text variant="secondary" color={colors.ink55}>
          Suggested size
        </Text>
        <View style={{ flexDirection: 'row', gap: space.s8 }}>
          {[25, 100, 500].map((v) => (
            <Pill
              key={v}
              label={`$${v}`}
              selected={sizeUsd === v}
              onPress={() => setSizeUsd(sizeUsd === v ? undefined : v)}
            />
          ))}
        </View>
      </View>
      <TextInput
        accessibilityLabel="Why this trade"
        placeholder="Why? (optional)"
        placeholderTextColor={colors.ink45}
        value={note}
        onChangeText={(t) => setNote(t.slice(0, 200))}
        multiline
        style={[
          typeScale.body,
          border.input,
          {
            color: colors.ink,
            backgroundColor: colors.inputBg,
            borderRadius: radius.tile,
            padding: space.s12,
            minHeight: 64,
          },
        ]}
      />
    </Sheet>
  );
}
