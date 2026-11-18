/** Four destinations; legacy URLs remain registered for links and notifications. */
import { useCrewUnread } from '@/crew/CallWatcher';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Tabs, usePathname, useRouter } from 'expo-router';
import { TabBar, colors } from '@/ui';
import { useChatDrawer } from '@/chat/chatDrawer';
import { useThread } from '@/bot/thread';
import { useVoice } from '@/chat/voice';
import { activeTab } from '@/nav/shell';
import { useDesktopWindow } from '@/desktop/useDesktop';
import { QuickActions } from '@/shell/QuickActions';

export default function TabsLayout() {
  const router = useRouter();
  const unread = useCrewUnread((s) => s.unread);
  const pathname = usePathname();
  const hidden = useChatDrawer((s) => s.raised);
  // The desktop's sidebar is the navigation there; the phone's tab bar is not drawn.
  const desktop = useDesktopWindow();
  const hydrate = useThread((s) => s.hydrate);
  const readVoice = useVoice((s) => s.read);
  const [plus, setPlus] = useState(false);
  useEffect(() => {
    void hydrate();
    void readVoice();
  }, [hydrate, readVoice]);
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Tabs
        // On a desktop window there is no tab bar at all: a hidden one still held its height under every page.
        tabBar={() =>
          desktop ? null : (
            <TabBar
              active={activeTab(pathname)}
              onHome={() => router.navigate('/')}
              onTrade={() => router.navigate('/trade')}
              onAgent={() => router.navigate('/agent')}
              agentBadge={unread ? String(Math.min(unread, 99)) : undefined}
              onYou={() => router.navigate('/you')}
              onPlus={() => setPlus(true)}
              hidden={hidden}
            />
          )
        }
        screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}
      >
        <Tabs.Screen name="index" />
        <Tabs.Screen name="trade" />
        <Tabs.Screen name="agent" />
        <Tabs.Screen name="you" />
        <Tabs.Screen name="more" options={{ href: null }} />
        <Tabs.Screen name="markets" options={{ href: null }} />
        <Tabs.Screen name="holdings" options={{ href: null }} />
        <Tabs.Screen name="bot" options={{ href: null }} />
        <Tabs.Screen name="pad" options={{ href: null }} />
      </Tabs>
      <QuickActions visible={plus} onClose={() => setPlus(false)} />
    </View>
  );
}

/**
 * expo-router renders this instead of the segment when a screen throws.
 *
 * Scoped to the segment rather than the root on purpose: a failing screen inside the tabs
 * keeps the tab bar, so the app stays navigable. A trading app that becomes a dead end because
 * a chart threw is the worst version of this.
 */
export { ScreenError as ErrorBoundary } from '@/errors/ErrorBoundary';
