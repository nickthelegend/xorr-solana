/**
 * Root layout. animations.md: "Screen transitions — use the platform default push/present.
 * Don't author custom ones."
 */
import { PadSession } from '@/pad/usePad';
import React, { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { Stack, router, usePathname } from 'expo-router';
import { hiddenOn, solanaRedirect } from '@/nav/solanaRoutes';
import { useFonts } from 'expo-font';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { ToastHost } from '@/ui/Toast';
import { TourOverlay } from '@/tour/TourOverlay';
import { CallWatcher } from '@/crew/CallWatcher';
import { BetaGuard } from '@/beta/BetaGuard';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppPrivyProvider } from '@/auth/PrivyProvider';
import { PhoneFrame, THEME_MODE, colors, useReducedMotion } from '@/ui';
import { WebShell } from '@/web/WebShell';
import { useDesktop, useDesktopWindow } from '@/desktop/useDesktop';
import { DIALOG_ROUTES, PHONE_PRESENTATION } from '@/web/Dialog';
import { useRegisterDevice } from '@/notifications/useRegisterDevice';
import { useNotificationRoute } from '@/notifications/useNotificationRoute';
import { useAgentTradeAlerts } from '@/notifications/useAgentTradeAlerts';
import { useHydrateWallet } from '@/wallet/useHydrateWallet';
import { useHydrateDelegation } from '@/wallet/useHydrateDelegation';
import { ReachabilityProvider } from '@/net/Reachability';
import { isPublicStatsPage } from '@/data/pmammStats';
import { ChatSheet } from '@/chat/ChatSheet';
import { useChatDrawer } from '@/chat/chatDrawer';
import { useWatchlist } from '@/watch/watchlist';
import { useStore } from '@/state/store';

/*
 * The page under the app is the app's black on the web (2026-10-01). Expo's page leaves html and body unpainted, so an
 * overscroll — Safari's rubber band on a phone, or a focus that scrolls the document — showed white behind it.
 */
if (Platform.OS === 'web' && typeof document !== 'undefined') {
  document.documentElement.style.backgroundColor = colors.bg;
  document.body.style.backgroundColor = colors.bg;
}

/**
 * Hold the splash until the typefaces are ready.
 *
 * At module scope on purpose: it has to run before the first render, and it used to sit
 * between the imports, which is both a lint error and a real hazard — a bundler is free to
 * hoist imports above it, and then the splash hides before the call lands.
 */
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

/**
 * Files this device's push token against the signed-in wallet.
 *
 * A component rather than a hook call in RootLayout so it sits INSIDE the Privy provider — the
 * wallet it keys on does not exist above it. Renders nothing.
 */
/** Reads the signed-in account's watchlist once, so every star on phone and desktop draws from the same list. */
function WatchlistSync() {
  const address = useStore((s) => s.wallet?.address);
  useEffect(() => {
    void useWatchlist.getState().load(address);
  }, [address]);
  return null;
}

function DeviceRegistration() {
  useRegisterDevice();
  return null;
}

/**
 * A banner when a hired agent trades, fired by the app itself (2026-09-26).
 *
 * The executor's push cannot reach this build — no APNs credentials — so while the app is open it watches the same
 * `/agents/last-look` Home does and posts a local notification for a trade it has not seen. Beside DeviceRegistration
 * for the same reason: it keys on the signed-in wallet. Renders nothing.
 */
function AgentTradeAlerts() {
  useAgentTradeAlerts();
  return null;
}

/**
 * A tapped notification opens the thing it is about — PLAN.md 10.10.
 *
 * `push.ts` has always attached a route to every message and nothing ever read it, so a tap opened
 * the app wherever it had last been left: "A trade was stopped" landed on the home screen, and
 * finding out which trade was the user's problem. `useNotificationRoute` handles both the cold tap
 * that launched the app and the warm one that arrived while it was open.
 *
 * At the root and inside the Stack's provider, because it navigates: a hook that pushes a route
 * needs a router, and the router does not exist above `<Stack>`.
 */
/**
 * On the Solana build, a Base-only screen is never drawn: its route is replaced with its Solana counterpart or with
 * `/not-here` before it can read the wrong chain (`src/nav/solanaRoutes.ts`).
 */
function SolanaRouteGuard() {
  const path = usePathname();
  useEffect(() => {
    const to = solanaRedirect(path);
    if (to && to !== path) router.replace(to as never);
  }, [path]);
  return null;
}

/**
 * A screen this build does not have is not mounted while the guard above navigates away (2026-09-20).
 *
 * That guard redirects in an effect, which runs AFTER the screen has mounted and started its own reads: `/judge` put a
 * 400 in the network tab on its way out, asking the executor about a Base-only screen. Hidden routes render nothing for
 * the frame or two the redirect takes. Routes that merely MOVE — `/swap` to the xStocks market — keep rendering, because
 * there the destination is the point and a blank flash would be the only thing the user saw.
 *
 * The hidden screen's body is blanked, not the navigator (2026-09-25). It used to unmount the whole Stack, and with no
 * navigator mounted the guard's `router.replace` had nothing to handle it: `/movers`, `/history`, `/compare` and the
 * rest opened a black screen with no title and no way back, forever, instead of reaching `/not-here`.
 */
