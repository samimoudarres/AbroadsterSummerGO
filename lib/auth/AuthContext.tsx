import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import * as Linking from 'expo-linking';
import {
  bindSessionUserId,
  chatRepo,
  hydrateCachedMeFromDisk,
  initChat,
} from '../chat/repository';
import type { AuthSession, SignupDraft } from './types';
import {
  restoreSession,
  signInWithIdentifier,
  signOut as authSignOut,
  signUpWithDraft,
  deleteMyAccount as authDeleteMyAccount,
} from './authService';
import {
  getPasswordRecoveryPending,
  getRememberedLogin,
  saveAuthSnapshot,
  setPasswordRecoveryPending,
} from './authStorage';
import { consumePasswordRecoveryUrl } from './passwordReset';
import { resetAgeAllowedThisSession } from './ageAssurance';
import { hasSupabase, supabase } from '../supabase';
import {
  requestLaunchPermissions,
  requestAndRegisterPush,
} from '../push/permissions';
import { startNotificationRealtimeBridge } from '../push/realtimeBridge';

/** Join home + abroad school chats as soon as a live session exists. */
async function ensureSchoolChats(): Promise<void> {
  try {
    await initChat();
    // Defer school sync so login/restore isn't competing with Auth token
    // refresh for the same exhausted DB Disk IO budget.
    setTimeout(() => {
      void chatRepo.getMyCommunities().catch(() => {});
    }, 1500);
  } catch {
    // Profile/schools may still be incomplete; Community Retry covers this
  }
}

