/**
 * Settings on the desktop (2026-11-13): one page with the sections down the left and the chosen one on the right, the
 * way Stripe and Linear lay out account settings. Every phone screen that is a part of "you" opens here on a desktop
 * window at its own address — `/settings`, `/you` and `/profile` the account, `/notifications`, `/alerts`, `/invite`, `/feedback`
 * and `/service-status` — so a link, a reload and the back button all land on the same section.
 *
 * Each section reads what its phone screen reads, from the same endpoints, and says the same things when a read fails.
 */
import React, { useState } from 'react';
import { Linking, Platform, TextInput, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import Constants from 'expo-constants';
import { Icon, type IconName } from '@/design/Icon';
import { useAuth } from '@/auth/useAuth';
import { useStore } from '@/state/store';
import { repos } from '@/data';
import { api } from '@/data/api';
import { beta, type InviteCode } from '@/data/beta';
import { errorText } from '@/data/apiError';
import { system, type NotificationPref } from '@/data/system';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { useNow } from '@/state/useNow';
import { chainLabel, testNetwork } from '@/chain';
import { useAgentStatus } from '@/shell/AgentStatus';
import {
  FEEDBACK_LIMIT,
  feedbackProblem,
  inviteMessage,
  openInviteMessage,
  type FeedbackKind,
} from '@/beta/gate';
import { checkedAgo, headline, plainPart, type Tone } from '@/beta/status';
import { appCommit, shortCommit } from '@/version';
import type { Alert } from '@/data/types';
import { alpha, colors, typeScale } from '@/ui';
import { toast } from '@/ui/Toast';
import {
  Badge,
  Btn,
  Hoverable,
  Page,
  PageHead,
  Panel,
  SkeletonRows,
  TabStrip,
  WEmpty,
  WError,
  WSwitch,
  WText,
} from '../kit';
import { wcolor, wradius, wspace } from '../theme';

export type SettingsSection =
  | 'account'
  | 'notifications'
  | 'alerts'
  | 'invite'
  | 'feedback'
  | 'status'
  | 'legal';

const SECTIONS: { key: SettingsSection; label: string; icon: IconName; href: string }[] = [
  { key: 'account', label: 'Account', icon: 'assets', href: '/settings' },
  { key: 'notifications', label: 'Notifications', icon: 'bell', href: '/notifications' },
  { key: 'alerts', label: 'Price alerts', icon: 'target', href: '/alerts' },
  { key: 'invite', label: 'Invite friends', icon: 'users', href: '/invite' },
  { key: 'feedback', label: 'Send feedback', icon: 'chat', href: '/feedback' },
  { key: 'status', label: 'System status', icon: 'activity', href: '/service-status' },
  { key: 'legal', label: 'Legal', icon: 'shield', href: '/settings?section=legal' },
];

export function WebSettings({ section }: { section: SettingsSection }) {
  const router = useRouter();
  const current = SECTIONS.find((s) => s.key === section) ?? SECTIONS[0]!;
  return (
    <Page maxWidth={1180}>
      <PageHead title="Settings" sub="Your wallet, what reaches you, and the beta." />
      <View style={{ flexDirection: 'row', gap: wspace.x5, alignItems: 'flex-start' }}>
        <View role="navigation" accessibilityLabel="Settings sections" style={{ width: 220, gap: 2 }}>
          {SECTIONS.map((s) => {
            const on = s.key === current.key;
            return (
              <Hoverable
                key={s.key}
                accessibilityRole="link"
                accessibilityLabel={s.label}
                accessibilityState={{ selected: on }}
                onPress={() => router.replace(s.href as Href)}
                hoverStyle={on ? null : { backgroundColor: wcolor.hover }}
                style={{
                  height: 36,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: wspace.x3,
                  paddingHorizontal: wspace.x3,
                  borderRadius: wradius.control,
                  backgroundColor: on ? wcolor.selected : 'transparent',
                }}
              >
                <Icon name={s.icon} size={15} color={on ? colors.ink : colors.ink55} />
                <WText role="nav" color={on ? colors.ink : colors.ink65}>
                  {s.label}
                </WText>
              </Hoverable>
            );
          })}
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: wspace.x4 }}>
          {current.key === 'account' ? (
            <Account />
          ) : current.key === 'notifications' ? (
            <Notifications />
          ) : current.key === 'alerts' ? (
            <Alerts />
          ) : current.key === 'invite' ? (
            <Invite />
          ) : current.key === 'feedback' ? (
            <Feedback />
          ) : current.key === 'status' ? (
            <Status />
          ) : (
            <Legal />
          )}
        </View>
      </View>
    </Page>
  );
}

