import React, { Suspense, lazy } from 'react';
import { AuthRoot } from '../components/auth/AuthRoot';
import { AgeAssuranceGate } from '../components/auth/AgeAssuranceGate';
import { BrandBootScreen } from '../components/common/BrandBootScreen';
import { useAuth } from '../lib/auth/AuthContext';

/** Lazy-load heavy native shell (maps / bottom-sheet) so login cold-start stays light. */
const AppShell = lazy(() =>
  import('../components/shell/AppShell').then((m) => ({ default: m.AppShell })),
);

export default function Index() {
  const { ready, session, passwordRecovery, isGuest } = useAuth();

  if (!ready) {
    return <BrandBootScreen />;
  }

  // Recovery sessions must stay on auth UI until a new password is saved
  if ((!session && !isGuest) || passwordRecovery) {
    return <AuthRoot />;
  }

  // Guest browse: map shell without age gate / signed-in side effects
  if (isGuest && !session) {
    return (
      <Suspense fallback={<BrandBootScreen />}>
        <AppShell />
      </Suspense>
    );
  }

  return (
    <Suspense fallback={<BrandBootScreen />}>
      <AgeAssuranceGate>
        <AppShell />
      </AgeAssuranceGate>
    </Suspense>
  );
}