function hiddenScreenLayout({ route, children }: { route: { name: string }; children: React.ReactElement }): React.ReactElement {
  return hiddenOn(`/${route.name}`) ? <></> : children;
}

function NotificationRouting() {
  useNotificationRoute();
  return null;
}

/**
 * Loads the signed-in user's wallet from the executor, wherever they entered the app.
 *
 * Mounted at the root because the alternative — populating it only in the onboarding flow, which
 * is what used to happen — meant the client forgot the user's wallet the moment they arrived any
 * other way. `/` redirects to onboarding on a missing wallet, so that was not a display bug: it
 * sent people with accounts, permissions and positions back through sign-up.
 *
 * Inside the Privy provider, for the same reason DeviceRegistration is: it keys on auth state.
 */
function WalletHydration() {
  useHydrateWallet();
  // The permission governing the user's money, read from the chain rather than remembered from
  // whichever screen last wrote it. See useHydrateDelegation.
  useHydrateDelegation();
  return null;
}

/**
 * The Messages drawer, over every screen.
 *
 * Mounted once, after the navigator and inside the frame, so it slides up over whatever screen is open —
 * the tab bar included — and is clipped to the phone column on a wide browser like everything else. It is
 * opened through `useChatDrawer`: by the tab bar's Messages button, and by the `/bot` route that pushes and
 * the briefing link to.
 */
function ChatDrawer() {
  const open = useChatDrawer((s) => s.open);
  const hide = useChatDrawer((s) => s.hide);
  return <ChatSheet open={open} onClose={hide} />;
}

export default function RootLayout() {
  const path = usePathname();
  /*
   * The public proof page is drawn without Privy only when the app OPENS on it. Once any other route has been shown,
   * its screens stay mounted under the stack and read Privy, so dropping the provider for an in-app visit to
   * /predict/stats took the whole app down with "Cannot read property 'isReady' of null".
   */
  const [sawPrivateRoute, setSawPrivateRoute] = useState(() => !isPublicStatsPage(path));
  if (!sawPrivateRoute && !isPublicStatsPage(path)) setSawPrivateRoute(true);
  /*
   * Hold the splash until the typefaces are in.
   *
   * Without this the app paints one frame in the platform's fallback face and then reflows when
   * Inter arrives — every heading jumps, which on a screen full of prices reads as the numbers
   * moving. The splash is already on screen; keeping it there for the extra beat costs nothing and
   * hides the swap entirely.
   */
  const [fontsLoaded] = useFonts({
    'Inter-Regular': require('../assets/fonts/Inter-Regular.ttf'),
    'Inter-Medium': require('../assets/fonts/Inter-Medium.ttf'),
    'Inter-SemiBold': require('../assets/fonts/Inter-SemiBold.ttf'),
    'Inter-Bold': require('../assets/fonts/Inter-Bold.ttf'),
    'Inter-ExtraBold': require('../assets/fonts/Inter-ExtraBold.ttf'),
    // The display face, for the wordmark only — as the design reference uses it.
    'Baloo2-Bold': require('../assets/fonts/Baloo2-Bold.ttf'),
    'Baloo2-ExtraBold': require('../assets/fonts/Baloo2-ExtraBold.ttf'),
  });

  useEffect(() => {
    if (fontsLoaded) void SplashScreen.hideAsync().catch(() => undefined);
  }, [fontsLoaded]);

  if (!fontsLoaded) return null;

  // A public proof page needs neither a wallet nor authenticated background effects.
  // Keep the real navigator so direct links and returning to Trade work normally.
  if (isPublicStatsPage(path) && !sawPrivateRoute) {
    return (
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
        <SafeAreaProvider>
          <StatusBar style={THEME_MODE === 'light' ? 'dark' : 'light'} />
          <AppRoutes />
        </SafeAreaProvider>
      </GestureHandlerRootView>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.bg }}>
      <AppPrivyProvider>
      <SafeAreaProvider>
        <ReachabilityProvider>
        <WalletHydration />
        <DeviceRegistration />
        <WatchlistSync />
        <AgentTradeAlerts />
        <PadSession />
        {/* The app is true-black by design; the OS theme never gets to change it. */}
        <StatusBar style={THEME_MODE === 'light' ? 'dark' : 'light'} />
        {/*
          Inside the frame, so the tab bar and the chat sheet are constrained with the content —
          both position themselves against their parent, and a per-screen fix would have left them
          spanning the whole window.
        */}
        <Frame overlay={<ChatDrawer />}>
        <AppRoutes />
        {/* After the Stack, so `useRouter` resolves against a mounted navigator. */}
        <NotificationRouting />
        <SolanaRouteGuard />
        {/* Closed beta: a signed-in account without an invite goes to /beta. Does nothing while the gate is off. */}
        <BetaGuard />
        <CallWatcher />
        <ToastHost />
        </Frame>
        </ReachabilityProvider>
        {/* The guided walkthrough (src/tour): over everything, the connection banner included, on phones only. */}
        <PhoneTour />
      </SafeAreaProvider>
      </AppPrivyProvider>
    </GestureHandlerRootView>
  );
}

