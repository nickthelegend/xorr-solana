/**
 * The faces a chat row and the top row draw (2026-11-21): a club's crest, a person's picked mascot (or their wallet's
 * identity mark when they picked none), and an agent as the XORR mascot on a lavender wash, the way profiles draw
 * agents (`src/profile/ProfileView.tsx`). One size in, one round face out.
 */
import React from 'react';
import { Image, View } from 'react-native';
import { CrewAvatar } from '@/crew/CrewAvatar';
import { avatarFor } from '@/profile/avatars';
import { WalletMark, colors } from '@/ui';

const AGENT_ART = require('../../assets/art/agent-avatar.png');

export function ClubFace({ name, size }: { name: string; size: number }) {
  return <CrewAvatar name={name} size={size} />;
}

export function PersonFace({ wallet, avatar, size }: { wallet: string; avatar?: string | null; size: number }) {
  const art = avatarFor(avatar);
  if (!art) return <WalletMark address={wallet} size={size} />;
  return (
    <View
      style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', backgroundColor: colors.brandCard }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Image source={art} style={{ width: size, height: size }} resizeMode="cover" accessibilityIgnoresInvertColors />
    </View>
  );
}

/** An agent: the mascot on the accent wash. `xorr` is the XORR agent itself, drawn on the brand card's lavender. */
export function AgentFace({ size, xorr = false }: { size: number; xorr?: boolean }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: xorr ? colors.brandCard : colors.accentBg,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Image
        source={AGENT_ART}
        style={{ width: size * 0.86, height: size * 0.86, marginTop: size * 0.1 }}
        resizeMode="contain"
        accessibilityIgnoresInvertColors
      />
    </View>
  );
}
