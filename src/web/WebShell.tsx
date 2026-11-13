/**
 * The desktop web app's frame (2026-11-13): a collapsible sidebar with every destination, a top bar with the market
 * search (Cmd/Ctrl+K), the network and connection, the inbox bell and the account, and the agent docked at the right
 * edge of any page that opens it.
 *
 * Pages with a desktop layout of their own (`WIDE`) get the whole content area. Every other screen, a phone screen with
 * no desktop version yet, renders as a document page: the content area's full height, a readable 840px measure under the
 * desktop's own gutters and panel edge, never the phone's 480px rounded frame (2026-11-13). There `useDesktop()` answers
 * false and the screen draws its phone layout, so nothing that works on a phone breaks on a laptop. Signed out, or on the way in, the window is a split:
 * what xorr is on the left, the phone's own sign-in steps on the right.
 */
import React, { useEffect, useState } from 'react';
import { Platform, View, useWindowDimensions } from 'react-native';
import { usePathname, useRouter, type Href } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { Icon, type IconName } from '@/design/Icon';
import { useStore } from '@/state/store';
import { useAuth } from '@/auth/useAuth';
import { useChatDrawer } from '@/chat/chatDrawer';
import { useCrewUnread } from '@/crew/CallWatcher';
import { useExecutorReachable } from '@/net/Reachability';
import { chainLabel, testNetwork } from '@/chain';
import { PanelScope } from '@/desktop/useDesktop';
import { alpha, colors } from '@/ui';
import { toast } from '@/ui/Toast';
import { AgentDock } from './AgentDock';
import { CommandPalette } from './CommandPalette';
import { Hoverable, IconBtn, Kbd, WText, modKey } from './kit';
import { WebMark } from './Mark';
import { SignInSplit } from './SignInSplit';
import { isDialogPath } from './Dialog';
import { useWebUi } from './state';
import { wcolor, wradius, wsize, wspace } from './theme';

type NavItem = {
  label: string;
  href: string;
  icon: IconName;
  match: (p: string) => boolean;
  hint: string;
};

export const WEB_NAV: NavItem[] = [
  {
    label: 'Home',
    href: '/',
    icon: 'home',
    match: (p) => p === '/',
    hint: 'Balance, P&L and positions',
  },
  {
    label: 'Portfolio',
    href: '/portfolio',
    icon: 'activity',
    match: (p) => p === '/portfolio' || p.startsWith('/trades'),
    hint: 'Value over time, allocation, P&L and trade history',
  },
  {
    label: 'Trade',
    href: '/trade',
    icon: 'candles',
    match: (p) => p === '/trade' || p === '/venue-market' || p.startsWith('/memes'),
    hint: 'Stocks, perps and memes',
  },
  {
    label: 'Predict',
    href: '/predict',
    icon: 'target',
    match: (p) => p.startsWith('/predict'),
    hint: 'Prediction markets',
  },
  {
    label: 'Crews',
    href: '/crew',
    icon: 'users',
    match: (p) => p.startsWith('/crew'),
    hint: 'Rooms, calls and copies',
  },
  {
    label: 'Discover',
    href: '/discover',
    icon: 'compass',
    match: (p) => p === '/discover',
    hint: 'Movers across every market',
  },
  {
    label: 'Watchlist',
    href: '/watchlist',
    icon: 'star',
    match: (p) => p === '/watchlist',
    hint: 'Markets you starred',
  },
  {
    label: 'Agent',
    href: '/agent',
    icon: 'sparkle',
    match: (p) => p === '/agent' || p === '/agent-home' || p === '/bot' || p === '/strategies' || p === '/limits',
    hint: 'Ask the agent',
  },
  {
    label: 'Inbox',
    href: '/inbox',
    icon: 'inbox',
    match: (p) => p === '/inbox',
    hint: 'Calls, fired alerts and agent actions',
  },
  {
    label: 'Settings',
    href: '/settings',
    icon: 'gear',
    match: (p) => SETTINGS_PATHS.includes(p) || p.startsWith('/legal/'),
    hint: 'Wallet, notifications, alerts, invites',
  },
];

