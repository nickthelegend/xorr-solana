/**
 * What a crew room says before anyone has spoken in it.
 *
 * A new room held two grey system lines ("Crew created", "joined") over a screen of black, which reads as a room that
 * failed to load. Under them goes the crew's own description and what this person can do here, by role: a member chats
 * and copies calls; the owner and callers post them.
 */
import React from 'react';
import { View } from 'react-native';
import { Icon } from '@/design/Icon';
import { Text, border, colors, radius, space } from '@/ui';
import type { CrewRole } from './api';

export function RoomIntro({ about, role }: { about: string; role: CrewRole | null }) {
  const canCall = role === 'owner' || role === 'caller';
  return (
    <View
      style={[
        {
          marginTop: space.s14,
          padding: space.s16,
          gap: space.s10,
          borderRadius: radius.card,
          backgroundColor: colors.surface,
        },
        border.card,
      ]}
    >
      {about ? (
        <Text variant="body" color={colors.ink70}>
          {about}
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', gap: space.s10, alignItems: 'flex-start' }}>
        <Icon name="sparkle" size={16} color={colors.accent} />
        <Text variant="secondary" color={colors.ink55} style={{ flex: 1 }}>
          {canCall
            ? 'Post the first call with Call: a market, a side, an entry and a stop. Members copy it in one tap.'
            : 'Calls from the owner and callers land here as cards you can copy in one tap. Say hi in the meantime.'}
        </Text>
      </View>
    </View>
  );
}
