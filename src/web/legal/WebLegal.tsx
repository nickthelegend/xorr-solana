/**
 * The legal documents on the desktop (2026-11-13): the three documents listed on the left, the chosen one at a reading
 * measure on the right with its sections as a contents list, the way a help centre sets long prose. The words are the
 * phone screen's (`src/legal/documents.ts`); an unknown slug says so instead of showing the Terms.
 */
import React from 'react';
import { View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { LEGAL } from '@/legal/documents';
import { colors } from '@/ui';
import { Hoverable, Page, PageHead, Panel, WEmpty, WText } from '../kit';
import { WNote } from '../Dialog';
import { wcolor, wradius, wspace } from '../theme';

export function WebLegal({ doc }: { doc: string | undefined }) {
  const router = useRouter();
  const entry = doc ? LEGAL[doc] : undefined;
  const docs = Object.entries(LEGAL);
  return (
    <Page maxWidth={1100}>
      <PageHead
        title="Legal"
        sub="The terms, how your data is handled, and the risks of trading here."
        back={{ label: 'Settings', onPress: () => router.push('/settings?section=legal' as Href) }}
      />
      <View style={{ flexDirection: 'row', gap: wspace.x5, alignItems: 'flex-start' }}>
        <View role="navigation" accessibilityLabel="Legal documents" style={{ width: 220, gap: 2 }}>
          {docs.map(([slug, d]) => {
            const on = slug === doc;
            return (
              <Hoverable
                key={slug}
                accessibilityRole="link"
                accessibilityLabel={d.title}
                accessibilityState={{ selected: on }}
                onPress={() => router.replace(`/legal/${slug}` as Href)}
                hoverStyle={on ? null : { backgroundColor: wcolor.hover }}
                style={{
                  height: 36,
                  justifyContent: 'center',
                  paddingHorizontal: wspace.x3,
                  borderRadius: wradius.control,
                  backgroundColor: on ? wcolor.selected : 'transparent',
                }}
              >
                <WText role="nav" color={on ? colors.ink : colors.ink65}>
                  {d.title}
                </WText>
              </Hoverable>
            );
          })}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          {!entry ? (
            <Panel>
              <WEmpty
                icon="shield"
                title="Not found"
                body={`There is no legal document called "${doc ?? ''}". The ones that exist are the terms, the privacy policy and the risk disclosure.`}
                action={{ label: 'Read the terms', onPress: () => router.replace('/legal/terms' as Href) }}
              />
            </Panel>
          ) : (
            <Panel testID="web-legal">
              <View style={{ maxWidth: 720, gap: wspace.x5 }}>
                <View style={{ gap: wspace.x1 }}>
                  <WText role="title" accessibilityRole="header" style={{ fontSize: 22, lineHeight: 28 }}>
                    {entry.title}
                  </WText>
                  <WText role="small" color={colors.ink45}>
                    {entry.updated}
                  </WText>
                </View>
                {entry.sections.length > 3 ? (
                  <View style={{ gap: 4, paddingLeft: wspace.x3, borderLeftWidth: 2, borderLeftColor: wcolor.border }}>
                    <WText role="label" color={colors.ink40}>
                      Contents
                    </WText>
                    {entry.sections.map((s, i) => (
                      <WText key={s.heading} role="small" color={colors.ink55}>
                        {`${i + 1}. ${s.heading}`}
                      </WText>
                    ))}
                  </View>
                ) : null}
                {entry.sections.map((s, i) => (
                  <View key={s.heading} style={{ gap: wspace.x2 }}>
                    <WText role="h2" accessibilityRole="header" style={{ fontSize: 15, lineHeight: 20 }}>
                      {`${i + 1}. ${s.heading}`}
                    </WText>
                    {s.paragraphs.map((p, j) => (
                      <WText key={j} role="body" color={colors.ink65} style={{ fontSize: 14, lineHeight: 23 }} selectable>
                        {p}
                      </WText>
                    ))}
                  </View>
                ))}
                <WNote tone="warn">{entry.footer}</WNote>
              </View>
            </Panel>
          )}
        </View>
      </View>
    </Page>
  );
}
