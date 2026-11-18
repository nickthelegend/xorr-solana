/** Dynamic routes need real identifiers supplied by the user, never invented demo IDs. */
import React, { useState } from 'react';
import { ScrollView, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { TOOLS, routeParameters, resolveToolRoute } from '@/nav/tools';
import { Button, HeaderBar, Panel, Screen, Text, colors, radius, space, typeScale } from '@/ui';
export default function OpenTool() {
  const router = useRouter();
  const { route } = useLocalSearchParams<{ route?: string }>();
  const tool = TOOLS.find((t) => t.route === route);
  const [values, setValues] = useState<Record<string, string>>({});
  const target = tool ? resolveToolRoute(tool.route, values) : null;
  return (
    <Screen>
      <HeaderBar
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/tools'))}
        title={<Text variant="screenTitle">{tool?.label ?? 'Unknown tool'}</Text>}
      />
      <ScrollView contentContainerStyle={{ gap: space.s16, paddingTop: space.s20 }}>
        <Text variant="meta">Enter the identifier from your wallet, activity or market list.</Text>
        {/* The fields in one grey card (2026-11-19), as every form past the tabs. */}
        <Panel style={{ gap: space.s12 }}>
        {tool
          ? routeParameters(tool.route).map((key) => (
              <View key={key} style={{ gap: space.s8 }}>
                <Text variant="meta">{key}</Text>
                <TextInput
                  accessibilityLabel={key}
                  value={values[key] ?? ''}
                  onChangeText={(v) => setValues((p) => ({ ...p, [key]: v }))}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[
                    typeScale.body,
                    {
                      color: colors.ink,
                      backgroundColor: colors.control,
                      borderRadius: radius.tile,
                      padding: space.s12,
                      minHeight: space.s44,
                    },
                  ]}
                />
              </View>
            ))
          : null}
        </Panel>
        <Button
          label="Open tool"
          disabled={!target}
          onPress={() => {
            if (target) router.push(target as never);
          }}
        />
      </ScrollView>
    </Screen>
  );
}
