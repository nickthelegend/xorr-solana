/**
 * The agent's own page on the desktop (2026-11-13): every conversation on the left, the open one in the middle, and on
 * the right who you are talking to, what it is for, and questions worth asking it.
 *
 * The middle is the phone's `Chat`, unchanged: the agent writes no numbers, and live quote cards appear under the names
 * it mentions (`MentionCards`). A suggested question goes into the composer for the person to send, never on its own.
 * The docked panel stays shut on this page; this is the agent.
 */
import React, { useState } from 'react';
import { View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { Chat } from '@/chat/Chat';
import { Messages } from '@/chat/Messages';
import { DEFAULT_AGENT, agentByName, useMadeAgents } from '@/chat/agents';
import { useChatRoom } from '@/chat/chatTheme';
import { useChatDrawer } from '@/chat/chatDrawer';
import { applyChatTheme, chat } from '@/chat/theme';
import { useProposalSeed } from '@/chat/useProposalSeed';
import { Icon } from '@/design/Icon';
import { useAgentStatus } from '@/shell/AgentStatus';
import { AssetMark, colors } from '@/ui';
import { agentGradient } from '@/design/gradients';
import { Badge, Btn, Hoverable, Panel, WText } from '../kit';
import { wcolor, wradius, wspace } from '../theme';

export function WebAgent() {
  const router = useRouter();
  const { room } = useChatRoom();
  applyChatTheme(room);
  useProposalSeed();
  useMadeAgents((s) => s.made);
  const [name, setName] = useState(DEFAULT_AGENT.name);
  const agent = agentByName(name);
  const status = useAgentStatus();
  const openScreen = (href: Href) => router.push(href);
  const draft = (text: string) => useChatDrawer.setState({ draft: text });
  return (
    <View
      style={{ flex: 1, flexDirection: 'row', gap: wspace.x2, padding: wspace.x2, minHeight: 0 }}
    >
      <View
        key={`list:${room}`}
        style={{
          width: 320,
          borderRadius: wradius.panel,
          overflow: 'hidden',
          borderWidth: 1,
          borderColor: wcolor.border,
          backgroundColor: chat.groundTop,
        }}
      >
        <Messages
          onClose={() => undefined}
          onOpen={setName}
          onOpenScreen={openScreen}
          footerInset={wspace.x3}
        />
      </View>
      <View
        key={`chat:${room}:${agent.id}`}
        style={{
          flex: 1,
          minWidth: 0,
          borderRadius: wradius.panel,
          overflow: 'hidden',
          borderWidth: 1,
          borderColor: wcolor.border,
          backgroundColor: chat.groundTop,
        }}
      >
        <Chat
          agent={agent}
          onSwitchAgent={(a) => setName(a.name)}
          onOpenScreen={openScreen}
          headerTop={wspace.x2}
          footerInset={wspace.x3}
        />
      </View>
      <Panel style={{ width: 300 }} bodyStyle={{ gap: wspace.x5 }}>
        <View style={{ gap: wspace.x2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2 + 2 }}>
            <AssetMark gradient={agentGradient(agent.name)} size={36} />
            <View style={{ flex: 1 }}>
              <WText role="h2">{agent.name}</WText>
              <WText role="micro" color={colors.ink45}>
                {agent.role}
              </WText>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: wspace.x2, flexWrap: 'wrap' }}>
            <Badge label="Reads live markets" tone="brand" />
            <Badge label="Never writes a number" />
          </View>
        </View>
        {agent.openers.length ? (
          <View style={{ gap: wspace.x2 }}>
            <WText role="label" color={colors.ink40}>
              Ask it
            </WText>
            {agent.openers.map((o) => (
              <Hoverable
                key={o}
                accessibilityRole="button"
                accessibilityLabel={`Put "${o}" in the composer`}
                onPress={() => draft(o)}
                hoverStyle={{ backgroundColor: wcolor.hoverStrong, borderColor: colors.pending }}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: wspace.x2,
                  minHeight: 36,
                  paddingVertical: wspace.x2,
                  paddingHorizontal: wspace.x3,
                  borderRadius: wradius.control,
                  borderWidth: 1,
                  borderColor: wcolor.border,
                  backgroundColor: colors.surfaceAlt,
                }}
              >
                <WText role="small" style={{ flex: 1 }}>
                  {o}
                </WText>
                <Icon name="chevron" size={11} color={colors.ink38} />
              </Hoverable>
            ))}
            <WText role="micro" color={colors.ink38}>
              A question goes into the composer for you to read and send.
            </WText>
          </View>
        ) : null}
        <View style={{ gap: wspace.x2 }}>
          <WText role="label" color={colors.ink40}>
            Your agent
          </WText>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: wspace.x2 }}>
            <View
              style={{
                width: 8,
                height: 8,
                borderRadius: 4,
                backgroundColor:
                  status.label === 'Running'
                    ? colors.brandMint
                    : status.label === 'Paused'
                      ? colors.warn
                      : colors.ink38,
              }}
            />
            <WText role="bodyStrong">{status.label}</WText>
          </View>
          <WText role="small" color={colors.ink50}>
            {status.data?.standing === 'none'
              ? 'It has no permission to trade yet. Set its daily cap and end date to let it act inside them.'
              : 'It trades only inside the limits you signed, and stops the moment you pause it.'}
          </WText>
          <View style={{ flexDirection: 'row', gap: wspace.x2 }}>
            <Btn
              size="sm"
              label="Agent page"
              onPress={() => router.push('/agent-home')}
              style={{ flex: 1 }}
            />
            <Btn
              size="sm"
              label="Limits"
              onPress={() => router.push('/delegate')}
              style={{ flex: 1 }}
            />
          </View>
        </View>
        <View style={{ gap: wspace.x1 + 2 }}>
          <WText role="label" color={colors.ink40}>
            How it answers
          </WText>
          <WText role="small" color={colors.ink55}>
            Prices, sizes and P&L are never typed by the model. When it names a market, a live quote
            card is drawn under the message from the same reads the terminal uses.
          </WText>
        </View>
      </Panel>
    </View>
  );
}