type AuthContextValue = {
  ready: boolean;
  session: AuthSession | null;
  /** Browse map without an account (no Supabase auth session). */
  isGuest: boolean;
  enterGuest: () => void;
  exitGuest: () => void;
  /** Mid email-link password recovery — stay on auth UI, not AppShell. */
  passwordRecovery: boolean;
  beginPasswordRecovery: () => void;
  clearPasswordRecovery: () => Promise<void>;
  /** After signup: land on map with Europe + home-uni filter + suggested overlay. */
  openMapOnboardingAfterAuth: boolean;
  clearOpenMapOnboardingAfterAuth: () => void;
  /** Open signup from a guest CTA (exits guest, returns to AuthRoot signup). */
  requestGuestSignup: () => void;
  guestSignupRequested: boolean;
  clearGuestSignupRequest: () => void;
  signUp: (draft: SignupDraft) => Promise<void>;
  signIn: (
    identifier: string,
    password: string,
    remember: boolean,
  ) => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  rememberedIdentifier: string;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [isGuest, setIsGuest] = useState(false);
  const [guestSignupRequested, setGuestSignupRequested] = useState(false);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const [openMapOnboardingAfterAuth, setOpenMapOnboardingAfterAuth] =
    useState(false);
  const [rememberedIdentifier, setRememberedIdentifier] = useState('');
  const stopPushBridge = useRef<(() => void) | null>(null);
  /** True only while the user explicitly signed out / deleted account. */
  const explicitSignOutRef = useRef(false);

  const enterGuest = useCallback(() => {
    setGuestSignupRequested(false);
    setIsGuest(true);
  }, []);

  const exitGuest = useCallback(() => {
    setIsGuest(false);
  }, []);

  const requestGuestSignup = useCallback(() => {
    setIsGuest(false);
    setGuestSignupRequested(true);
  }, []);

  const clearGuestSignupRequest = useCallback(() => {
    setGuestSignupRequested(false);
  }, []);

  const beginPasswordRecovery = useCallback(() => {
    setPasswordRecovery(true);
  }, []);

  const clearPasswordRecovery = useCallback(async () => {
    await setPasswordRecoveryPending(false);
    setPasswordRecovery(false);
    if (hasSupabase && supabase) {
      try {
        // Drop recovery session so it can't open AppShell
        explicitSignOutRef.current = true;
        await supabase.auth.signOut({ scope: 'local' });
      } catch {
        explicitSignOutRef.current = false;
      }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const remembered = await getRememberedLogin();
        if (!cancelled && remembered) {
          setRememberedIdentifier(remembered.identifier || '');
        }
        const recovery = await getPasswordRecoveryPending();
        if (!cancelled && recovery) {
          setPasswordRecovery(true);
        }
        const restored = recovery ? null : await restoreSession();
        if (!cancelled) {
          bindSessionUserId(restored?.userId ?? null);
          // Warm me profile from disk before AppShell mounts so map/home
          // can paint friends + feed without waiting on network.
          if (restored?.userId) {
            await hydrateCachedMeFromDisk().catch(() => null);
          }
          try {
            const { warmThumbRegistry } = await import(
              '../images/thumbRegistry'
            );
            warmThumbRegistry();
          } catch {
            // ignore
          }
          setSession(restored);
          setReady(true);
        }
        if (!cancelled) {
          if (restored) {
            void ensureSchoolChats();
            void requestAndRegisterPush();
          } else {
            void initChat();
          }
        }
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Keep app session aligned with GoTrue — but never treat a transient
  // outage SIGNED_OUT as a real logout (restore from persisted tokens).
  useEffect(() => {
    if (!hasSupabase || !supabase) return;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, next) => {
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
        if (!next?.user) return;
        const meta = next.user.user_metadata ?? {};
        const nextSession = {
          userId: next.user.id,
          identifier: next.user.email || '',
          authEmail: next.user.email || '',
          firstName: (meta.first_name as string) || 'Abroadster',
          lastName: (meta.last_name as string) || '',
          isVerifiedStudent: Boolean(meta.is_verified_student),
          source: 'supabase' as const,
        };
        void saveAuthSnapshot(nextSession);
        bindSessionUserId(next.user.id);
        setSession(nextSession);
        setIsGuest(false);
        return;
      }
      if (event === 'SIGNED_OUT') {
        if (explicitSignOutRef.current) {
          explicitSignOutRef.current = false;
          return;
        }
        // NEVER await getSession/restore inside onAuthStateChange — that
        // deadlocks the auth lock and blanks the whole app for minutes.
        // Spurious / outage-driven sign-out: restore off the callback stack.
        // Never clear the UI session here — only explicit signOut does that.
        setTimeout(() => {
          void (async () => {
            try {
              const restored = await restoreSession();
              if (restored) {
                bindSessionUserId(restored.userId);
                setSession(restored);
                setIsGuest(false);
              }
            } catch {
              // leave existing UI session alone
            }
          })();
        }, 0);
      }
    });
    return () => {
      subscription.unsubscribe();
    };
  }, []);

  // Deep links from password-reset emails
  useEffect(() => {
    let alive = true;
    const handleUrl = async (url: string | null) => {
      if (!url || !alive) return;
      const ok = await consumePasswordRecoveryUrl(url);
      if (ok && alive) {
        setPasswordRecovery(true);
        setSession(null);
      }
    };
    void Linking.getInitialURL().then((url) => void handleUrl(url));
    const sub = Linking.addEventListener('url', ({ url }) => {
      void handleUrl(url);
    });
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);

  useEffect(() => {
    stopPushBridge.current?.();
    stopPushBridge.current = null;
    if (!session?.userId) return;
    stopPushBridge.current = startNotificationRealtimeBridge(session.userId);
    return () => {
      stopPushBridge.current?.();
      stopPushBridge.current = null;
    };
  }, [session?.userId]);

  useEffect(() => {
    if (!session?.userId) return;
    let stop: (() => void) | undefined;
    void import('../analytics/recordActivity').then((m) => {
      stop = m.startAppOpenTracking();
    });
    void (async () => {
      try {
        const meta = await import('../analytics/metaAppEvents');
        await meta.requestMetaTrackingConsent();
      } catch {
        // ATT / Meta must never block the app
      }
      try {
        // Re-init TikTok after ATT so Test Events / tracking can succeed.
        const tiktok = await import('../analytics/tiktokAppEvents');
        await tiktok.initTikTokAfterTrackingConsent();
      } catch {
        // TikTok must never block the app
      }
    })();
    return () => {
      stop?.();
    };
  }, [session?.userId]);

  const signUp = useCallback(async (draft: SignupDraft) => {
    const s = await signUpWithDraft(draft);
    bindSessionUserId(s.userId);
    await ensureSchoolChats();
    await requestLaunchPermissions();
    setIsGuest(false);
    setGuestSignupRequested(false);
    setSession(s);
    setOpenMapOnboardingAfterAuth(true);
  }, []);

  const signIn = useCallback(
    async (identifier: string, password: string, remember: boolean) => {
      await setPasswordRecoveryPending(false);
      setPasswordRecovery(false);
      const s = await signInWithIdentifier(identifier, password, remember);
      bindSessionUserId(s.userId);
      await ensureSchoolChats();
      void requestAndRegisterPush();
      setIsGuest(false);
      setGuestSignupRequested(false);
      setSession(s);
      setOpenMapOnboardingAfterAuth(false);
      try {
        const { logLogin } = await import('../analytics/conversionEvents');
        logLogin();
      } catch {
        // analytics must never block login
      }
    },
    [],
  );

  const signOut = useCallback(async () => {
    stopPushBridge.current?.();
    stopPushBridge.current = null;
    explicitSignOutRef.current = true;
    try {
      await authSignOut();
    } finally {
      // Always leave the signed-in shell, even if network sign-out fails
      bindSessionUserId(null);
      setSession(null);
      setIsGuest(false);
      setGuestSignupRequested(false);
      setOpenMapOnboardingAfterAuth(false);
      resetAgeAllowedThisSession();
      await setPasswordRecoveryPending(false);
      setPasswordRecovery(false);
    }
  }, []);

  const deleteAccount = useCallback(async () => {
    stopPushBridge.current?.();
    stopPushBridge.current = null;
    explicitSignOutRef.current = true;
    try {
      await authDeleteMyAccount();
    } finally {
      bindSessionUserId(null);
      setSession(null);
      setIsGuest(false);
      setGuestSignupRequested(false);
      setOpenMapOnboardingAfterAuth(false);
      resetAgeAllowedThisSession();
      await setPasswordRecoveryPending(false);
      setPasswordRecovery(false);
    }
  }, []);

  const clearOpenMapOnboardingAfterAuth = useCallback(() => {
    setOpenMapOnboardingAfterAuth(false);
  }, []);

  const value = useMemo(
    () => ({
      ready,
      session,
      isGuest,
      enterGuest,
      exitGuest,
      requestGuestSignup,
      guestSignupRequested,
      clearGuestSignupRequest,
      passwordRecovery,
      beginPasswordRecovery,
      clearPasswordRecovery,
      openMapOnboardingAfterAuth,
      clearOpenMapOnboardingAfterAuth,
      signUp,
      signIn,
      signOut,
      deleteAccount,
      rememberedIdentifier,
    }),
    [
      ready,
      session,
      isGuest,
      enterGuest,
      exitGuest,
      requestGuestSignup,
      guestSignupRequested,
      clearGuestSignupRequest,
      passwordRecovery,
      beginPasswordRecovery,
      clearPasswordRecovery,
      openMapOnboardingAfterAuth,
      clearOpenMapOnboardingAfterAuth,
      signUp,
      signIn,
      signOut,
      deleteAccount,
      rememberedIdentifier,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
