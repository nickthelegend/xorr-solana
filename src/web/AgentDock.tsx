/**
 * The agent, docked at the right edge of the desktop window (2026-11-13).
 *
 * The phone raises the conversation as a drawer over the screen; a desktop has the width to keep both. So the same
 * conversations (`Messages`) and the same thread (`Chat`, with its live quote cards under the names it mentions) sit in
 * a column beside the page, which stays usable: open a market the agent names and the chat is still there. Opened from
 * anywhere through `useChatDrawer`, exactly as the phone's drawer is. Escape steps out of a conversation, then closes.
 */
import React, { useEffect } from 'react';
import { Platform, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { Chat } from '@/chat/Chat';
import { Messages } from '@/chat/Messages';
import { agentByName, useMadeAgents } from '@/chat/agents';
import { useChatRoom } from '@/chat/chatTheme';
import { useChatDrawer } from '@/chat/chatDrawer';
import { applyChatTheme, chat } from '@/chat/theme';
import { useProposalSeed } from '@/chat/useProposalSeed';
import { useWebUi } from './state';
import { wcolor, wsize, wspace } from './theme';

export function AgentDock() {
  const { room } = useChatRoom();
  applyChatTheme(room);
  const hide = useChatDrawer((s) => s.hide);
  const agent = useChatDrawer((s) => s.agent);
  const showList = useChatDrawer((s) => s.showList);
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || useWebUi.getState().palette) return;
      if (agent) showList();
      else hide();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [agent, showList, hide]);
  return (
    <View
      role="complementary"
      accessibilityLabel="Agent"
      style={{
        width: wsize.agentDock,
        borderLeftWidth: 1,
        borderLeftColor: wcolor.border,
        backgroundColor: chat.groundTop,
        overflow: 'hidden',
      }}
    >
      <DockContent key={room} onClose={hide} />
    </View>
  );
}

function DockContent({ onClose }: { onClose: () => void }) {
  useProposalSeed();
  const router = useRouter();
  const agentName = useChatDrawer((s) => s.agent);
  const openConversation = useChatDrawer((s) => s.openConversation);
  const showList = useChatDrawer((s) => s.showList);
  useMadeAgents((s) => s.made);
  // A screen opened from the chat opens beside it; the dock stays where it is.
  const openScreen = (href: Href) => router.push(href);
  if (agentName) {
    const agent = agentByName(agentName);
    return (
      <Chat
        key={agent.id}
        agent={agent}
        onBack={showList}
        onClose={onClose}
        onSwitchAgent={(a) => openConversation(a.name)}
        onOpenScreen={openScreen}
        headerTop={wspace.x2}
        footerInset={wspace.x3}
      />
    );
  }
  return (
    <Messages
      onClose={onClose}
      onOpen={openConversation}
      onOpenScreen={openScreen}
      footerInset={wspace.x3}
    />
  );
}
