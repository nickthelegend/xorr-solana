/** Complete route inventory. Existing Solana guards still apply to unavailable legacy screens. */
import React, { useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { BROWSABLE_TOOLS, toolHref } from '@/nav/tools';
import { hiddenOn } from '@/nav/solanaRoutes';
import { Icon } from '@/design/Icon';
import { HeaderBar, Panel, Press, Screen, Text, colors, radius, size, space, typeScale } from '@/ui';
export default function Tools() {
  const router = useRouter();
  const [search, setSearch] = useState('');
  // Screens this build redirects away from are not offered: a row that opens "not here" is a dead end.
  const shown = BROWSABLE_TOOLS.filter((t) => !hiddenOn(t.route))
    .filter((t) => `${t.label} ${t.route}`.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => a.label.localeCompare(b.label));
  return (
    <Screen>
      <HeaderBar
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/you'))}
        title={<Text variant="screenTitle">All tools</Text>}
      />
      <View
        style={{
          height: size.search,
          borderRadius: radius.full,
          backgroundColor: colors.control,
          flexDirection: 'row',
          alignItems: 'center',
          gap: space.s8,
          paddingHorizontal: space.s16,
          marginVertical: space.s14,
        }}
      >
        <Icon name="search" size={16} color={colors.ink55} />
        <TextInput
          accessibilityLabel="Search all tools"
          placeholder={`Search ${BROWSABLE_TOOLS.filter((t) => !hiddenOn(t.route)).length} tools`}
          placeholderTextColor={colors.ink45}
          value={search}
          onChangeText={setSearch}
          style={[typeScale.body, { flex: 1, color: colors.ink, padding: 0 }]}
        />
      </View>
      <ScrollView showsVerticalScrollIndicator={false} keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: space.s30 }}>
        {shown.length ? (
          // One grey card of rows (2026-11-19), as Settings and Explore list theirs.
          <Panel padding={space.s8} style={{ paddingHorizontal: space.s16 }}>
            {shown.map((t) => (
              <Press
                key={t.route}
                accessibilityRole="button"
                accessibilityLabel={t.label}
                onPress={() => router.push(toolHref(t.route) as never)}
                style={{ minHeight: size.hit + space.s4, flexDirection: 'row', alignItems: 'center', gap: space.s12 }}
              >
                <Text variant="rowTitle" numberOfLines={1} style={{ flex: 1 }}>
                  {t.label}
                </Text>
                <Icon name="chevron" size={16} color={colors.ink40} />
              </Press>
            ))}
          </Panel>
        ) : (
          <Text variant="body" color={colors.ink55} align="center" style={{ marginTop: space.s20 }}>
            No tools match.
          </Text>
        )}
      </ScrollView>
    </Screen>
  );
}