/** The screens that open as a section of the desktop Settings page (`src/web/settings`). */
const SETTINGS_PATHS = [
  '/settings',
  '/you',
  '/profile',
  '/notifications',
  '/alerts',
  '/invite',
  '/feedback',
  '/service-status',
];

/** The phone screens under `/agent/` that are not an agent's id. */
const AGENT_SUBSCREENS = ['basket', 'policy', 'risk', 'strategies', 'wallet'];

/** Paths whose screen draws a desktop layout of its own. A page joins this list in the change that gives it one. */
export const WIDE: ((p: string) => boolean)[] = [
  (p) => p === '/',
  (p) => SETTINGS_PATHS.includes(p),
  (p) => p === '/discover' || p === '/inbox' || p === '/watchlist' || p === '/portfolio',
  (p) => p === '/trades' || /^\/trades\/[^/]+$/.test(p),
  (p) => /^\/u\/[^/]+$/.test(p),
  (p) => p === '/trade',
  (p) => p === '/predict' || (/^\/predict\/[^/]+$/.test(p) && p !== '/predict/stats'),
  (p) => p === '/crew' || (/^\/crew\/[^/]+$/.test(p) && p !== '/crew/new'),
  (p) => p === '/agent',
  (p) => p === '/agent-home' || p === '/strategies' || p === '/limits',
  (p) => p === '/activity',
  (p) => p === '/safety' || p === '/delegation' || p === '/withdraw-everything',
  (p) => p === '/runs' || /^\/runs\/[^/]+$/.test(p),
  (p) => p === '/risk',
  (p) => p === '/stats',
  (p) => p === '/agent/new',
  // One agent; its phone-only sub-screens (`/agent/wallet`, `/agent/policy`, ...) keep the document frame.
  (p) => /^\/agent\/[^/]+$/.test(p) && !AGENT_SUBSCREENS.includes(p.slice('/agent/'.length)),
  (p) => /^\/legal\/[^/]+$/.test(p),
  // A dialog draws its own scrim over the page underneath, which keeps its own layout.
  isDialogPath,
];

function isOnboarding(p: string): boolean {
  return ['/welcome', '/wallet', '/goals', '/fund', '/delegate', '/proposal', '/beta'].includes(p);
}

/** A phone screen with no desktop layout reads at this measure: wide enough for a desk, never stretched. */
const DOC_WIDTH = 840;

const short = (a?: string) => (a ? `${a.slice(0, 4)}…${a.slice(-4)}` : '');

/**
 * The focus ring and the scrollbars, once, for the whole desktop document. A keyboard user sees a 2px lavender ring on
 * whatever has focus; a pointer click shows none (`:focus-visible`).
 */
function useDesktopCss() {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const el = document.createElement('style');
    el.setAttribute('data-xorr-desktop', '');
    el.textContent = `
      [tabindex]:focus-visible, button:focus-visible, a:focus-visible {
        outline: 2px solid ${wcolor.focus} !important; outline-offset: 2px !important;
      }
      [tabindex]:focus:not(:focus-visible) { outline: none !important; }
      /* A text field shows its caret; its frame takes the ring colour instead of a second outline around it. */
      input:focus, textarea:focus { outline: none !important; border-color: ${wcolor.focus} !important; }
      div:has(> input:focus-visible), div:has(> textarea:focus-visible) { border-color: ${wcolor.focus} !important; }
      * { scrollbar-width: thin; scrollbar-color: ${alpha(colors.ink, 0.14)} transparent; }
      *::-webkit-scrollbar { width: 8px; height: 8px; }
      *::-webkit-scrollbar-thumb { background: ${alpha(colors.ink, 0.12)}; border-radius: 8px; }
      *::-webkit-scrollbar-track { background: transparent; }
    `;
    document.head.appendChild(el);
    return () => el.remove();
  }, []);
}