/**
 * A browser window 1024px and wider gets the desktop web app (`src/web`): sidebar, top bar, desktop pages and the agent
 * docked at the right edge, which replaces the chat drawer there. Anything narrower keeps the phone layout in its column.
 */
function Frame({ children, overlay }: { children: React.ReactNode; overlay: React.ReactNode }) {
  const desktop = useDesktop();
  return desktop ? (
    <WebShell>{children}</WebShell>
  ) : (
    <PhoneFrame>
      {children}
      {overlay}
    </PhoneFrame>
  );
}

/** The walkthrough lives on the phone layout; a desktop window has its own shell and no tab bar to point at. */
function PhoneTour() {
  return useDesktop() ? null : <TourOverlay />;
}

/** The navigator itself, so a hidden route can render nothing while the guard navigates away. */
function AppRoutes() {
  const reduced = useReducedMotion();
  // A desktop window opens the short tasks as a dialog over the page they were asked from (`src/web/Dialog.tsx`).
  const desktopWindow = useDesktopWindow();
  return (
        <Stack
          screenLayout={hiddenScreenLayout}
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: colors.bg },
            animation: reduced ? 'none' : 'default',
          }}
        >
          <Stack.Screen name="(onboarding)" />
          <Stack.Screen name="(tabs)" />
          {/*
            A coin opens as a sheet over the screen you tapped it on — the reference video's move.
            Still the platform's own present, not a custom transition.
          */}
          <Stack.Screen name="asset/[symbol]" options={{ presentation: 'modal' }} />
          {/* The balance opens the portfolio, and the wallet header opens the profile — both as sheets. */}
          <Stack.Screen name="portfolio" options={{ presentation: 'modal' }} />
          <Stack.Screen name="profile" options={{ presentation: 'modal' }} />
          <Stack.Screen name="order/[symbol]" options={{ presentation: 'modal' }} />
          <Stack.Screen name="xstock/[symbol]" options={{ presentation: 'modal' }} />
          {/* A strategy from the research book opens over the list it was picked from. */}
          <Stack.Screen name="strategy-library/[id]" options={{ presentation: 'modal' }} />
          {/* Pre-IPO opens over the Stocks list it was reached from. */}
          <Stack.Screen name="pre-ipo" options={{ presentation: 'modal' }} />
          <Stack.Screen name="auto-close/[id]" options={{ presentation: 'modal' }} />
          {/* The reasons behind a trade rise over the trail row they belong to, not away from it: `explain/[seq]` is a
              sheet on a phone and a dialog on a desk, registered with the dialogs below. */}
          {/* The risk setting opens over the panel describing the behaviour it governs. */}
          <Stack.Screen name="agent/risk" options={{ presentation: 'modal' }} />
          {/* The basket, and how far it has drifted from what was asked for. */}
          <Stack.Screen name="agent/basket" options={{ presentation: 'modal' }} />
          <Stack.Screen name="bot/[id]/intro" options={{ presentation: 'modal' }} />
          <Stack.Screen name="bot/[id]/settings" options={{ presentation: 'modal' }} />
          <Stack.Screen name="agent/strategies" options={{ presentation: 'modal' }} />
          {/* Swap rises from the bottom, from the tab bar's centre: a sheet over the screen it was asked from. */}
          <Stack.Screen name="swap" options={{ presentation: 'modal' }} />
          {/* Find rises as a sheet over the screen you pulled down on (Clashy's search drawer, 2026-11-20). */}
          <Stack.Screen name="find" options={{ presentation: 'modal' }} />
          {DIALOG_ROUTES.map((name) => (
            <Stack.Screen
              key={name}
              name={name}
              options={
                desktopWindow
                  ? { presentation: 'transparentModal', animation: 'none', contentStyle: { backgroundColor: 'transparent' } }
                  : PHONE_PRESENTATION[name]
                    ? { presentation: PHONE_PRESENTATION[name] }
                    : {}
              }
            />
          ))}
        </Stack>
  );
}

/**
 * expo-router renders this instead of the segment when a screen throws.
 *
 * Scoped to the segment rather than the root on purpose: a failing screen inside the tabs keeps
 * the tab bar, so Safety — and the button that stops the bot — is still one tap away. A trading
 * app whose kill switch becomes unreachable because a chart threw is the worst version of this.
 */
export { ScreenError as ErrorBoundary } from '@/errors/ErrorBoundary';
