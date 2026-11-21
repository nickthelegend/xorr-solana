/**
 * Add agent (2026-11-21): your hired agents, each with Add, for a club you own or call in. Once added, every trade the
 * agent opens or closes is posted in the club as its call (`server/src/crew/agent-calls.ts`).
 */
import React, { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { apiReason } from '@/data/apiError';
import { Button, EmptyLine, Sheet, Text, colors, size, space } from '@/ui';
import { toast } from '@/ui/Toast';
import { chatsApi, type ClubAgents } from '../api';
import { AgentFace } from '../Faces';

const NEW_AGENT = require('../../../assets/art/scenes/new-agent.png');

export function AddAgentSheet({
  club,
  clubName,
  agents,
  onAdded,
  onClose,
}: {
  club: string;
  clubName: string;
  agents: ClubAgents;
  onAdded: () => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [added, setAdded] = useState<Set<string>>(() => new Set(agents.hired.filter((a) => a.added).map((a) => a.id)));
  return (
    <Sheet title="Add agent" onClose={onClose} testID="add-agent-sheet">
      {agents.hired.length ? (
        agents.hired.map((a) => {
          const isIn = added.has(a.id);
          return (
            <View key={a.id} style={{ flexDirection: 'row', alignItems: 'center', gap: space.s12, minHeight: 64 }}>
              <AgentFace size={44} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text variant="rowTitle" numberOfLines={1}>
                  {a.name}
                </Text>
                <Text variant="meta" numberOfLines={1}>
                  {isIn ? `Posts its trades in ${clubName}` : 'Hired'}
                </Text>
              </View>
              <Button
                testID={`add-agent-${a.id}`}
                label={isIn ? 'Added' : 'Add'}
                variant={isIn ? 'secondary' : 'accent'}
                height={size.chipH}
                disabled={isIn}
                loading={busy === a.id}
                style={{ minWidth: 72, paddingHorizontal: space.s14 }}
                onPress={async () => {
                  setBusy(a.id);
                  try {
                    await chatsApi.addAgent(club, a.id);
                    setAdded((s) => new Set([...s, a.id]));
                    toast.success(`${a.name} joined ${clubName}`);
                    onAdded();
                  } catch (e) {
                    toast.error('Not added', apiReason(e) ?? undefined);
                  } finally {
                    setBusy(null);
                  }
                }}
              />
            </View>
          );
        })
      ) : (
        <EmptyLine
          title="No agents hired"
          action="Hire an agent"
          onAction={() => {
            onClose();
            router.push('/agent-home');
          }}
          art={NEW_AGENT}
        />
      )}
      <Text variant="meta" color={colors.ink55} style={{ marginTop: space.s8 }}>
        Its trades post here as calls
      </Text>
    </Sheet>
  );
}
