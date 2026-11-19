/**
 * `/tour` (2026-11-20): starts the guided walkthrough over Home and the tabs (src/tour), from links and from You →
 * "Take the tour". It replaced the three swipe cards that explained the app up front; the walkthrough points at each
 * thing on the real screens instead.
 */
import React, { useEffect } from 'react';
import { useRouter } from 'expo-router';
import { startTour } from '@/tour/store';
import { Screen } from '@/ui';

export default function Tour() {
  const router = useRouter();
  useEffect(() => {
    startTour();
    // Back to the tabs: a sheet left open would sit above the walkthrough.
    if (router.canDismiss()) router.dismissAll();
    router.navigate('/');
  }, [router]);
  return <Screen gutter="none" />;
}
