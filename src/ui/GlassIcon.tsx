/**
 * XORR's glass row icons (2026-11-19): small 3D objects in the app's frosted-lavender-and-chrome style, made with ChatGPT
 * like the rest of the art, for the rows of You, Settings and other link lists (Clashy's rows each carry a 3D icon,
 * which is much of why it feels made rather than templated). Each is a 120px PNG drawn at row size.
 */
import React from 'react';
import { Image, type ImageSourcePropType } from 'react-native';

const ICONS = {
  bell: require('../../assets/art/icons/bell.png'),
  book: require('../../assets/art/icons/book.png'),
  chat: require('../../assets/art/icons/chat.png'),
  clock: require('../../assets/art/icons/clock.png'),
  compass: require('../../assets/art/icons/compass.png'),
  device: require('../../assets/art/icons/device.png'),
  document: require('../../assets/art/icons/document.png'),
  door: require('../../assets/art/icons/door.png'),
  gauge: require('../../assets/art/icons/gauge.png'),
  gear: require('../../assets/art/icons/gear.png'),
  gem: require('../../assets/art/icons/gem.png'),
  grid: require('../../assets/art/icons/grid.png'),
  key: require('../../assets/art/icons/key.png'),
  lifebuoy: require('../../assets/art/icons/lifebuoy.png'),
  lock: require('../../assets/art/icons/lock.png'),
  'medal-gold': require('../../assets/art/icons/medal-gold.png'),
  'medal-silver': require('../../assets/art/icons/medal-silver.png'),
  'medal-bronze': require('../../assets/art/icons/medal-bronze.png'),
  pie: require('../../assets/art/icons/pie.png'),
  pulse: require('../../assets/art/icons/pulse.png'),
  shield: require('../../assets/art/icons/shield.png'),
  star: require('../../assets/art/icons/star.png'),
  wallet: require('../../assets/art/icons/wallet.png'),
  warning: require('../../assets/art/icons/warning.png'),
} as const satisfies Record<string, ImageSourcePropType>;

export type GlassIconName = keyof typeof ICONS;

export function GlassIcon({ name, size = 28 }: { name: GlassIconName; size?: number }) {
  return <Image source={ICONS[name]} style={{ width: size, height: size }} resizeMode="contain" accessibilityIgnoresInvertColors />;
}
