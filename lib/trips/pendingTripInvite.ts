/**
 * Handoff for trip invite deep links.
 * Expo Router matches `abroadster://trip/TOKEN` before AppShell mounts, so the
 * route queues the token here and redirects to `/`; AppShell then opens the trip.
 */

type Pending = { token: string; at: number };

let pending: Pending | null = null;
const subscribers = new Set<(token: string) => void>();

export function queueTripInviteToken(token: string | null | undefined): void {
  const trimmed = (token || '').trim();
  if (!trimmed || trimmed === 'preview') return;
  pending = { token: trimmed, at: Date.now() };
  for (const fn of [...subscribers]) {
    try {
      fn(trimmed);
    } catch {
      // ignore subscriber errors
    }
  }
}

export function peekPendingTripInviteToken(maxAgeMs = 120_000): string | null {
  if (!pending) return null;
  if (Date.now() - pending.at > maxAgeMs) {
    pending = null;
    return null;
  }
  return pending.token;
}

export function takePendingTripInviteToken(maxAgeMs = 120_000): string | null {
  const token = peekPendingTripInviteToken(maxAgeMs);
  pending = null;
  return token;
}

export function clearPendingTripInviteToken(): void {
  pending = null;
}

export function subscribeTripInviteToken(
  fn: (token: string) => void,
): () => void {
  subscribers.add(fn);
  const existing = peekPendingTripInviteToken();
  if (existing) {
    try {
      fn(existing);
    } catch {
      // ignore
    }
  }
  return () => {
    subscribers.delete(fn);
  };
}
