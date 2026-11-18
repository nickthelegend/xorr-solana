/**
 * XORR's Lottie animations (2026-11-19): the onboarding slides' art, made from the app's own 3D renders by
 * scripts/make-lottie.py and played by lottie-react-native.
 *
 * The player is a native view, so it plays only in a build that carries it (a dev client built after the package was
 * added). A build without it, a web build and reduced motion all show the still art the animation is made from, so the
 * slide never shows a blank or an "unimplemented component" box.
 */
import React from 'react';
import { Image, Platform, UIManager, View, type ImageSourcePropType } from 'react-native';
import { useReducedMotion } from './motion';

const FILES = {
  'agent-hello': require('../../assets/lottie/agent-hello.json'),
  'strategy-rise': require('../../assets/lottie/strategy-rise.json'),
  'keys-hold': require('../../assets/lottie/keys-hold.json'),
  'onb-agent': require('../../assets/lottie/onb-agent.json'),
  'onb-markets': require('../../assets/lottie/onb-markets.json'),
  'onb-copy': require('../../assets/lottie/onb-copy.json'),
  'onb-keys': require('../../assets/lottie/onb-keys.json'),
} as const;
const STILLS: Record<LottieName, ImageSourcePropType> = {
  'agent-hello': require('../../assets/art/agent-avatar.png'),
  'strategy-rise': require('../../assets/art/strategy-candles.png'),
  'keys-hold': require('../../assets/art/verified.png'),
  'onb-agent': require('../../assets/art/scenes/onb-agent.png'),
  'onb-markets': require('../../assets/art/scenes/onb-markets.png'),
  'onb-copy': require('../../assets/art/scenes/onb-copy.png'),
  'onb-keys': require('../../assets/art/scenes/onb-keys.png'),
};
export type LottieName = keyof typeof FILES;

/** Whether this build registered the native Lottie view. Read once: a build does not gain a native module at runtime. */
const NATIVE_LOTTIE = (() => {
  if (Platform.OS === 'web') return false;
  try {
    return UIManager.hasViewManagerConfig?.('LottieAnimationView') ?? false;
  } catch {
    return false;
  }
})();

/** `still` draws the frame without playing it: a slide off screen, so only the one in view runs its loop. */
export function Lottie({ name, size = 240, still = false }: { name: LottieName; size?: number; still?: boolean }) {
  const reduced = useReducedMotion();
  if (!NATIVE_LOTTIE || reduced || still) {
    return (
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        {/* The still sits a little inside the frame, where the animation's art sits. */}
        <Image source={STILLS[name]} style={{ width: size * 0.82, height: size * 0.82 }} resizeMode="contain" />
      </View>
    );
  }
  // Required only where the native view exists, so a build without it never loads the module.
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- loaded lazily on purpose (see above)
  const LottieView = require('lottie-react-native').default as React.ComponentType<{
    source: object;
    autoPlay?: boolean;
    loop?: boolean;
    style?: object;
  }>;
  return <LottieView source={FILES[name]} autoPlay loop style={{ width: size, height: size }} />;
}
