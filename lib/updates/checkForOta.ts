import { Platform } from 'react-native';
import * as Linking from 'expo-linking';
import { parseTripInviteTokenFromUrl } from '../trips/inviteLinks';

/**
 * Download any published EAS Update for this runtime/channel.
 * If the app was cold-opened via a trip invite on a stale JS bundle
 * (Unmatched Route), apply the update immediately so the next paint
 * has invite routes / +native-intent / +not-found recovery.
 */
export async function checkForOta(): Promise<void> {
  if (__DEV__) return;
  if (Platform.OS === 'web') return;

  try {
    const Updates = await import('expo-updates');
    if (!Updates.isEnabled) return;

    const result = await Updates.checkForUpdateAsync();
    if (!result.isAvailable) return;

    await Updates.fetchUpdateAsync();

    let openedViaInvite = false;
    try {
      const url = await Linking.getInitialURL();
      openedViaInvite = Boolean(parseTripInviteTokenFromUrl(url || ''));
    } catch {
      openedViaInvite = false;
    }

    // Only force-reload on invite cold starts so normal sessions aren't jolted.
    if (openedViaInvite && Updates.reloadAsync) {
      await Updates.reloadAsync();
    }
  } catch {
    // Offline / first launch — ignore; next open will retry.
  }
}
