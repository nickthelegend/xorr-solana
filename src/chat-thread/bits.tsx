/**
 * What a chat message can be besides a text bubble (2026-11-21, after Clashy's chat-bits): a sticker, drawn without a
 * bubble; one to three emoji alone, drawn big; the pack sheet a sticker opens; and the doodle wallpaper behind it all.
 */
import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Defs, G, Path, Pattern, Rect } from 'react-native-svg';
import { packOf, rememberSticker, stickerById, type Sticker } from '@/stickers';
import { Press, Sheet, Text, arrival, colors, duration, radius, space, useReducedMotion } from '@/ui';

export const EMOJI_FONT = Platform.select({
  web: { fontFamily: '"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif' },
  default: {},
});

/** A sticker as a message: the art at full size, no bubble. A new one grows in; tap it to open its pack. */
export function StickerMsg({
  id,
  fresh,
  onPress,
  onLongPress,
  size,
}: {
  id: string;
  fresh?: boolean;
  onPress?: (s: Sticker) => void;
  onLongPress?: () => void;
  size?: number;
}) {
  const s = stickerById(id);
  const px = size ?? 148;
  const reduced = useReducedMotion();
  const [arrives] = useState(!!fresh);
  const k = useSharedValue(arrives ? 0 : 1);
  useEffect(() => {
    if (arrives) k.value = withTiming(1, { ...arrival(duration.slow, reduced), reduceMotion: ReduceMotion.System });
  }, [arrives, reduced, k]);
  const st = useAnimatedStyle(() => ({ opacity: k.value, transform: [{ scale: 0.6 + 0.4 * k.value }] }));
  if (!s) {
    // A pack this build does not have yet: say what it is rather than draw nothing.
    return (
      <Press onLongPress={onLongPress} delayLongPress={300} accessibilityRole="button" accessibilityLabel="Sticker">
        <View style={{ width: px, height: px * 0.5, borderRadius: radius.tile, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
          <Text variant="meta">Sticker</Text>
        </View>
      </Press>
    );
  }
  return (
    <Press accessibilityRole="button" accessibilityLabel={`${s.word} sticker`} onPress={() => onPress?.(s)} onLongPress={onLongPress} delayLongPress={300}>
      <Animated.View style={[{ width: px, height: px }, st]}>
        <Image source={s.src} style={{ width: px, height: px }} contentFit="contain" />
      </Animated.View>
    </Press>
  );
}

const JUMBO = [0, 56, 44, 36];
/** One to three emoji alone, drawn big. */
export function JumboEmoji({ text, n }: { text: string; n: number }) {
  const fs = JUMBO[n] ?? 36;
  return (
    <Text variant="body" style={{ fontSize: fs, lineHeight: Math.round(fs * 1.22), ...EMOJI_FONT }} allowFontScaling={false}>
      {text}
    </Text>
  );
}

/** A pack in a sheet: every sticker in it one tap to send, when the chat lets you send. */
export function PackSheet({ packId, onClose, onSend }: { packId: string | null; onClose: () => void; onSend?: (s: Sticker) => void }) {
  const p = packId ? packOf(packId) : undefined;
  const { width } = useWindowDimensions();
  const inner = Math.min(width, 560) - space.gutter * 2;
  const cols = inner >= 470 ? 5 : 4;
  const cell = Math.floor(inner / cols);
  return (
    <Sheet visible={!!p} onClose={onClose} title={p?.name} subtitle={p ? `${p.stickers.length} stickers · ${p.blurb}` : undefined}>
      {p ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {p.stickers.map((s) => (
            <Press
              key={s.id}
              disabled={!onSend}
              accessibilityRole="button"
              accessibilityLabel={`Send ${s.word} sticker`}
              onPress={() => {
                rememberSticker(s.id);
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onSend?.(s);
                onClose();
              }}
              style={{ width: cell, height: cell, padding: space.s4 }}
            >
              <Image source={s.src} style={{ flex: 1 }} contentFit="contain" />
            </Press>
          ))}
        </View>
      ) : null}
    </Sheet>
  );
}

/**
 * The wallpaper: a faint doodle of XORR things tiled behind the chat — candles, arrows up and down, the agent's ghost,
 * the X, a chart line, a coin and a spark — in white at under five percent, so it is felt more than seen.
 */
export function Wallpaper() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width="100%" height="100%">
        <Defs>
          <Pattern id="xorr-doodle" patternUnits="userSpaceOnUse" width={176} height={176}>
            <G stroke={colors.ink} strokeOpacity={0.05} strokeWidth={1.6} fill="none" strokeLinecap="round" strokeLinejoin="round">
              {/* Two candles. */}
              <Path d="M18 10v6M18 34v6M13 16h10v18H13z" />
              <Path d="M34 20v5M34 40v4M29 25h10v15H29z" />
              {/* The ghost: a dome, two eyes, the X on its belly. */}
              <Path d="M86 44V28a14 14 0 0 1 28 0v16c-2.4 2-4.6 2-7 0-2.4 2-4.6 2-7 0-2.4 2-4.6 2-7 0-2.4 2-4.6 2-7 0z" />
              <Path d="M95 25v4M105 25v4" />
              <Path d="M98 35l4 4M102 35l-4 4" />
              {/* Up arrow and down arrow. */}
              <Path d="M150 30V12M143 19l7-7 7 7" />
              <Path d="M60 76v18M53 87l7 7 7-7" />
              {/* The X mark. */}
              <Path d="M126 70l14 14M140 70l-14 14" strokeWidth={2.4} />
              {/* A chart line. */}
              <Path d="M14 128l12-10 9 6 15-16" />
              <Path d="M44 108h6v6" />
              {/* A coin. */}
              <Circle cx={100} cy={118} r={11} />
              <Path d="M100 112v12M96.5 115h5a2 2 0 0 1 0 4h-3a2 2 0 0 0 0 4h5" />
              {/* A spark. */}
              <Path d="M154 116v12M148 122h12M150 118l8 8M158 118l-8 8" strokeWidth={1.2} />
              {/* A third candle, and dots. */}
              <Path d="M64 146v5M64 166v4M59 151h10v15H59z" />
              <Circle cx={136} cy={156} r={2.5} />
              <Circle cx={30} cy={70} r={2} />
              <Circle cx={168} cy={92} r={2} />
            </G>
          </Pattern>
        </Defs>
        <Rect x={0} y={0} width="100%" height="100%" fill="url(#xorr-doodle)" />
      </Svg>
    </View>
  );
}
