/**
 * AgentMark — the XORR agent's face: the XORR logo mark (`XorrLogo.tsx`), so the agent and the brand are one mark.
 *
 * Since 2026-11-18 (the founder's purple theme) it is the lavender disc with the X in deep ink; the other two options
 * are kept as named exports below so the founder can switch. `live` adds the soft lavender glow used while the agent is
 * running; a paused agent's mark sits flat.
 */
import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { alpha, colors } from './tokens';
import { XORR_LOGO_OPTIONS, type XorrLogoOption } from './XorrLogo';

export { XorrLogo, XorrLogoLavender, XorrLogoNight, XorrLogoSplit, XORR_LOGO_OPTIONS } from './XorrLogo';
export type { XorrLogoOption } from './XorrLogo';

export function AgentMark({
  size = 44,
  live = false,
  option = 'lavender',
  style,
}: {
  size?: number;
  live?: boolean;
  /** Which logo option to draw. The default is the app's. */
  option?: XorrLogoOption;
  style?: StyleProp<ViewStyle>;
}) {
  const Mark = XORR_LOGO_OPTIONS[option];
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel="XORR agent"
      style={[
        { width: size, height: size, borderRadius: size / 2 },
        live ? { boxShadow: `0 0 ${Math.round(size / 3)}px ${alpha(colors.accent, 0.55)}` } : null,
        style,
      ]}
    >
      <Mark size={size} label="XORR agent" />
    </View>
  );
}