/** A label and its value or control, one line of a settings panel. */
function Line({
  label,
  detail,
  children,
  last,
}: {
  label: string;
  detail?: string;
  children?: React.ReactNode;
  last?: boolean;
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: wspace.x4,
        minHeight: 52,
        paddingVertical: wspace.x2,
        paddingHorizontal: wspace.x4,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: colors.hairline,
      }}
    >
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <WText role="bodyStrong">{label}</WText>
        {detail ? (
          <WText role="small" color={colors.ink50}>
            {detail}
          </WText>
        ) : null}
      </View>
      {children}
    </View>
  );
}

/* ------------------------------------------------------------------ account */

function Account() {
  const router = useRouter();
  const wallet = useAsync(() => repos.wallet.current(), []);
  const stored = useStore((s) => s.wallet);
  const address = wallet.data?.address ?? stored?.address;
  const hidden = useStore((s) => s.balancesHidden);
  const toggleHidden = useStore((s) => s.toggleBalancesHidden);
  const recoveryBackedUp = useStore((s) => s.recoveryBackedUp);
  const forgetAccount = useStore((s) => s.forgetAccount);
  const agent = useAgentStatus();
  const { logout } = useAuth();
  const [confirming, setConfirming] = useState(false);
  const [signOutError, setSignOutError] = useState<string>();

  async function signOut() {
    if (!confirming) {
      setConfirming(true);
      return;
    }
    setSignOutError(undefined);
    try {
      await logout();
      forgetAccount();
      router.replace('/welcome');
    } catch (e) {
      setConfirming(false);
      setSignOutError(errorText(e));
    }
  }

  return (
    <>
      <Panel title="Wallet" flush>
        <Line label="Address" detail={address ?? (wallet.error ? 'Could not be read' : 'Reading…')}>
          {address ? (
            <Btn
              size="sm"
              icon="copy"
              label="Copy"
              onPress={async () => {
                await Clipboard.setStringAsync(address);
                toast.success('Address copied');
              }}
            />
          ) : null}
        </Line>
        <Line
          label="Network"
          detail={testNetwork ? 'A test network: balances here are not real money.' : 'Solana mainnet.'}
        >
          <Badge label={chainLabel} tone={testNetwork ? 'warn' : 'live'} />
        </Line>
        <Line label="Trader profile" detail="Your public calls, copies and crews, as other members see them.">
          {address ? (
            <Btn size="sm" label="Open" onPress={() => router.push(`/u/${address}` as Href)} />
          ) : null}
        </Line>
        <Line label="Trade history" detail="Every order you sent, with its price, fee and transaction.">
          <Btn size="sm" icon="receipt" label="Open" onPress={() => router.push('/trades' as Href)} />
        </Line>
        <Line label="Activity" detail="Deposits, trades, agent runs and refusals, with CSV exports." last>
          <Btn size="sm" icon="activity" label="Open" onPress={() => router.push('/activity')} />
        </Line>
      </Panel>
      <Panel title="Agent and safety" flush>
        <Line
          label={`Agent ${agent.label.toLowerCase()}`}
          detail={
            agent.data?.standing === 'none'
              ? 'No limits set yet: the agent cannot trade until you set them.'
              : 'What it may spend, and the switch that stops it.'
          }
        >
          <Btn
            size="sm"
            label={agent.data?.standing === 'none' ? 'Set limits' : 'Open'}
            onPress={() => router.push('/agent-home')}
          />
        </Line>
        <Line
          label="Recovery"
          detail={recoveryBackedUp ? 'Backed up.' : 'Not reviewed yet. Make sure you can get back in.'}
          last
        >
          <Btn size="sm" label="Review" onPress={() => router.push('/recovery')} />
        </Line>
      </Panel>
      <Panel title="Display" flush>
        <Line label="Hide balances" detail="Mask your balances and P&L on every screen, for screen sharing." last>
          <WSwitch value={hidden} onChange={toggleHidden} label="Hide balances" />
        </Line>
      </Panel>
      <Panel title="Session" flush>
        <Line
          label={confirming ? 'Sign out of XORR?' : 'Sign out'}
          detail={
            signOutError ??
            'Ends this session on this device. Your wallet, positions and any agent limits are not touched.'
          }
          last
        >
          {confirming ? (
            <Btn size="sm" variant="ghost" label="Cancel" onPress={() => setConfirming(false)} />
          ) : null}
          <Btn size="sm" variant={confirming ? 'short' : 'secondary'} label="Sign out" onPress={() => void signOut()} />
        </Line>
      </Panel>
      <WText role="micro" color={colors.ink38}>
        {`XORR ${Constants.expoConfig?.version ?? ''}${appCommit ? ` (${shortCommit(appCommit)})` : ''}`}
      </WText>
    </>
  );
}

