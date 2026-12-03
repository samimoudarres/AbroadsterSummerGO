import AsyncStorage from '@react-native-async-storage/async-storage';
import type { AuthSession, LocalAccount } from './types';

const ACCOUNTS_KEY = 'abroadster.auth.localAccounts.v1';
const SESSION_KEY = 'abroadster.auth.localSession.v1';
const REMEMBER_KEY = 'abroadster.auth.remember.v1';
const RECOVERY_KEY = 'abroadster.auth.passwordRecovery.v1';
/** Lightweight signed-in snapshot so UI can stay logged in across API outages. */
const AUTH_SNAPSHOT_KEY = 'abroadster.auth.sessionSnapshot.v1';
/**
 * Durable copy of the GoTrue session JSON. GoTrue may clear `sb-*-auth-token`
 * on a non-retryable refresh failure; we keep this so reopen/restart can
 * rehydrate without forcing every customer to log in again.
 */
const TOKEN_BACKUP_KEY = 'abroadster.auth.tokenBackup.v1';

export type PersistedAuthTokens = {
  access_token?: string;
  refresh_token: string;
  expires_at?: number;
  expires_in?: number;
  token_type?: string;
  user: {
    id: string;
    email?: string | null;
    user_metadata?: Record<string, unknown> | null;
  };
};

export async function saveTokenBackup(
  sessionJson: string | PersistedAuthTokens,
): Promise<void> {
  try {
    const raw =
      typeof sessionJson === 'string' ? sessionJson : JSON.stringify(sessionJson);
    const parsed = JSON.parse(raw) as Partial<PersistedAuthTokens>;
    if (!parsed?.user?.id || !parsed.refresh_token) return;
    await AsyncStorage.setItem(TOKEN_BACKUP_KEY, raw);
  } catch {
    // ignore
  }
}

export async function loadTokenBackup(): Promise<PersistedAuthTokens | null> {
  try {
    const raw = await AsyncStorage.getItem(TOKEN_BACKUP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedAuthTokens>;
    if (!parsed?.user?.id || !parsed.refresh_token) return null;
    return {
      access_token: parsed.access_token,
      refresh_token: parsed.refresh_token,
      expires_at: parsed.expires_at,
      expires_in: parsed.expires_in,
      token_type: parsed.token_type,
      user: {
        id: parsed.user.id,
        email: parsed.user.email,
        user_metadata: parsed.user.user_metadata ?? null,
      },
    };
  } catch {
    return null;
  }
}

export async function clearTokenBackup(): Promise<void> {
  try {
    await AsyncStorage.removeItem(TOKEN_BACKUP_KEY);
  } catch {
    // ignore
  }
}

export async function loadLocalAccounts(): Promise<LocalAccount[]> {
  try {
    const raw = await AsyncStorage.getItem(ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveLocalAccounts(accounts: LocalAccount[]): Promise<void> {
  await AsyncStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
}

export async function getLocalSessionId(): Promise<string | null> {
  try {
    return (await AsyncStorage.getItem(SESSION_KEY)) || null;
  } catch {
    return null;
  }
}

export async function setLocalSessionId(userId: string | null): Promise<void> {
  if (!userId) {
    await AsyncStorage.removeItem(SESSION_KEY);
    return;
  }
  await AsyncStorage.setItem(SESSION_KEY, userId);
}

/** Remember login identifier only — never persist passwords. */
export type RememberedLogin = {
  identifier: string;
};

export async function getRememberedLogin(): Promise<RememberedLogin | null> {
  try {
    const raw = await AsyncStorage.getItem(REMEMBER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { identifier?: string; password?: string };
    const identifier = String(parsed.identifier ?? '').trim();
    if (!identifier) return null;
    // Migrate legacy entries that stored a plaintext password
    if (parsed.password) {
      await setRememberedLogin({ identifier });
    }
    return { identifier };
  } catch {
    return null;
  }
}

export async function setRememberedLogin(
  value: RememberedLogin | null,
): Promise<void> {
  if (!value?.identifier?.trim()) {
    await AsyncStorage.removeItem(REMEMBER_KEY);
    return;
  }
  await AsyncStorage.setItem(
    REMEMBER_KEY,
    JSON.stringify({ identifier: value.identifier.trim() }),
  );
}

/** True while the user is mid email-recovery (must not enter AppShell). */
export async function getPasswordRecoveryPending(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(RECOVERY_KEY)) === '1';
  } catch {
    return false;
  }
}

export async function setPasswordRecoveryPending(
  pending: boolean,
): Promise<void> {
  if (!pending) {
    await AsyncStorage.removeItem(RECOVERY_KEY);
    return;
  }
  await AsyncStorage.setItem(RECOVERY_KEY, '1');
}

export async function saveAuthSnapshot(session: AuthSession): Promise<void> {
  try {
    await AsyncStorage.setItem(
      AUTH_SNAPSHOT_KEY,
      JSON.stringify({
        userId: session.userId,
        identifier: session.identifier,
        authEmail: session.authEmail,
        firstName: session.firstName,
        lastName: session.lastName,
        isVerifiedStudent: session.isVerifiedStudent,
        source: session.source,
        savedAt: Date.now(),
      }),
    );
  } catch {
    // ignore storage failures
  }
}

export async function loadAuthSnapshot(): Promise<AuthSession | null> {
  try {
    const raw = await AsyncStorage.getItem(AUTH_SNAPSHOT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AuthSession> & {
      userId?: string;
    };
    if (!parsed?.userId) return null;
    return {
      userId: parsed.userId,
      identifier: String(parsed.identifier ?? ''),
      authEmail: String(parsed.authEmail ?? ''),
      firstName: String(parsed.firstName ?? 'Abroadster'),
      lastName: String(parsed.lastName ?? ''),
      isVerifiedStudent: Boolean(parsed.isVerifiedStudent),
      source: parsed.source === 'local' ? 'local' : 'supabase',
    };
  } catch {
    return null;
  }
}

export async function clearAuthSnapshot(): Promise<void> {
  try {
    await AsyncStorage.removeItem(AUTH_SNAPSHOT_KEY);
  } catch {
    // ignore
  }
}
