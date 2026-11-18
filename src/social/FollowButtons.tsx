/**
 * Follow and Message on someone else's profile (2026-11-19), Instagram's pair: Follow (lavender) becomes Requested
 * until they accept, then Following; tapping Requested takes the request back and Following unfollows. When they
 * asked to follow you, Accept takes the pill's place, then Follow back. Message opens the conversation, which says why
 * it is closed if no follow has been accepted yet. A wallet with no XORR account shows nothing to press.
 */
import React, { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { ApiError, apiReason } from '@/data/apiError';
import { useAsync } from '@/data/useAsync';
import { useFreshOnReturn } from '@/data/useFreshOnReturn';
import { Icon } from '@/design/Icon';
import { Press, Text, colors, radius, size, space } from '@/ui';
import { toast } from '@/ui/Toast';
import { socialApi, type Relationship } from './api';

export function FollowButtons({ wallet }: { wallet: string }) {
  const router = useRouter();
  const rel = useAsync(() => socialApi.relationship(wallet), [wallet]);
  useFreshOnReturn(rel);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState<Relationship | null>(null);
  const r = now ?? rel.data ?? null;
  if (rel.error instanceof ApiError && rel.error.status === 404) return null;
  if (!r || r.isMe) return null;

  async function act(run: () => Promise<Relationship>) {
    if (busy) return;
    setBusy(true);
    try {
      setNow(await run());
    } catch (e) {
      toast.error('That didn’t go through', apiReason(e) ?? undefined);
    } finally {
      setBusy(false);
    }
  }

  const theyAsked = r.followsYou === 'pending';
  const label =
    r.following === 'accepted' ? 'Following' : r.following === 'pending' ? 'Requested' : r.followsYou === 'accepted' ? 'Follow back' : 'Follow';
  const primary = r.following === 'none';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s8 }}>
      {theyAsked ? (
        // Their request comes first; once accepted the pill below offers Follow back.
        <Pill label="Accept" primary onPress={() => void act(() => socialApi.accept(wallet))} />
      ) : (
        <Pill
          label={label}
          primary={primary}
          onPress={() =>
            void act(() => (r.following === 'none' ? socialApi.follow(wallet) : socialApi.unfollow(wallet)))
          }
        />
      )}
      <Press
        accessibilityRole="button"
        accessibilityLabel="Message"
        hitHeight={size.hit}
        hitWidth={size.hit}
        onPress={() => router.push(`/dm/${wallet}` as never)}
        style={{ width: 40, height: 40, borderRadius: radius.full, backgroundColor: colors.control, alignItems: 'center', justifyContent: 'center' }}
      >
        <Icon name="chat" size={18} color={colors.ink} />
      </Press>
    </View>
  );
}

function Pill({ label, primary, onPress }: { label: string; primary?: boolean; onPress: () => void }) {
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={label}
      hitHeight={size.hit}
      onPress={onPress}
      style={{
        height: 40,
        paddingHorizontal: space.s16,
        borderRadius: radius.full,
        backgroundColor: primary ? colors.accent : colors.control,
        justifyContent: 'center',
      }}
    >
      <Text variant="pill" color={primary ? colors.accentInk : colors.ink}>
        {label}
      </Text>
    </Press>
  );
}
