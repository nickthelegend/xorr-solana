/**
 * Crews to join and the callers people copy most — `/crew/leaderboard` (2026-11-13). On a phone it is the Crews
 * screen opened on Top callers; on a desktop window, the two side by side (`src/web/crews/WebCrewBoard.tsx`).
 */
import React from 'react';
import { useDesktop } from '@/desktop/useDesktop';
import { WebCrewBoard } from '@/web/crews/WebCrewBoard';
import { DiscoverCrews } from './index';

export default function CrewLeaderboard() {
  return useDesktop() ? <WebCrewBoard /> : <DiscoverCrews initialTab="callers" />;
}
