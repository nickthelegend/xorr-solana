/**
 * Watchlist — the markets you starred, priced live, in your order (rebuilt 2026-11-13).
 *
 * It used to list `/market/watchable`, what the Base bot could follow, which on XORR v2 was nobody's list: a star on a
 * stock, a perp or a meme went nowhere you could see on the phone. It now reads the account's own watchlist
 * (`src/watch/watchlist.ts`, kept on the server), the same list the desktop shows, so a star on either is on both.
 *
 * Each row carries the live price, the day's change and the day's line where one exists (xStocks and the majors; a
 * meme gets no line rather than someone else's). The bell sets a price alert in place; Arrange moves rows up and down,
 * and the order is saved for every device. On a desktop window it is the desktop watchlist page.
 */
import React, { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { useDesktop } from '@/desktop/useDesktop';
import { useSignedOut } from '@/auth/useSignedOut';
import { logoProps, perpLogoProps, useLogos } from '@/data/useLogos';
import { assetGradient } from '@/design/gradients';
import { Icon } from '@/design/Icon';
import { useWatchlist, useWatchlistRead, watchKey, type WatchItem } from '@/watch/watchlist';
import { useStore } from '@/state/store';
import { useWatchPrices } from '@/watch/useWatchPrices';
import { alertSymbol } from '@/watch/quickAlert';
import { QuickAlertSheet } from '@/watch/QuickAlertSheet';
import { WebWatchlist } from '@/web/watch/WebWatchlist';
import {
  AssetMark,
  EmptyState,
  ErrorState,
  Eyebrow,
  Fill,
  HeaderBar,
  LoadingRows,
  Placeholder,
  Press,
  Price,
  Row,
  Screen,
  SignInPrompt,
  Sparkline,
  Text,
  chart,
  colors,
  percent,
  pnlTone,
  price as fmtPrice,
  size,
  space,
} from '@/ui';

const ROW_H = 66;
const kindLabel = { stocks: 'xStock', perps: 'Perp', memes: 'Meme' } as const;
const base = (m: string) => m.replace(/[-/].*$/, '').toUpperCase();

export default function Watchlist() {
  const desktop = useDesktop();
  return desktop ? <WebWatchlist /> : <PhoneWatchlist />;
}

function PhoneWatchlist() {
  const router = useRouter();
  const goBack = useGoBack();
  const signedOut = useSignedOut();
  const items = useWatchlist((s) => s.items);
  const loaded = useWatchlist((s) => s.loaded);
  const error = useWatchlist((s) => s.error);
  const owner = useWatchlist((s) => s.owner);
  useWatchlistRead(useStore((s) => s.wallet?.address));
  const [arranging, setArranging] = useState(false);
  const [alertFor, setAlertFor] = useState<WatchItem>();
  const { prices, loading, failed } = useWatchPrices(items);
  const logos = useLogos(
    items.filter((w) => w.kind !== 'memes').map((w) => (w.kind === 'perps' ? base(w.market) : w.market)),
  );

  const open = (w: WatchItem) =>
    router.push({ pathname: '/venue-market', params: { kind: w.kind, venue: w.venue, market: w.market } });

  return (
    <Screen>
      <HeaderBar onBack={goBack} title={<Text variant="screenTitle">Watchlist</Text>} />
      <Text variant="secondary" color={colors.ink55} style={{ marginTop: space.s8 }}>
        Markets you starred, on every device you sign in on.
      </Text>
      {items.length ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginTop: space.s22,
          }}
        >
          <Eyebrow small>{`${items.length} ${items.length === 1 ? 'market' : 'markets'} · 24h`}</Eyebrow>
          {items.length > 1 ? (
            <Press
              onPress={() => setArranging((v) => !v)}
              accessibilityRole="button"
              accessibilityLabel={arranging ? 'Finish arranging' : 'Arrange your watchlist'}
              hitHeight={size.hit}
            >
              <Text variant="footnote" color={arranging ? colors.ink : colors.ink55}>
                {arranging ? 'Done' : 'Arrange'}
              </Text>
            </Press>
          ) : null}
        </View>
      ) : null}
      {failed.length ? (
        <Text variant="footnote" color={colors.warn} style={{ marginTop: space.s8 }}>
          {`${failed.join(', ')} prices could not be read.`}
        </Text>
      ) : null}
      <Fill style={{ marginTop: space.s6 }}>
        {signedOut ? (
          <SignInPrompt />
        ) : error ? (
          <ErrorState error={error} onRetry={() => void useWatchlist.getState().load(owner, true)} />
        ) : !loaded ? (
          <LoadingRows count={4} height={ROW_H} spark />
        ) : !items.length ? (
          <EmptyState
            icon="star"
            title="Nothing starred yet"
            text="Tap the star on any stock, perp or meme and it shows here with its price."
            actionLabel="Browse markets"
            onAction={() => router.push('/trade')}
          />
        ) : (
          <ScrollView showsVerticalScrollIndicator={false}>
            {items.map((w, i) => {
              const p = prices.get(watchKey(w));
              const mark =
                w.kind === 'perps'
                  ? perpLogoProps(logos, base(w.market))
                  : w.kind === 'stocks'
                    ? logoProps(logos, w.market)
                    : { uri: null, pending: false };
              const name = p?.name ?? w.name;
              const alertable = alertSymbol(w);
              return (
                <Row
                  key={watchKey(w)}
                  left={
                    <AssetMark
                      gradient={assetGradient(w.kind === 'perps' ? base(w.market) : name)}
                      {...mark}
                      size={32}
                    />
                  }
                  title={name}
                  secondary={kindLabel[w.kind]}
                  middle={
                    p?.spark && p.spark.length > 1 ? (
                      <View style={{ marginHorizontal: space.s10 }}>
                        <Sparkline data={p.spark} />
                      </View>
                    ) : loading && w.kind !== 'memes' && !p?.spark ? (
                      <View style={{ marginHorizontal: space.s10 }}>
                        <Placeholder height={chart.spark.height} width={chart.spark.width} />
                      </View>
                    ) : undefined
                  }
                  value={
                    p?.price != null ? (
                      fmtPrice(p.price)
                    ) : loading ? (
                      <Placeholder height={12} width={64} />
                    ) : (
                      <Price variant="rowPrimary" color={colors.ink55} figure="market">
                        —
                      </Price>
                    )
                  }
                  figure="market"
                  delta={p?.change != null ? percent(p.change, 2) : undefined}
                  deltaTone={p?.change != null ? pnlTone(p.change) : 'neutral'}
                  height={ROW_H}
                  onPress={arranging ? undefined : () => open(w)}
                  right={
                    arranging ? (
                      <MoveControls
                        name={name}
                        canUp={i > 0}
                        canDown={i < items.length - 1}
                        onUp={() => void useWatchlist.getState().move(w, -1).catch(() => undefined)}
                        onDown={() => void useWatchlist.getState().move(w, 1).catch(() => undefined)}
                        onRemove={() => void useWatchlist.getState().remove(w).catch(() => undefined)}
                      />
                    ) : alertable ? (
                      <Press
                        onPress={() => setAlertFor(w)}
                        accessibilityRole="button"
                        accessibilityLabel={`Set an alert on ${name}`}
                        hitHeight={size.hit}
                        hitWidth={size.hit}
                      >
                        <Icon name="bell" size={16} color={colors.ink40} />
                      </Press>
                    ) : undefined
                  }
                />
              );
            })}
          </ScrollView>
        )}
      </Fill>
      {alertFor ? (
        <QuickAlertSheet
          symbol={alertSymbol(alertFor)!}
          name={alertFor.name}
          onClose={() => setAlertFor(undefined)}
        />
      ) : null}
    </Screen>
  );
}

