/**
 * ListRise.tsx — how the rows of a list arrive.
 *
 * `<Rise>` is for sections, 60ms apart. A list of thirty rows on that beat would still be arriving two seconds after the
 * screen opened, so rows get their own: `ROW_STAGGER` (35ms) apart, a shorter rise (`ROW_RISE`), and the stagger stops
 * growing at `ROW_CAP` rows — the tenth row and every one after it land together, so the longest list is in place
 * within about 0.6s of the screen. Past `ROW_ANIMATED` rows a row is below the fold on any phone and is simply drawn.
 *
 * Once, on mount, with the index the row mounted at. A row that moves when the list re-sorts, or a list that refreshes
 * under a pull, does not arrive again; a row that is new to the list does, which is the one time it should.
 *
 * `from` is the list's own beat on its screen — the `<Rise index>` of the section it sits in — so the first row lands
 * just after its heading — unless the rows came in with a change of tab (`<TabFade>`), where they start at once: the
 * screen arrived long ago and the rows are answering a tap. Under reduced motion every row is simply there.
 */
import React, { useContext, useEffect, useState } from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { listRiseTo, ROW_ANIMATED, ROW_RISE, useReducedMotion } from './motion';
import { TabChanged } from './TabFade';

export interface ListRiseProps {
  /** The row's place in its list — 0 arrives first. */
  index: number;
  /** The list's own beat on the screen: the `<Rise index>` of the section it is in. */
  from?: number;
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function ListRise({ index, from = 0, children, style, testID }: ListRiseProps) {
  const reduced = useReducedMotion();
  const switched = useContext(TabChanged);
  /* The index it MOUNTED at: a later re-sort is not an arrival. */
  const [at] = useState(index);
  const still = at >= ROW_ANIMATED;
  const progress = useSharedValue(still ? 1 : 0);

  useEffect(() => {
    if (!still) progress.value = listRiseTo(at, switched ? 0 : from, reduced);
    // `from` is read at mount, like the index: a heading that changes beat later does not re-run its rows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduced]);

  const arriving = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * ROW_RISE }],
  }));

  return (
    <Animated.View testID={testID} style={[style, arriving]}>
      {children}
    </Animated.View>
  );
}
