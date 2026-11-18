/**
 * The "+" beside the tab bar (2026-11-18, PROTOTYPE on mono-proto, after the Sanctum app's black round button): the
 * few things a person starts from anywhere, in one sheet. Money in and out, a trade, and the agentic part XORR is built
 * around: copy a proven strategy, or ask the agent.
 */
import React from 'react';
import { View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { useChatDrawer } from '@/chat/chatDrawer';
import { DEFAULT_AGENT } from '@/chat/agents';
import { Icon, type IconName } from '@/design/Icon';
import { ListRow, Sheet, colors, radius } from '@/ui';

type Action = { icon: IconName; title: string; meta: string; href?: Href; ask?: boolean };

const ACTIONS: readonly Action[] = [
  { icon: 'sparkle', title: 'Copy a strategy', meta: 'Proven on chain, with its luck score', href: '/market' },
  { icon: 'chat', title: 'Ask the agent', meta: 'What to buy, what to watch, why', ask: true },
  { icon: 'plus', title: 'Add money', meta: 'Card, bank or another wallet', href: '/deposit' },
  { icon: 'swap', title: 'Trade', meta: 'Stocks, perps, predictions, memes', href: '/trade' },
  { icon: 'send', title: 'Send', meta: 'To any Solana address', href: '/send' },
];

export function QuickActions({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const router = useRouter();
  const ask = useChatDrawer((s) => s.ask);
  return (
    <Sheet visible={visible} onClose={onClose} title="Start something">
      <View>
        {ACTIONS.map((a, i) => (
          <ListRow
            key={a.title}
            testID={`quick-${a.icon}`}
            mark={
              <View
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: radius.square,
                  backgroundColor: i === 0 ? colors.accent : colors.control,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name={a.icon} size={18} color={i === 0 ? colors.accentInk : colors.ink} />
              </View>
            }
            title={a.title}
            meta={a.meta}
            divider={i < ACTIONS.length - 1}
            onPress={() => {
              onClose();
              if (a.ask) ask(DEFAULT_AGENT.name, '');
              else if (a.href) router.push(a.href);
            }}
          />
        ))}
      </View>
    </Sheet>
  );
}
