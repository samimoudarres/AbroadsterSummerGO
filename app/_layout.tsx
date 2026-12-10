import 'react-native-gesture-handler';
import React, { Component, useEffect, type ErrorInfo, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import {
  useFonts,
  NunitoSans_400Regular,
  NunitoSans_700Bold,
  NunitoSans_800ExtraBold,
} from '@expo-google-fonts/nunito-sans';
import { PlayfairDisplay_700Bold } from '@expo-google-fonts/playfair-display/700Bold';
import { SpaceMono_700Bold } from '@expo-google-fonts/space-mono/700Bold';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PhoneShell } from '../components/layout/PhoneShell';
import { BrandBootScreen } from '../components/common/BrandBootScreen';
import { AuthProvider } from '../lib/auth/AuthContext';
import { initMetaSdkEarly } from '../lib/analytics/metaAppEvents';
import { initTikTokSdkEarly } from '../lib/analytics/tiktokAppEvents';

class RootErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null }
> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('RootErrorBoundary', error, info?.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <View style={styles.errorWrap}>
          <Text style={styles.errorTitle}>Something went wrong</Text>
          <Text style={styles.errorBody}>
            Please force-quit and reopen Abroadster. If this keeps happening,
            contact samimoudarres@hotmail.com.
          </Text>
        </View>
      );
    }
    return this.props.children;
  }
}

export default function RootLayout() {
  const [loaded] = useFonts({
    NunitoSans_400Regular,
    NunitoSans_700Bold,
    NunitoSans_800ExtraBold,
    PlayfairDisplay_700Bold,
    SpaceMono_700Bold,
  });

  // Register ad SDKs at cold start (ATT prompt happens later after sign-in).
  // Also capture notification-open intents before lazy AppShell mounts.
  // Production builds also check EAS Update so JS hotfixes can ship OTA.
  useEffect(() => {
    void initMetaSdkEarly();
    void initTikTokSdkEarly();
    void import('../lib/push/notificationOpen')
      .then((m) => m.bootstrapNotificationOpens())
      .catch(() => {});
    // Capture trip invite deep links before AppShell mounts (Instagram / cold start).
    void import('expo-linking')
      .then(async (Linking) => {
        const { parseTripInviteTokenFromUrl } = await import(
          '../lib/trips/inviteLinks'
        );
        const { queueTripInviteToken } = await import(
          '../lib/trips/pendingTripInvite'
        );
        const url = await Linking.getInitialURL();
        const token = parseTripInviteTokenFromUrl(url || '');
        if (token) queueTripInviteToken(token);
      })
      .catch(() => {});
    void import('../lib/updates/checkForOta')
      .then((m) => m.checkForOta())
      .catch(() => {});
  }, []);

  if (!loaded) {
    return <BrandBootScreen />;
  }

  return (
    <RootErrorBoundary>
      <SafeAreaProvider>
        <AuthProvider>
          <PhoneShell>
            <StatusBar style="dark" />
            <Stack screenOptions={{ headerShown: false }} />
          </PhoneShell>
        </AuthProvider>
      </SafeAreaProvider>
    </RootErrorBoundary>
  );
}

const styles = StyleSheet.create({
  errorWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: '#fff',
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: '700',
    marginBottom: 8,
    color: '#111',
  },
  errorBody: {
    fontSize: 14,
    color: '#555',
    textAlign: 'center',
    lineHeight: 20,
  },
});
