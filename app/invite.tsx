import React, { useEffect } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { BrandBootScreen } from '../components/common/BrandBootScreen';
import { queueTripInviteToken } from '../lib/trips/pendingTripInvite';

/**
 * Landing for HTTPS invite paths that open the app (`/invite?t=TOKEN`),
 * e.g. if a universal link ever hands off into Expo Router.
 */
export default function HttpsInviteRoute() {
  const router = useRouter();
  const params = useLocalSearchParams<{ t?: string | string[] }>();

  useEffect(() => {
    const raw = Array.isArray(params.t) ? params.t[0] : params.t;
    let token = (raw || '').trim();
    try {
      token = decodeURIComponent(token);
    } catch {
      // keep raw
    }
    queueTripInviteToken(token);
    router.replace('/');
  }, [params.t, router]);

  return (
    <View style={{ flex: 1 }}>
      <BrandBootScreen />
    </View>
  );
}