/* ------------------------------------------------------------------ notifications */

function Notifications() {
  const prefs = useAsync(() => system.notificationPrefs(), []);
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [saveError, setSaveError] = useState<string>();
  const enabled = (p: NotificationPref) => pending[p.kind] ?? p.enabled;
  async function save(p: NotificationPref, on: boolean) {
    setSaveError(undefined);
    setPending((s) => ({ ...s, [p.kind]: on }));
    try {
      await system.setNotificationPref(p.kind, on);
    } catch (e) {
      setPending((s) => {
        const next = { ...s };
        delete next[p.kind];
        return next;
      });
      setSaveError(`${p.label} was not saved: ${errorText(e)}`);
    }
  }
  return (
    <>
      <NoteBar
        icon="bell"
        text={
          Platform.OS === 'web'
            ? 'Pushes arrive on the XORR phone app. A browser cannot receive them, so open the app on your phone once to turn them on there. These switches choose what is sent.'
            : 'These switches choose which pushes this account is sent.'
        }
      />
      <Panel title="What interrupts you" flush>
        {prefs.error ? (
          <WError error={prefs.error} onRetry={prefs.reload} label="Notifications" />
        ) : prefs.loading ? (
          <SkeletonRows count={4} height={48} />
        ) : (
          (prefs.data ?? []).map((p, i, all) => (
            <Line key={p.kind} label={p.label} detail={p.detail} last={i === all.length - 1}>
              <WSwitch value={enabled(p)} onChange={(on) => void save(p, on)} label={p.label} />
            </Line>
          ))
        )}
      </Panel>
      {saveError ? (
        <WText role="small" color={colors.down}>
          {saveError}
        </WText>
      ) : null}
    </>
  );
}

/* ------------------------------------------------------------------ price alerts */

type FullAlert = Alert & {
  kind?: string;
  symbol?: string | null;
  enabled?: boolean;
};

