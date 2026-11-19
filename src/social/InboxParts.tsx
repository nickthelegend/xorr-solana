/**
 * The inbox's people parts (2026-11-19): direct conversations at the top of Messages, and requests to follow you at the
 * top of Notifications, as Instagram's inbox has them. Both read the server and say so when they could not.
 */
import React, { useState } from 'react';
import { Image, View } from 'react-native';
import { useRouter } from 'expo-router';
import { apiReason } from '@/data/apiError';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { since } from '@/crew/api';
import { NoticeRow, Panel, Press, Text, WalletMark, colors, divider, radius, space } from '@/ui';
import { toast } from '@/ui/Toast';
import { ListRise } from '@/ui/ListRise';
import { personName, socialApi } from './api';

/** Two agents waving at each other (2026-11-19 ChatGPT scene). */
const FOLLOW_ART = require('../../assets/art/scenes/follow.png');

/** Your direct conversations, newest first: their mark, name, the last line and when, and an unread dot. */
export function DmThreads() {
  const router = useRouter();
  const threads = useAsync(() => socialApi.threads(), []);
  useFreshOnReturn(threads);
  if (threads.error) return <NoticeRow text="Your messages didn’t load" onAction={threads.reload} style={{ marginBottom: space.s8 }} />;
  const rows = threads.data?.threads ?? [];
  if (!rows.length) return null;
  return (
    <View style={{ marginBottom: space.s8 }}>
      {rows.map((t, i) => {
        const wallet = t.with.wallet;
        const name = personName(t.with);
        return (
          <ListRise key={wallet ?? name} index={i}>
            <Press
              accessibilityRole="button"
              accessibilityLabel={`Conversation with ${name}${t.unread ? `, ${t.unread} unread` : ''}`}
              disabled={!wallet}
              onPress={() => wallet && router.push(`/dm/${wallet}` as never)}
              style={[{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 68 }, divider]}
            >
              {wallet ? <WalletMark address={wallet} size={46} /> : <View style={{ width: 46 }} />}
              <View style={{ flex: 1, minWidth: 0, gap: space.s2 }}>
                <Text variant="rowTitle" numberOfLines={1}>
                  {name}
                </Text>
                <Text variant="meta" color={t.unread ? colors.ink : colors.ink55} numberOfLines={1}>
                  {`${t.last.fromMe ? 'You: ' : ''}${t.last.body}`}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: space.s6 }}>
                <Text variant="label">{since(t.last.at)}</Text>
                {t.unread ? (
                  <View style={{ minWidth: 18, height: 18, paddingHorizontal: space.s4, borderRadius: radius.full, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
                    <Text variant="label" color={colors.accentInk}>
                      {String(t.unread)}
                    </Text>
                  </View>
                ) : null}
              </View>
            </Press>
          </ListRise>
        );
      })}
    </View>
  );
}

/** Requests to follow you, with Accept and Decline; nothing when there are none. */
export function FollowRequests() {
  const router = useRouter();
  const requests = useAsync(() => socialApi.requests(), []);
  useFreshOnReturn(requests);
  const [done, setDone] = useState<Record<string, 'accepted' | 'declined'>>({});
  if (requests.error) return <NoticeRow text="Follow requests didn’t load" onAction={requests.reload} style={{ marginBottom: space.s8 }} />;
  const rows = (requests.data?.requests ?? []).filter((r) => r.wallet && !done[r.wallet]);
  if (!rows.length) return null;

  async function decide(wallet: string, accept: boolean) {
    try {
      await (accept ? socialApi.accept(wallet) : socialApi.decline(wallet));
      setDone((d) => ({ ...d, [wallet]: accept ? 'accepted' : 'declined' }));
    } catch (e) {
      toast.error('That didn’t go through', apiReason(e) ?? undefined);
    }
  }

  return (
    <Panel
      title="Follow requests"
      sub={`${rows.length} waiting`}
      mark={<Image source={FOLLOW_ART} style={{ width: 44, height: 44 }} resizeMode="contain" accessibilityIgnoresInvertColors />}
      style={{ marginBottom: space.s12 }}
    >
      {rows.map((r) => {
        const wallet = r.wallet!;
        const name = personName(r);
        return (
          <View key={wallet} style={{ flexDirection: 'row', alignItems: 'center', gap: space.s10, minHeight: 60 }}>
            <Press
              accessibilityRole="link"
              accessibilityLabel={`${name}'s profile`}
              onPress={() => router.push(`/u/${wallet}`)}
              style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: space.s10 }}
            >
              <WalletMark address={wallet} size={40} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text variant="rowTitle" numberOfLines={1}>
                  {name}
                </Text>
                <Text variant="meta" numberOfLines={1}>
                  {`Wants to follow you · ${since(r.at)}`}
                </Text>
              </View>
            </Press>
            <Press
              accessibilityRole="button"
              accessibilityLabel={`Accept ${name}`}
              onPress={() => void decide(wallet, true)}
              style={{ height: 36, paddingHorizontal: space.s14, borderRadius: radius.full, backgroundColor: colors.accent, justifyContent: 'center' }}
            >
              <Text variant="pill" color={colors.accentInk}>
                Accept
              </Text>
            </Press>
            <Press
              accessibilityRole="button"
              accessibilityLabel={`Decline ${name}`}
              onPress={() => void decide(wallet, false)}
              style={{ height: 36, paddingHorizontal: space.s14, borderRadius: radius.full, backgroundColor: colors.control, justifyContent: 'center' }}
            >
              <Text variant="pill">Decline</Text>
            </Press>
          </View>
        );
      })}
    </Panel>
  );
}
