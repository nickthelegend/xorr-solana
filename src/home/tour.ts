/** Whether this phone has seen the first-run tour (`/tour`), kept on the phone: it is about the device, not the account. */
import AsyncStorage from '@react-native-async-storage/async-storage';

export const TOUR_SEEN_KEY = 'xorr:v2:tour-seen';

export async function tourSeen(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(TOUR_SEEN_KEY)) === '1';
  } catch {
    // Storage that cannot be read does not hold Home back behind a tour.
    return true;
  }
}

export async function markTourSeen(): Promise<void> {
  await AsyncStorage.setItem(TOUR_SEEN_KEY, '1').catch(() => undefined);
}