function Alerts() {
  const router = useRouter();
  const list = useAsync(() => repos.alerts.list() as Promise<FullAlert[]>, []);
  useFreshOnReturn(list);
  const now = useNow(30_000);
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [gone, setGone] = useState<string[]>([]);
  const [problem, setProblem] = useState<string>();
  const rows = (list.data ?? []).filter((a) => !gone.includes(a.id));
  const on = (a: FullAlert) => pending[a.id] ?? a.enabled ?? a.default;

  async function toggle(a: FullAlert, next: boolean) {
    setProblem(undefined);
    setPending((s) => ({ ...s, [a.id]: next }));
    try {
      await repos.alerts.setEnabled(a.id, next);
    } catch (e) {
      setPending((s) => ({ ...s, [a.id]: !next }));
      setProblem(`${a.name} was not changed: ${errorText(e)}`);
    }
  }
  async function remove(a: FullAlert) {
    setProblem(undefined);
    setGone((g) => [...g, a.id]);
    try {
      await api.del(`/alerts/${encodeURIComponent(a.id)}`);
    } catch (e) {
      setGone((g) => g.filter((x) => x !== a.id));
      setProblem(`${a.name} was not deleted: ${errorText(e)}`);
    }
  }
  const when = (iso: string) => {
    const mins = Math.round((now - Date.parse(iso)) / 60_000);
    if (mins < 1) return 'just now';
    if (mins < 60) return `${mins}m ago`;
    if (mins < 1440) return `${Math.round(mins / 60)}h ago`;
    return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  };
  return (
    <>
      <Panel
        title={rows.length ? `${rows.filter(on).length} of ${rows.length} on` : 'Price alerts'}
        right={<Btn size="sm" icon="plus" label="New alert" onPress={() => router.push('/alerts/new')} />}
        flush
      >
        {list.error ? (
          <WError error={list.error} onRetry={list.reload} label="Alerts" />
        ) : list.loading && !list.data ? (
          <SkeletonRows count={3} height={48} />
        ) : !rows.length ? (
          <WEmpty
            icon="target"
            title="No alerts yet"
            body="Set one from any stock or perp with the bell, or here. It fires each time the price crosses your level, with the app closed, and never trades."
            action={{ label: 'New alert', icon: 'plus', onPress: () => router.push('/alerts/new') }}
          />
        ) : (
          rows.map((a, i) => (
            <Line
              key={a.id}
              label={a.name}
              detail={
                a.armed === false && a.lastFiredAt
                  ? `Went off ${when(a.lastFiredAt)} · quiet until the price comes back`
                  : a.fireCount && a.lastFiredAt
                    ? `Watching · last went off ${when(a.lastFiredAt)}`
                    : a.detail
              }
              last={i === rows.length - 1}
            >
              {a.armed === false && a.lastFiredAt ? <Badge label="Fired" tone="accent" /> : null}
              <WSwitch value={on(a)} onChange={(v) => void toggle(a, v)} label={a.name} />
              <Hoverable
                accessibilityRole="button"
                accessibilityLabel={`Delete ${a.name}`}
                tooltip="Delete"
                tooltipSide="left"
                onPress={() => void remove(a)}
                style={{ width: 28, height: 28, borderRadius: 6, alignItems: 'center', justifyContent: 'center' }}
              >
                <Icon name="close" size={13} color={colors.ink50} />
              </Hoverable>
            </Line>
          ))
        )}
      </Panel>
      {problem ? (
        <WText role="small" color={colors.down}>
          {problem}
        </WText>
      ) : null}
    </>
  );
}

/* ------------------------------------------------------------------ invite */

function Invite() {
  const router = useRouter();
  const me = useAsync(() => beta.me(), []);
  useFreshOnReturn(me);
  const d = me.data;
  const left = d ? d.codes.filter((c) => c.left > 0).length : 0;
  const copy = async (text: string, what: string) => {
    await Clipboard.setStringAsync(text);
    toast.success(what);
  };
  if (me.error && !d) return <WError error={me.error} onRetry={me.reload} label="Invites" />;
  if (!d) return <SkeletonRows count={3} height={56} />;
  if (!d.member)
    return (
      <Panel>
        <WEmpty
          icon="users"
          title={d.gate ? 'Join the beta first' : 'Anyone can join right now'}
          body={
            d.gate
              ? 'Once you are in, you get codes of your own to share here.'
              : 'XORR is open, so friends sign up without a code. If the beta closes again, your codes appear here.'
          }
          action={
            d.gate
              ? { label: 'Enter a code', onPress: () => router.push('/beta') }
              : { label: 'Copy an invite', icon: 'copy', onPress: () => void copy(openInviteMessage(), 'Invite copied') }
          }
        />
      </Panel>
    );
  return (
    <>
      <View style={{ flexDirection: 'row', gap: wspace.x4 }}>
        <Stat value={String(left)} label={left === 1 ? 'code left' : 'codes left'} />
        <Stat
          value={String(d.joinedFromMyCodes)}
          label={d.joinedFromMyCodes === 1 ? 'friend joined' : 'friends joined'}
        />
      </View>
      <Panel title="Your codes" flush>
        {d.codes.length === 0 ? (
          <WEmpty compact icon="users" title="No codes on your account yet" body="They appear here when the beta gives them out." />
        ) : (
          d.codes.map((c, i) => (
            <CodeLine key={c.code} code={c} last={i === d.codes.length - 1} onCopy={copy} />
          ))
        )}
      </Panel>
      <WText role="small" color={colors.ink50}>
        Each code lets one person in. Send it to someone you would trust with your feedback.
      </WText>
    </>
  );
}

