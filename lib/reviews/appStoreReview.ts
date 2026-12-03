/**
 * App Store review prompts at positive “win” moments.
 *
 * Uses Apple/Google’s native in-app review UI (stars → store rating) via
 * expo-store-review when available. Falls back to the store “write review”
 * deep link. Soft pre-prompt is a light Abroadster sheet so we only send
 * happy users into the native flow (protects ratings).
 *
 * Product rules:
 * - At most one ask per app session
 * - Only after configured positive moments
 * - Cool-down between asks; skip once prompted for the current app version
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import { AppState, Platform } from 'react-native';

export type ReviewMoment =
  | 'third_open'
  | 'second_friend'
  | 'post_created'
  | 'group_message';

const STORAGE_KEY = 'abroadster.review.v1';
const APP_STORE_ID = '6800081262';
/** Minimum days between prompts even across versions. */
const COOLDOWN_DAYS = 60;
/** Delay so we don’t interrupt the success action mid-flow. */
const ASK_DELAY_MS = 1800;

type ReviewState = {
  openCount: number;
  /** ISO timestamp of last time we showed any review ask. */
  lastAskedAt: string | null;
  /** App version string we last asked on. */
  lastAskedVersion: string | null;
  /** Lifetime successful friend-adds attributed for review (local). */
  friendsAddedCount: number;
};

type SoftPromptHandler = (moment: ReviewMoment) => void;

let sessionAsked = false;
let pendingTimer: ReturnType<typeof setTimeout> | null = null;
let softPromptHandler: SoftPromptHandler | null = null;
let bootstrappedOpens = false;

function appVersion(): string {
  return (
    Constants.expoConfig?.version ||
    Constants.nativeAppVersion ||
    '0'
  );
}

async function loadState(): Promise<ReviewState> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        openCount: 0,
        lastAskedAt: null,
        lastAskedVersion: null,
        friendsAddedCount: 0,
      };
    }
    const parsed = JSON.parse(raw) as Partial<ReviewState>;
    return {
      openCount: Number(parsed.openCount) || 0,
      lastAskedAt: parsed.lastAskedAt ?? null,
      lastAskedVersion: parsed.lastAskedVersion ?? null,
      friendsAddedCount: Number(parsed.friendsAddedCount) || 0,
    };
  } catch {
    return {
      openCount: 0,
      lastAskedAt: null,
      lastAskedVersion: null,
      friendsAddedCount: 0,
    };
  }
}

async function saveState(next: ReviewState): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage failures — review is best-effort
  }
}

function daysSince(iso: string | null): number {
  if (!iso) return Number.POSITIVE_INFINITY;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return Number.POSITIVE_INFINITY;
  return (Date.now() - t) / (1000 * 60 * 60 * 24);
}

async function canAsk(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  if (sessionAsked) return false;
  if (AppState.currentState !== 'active') return false;

  const state = await loadState();
  const version = appVersion();
  if (state.lastAskedVersion && state.lastAskedVersion === version) {
    return false;
  }
  if (daysSince(state.lastAskedAt) < COOLDOWN_DAYS) {
    return false;
  }
  return true;
}

function markSessionAsked(): void {
  sessionAsked = true;
}

/** Persist that we completed a review ask for this app version (cool-down). */
export async function markReviewAskCompleted(): Promise<void> {
  sessionAsked = true;
  const state = await loadState();
  state.lastAskedAt = new Date().toISOString();
  state.lastAskedVersion = appVersion();
  await saveState(state);
}

/** Register the UI that shows the soft “how are you liking Abroadster?” sheet. */
export function setReviewSoftPromptHandler(handler: SoftPromptHandler | null) {
  softPromptHandler = handler;
}

/**
 * Open the native App Store / Play review UI, or the write-review deep link.
 * Call after a positive soft rating (4–5 stars).
 */
export async function presentNativeStoreReview(): Promise<void> {
  try {
    const StoreReview = await import('expo-store-review');
    const available = await StoreReview.isAvailableAsync();
    if (available) {
      await StoreReview.requestReview();
      return;
    }
  } catch {
    // Module missing in this binary — fall through to URL
  }

  try {
    if (Platform.OS === 'ios') {
      await Linking.openURL(
        `itms-apps://apps.apple.com/app/id${APP_STORE_ID}?action=write-review`,
      );
      return;
    }
    if (Platform.OS === 'android') {
      const pkg =
        Constants.expoConfig?.android?.package || 'com.abroadster.myapp';
      await Linking.openURL(
        `market://details?id=${pkg}&showAllReviews=true`,
      );
    }
  } catch {
    // User may cancel / no store app — ignore
  }
}

/**
 * Schedule a review ask for a win moment. No-ops if session/cool-down/version
 * gates fail. Shows soft prompt when a handler is registered; otherwise
 * goes straight to the native store review.
 */
export function maybeAskForReview(moment: ReviewMoment): void {
  if (Platform.OS === 'web') return;
  if (sessionAsked) return;

  if (pendingTimer) {
    clearTimeout(pendingTimer);
    pendingTimer = null;
  }

  pendingTimer = setTimeout(() => {
    pendingTimer = null;
    void (async () => {
      try {
        if (!(await canAsk())) return;
        // Session lock first so a double-fire can’t stack prompts.
        markSessionAsked();
        if (softPromptHandler) {
          softPromptHandler(moment);
        } else {
          await markReviewAskCompleted();
          await presentNativeStoreReview();
        }
      } catch {
        // Never break the host flow for review prompting
      }
    })();
  }, ASK_DELAY_MS);
}

/** Count a cold/warm app open; ask on the 3rd lifetime open. */
export async function recordAppOpenForReview(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const state = await loadState();
    state.openCount += 1;
    await saveState(state);
    if (state.openCount === 3) {
      maybeAskForReview('third_open');
    }
  } catch {
    // ignore
  }
}

/**
 * Call once when the signed-in shell mounts so we count this session’s open
 * without double-counting React Strict Mode remounts.
 */
export function bootstrapReviewOpenCount(): void {
  if (bootstrappedOpens) return;
  bootstrappedOpens = true;
  void recordAppOpenForReview();
}

/**
 * After a successful friend add: bump local counter and ask when it hits 2
 * (user’s second friend added).
 */
export async function noteFriendAddedForReview(): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const state = await loadState();
    state.friendsAddedCount += 1;
    await saveState(state);
    if (state.friendsAddedCount === 2) {
      maybeAskForReview('second_friend');
    }
  } catch {
    // ignore
  }
}

export function notePostCreatedForReview(): void {
  maybeAskForReview('post_created');
}

export function noteGroupMessageSentForReview(): void {
  maybeAskForReview('group_message');
}
