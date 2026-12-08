import React, { useEffect } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { BrandBootScreen } from '../../components/common/BrandBootScreen';
import { queueTripInviteToken } from '../../lib/trips/pendingTripInvite';

/**
 * Deep-link landing for `abroadster://trip/TOKEN` (and path `/trip/TOKEN`).
 * Queues the invite token, then returns to `/` so AppShell can open the trip album.
 */
export default function TripInviteRoute() {
  const router = useRouter();
  const params = useLocalSearchParams<{ token?: string | string[] }>();

  useEffect(() => {
    const raw = Array.isArray(params.token) ? params.token[0] : params.token;
    let token = (raw || '').trim();
    try {
      token = decodeURIComponent(token);
    } catch {
      // keep raw
    }
    queueTripInviteToken(token);
    router.replace('/');
  }, [params.token, router]);

  return (
    <View style={{ flex: 1 }}>
      <BrandBootScreen />
    </View>
  );
}
