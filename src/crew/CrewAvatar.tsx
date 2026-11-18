/** A crew's face: its crest (monogram on a lit gradient, `src/ui/Identity.tsx`), picked from the name so it never changes. */
import React from 'react';
import { CrewCrest, identityGradient } from '@/ui';

export function crewGradient(name: string) {
  return identityGradient(name);
}

export function CrewAvatar({ name, size = 44, ring = false }: { name: string; size?: number; ring?: boolean }) {
  return <CrewCrest name={name} size={size} ring={ring} />;
}
