/**
 * XORR's tab icons (2026-11-19, after Clashy v2's 3D tab bar, at Nick's ask that XORR match it): one glass set made with
 * ChatGPT in the app's frosted-lavender-and-chrome style (a house, rising bars, the agent's face), each with a muted copy
 * (desaturated and dimmed) for the tabs that are not open. The open tab's icon sits a little larger and higher, drawn that
 * way rather than animated: the tab bar's motion stays the drawer and the selection mark (src/qa/audit.test.ts §13.6).
 */
import React from 'react';
import { Image, View } from 'react-native';

export type TabGlyphName = 'home' | 'markets' | 'agents';

const ON: Record<TabGlyphName, number> = {
  home: require('../../assets/art/icons/tab-home.png'),
  markets: require('../../assets/art/icons/tab-markets.png'),
  agents: require('../../assets/art/icons/tab-agents.png'),
};
const OFF: Record<TabGlyphName, number> = {
  home: require('../../assets/art/icons/tab-home-off.png'),
  markets: require('../../assets/art/icons/tab-markets-off.png'),
  agents: require('../../assets/art/icons/tab-agents-off.png'),
};

export function TabGlyph({ name, on, size = 30 }: { name: TabGlyphName; on: boolean; size?: number }) {
  const drawn = on ? Math.round(size * 1.12) : size;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Image
        source={on ? ON[name] : OFF[name]}
        style={{ width: drawn, height: drawn, transform: [{ translateY: on ? -2 : 0 }] }}
        resizeMode="contain"
        accessibilityIgnoresInvertColors
      />
    </View>
  );
}
