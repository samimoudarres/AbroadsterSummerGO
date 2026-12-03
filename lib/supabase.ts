import 'react-native-url-polyfill/auto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import AsyncStorage from '@react-native-async-storage/async-storage';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? '';
/** Prefer new publishable key; fall back to legacy anon JWT. */
const key =
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
  '';

export const hasSupabase = Boolean(url && key);

/** Cap every Supabase HTTP call so auth refresh / PostgREST can't hang the UI. */
const FETCH_TIMEOUT_MS = 12_000;

/** Same key GoTrue uses in AsyncStorage — needed for outage-safe restore. */
export const supabaseAuthStorageKey = (() => {
  try {
    const host = new URL(url || 'https://invalid.local').hostname;
    const ref = host.split('.')[0] || 'abroadster';
    return `sb-${ref}-auth-token`;
  } catch {
    return 'sb-abroadster-auth-token';
  }
})();

/**
 * Custom fetch:
 * - Hard timeout so a stalled Auth/API call can't blank the app for minutes.
 * - Never invent request retries.
 * - Map project-quota lockouts (402) to 503 so GoTrue treats them as
 *   AuthRetryableFetchError and DOES NOT wipe the persisted refresh token.
 *   (A raw 402 becomes AuthApiError → session destroyed → users logged out.)
 */
const supabaseFetch: typeof fetch = async (input, init) => {
  const controller = new AbortController();
  const parentSignal = init?.signal;
  const onParentAbort = () => controller.abort();
  if (parentSignal) {
    if (parentSignal.aborted) controller.abort();
    else parentSignal.addEventListener('abort', onParentAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(input, {
      ...init,
      signal: controller.signal,
    });
    if (res.status !== 402) return res;

    const body = await res.text().catch(() => '');
    const headers = new Headers(res.headers);
    headers.set('content-type', 'application/json');
    return new Response(
      body ||
        JSON.stringify({
          message: 'Service temporarily unavailable (project quota).',
          code: 'project_restricted',
        }),
      {
        status: 503,
        statusText: 'Service Unavailable',
        headers,
      },
    );
  } catch (e) {
    // Normalize abort into a fetch-like failure GoTrue can retry later.
    if (
      e instanceof Error &&
      (e.name === 'AbortError' || /aborted/i.test(e.message))
    ) {
      return new Response(
        JSON.stringify({
          message: 'Request timed out',
          code: 'request_timeout',
        }),
        {
          status: 503,
          statusText: 'Service Unavailable',
          headers: { 'content-type': 'application/json' },
        },
      );
    }
    throw e;
  } finally {
    clearTimeout(timer);
    if (parentSignal) parentSignal.removeEventListener('abort', onParentAbort);
  }
};

/**
 * Mirror GoTrue writes into our durable backup, but do NOT clear that backup
 * when GoTrue wipes its own key after a bad refresh — restoreSession rehydrates.
 */
const authPersistStorage = {
  getItem: (key: string) => AsyncStorage.getItem(key),
  setItem: async (key: string, value: string) => {
    await AsyncStorage.setItem(key, value);
    if (key === supabaseAuthStorageKey) {
      try {
        const { saveTokenBackup } = await import('./auth/authStorage');
        await saveTokenBackup(value);
      } catch {
        // never block auth persistence
      }
    }
  },
  removeItem: async (key: string) => {
    await AsyncStorage.removeItem(key);
  },
};

export const supabase: SupabaseClient | null = hasSupabase
  ? createClient(url, key, {
      auth: {
        storage: authPersistStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
      global: {
        fetch: supabaseFetch,
      },
    })
  : null;
