/**
 * TabFade.tsx — a tab's content changing.
 *
 * `TextTabs` and `ChipTabs` draw the selection at once (the selection is the state). What sits under them used to swap
 * between two frames, so a tap on "Perps" replaced a whole list with another and the eye lost its place. Wrap the
 * content in `<TabFade tab={value}>` and the new tab's content fades in over `duration.base` (180ms, the interaction
 * scale — it answers a tap). The content the screen opened on does not fade: it arrives with the screen's `<Rise>`.
 *
 * Opacity only, and the content takes touches from its first frame, so nothing waits on the fade. The wrapper is keyed
 * by the tab, so what is inside it mounts fresh for each tab — use it around content that is per-tab anyway.
 *
 * Under reduced motion the new content is simply there.
 */
import React, { createContext, useEffect, useState } from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { duration, timing, useReducedMotion } from './motion';

/**
 * True inside content that arrived by a change of tab. A `<ListRise>` there starts at once instead of waiting for its
 * screen's beat (`from`): the screen arrived long ago, and the rows are answering a tap.
 */
export const TabChanged = createContext(false);

export interface TabFadeProps {
  /** The selected tab. A change fades the new content in. */
  tab: string;
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function TabFade({ tab, children, style }: TabFadeProps) {
  /*
   * The tab the screen opened on does not fade: the screen's own arrival covers it. Once the tab has changed, every
   * tab fades in, the first one included when it is chosen again. Derived during render (React's pattern for state
   * that follows a prop), so the new tab's first frame already knows to start transparent.
   */
  const [first] = useState(tab);
  const [changed, setChanged] = useState(false);
  if (!changed && tab !== first) setChanged(true);
  const fades = changed || tab !== first;
  return (
    <Fade key={tab} fades={fades} style={style}>
      {children}
    </Fade>
  );
}

function Fade({ fades, children, style }: { fades: boolean; children?: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const [arrives] = useState(fades);
  const shown = useSharedValue(arrives ? 0 : 1);

  useEffect(() => {
    if (arrives) shown.value = withTiming(1, { ...timing(duration.base, reduced), reduceMotion: ReduceMotion.System });
  }, [arrives, reduced, shown]);

  const fading = useAnimatedStyle(() => ({ opacity: shown.value }));

  return (
    <Animated.View style={[style, fading]}>
      <TabChanged.Provider value={arrives}>{children}</TabChanged.Provider>
    </Animated.View>
  );
}