/** Cmd/Ctrl+K opens the palette; Cmd/Ctrl+\ folds the sidebar; "/" focuses search when nothing is being typed. */
function useShortcuts() {
  const setPalette = useWebUi((s) => s.setPalette);
  const toggleSidebar = useWebUi((s) => s.toggleSidebar);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const typing = /input|textarea/i.test((e.target as HTMLElement | null)?.tagName ?? '');
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPalette(!useWebUi.getState().palette);
      } else if (mod && e.key === '\\') {
        e.preventDefault();
        toggleSidebar();
      } else if (!mod && !typing && e.key === '/') {
        e.preventDefault();
        setPalette(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setPalette, toggleSidebar]);
}

export function WebShell({ children }: { children: React.ReactNode }) {
  const path = usePathname() || '/';
  const wallet = useStore((s) => s.wallet);
  const chatOpen = useChatDrawer((s) => s.open);
  useDesktopCss();
  useShortcuts();

  if (isOnboarding(path) || !wallet) return <SignInSplit>{children}</SignInSplit>;

  const wide = WIDE.some((m) => m(path));
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: wcolor.page }}>
      <Sidebar path={path} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <TopBar />
        <View style={{ flex: 1, minHeight: 0, flexDirection: 'row' }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            {wide ? (
              children
            ) : (
              <View
                style={{
                  flex: 1,
                  alignItems: 'center',
                  paddingHorizontal: wspace.x6,
                  paddingTop: wspace.x5,
                }}
              >
                <View
                  style={{
                    flex: 1,
                    width: '100%',
                    maxWidth: DOC_WIDTH,
                    borderTopLeftRadius: wradius.panel,
                    borderTopRightRadius: wradius.panel,
                    overflow: 'hidden',
                    backgroundColor: colors.bg,
                    borderWidth: 1,
                    borderBottomWidth: 0,
                    borderColor: wcolor.border,
                  }}
                >
                  <PanelScope value>{children}</PanelScope>
                </View>
              </View>
            )}
          </View>
          {/* On the agent's own page the conversation is the page, so the dock stays shut there. */}
          {chatOpen && path !== '/agent' ? <AgentDock /> : null}
        </View>
      </View>
      <CommandPalette />
    </View>
  );
}

/* ------------------------------------------------------------------ sidebar */

function Sidebar({ path }: { path: string }) {
  const router = useRouter();
  // Folded by choice, or by a window under 1360px where the terminal needs the width; there the expand button opens it
  // for this visit without changing the saved choice.
  const chosen = useWebUi((s) => s.sidebarCollapsed);
  const toggleChosen = useWebUi((s) => s.toggleSidebar);
  const { width } = useWindowDimensions();
  // The docked agent takes 400px: under 1600 the sidebar folds while it is open, so the page keeps its room.
  const dockOpen = useChatDrawer((s) => s.open);
  const narrow = width < 1360 || (dockOpen && width < 1600);
  const [openHere, setOpenHere] = useState(false);
  const collapsed = narrow ? !openHere : chosen;
  const toggle = narrow ? () => setOpenHere(!openHere) : toggleChosen;
  const unread = useCrewUnread((s) => s.unread);
  const w = collapsed ? wsize.sidebarCollapsed : wsize.sidebar;
  return (
    <View
      role="navigation"
      accessibilityLabel="Main"
      style={{
        width: w,
        backgroundColor: wcolor.rail,
        borderRightWidth: 1,
        borderRightColor: wcolor.border,
        paddingHorizontal: wspace.x3,
        paddingBottom: wspace.x3,
        zIndex: 20,
      }}
    >
      <View
        style={{
          height: wsize.topbar,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: collapsed ? 'center' : 'space-between',
          paddingHorizontal: collapsed ? 0 : wspace.x1,
        }}
      >
        <Hoverable
          accessibilityRole="link"
          accessibilityLabel="xorr home"
          onPress={() => router.navigate('/')}
          hoverStyle={{ opacity: 0.85 }}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: wspace.x2 + 2,
            borderRadius: wradius.control,
          }}
        >
          <WebMark size={28} />
          {collapsed ? null : (
            <WText role="title" style={{ fontSize: 18, letterSpacing: -0.3 }}>
              xorr
            </WText>
          )}
        </Hoverable>
        {collapsed ? null : (
          <IconBtn
            icon="sidebar"
            label={`Collapse sidebar (${modKey} \\)`}
            onPress={toggle}
            size={28}
            tooltipSide="right"
          />
        )}
      </View>
      <View style={{ gap: 2, marginTop: wspace.x2 }}>
        {WEB_NAV.map((item) => (
          <NavLink
            key={item.href}
            item={item}
            active={item.match(path)}
            collapsed={collapsed}
            badge={item.href === '/inbox' ? unread : 0}
            onPress={() => router.navigate(item.href as Href)}
          />
        ))}
      </View>
      <View style={{ flex: 1 }} />
      {collapsed ? (
        <View style={{ alignItems: 'center' }}>
          <IconBtn
            icon="sidebar"
            label={`Expand sidebar (${modKey} \\)`}
            onPress={toggle}
            tooltipSide="right"
          />
        </View>
      ) : (
        <View
          style={{
            gap: wspace.x2,
            padding: wspace.x3,
            borderRadius: wradius.panel,
            borderWidth: 1,
            borderColor: wcolor.border,
            backgroundColor: alpha(colors.ink, 0.02),
          }}
        >
          <WText role="smallStrong">Ask the agent anything</WText>
          <WText role="micro" color={colors.ink50}>
            It reads live markets and your positions. It never places a trade for you.
          </WText>
          <Hoverable
            accessibilityRole="button"
            accessibilityLabel="Open the agent panel"
            onPress={() => useChatDrawer.getState().show()}
            hoverStyle={{ backgroundColor: wcolor.hoverStrong }}
            style={{
              height: 28,
              borderRadius: wradius.control,
              backgroundColor: wcolor.hover,
              borderWidth: 1,
              borderColor: wcolor.borderStrong,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              gap: wspace.x2,
            }}
          >
            <Icon name="sparkle" size={13} color={colors.brandLavender} />
            <WText role="smallStrong">Open agent</WText>
          </Hoverable>
        </View>
      )}
    </View>
  );
}

