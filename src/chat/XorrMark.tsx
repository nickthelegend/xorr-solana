/**
 * xorr's mark as the room's avatar: the app's logo mark (`src/ui/XorrLogo.tsx`) with the room's shadow under it.
 *
 * Until 2026-11-18 this was its own plum-on-pearl drawing with a green point. The purple theme has one mark everywhere,
 * and green belongs to the wordmark's dot alone.
 */
import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { XorrLogo } from '@/ui/XorrLogo';
import { chatShadow } from './theme';

export function XorrMark({ size = 40, style }: { size?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ width: size, height: size, borderRadius: size / 2, boxShadow: chatShadow }, style]}>
      <XorrLogo size={size} label="XORR" />
    </View>
  );
}
