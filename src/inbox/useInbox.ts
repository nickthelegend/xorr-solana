/**
 * Everything that wanted your attention, newest first (2026-11-13): calls from your crews, price alerts that went off,
 * and what your agent did that would have pushed a notification. One list for the phone's Inbox and the desktop's, so
 * the two never disagree about what is in it.
 *
 * Fired alerts come from the alert list's own `lastFiredAt` — the executor records the crossing it fired on — so an
 * alert appears once, at its latest firing, with how many times it has gone off.
 */
import { useEffect, useMemo } from 'react';
import { stamp } from '@/format';
import { activityDot } from '@/state/derived';
import { repos } from '@/data';
import { useCachedAsync } from '@/data/cache';
import { interruptionFor, routeFor } from '@/notifications/routes';
import { plainAction, plainDetail } from '@/format/activity';
import { crewApi, type FeedCall } from '@/crew/api';
import { useCrewUnread } from '@/crew/CallWatcher';
import { noteDotColor } from '@/ui';
import type { ActivityEvent, Alert } from '@/data/types';

export type InboxTab = 'all' | 'calls' | 'alerts' | 'agent';

export type FiredAlert = Alert & { symbol?: string | null; kind?: string };

export type InboxItem =
  | { type: 'call'; key: string; at: number; call: FeedCall }
  | { type: 'alert'; key: string; at: number; alert: FiredAlert }
  | {
      type: 'agent';
      key: string;
      at: number;
      title: string;
      detail: string;
      when: string;
      dot: string;
      route: string;
      event: ActivityEvent;
    };

export function useInbox(tab: InboxTab) {
  const calls = useCachedAsync('crews:feed', () => crewApi.feed(), []);
  const agent = useCachedAsync('inbox:agent', () => repos.activity.list(), []);
  const alerts = useCachedAsync('inbox:alerts', () => repos.alerts.list() as Promise<FiredAlert[]>, []);
  const markSeen = useCrewUnread((s) => s.markSeen);
  const newest = calls.data?.calls[0]?.id;
  useEffect(() => {
    if (newest) markSeen(newest);
  }, [newest, markSeen]);

  const items = useMemo<InboxItem[]>(() => {
    const out: InboxItem[] = [];
    if (tab === 'all' || tab === 'calls')
      for (const call of calls.data?.calls ?? [])
        if (call.call) out.push({ type: 'call', key: `c${call.id}`, at: Date.parse(call.createdAt), call });
    if (tab === 'all' || tab === 'alerts')
      for (const alert of alerts.data ?? [])
        if (alert.lastFiredAt)
          out.push({ type: 'alert', key: `l${alert.id}`, at: Date.parse(alert.lastFiredAt), alert });
    if (tab === 'all' || tab === 'agent')
      for (const event of agent.data ?? []) {
        const kind = interruptionFor(event);
        if (!kind) continue;
        out.push({
          type: 'agent',
          key: `a${event.id}`,
          at: event.at ? Date.parse(String(event.at)) : 0,
          title: plainAction(event.action),
          detail: plainDetail(event.detail),
          when: event.at ? stamp(event.at) : String(event.t ?? ''),
          dot: noteDotColor[activityDot(event.kind)],
          route: routeFor(kind),
          event,
        });
      }
    return out.sort((a, b) => b.at - a.at);
  }, [tab, calls.data, agent.data, alerts.data]);

  const counts = {
    calls: (calls.data?.calls ?? []).filter((c) => c.call).length,
    alerts: (alerts.data ?? []).filter((a) => a.lastFiredAt).length,
    agent: (agent.data ?? []).filter((e) => interruptionFor(e)).length,
  };
  const errors = [
    calls.error && (tab === 'all' || tab === 'calls') ? { label: 'Crew calls', error: calls.error, retry: calls.reload } : null,
    alerts.error && (tab === 'all' || tab === 'alerts') ? { label: 'Alerts', error: alerts.error, retry: alerts.reload } : null,
    agent.error && (tab === 'all' || tab === 'agent') ? { label: 'Agent', error: agent.error, retry: agent.reload } : null,
  ].filter(Boolean) as { label: string; error: Error; retry: () => void }[];
  const loading =
    (calls.loading && !calls.data) || (agent.loading && !agent.data) || (alerts.loading && !alerts.data);
  const reload = () => {
    calls.reload();
    agent.reload();
    alerts.reload();
  };
  return { items, counts, errors, loading, reload };
}
