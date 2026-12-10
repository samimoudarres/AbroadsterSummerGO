import React, { useEffect } from 'react';
import { View } from 'react-native';
import { useRouter, usePathname, useGlobalSearchParams } from 'expo-router';
import * as Linking from 'expo-linking';
import { BrandBootScreen } from '../components/common/BrandBootScreen';
import { parseTripInviteTokenFromUrl } from '../lib/trips/inviteLinks';
import { queueTripInviteToken } from '../lib/trips/pendingTripInvite';

/**
 * Last-resort recovery: never leave invitees on Expo's Unmatched Route screen.
 * Parses any trip invite shape from the current path / linking URL, queues it,
 * and sends them home so AppShell opens the trip.
 */
export default function NotFound() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useGlobalSearchParams();

  useEffect(() => {
    let cancelled = false;

    const recover = async () => {
      const candidates: string[] = [];
      if (pathname) candidates.push(pathname);
      const tParam = params.t ?? params.token;
      if (typeof tParam === 'string') candidates.push(`?t=${tParam}`);
      if (Array.isArray(tParam) && tParam[0]) {
        candidates.push(`?t=${tParam[0]}`);
      }

      try {
        const initial = await Linking.getInitialURL();
        if (initial) candidates.push(initial);
      } catch {
        // ignore
      }
      try {
        const current = Linking.getLinkingURL?.();
        if (current) candidates.push(current);
      } catch {
        // ignore
      }

      let token: string | null = null;
      for (const c of candidates) {
        token = parseTripInviteTokenFromUrl(c);
        if (token) break;
        // Path-only: /a54078… when host was parsed as "trip"
        const bare = c.replace(/^\/+/, '').split(/[/?#]/)[0];
        if (/^[a-f0-9]{16,}$/i.test(bare)) {
          token = bare;
          break;
        }
      }

      if (token) queueTripInviteToken(token);
      if (!cancelled) router.replace('/');
    };

    void recover();
    return () => {
      cancelled = true;
    };
  }, [router, pathname, params.t, params.token]);

  return (
    <View style={{ flex: 1 }}>
      <BrandBootScreen />
    </View>
  );
}