function CodeLine({
  code,
  last,
  onCopy,
}: {
  code: InviteCode;
  last: boolean;
  onCopy: (text: string, what: string) => Promise<void>;
}) {
  const open = code.left > 0;
  const status = code.revoked
    ? 'Turned off'
    : !open
      ? code.joined > 0
        ? 'Used, a friend joined'
        : 'Used'
      : code.maxUses > 1
        ? `${code.left} of ${code.maxUses} uses left`
        : 'Not used yet';
  return (
    <Line label={code.display} detail={status} last={last}>
      {open ? (
        <>
          <Btn size="sm" icon="copy" label="Copy code" onPress={() => void onCopy(code.display, 'Code copied')} />
          <Btn
            size="sm"
            icon="send"
            label="Copy message"
            onPress={() => void onCopy(inviteMessage(code.code), 'Invite message copied')}
          />
        </>
      ) : (
        <Icon name="check" size={16} color={colors.ink45} />
      )}
    </Line>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <Panel style={{ flex: 1 }}>
      <WText role="price">{value}</WText>
      <WText role="small" color={colors.ink50}>
        {label}
      </WText>
    </Panel>
  );
}

/* ------------------------------------------------------------------ feedback */

const KINDS = [
  { value: 'bug', label: 'Bug' },
  { value: 'idea', label: 'Idea' },
  { value: 'other', label: 'Other' },
] as const;
const PROMPTS: Record<FeedbackKind, string> = {
  bug: 'What happened, and what did you expect?',
  idea: 'What would make XORR better for you?',
  other: 'Tell us anything.',
};

