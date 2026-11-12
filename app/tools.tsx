/** Complete route inventory. Existing Solana guards still apply to unavailable legacy screens. */
import React, { useState } from 'react';
import { ScrollView, TextInput } from 'react-native';
import { useRouter } from 'expo-router';
import { TOOLS, toolHref } from '@/nav/tools';
import { hiddenOn } from '@/nav/solanaRoutes';
import { Icon } from '@/design/Icon';
import { HeaderBar, Row, Screen, Text, border, colors, radius, size, space, typeScale } from '@/ui';
export default function Tools() {
  const router = useRouter();
  const [search, setSearch] = useState('');
  // Screens this build redirects away from are not offered: a row that opens "not here" is a dead end.
  const shown = TOOLS.filter((t) => !hiddenOn(t.route))
    .filter((t) => `${t.label} ${t.route}`.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => a.label.localeCompare(b.label));
  return (
    <Screen>
      <HeaderBar
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/you'))}
        title={<Text variant="screenTitle">All tools</Text>}
      />
      <TextInput
        accessibilityLabel="Search all tools"
        placeholder={`Search ${TOOLS.filter((t) => !hiddenOn(t.route)).length} tools`}
        placeholderTextColor={colors.ink45}
        value={search}
        onChangeText={setSearch}
        style={[
          typeScale.body,
          border.input,
          {
            color: colors.ink,
            backgroundColor: colors.inputBg,
            borderRadius: radius.tile,
            padding: space.s12,
            minHeight: space.s44,
            marginVertical: space.s16,
          },
        ]}
      />
      <ScrollView showsVerticalScrollIndicator={false}>
        {shown.map((t) => (
          <Row
            key={t.route}
            height={size.rowSm}
            title={t.label}
            onPress={() => router.push(toolHref(t.route) as never)}
            right={<Icon name="chevron" size={14} color={colors.ink38} />}
          />
        ))}
        {!shown.length ? (
          <Text variant="body" color={colors.ink55}>
            No tools match.
          </Text>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