/** Up, down and remove while arranging: buttons rather than a drag, so they work one-handed and with a screen reader. */
function MoveControls({
  name,
  canUp,
  canDown,
  onUp,
  onDown,
  onRemove,
}: {
  name: string;
  canUp: boolean;
  canDown: boolean;
  onUp: () => void;
  onDown: () => void;
  onRemove: () => void;
}) {
  const arrow = (up: boolean, can: boolean, onPress: () => void) => (
    <Press
      onPress={can ? onPress : undefined}
      disabled={!can}
      accessibilityRole="button"
      accessibilityLabel={`Move ${name} ${up ? 'up' : 'down'}`}
      accessibilityState={{ disabled: !can }}
      hitHeight={size.hit}
      hitWidth={size.hit}
      style={{ opacity: can ? 1 : 0.3, transform: [{ rotate: up ? '-90deg' : '90deg' }] }}
    >
      <Icon name="chevron" size={18} color={colors.ink65} />
    </Press>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
      {arrow(true, canUp, onUp)}
      {arrow(false, canDown, onDown)}
      <Press
        onPress={onRemove}
        accessibilityRole="button"
        accessibilityLabel={`Remove ${name} from the watchlist`}
        hitHeight={size.hit}
        hitWidth={size.hit}
      >
        <Icon name="close" size={16} color={colors.ink45} />
      </Press>
    </View>
  );
}
