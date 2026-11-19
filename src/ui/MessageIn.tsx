/**
 * MessageIn.tsx — a message arriving in an open room.
 *
 * A crew room, a DM or the agent's chat: when a message lands while the room is open — yours as you send it, theirs as
 * it comes in — it slides up `MESSAGE_RISE` (8pt) and fades in over `duration.base` (180ms) on the arrival curve. The
 * history the room opened with does NOT arrive: it was already there, and a thread of forty messages sliding in one
 * after another is a room performing its own scrollback.
 *
 * Which messages are new is decided by `useArrivals`, from the ids alone: the ids present when the room first had its
 * history are old for the life of the screen, and any other id is an arrival. No clock, so a slow phone, a skewed
 * server time or a long history cannot make the old ones move.
 *
 * Under reduced motion the message is simply there.
 */
import React, { useEffect, useState } from 'react';
import { type StyleProp, type ViewStyle } from 'react-native';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { arrival, duration, MESSAGE_RISE, useReducedMotion } from './motion';

/**
 * Which of a room's messages arrived after it opened. `ready` is when the room first has its history (the first read
 * landed, the thread was restored); the ids present then are the history. Before then nothing counts as new.
 */
export function useArrivals<Id extends string | number>(ids: readonly Id[], ready: boolean): (id: Id) => boolean {
  // Taken once, during the render where the history is first there (React's pattern for state that follows a prop).
  const [history, setHistory] = useState<ReadonlySet<Id> | null>(null);
  if (ready && history === null) setHistory(new Set(ids));
  return (id: Id) => history !== null && !history.has(id);
}

export interface MessageInProps {
  /** Did this message arrive while the room was open (`useArrivals`)? Read once, as the message mounts. */
  fresh: boolean;
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

export function MessageIn({ fresh, children, style }: MessageInProps) {
  const reduced = useReducedMotion();
  const [arrives] = useState(fresh);
  const progress = useSharedValue(arrives ? 0 : 1);

  useEffect(() => {
    if (arrives) {
      progress.value = withTiming(1, { ...arrival(duration.base, reduced), reduceMotion: ReduceMotion.System });
    }
  }, [arrives, reduced, progress]);

  const arriving = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * MESSAGE_RISE }],
  }));

  return <Animated.View style={[style, arriving]}>{children}</Animated.View>;
}
