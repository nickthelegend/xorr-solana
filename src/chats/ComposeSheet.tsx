/**
 * Compose (2026-11-21), Telegram's "New Message" sheet: New club on top, then a search over people, then your contacts
 * (anyone you follow or who follows you, accepted, and anyone you have talked to). Tapping a person opens the
 * conversation; one you cannot message yet opens on the reason, which the thread states.
 */
import React, { useState } from 'react';
import { TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAsync } from '@/data/useAsync';
import { useDebounced } from '@/data/useDebounced';
import { Icon } from '@/design/Icon';
import { LoadingRows, NoticeRow, Press, Sheet, Text, colors, radius, size, space, typeScale } from '@/ui';
import { chatsApi } from './api';
import { PersonFace } from './Faces';

export function ComposeSheet({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState('');
  const query = useDebounced(q.trim());
  const people = useAsync(() => chatsApi.people(query), [query]);
  const go = (href: string) => {
    onClose();
    router.push(href as never);
  };
  const list = people.data?.people ?? [];
  return (
    <Sheet title="New message" onClose={onClose} maxHeight={0.86} testID="compose-sheet">
      <Press
        accessibilityRole="button"
        accessibilityLabel="New club"
        onPress={() => go('/crew/new')}
        style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 56 }}
      >
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: radius.full,
            backgroundColor: colors.accentBg,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="users" size={19} color={colors.accent} />
        </View>
        <Text variant="rowTitle" color={colors.accent} style={{ flex: 1 }}>
          New club
        </Text>
      </Press>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.s8,
          height: size.search,
          marginVertical: space.s8,
          paddingHorizontal: space.s14,
          borderRadius: radius.card,
          backgroundColor: colors.control,
        }}
      >
        <Icon name="search" size={15} color={colors.ink55} />
        <TextInput
          accessibilityLabel="Search people"
          placeholder="Search people"
          placeholderTextColor={colors.ink55}
          autoCapitalize="none"
          autoCorrect={false}
          value={q}
          onChangeText={setQ}
          style={[typeScale.body, { flex: 1, color: colors.ink, height: size.search }]}
        />
      </View>
      <Text variant="label" style={{ marginTop: space.s4, marginBottom: space.s4 }}>
        {query ? 'People' : 'Contacts'}
      </Text>
      {people.error ? (
        <NoticeRow text="People didn’t load" onAction={people.reload} />
      ) : people.loading && !people.data ? (
        <LoadingRows count={4} />
      ) : list.length ? (
        list.map((p) => (
          <Press
            key={p.wallet}
            accessibilityRole="button"
            accessibilityLabel={`Message ${p.name}`}
            onPress={() => go(`/dm/${p.wallet}`)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 58 }}
          >
            <PersonFace wallet={p.wallet} avatar={p.avatar} size={42} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text variant="rowTitle" numberOfLines={1}>
                {p.name}
              </Text>
              <Text variant="meta" numberOfLines={1}>
                {[p.handle ? `@${p.handle}` : null, p.canMessage ? null : 'Follow to message'].filter(Boolean).join(' · ') ||
                  `${p.wallet.slice(0, 4)}…${p.wallet.slice(-4)}`}
              </Text>
            </View>
          </Press>
        ))
      ) : (
        <Text variant="meta" style={{ paddingVertical: space.s12 }}>
          {query ? 'Nobody by that name' : 'Follow someone to message them'}
        </Text>
      )}
    </Sheet>
  );
}
