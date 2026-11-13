/**
 * TourPager.tsx — a few cards you swipe through, once (2026-11-13).
 *
 * Horizontal pages that follow the finger. Each page's art drifts at a third of the page's speed and its words at the
 * page's own, so the art seems to sit further back; the dots stretch toward the page you are heading to. All of it is
 * read from the scroll position on the UI thread, frame by frame, with no timing of its own. Under reduced motion the
 * art stays put and only the pages move, as a plain pager does.
 *
 * Next and Skip are buttons; the last page's button is the screen's own (`doneLabel`).
 */
import React, { useRef, useState } from 'react';
import { ScrollView, View, useWindowDimensions } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  type SharedValue,
} from 'react-native-reanimated';
import { Button } from './Button';
import { selectionTick } from './haptics';
import { useReducedMotion } from './motion';
import { Press } from './Press';
import { Text } from './Text';
import { colors, radius, size, space } from './tokens';

export interface TourPage {
  key: string;
  art: React.ReactNode;
  title: string;
  body: string;
}

export function TourPager({
  pages,
  doneLabel,
  onDone,
}: {
  pages: readonly TourPage[];
  doneLabel: string;
  onDone: () => void;
}) {
  const { width } = useWindowDimensions();
  const reduced = useReducedMotion();
  const x = useSharedValue(0);
  const [page, setPage] = useState(0);
  const pager = useRef<ScrollView>(null);
  const onScroll = useAnimatedScrollHandler((e) => {
    x.set(e.contentOffset.x);
  });
  const last = page >= pages.length - 1;

  return (
    <View style={{ flex: 1 }}>
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'flex-end',
          paddingHorizontal: space.gutter,
        }}
      >
        {last ? (
          <View style={{ height: size.hit }} />
        ) : (
          <Press
            accessibilityRole="button"
            accessibilityLabel="Skip the tour"
            hitHeight={size.hit}
            onPress={onDone}
          >
            <Text variant="control" color={colors.ink55} style={{ lineHeight: size.hit }}>
              Skip
            </Text>
          </Press>
        )}
      </View>
      <Animated.ScrollView
        ref={pager as never}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        onMomentumScrollEnd={(e) => {
          const next = Math.round(e.nativeEvent.contentOffset.x / width);
          if (next !== page) {
            selectionTick();
            setPage(next);
          }
        }}
        style={{ flex: 1 }}
      >
        {pages.map((p, i) => (
          <Page key={p.key} page={p} index={i} width={width} x={x} still={reduced} />
        ))}
      </Animated.ScrollView>
      <View style={{ paddingHorizontal: space.gutter, gap: space.s22, paddingBottom: space.s12 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: space.s6 }}>
          {pages.map((p, i) => (
            <Dot key={p.key} index={i} width={width} x={x} />
          ))}
        </View>
        <Button
          label={last ? doneLabel : 'Next'}
          variant={last ? 'accent' : 'secondary'}
          onPress={() => {
            if (last) return onDone();
            pager.current?.scrollTo({ x: (page + 1) * width, animated: !reduced });
            if (reduced) setPage(page + 1);
          }}
        />
      </View>
    </View>
  );
}

function Page({
  page,
  index,
  width,
  x,
  still,
}: {
  page: TourPage;
  index: number;
  width: number;
  x: SharedValue<number>;
  still: boolean;
}) {
  const range = [(index - 1) * width, index * width, (index + 1) * width];
  // The art lags behind its page by two thirds of the travel, and shrinks a little as it leaves.
  const art = useAnimatedStyle(() =>
    still
      ? {}
      : {
          transform: [
            {
              translateX: interpolate(
                x.value,
                range,
                [width * 0.66, 0, -width * 0.66],
                Extrapolation.CLAMP,
              ),
            },
            { scale: interpolate(x.value, range, [0.82, 1, 0.82], Extrapolation.CLAMP) },
          ],
          opacity: interpolate(x.value, range, [0, 1, 0], Extrapolation.CLAMP),
        },
  );
  const words = useAnimatedStyle(() => ({
    opacity: interpolate(x.value, range, [0, 1, 0], Extrapolation.CLAMP),
  }));
  return (
    <View
      style={{ width, paddingHorizontal: space.gutter, justifyContent: 'center', gap: space.s30 }}
    >
      <Animated.View style={[{ height: 260, alignItems: 'center', justifyContent: 'center' }, art]}>
        {page.art}
      </Animated.View>
      <Animated.View style={[{ gap: space.s10 }, words]}>
        <Text variant="onboardingTitle" align="center">
          {page.title}
        </Text>
        <Text variant="body" color={colors.ink55} align="center">
          {page.body}
        </Text>
      </Animated.View>
    </View>
  );
}

function Dot({ index, width, x }: { index: number; width: number; x: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    const near = interpolate(
      Math.abs(x.value - index * width),
      [0, width],
      [1, 0],
      Extrapolation.CLAMP,
    );
    return { width: 6 + 14 * near, opacity: 0.35 + 0.65 * near };
  });
  return (
    <Animated.View
      style={[{ height: 6, borderRadius: radius.full, backgroundColor: colors.ink }, style]}
    />
  );
}
