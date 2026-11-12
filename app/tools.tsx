/** Complete route inventory. Existing Solana guards still apply to unavailable legacy screens. */
import React, { useState } from 'react';
import { ScrollView, TextInput } from 'react-native';
import { useRouter } from 'expo-router';
import { TOOLS, toolHref } from '@/nav/tools';
import { hiddenOn } from '@/nav/solanaRoutes';
import { HeaderBar, Row, Screen, Text, border, colors, radius, space, typeScale } from '@/ui';
export default function Tools() {
  const router = useRouter();
  const [search, setSearch] = useState('');
  const shown = TOOLS.filter((t) =>
    `${t.label} ${t.route}`.toLowerCase().includes(search.toLowerCase()),
  );
  return (
    <Screen>
      <HeaderBar
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/you'))}
        title={<Text variant="screenTitle">All tools</Text>}
      />
      <TextInput
        accessibilityLabel="Search all tools"
        placeholder="Find a tool"
        placeholderTextColor={colors.ink65}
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
            title={t.label}
            secondary={`${t.route}${hiddenOn(t.route) ? ' · Unavailable on Solana' : ''}`}
            onPress={() => router.push(toolHref(t.route) as never)}
          />
        ))}
        {!shown.length ? <Text variant="body">No tools found.</Text> : null}
      </ScrollView>
    </Screen>
  );
}
