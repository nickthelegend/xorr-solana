/**
 * Chats (2026-11-21), Telegram's list for XORR: your clubs, your direct conversations and your agents in one place, the
 * XORR agent pinned first. Opened from the chat bubble on Home. The list itself is `src/chats/ChatList.tsx`; this screen
 * is its header: back, the large title, and compose (New club, New message).
 */
import React, { useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useGoBack } from '@/nav/useGoBack';
import { BackButton, Press, Screen, Text, colors, radius, size, space } from '@/ui';
import { ChatList } from '@/chats/ChatList';
import { ComposeSheet } from '@/chats/ComposeSheet';
import { ComposeGlyph } from '@/chats/glyphs';
import type { Folder } from '@/chats/rows';

const FOLDERS: readonly Folder[] = ['all', 'clubs', 'dms', 'agents'];

export default function ChatsScreen() {
  const back = useGoBack();
  const { folder } = useLocalSearchParams<{ folder?: string }>();
  const [composing, setComposing] = useState(false);
  return (
    <Screen gutter="none" testID="chats-screen">
      <View
        style={{
          height: size.headerStack + space.s8,
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: space.gutter,
          gap: space.s8,
        }}
      >
        <BackButton onPress={back} />
        <Text variant="displayM" style={{ flex: 1 }} numberOfLines={1}>
          Chats
        </Text>
        <Press
          testID="chats-compose"
          accessibilityRole="button"
          accessibilityLabel="New club or new message"
          hitHeight={size.hit}
          hitWidth={size.hit}
          onPress={() => setComposing(true)}
          style={{
            width: 40,
            height: 40,
            borderRadius: radius.full,
            backgroundColor: colors.control,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <ComposeGlyph size={19} color={colors.ink} />
        </Press>
      </View>
      <ChatList initialFolder={FOLDERS.find((f) => f === folder) ?? 'all'} />
      {composing ? <ComposeSheet onClose={() => setComposing(false)} /> : null}
    </Screen>
  );
}