function Feedback() {
  const [kind, setKind] = useState<FeedbackKind>('bug');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState('');
  const blocked = feedbackProblem(text);
  const count = text.trim().length;
  const version = `${Constants.expoConfig?.version ?? 'unknown'}${appCommit ? ` (${shortCommit(appCommit)})` : ''}`;

  async function send() {
    if (blocked) return;
    setBusy(true);
    setProblem('');
    try {
      await beta.feedback({ kind, text: text.trim(), screen: '/feedback', appVersion: version, platform: 'web' });
      setText('');
      setSent(true);
    } catch (e) {
      setProblem(errorText(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel title="Send feedback" bodyStyle={{ gap: wspace.x3 }}>
      {sent ? (
        <WEmpty
          compact
          icon="check"
          title="Thanks, it reached the team"
          body="Every note is read. Send another any time."
          action={{ label: 'Write another', onPress: () => setSent(false) }}
        />
      ) : (
        <>
          <TabStrip label="Kind of feedback" tabs={KINDS} value={kind} onChange={setKind} />
          <TextInput
            accessibilityLabel="Your feedback"
            placeholder={PROMPTS[kind]}
            placeholderTextColor={colors.ink38}
            multiline
            maxLength={FEEDBACK_LIMIT + 200}
            value={text}
            editable={!busy}
            onChangeText={(t) => {
              setText(t);
              setProblem('');
            }}
            style={[
              typeScale.body,
              {
                color: colors.ink,
                backgroundColor: colors.inputBg,
                borderRadius: wradius.control,
                borderWidth: 1,
                borderColor: colors.inputBorder,
                padding: wspace.x3,
                minHeight: 180,
                fontSize: 13,
              },
            ]}
          />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x3 }}>
            <WText role="micro" color={colors.ink38} style={{ flex: 1 }}>
              {`Sent with XORR ${version} on the web.`}
            </WText>
            <WText role="micro" color={count > FEEDBACK_LIMIT ? colors.warn : colors.ink38}>
              {`${count.toLocaleString('en-US')} / ${FEEDBACK_LIMIT.toLocaleString('en-US')}`}
            </WText>
            <Btn variant="primary" label="Send" loading={busy} disabled={!!blocked} onPress={() => void send()} />
          </View>
          {problem ? (
            <WText role="small" color={colors.down}>
              {`Not sent: ${problem}`}
            </WText>
          ) : null}
        </>
      )}
    </Panel>
  );
}

/* ------------------------------------------------------------------ status */

const toneColor = (t: Tone) => (t === 'up' ? colors.up : t === 'down' ? colors.down : colors.warn);

function Status() {
  const health = useAsync(async () => ({ report: await beta.status(), at: Date.now() }), []);
  const now = useNow(15_000);
  const d = health.data?.report;
  if (health.error && !d) return <WError error={health.error} onRetry={health.reload} label="Status" />;
  if (!d) return <SkeletonRows count={5} height={48} />;
  const top = headline(d);
  const parts = d.dependencies.map(plainPart);
  return (
    <>
      <Panel bodyStyle={{ gap: wspace.x2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x3 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: toneColor(top.tone) }} />
          <WText role="title" style={{ flex: 1 }}>
            {top.title}
          </WText>
          <Btn size="sm" variant="ghost" label="Check again" onPress={health.reload} />
        </View>
        <WText role="body" color={colors.ink55}>
          {top.detail}
        </WText>
        {health.data ? (
          <WText role="micro" color={colors.ink38}>
            {`Checked ${checkedAgo(health.data.at, now).toLowerCase()}`}
          </WText>
        ) : null}
      </Panel>
      <Panel title="Parts" flush>
        {parts.map((p, i) => (
          <Line key={p.key} label={p.title} detail={p.what} last={i === parts.length - 1}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: toneColor(p.tone) }} />
              <WText role="smallStrong" color={toneColor(p.tone)}>
                {p.words}
              </WText>
            </View>
          </Line>
        ))}
      </Panel>
    </>
  );
}

/* ------------------------------------------------------------------ legal */

function Legal() {
  const router = useRouter();
  const docs: [string, string, string][] = [
    ['Terms', '/legal/terms', 'The agreement for using XORR.'],
    ['Privacy', '/legal/privacy', 'What is collected and why.'],
    ['Risk disclosure', '/legal/risk', 'Leverage, tokenized stocks, memes and prediction markets carry real risk of loss.'],
  ];
  return (
    <Panel title="Legal" flush>
      {docs.map(([label, href, detail], i) => (
        <Line key={href} label={label} detail={detail} last={i === docs.length - 1}>
          <Btn size="sm" label="Read" onPress={() => router.push(href as Href)} />
        </Line>
      ))}
      <View style={{ padding: wspace.x4 }}>
        <Hoverable
          accessibilityRole="link"
          accessibilityLabel="xorr.finance"
          onPress={() => void Linking.openURL('https://xorr.finance')}
          style={{ alignSelf: 'flex-start', borderRadius: 4 }}
        >
          <WText role="small" color={colors.brandLavender}>
            xorr.finance
          </WText>
        </Hoverable>
      </View>
    </Panel>
  );
}

/* ------------------------------------------------------------------ parts */

function NoteBar({ icon, text }: { icon: IconName; text: string }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: wspace.x3,
        alignItems: 'flex-start',
        padding: wspace.x3,
        borderRadius: wradius.control,
        borderWidth: 1,
        borderColor: wcolor.border,
        backgroundColor: alpha(colors.brandLavender, 0.06),
      }}
    >
      <Icon name={icon} size={15} color={colors.brandLavender} />
      <WText role="small" color={colors.ink65} style={{ flex: 1 }}>
        {text}
      </WText>
    </View>
  );
}