function NavLink({
  item,
  active,
  collapsed,
  badge,
  onPress,
}: {
  item: NavItem;
  active: boolean;
  collapsed: boolean;
  badge: number;
  onPress: () => void;
}) {
  return (
    <Hoverable
      accessibilityRole="link"
      accessibilityLabel={badge ? `${item.label}, ${badge} new` : item.label}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      tooltip={collapsed ? item.label : undefined}
      tooltipSide="right"
      hoverStyle={active ? null : { backgroundColor: wcolor.hover }}
      style={{
        height: 36,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: collapsed ? 'center' : 'flex-start',
        gap: wspace.x3,
        paddingHorizontal: collapsed ? 0 : wspace.x3,
        borderRadius: wradius.control,
        backgroundColor: active ? wcolor.selected : 'transparent',
      }}
    >
      {active ? (
        <View
          style={{
            position: 'absolute',
            left: collapsed ? -wspace.x3 : -wspace.x3,
            top: 9,
            bottom: 9,
            width: 3,
            borderTopRightRadius: 3,
            borderBottomRightRadius: 3,
            backgroundColor: colors.brandLavender,
          }}
        />
      ) : null}
      <Icon name={item.icon} size={17} color={active ? colors.ink : colors.ink55} />
      {collapsed ? null : (
        <WText role="nav" color={active ? colors.ink : colors.ink65} style={{ flex: 1 }}>
          {item.label}
        </WText>
      )}
      {badge ? (
        collapsed ? (
          <View
            style={{
              position: 'absolute',
              top: 6,
              right: 10,
              width: 7,
              height: 7,
              borderRadius: 4,
              backgroundColor: colors.accent,
            }}
          />
        ) : (
          <View
            style={{
              minWidth: 18,
              height: 18,
              paddingHorizontal: 5,
              borderRadius: 9,
              backgroundColor: colors.accent,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <WText role="micro" color={colors.accentInk}>
              {badge > 99 ? '99+' : badge}
            </WText>
          </View>
        )
      ) : null}
    </Hoverable>
  );
}

/* ------------------------------------------------------------------ top bar */

function TopBar() {
  const router = useRouter();
  const setPalette = useWebUi((s) => s.setPalette);
  const unread = useCrewUnread((s) => s.unread);
  const chatOpen = useChatDrawer((s) => s.open);
  return (
    <View
      style={{
        height: wsize.topbar,
        flexDirection: 'row',
        alignItems: 'center',
        gap: wspace.x2,
        paddingHorizontal: wspace.x5,
        borderBottomWidth: 1,
        borderBottomColor: wcolor.border,
        backgroundColor: wcolor.page,
        zIndex: 15,
      }}
    >
      <Hoverable
        testID="web-search"
        accessibilityRole="search"
        accessibilityLabel={`Search markets, ${modKey} K`}
        onPress={() => setPalette(true)}
        hoverStyle={{ borderColor: colors.pending }}
        style={{
          width: 380,
          maxWidth: '40%',
          height: wsize.control + 2,
          flexDirection: 'row',
          alignItems: 'center',
          gap: wspace.x2,
          paddingLeft: wspace.x3,
          paddingRight: wspace.x2,
          borderRadius: wradius.control,
          backgroundColor: colors.inputBg,
          borderWidth: 1,
          borderColor: colors.inputBorder,
        }}
      >
        <Icon name="search" size={15} color={colors.ink45} />
        <WText role="body" color={colors.ink40} style={{ flex: 1 }} numberOfLines={1}>
          Search stocks, perps, memes, pages
        </WText>
        <Kbd>{modKey === 'Cmd' ? 'Cmd K' : 'Ctrl K'}</Kbd>
      </Hoverable>
      <View style={{ flex: 1 }} />
      <StatusPill />
      <IconBtn
        icon="sparkle"
        label={chatOpen ? 'Close the agent' : 'Ask the agent'}
        active={chatOpen}
        onPress={() =>
          chatOpen ? useChatDrawer.getState().hide() : useChatDrawer.getState().show()
        }
      />
      <IconBtn
        icon="bell"
        label="Inbox"
        badge={unread}
        onPress={() => router.navigate('/inbox')}
        testID="web-bell"
      />
      <Hoverable
        accessibilityRole="button"
        accessibilityLabel="Deposit"
        onPress={() => router.push('/deposit')}
        hoverStyle={{ opacity: 0.92 }}
        style={{
          height: wsize.control,
          paddingHorizontal: wspace.x3 + 2,
          borderRadius: wradius.control,
          backgroundColor: colors.accent,
          flexDirection: 'row',
          alignItems: 'center',
          gap: wspace.x2,
          marginLeft: wspace.x1,
        }}
      >
        <Icon name="plus" size={14} color={colors.accentInk} strokeWidth={2.2} />
        <WText role="smallStrong" color={colors.accentInk}>
          Deposit
        </WText>
      </Hoverable>
      <AccountMenu />
    </View>
  );
}

/** The network this build talks to and whether the server is answering, in one pill. */
function StatusPill() {
  const reachable = useExecutorReachable();
  const tone = !reachable ? colors.down : testNetwork ? colors.warn : colors.brandMint;
  return (
    <View
      accessibilityRole="text"
      accessibilityLabel={`${chainLabel}${testNetwork ? ', test network' : ''}. ${reachable ? 'Connected' : 'Server not reachable'}`}
      style={{
        height: 28,
        flexDirection: 'row',
        alignItems: 'center',
        gap: wspace.x2,
        paddingHorizontal: wspace.x3,
        borderRadius: wradius.full,
        borderWidth: 1,
        borderColor: wcolor.border,
        backgroundColor: alpha(tone, 0.08),
        marginRight: wspace.x1,
      }}
    >
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: tone }} />
      <WText role="smallStrong" color={colors.ink70}>
        {chainLabel}
      </WText>
      <View style={{ width: 1, height: 12, backgroundColor: wcolor.borderStrong }} />
      <WText role="small" color={reachable ? colors.ink50 : colors.down}>
        {reachable ? 'Connected' : 'Reconnecting'}
      </WText>
    </View>
  );
}

