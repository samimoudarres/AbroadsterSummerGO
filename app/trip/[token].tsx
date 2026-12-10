import React, { useEffect } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { BrandBootScreen } from '../../components/common/BrandBootScreen';
import { queueTripInviteToken } from '../../lib/trips/pendingTripInvite';

/**
 * Deep-link landing for `/trip/TOKEN` (from `abroadster://trip/TOKEN` after
 * +native-intent rewrite, or `abroadster:///trip/TOKEN`).
 */
export default function TripInviteRoute() {
  const router = useRouter();
  const params = useLocalSearchParams<{ token?: string | string[] }>();
  const raw = Array.isArray(params.token) ? params.token[0] : params.token;
  let token = (raw || '').trim();
  try {
    token = decodeURIComponent(token);
  } catch {
    // keep raw
  }

  // Queue synchronously so AppShell can pick it up even if replace races.
  if (token) queueTripInviteToken(token);

  useEffect(() => {
    if (token) queueTripInviteToken(token);
    router.replace('/');
  }, [token, router]);

  return (
    <View style={{ flex: 1 }}>
      <BrandBootScreen />
    </View>
  );
}