function AccountMenu() {
  const router = useRouter();
  const wallet = useStore((s) => s.wallet);
  const { logout } = useAuth();
  const [open, setOpen] = useState(false);
  const go = (href: Href) => {
    setOpen(false);
    router.push(href);
  };
  const items: { label: string; icon: IconName; onPress: () => void; tone?: string }[] = [
    {
      label: 'Copy address',
      icon: 'copy',
      onPress: async () => {
        setOpen(false);
        if (!wallet?.address) return;
        await Clipboard.setStringAsync(wallet.address);
        toast.success('Address copied');
      },
    },
    {
      label: 'Trader profile',
      icon: 'assets',
      onPress: () => go((wallet?.address ? `/u/${wallet.address}` : '/profile') as Href),
    },
    { label: 'Send', icon: 'send', onPress: () => go('/send') },
    { label: 'Activity', icon: 'activity', onPress: () => go('/activity') },
    { label: 'Invite friends', icon: 'users', onPress: () => go('/invite') },
    { label: 'Settings', icon: 'gear', onPress: () => go('/settings') },
    {
      label: 'Sign out',
      icon: 'back',
      tone: colors.down,
      onPress: () => {
        setOpen(false);
        void logout();
      },
    },
  ];
  return (
    <View style={{ zIndex: 30 }}>
      <Hoverable
        accessibilityRole="button"
        accessibilityLabel={`Account ${short(wallet?.address)}`}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        hoverStyle={{ backgroundColor: colors.controlPress }}
        style={{
          height: wsize.control,
          flexDirection: 'row',
          alignItems: 'center',
          gap: wspace.x2,
          paddingLeft: 3,
          paddingRight: wspace.x2 + 2,
          borderRadius: wradius.control,
          backgroundColor: colors.control,
          borderWidth: 1,
          borderColor: wcolor.borderStrong,
        }}
      >
        <View
          style={{
            width: 24,
            height: 24,
            borderRadius: 6,
            backgroundColor: wcolor.brandSoft,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <WText role="micro" color={colors.brandLavender} style={{ fontSize: 10 }}>
            {(wallet?.address ?? '??').slice(0, 2).toUpperCase()}
          </WText>
        </View>
        <WText role="smallStrong" color={colors.ink70} figure="market">
          {short(wallet?.address)}
        </WText>
        <View style={{ transform: [{ rotate: open ? '-90deg' : '90deg' }] }}>
          <Icon name="chevron" size={11} color={colors.ink45} strokeWidth={2.2} />
        </View>
      </Hoverable>
      {open ? (
        <>
          <Hoverable
            accessibilityRole="button"
            accessibilityLabel="Close account menu"
            onPress={() => setOpen(false)}
            hoverStyle={null}
            style={{ position: 'fixed', inset: 0, zIndex: 1 } as never}
          />
          <View
            accessibilityRole="menu"
            style={
              {
                position: 'absolute',
                top: wsize.control + 6,
                right: 0,
                width: 220,
                zIndex: 2,
                padding: wspace.x1 + 2,
                borderRadius: wradius.panel,
                backgroundColor: colors.surfaceAlt,
                borderWidth: 1,
                borderColor: wcolor.borderStrong,
                boxShadow: `0px 16px 40px ${alpha(colors.bg, 0.6)}`,
              } as never
            }
          >
            <View style={{ paddingHorizontal: wspace.x2 + 2, paddingVertical: wspace.x2 }}>
              <WText role="micro" color={colors.ink45}>
                Signed in as
              </WText>
              <WText role="smallStrong" figure="market" numberOfLines={1}>
                {short(wallet?.address)}
              </WText>
            </View>
            <View style={{ height: 1, backgroundColor: colors.hairline, marginVertical: 2 }} />
            {items.map((it) => (
              <Hoverable
                key={it.label}
                accessibilityRole="menuitem"
                accessibilityLabel={it.label}
                onPress={it.onPress}
                style={{
                  height: 32,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: wspace.x2 + 2,
                  paddingHorizontal: wspace.x2 + 2,
                  borderRadius: wradius.chip,
                }}
              >
                <Icon name={it.icon} size={14} color={it.tone ?? colors.ink55} />
                <WText role="body" color={it.tone ?? colors.ink}>
                  {it.label}
                </WText>
              </Hoverable>
            ))}
          </View>
        </>
      ) : null}
    </View>
  );
}
