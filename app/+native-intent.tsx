import { parseTripInviteTokenFromUrl } from '../lib/trips/inviteLinks';
import { queueTripInviteToken } from '../lib/trips/pendingTripInvite';

/**
 * Runs before Expo Router matches a native deep link.
 *
 * Instagram / iOS often hand us the full custom-scheme string
 * (`abroadster://trip/TOKEN`). Without rewriting, that can show
 * Expo's "Unmatched Route" instead of `app/trip/[token]`.
 */
export function redirectSystemPath({
  path,
}: {
  path: string;
  initial: boolean;
}): string {
  try {
    const raw = (path || '').trim();
    if (!raw) return '/';

    const token = parseTripInviteTokenFromUrl(raw);
    if (token) {
      queueTripInviteToken(token);
      return `/trip/${encodeURIComponent(token)}`;
    }

    // Normalize abroadster://host/path → /host/path for file routes.
    const schemeMatch = raw.match(/^abroadster:\/\/(.*)$/i);
    if (schemeMatch) {
      const rest = schemeMatch[1].replace(/^\/+/, '');
      return rest ? `/${rest}` : '/';
    }

    // Absolute https invite → in-app trip route
    if (/^https?:\/\//i.test(raw) && /\/invite/i.test(raw)) {
      const t = parseTripInviteTokenFromUrl(raw);
      if (t) {
        queueTripInviteToken(t);
        return `/trip/${encodeURIComponent(t)}`;
      }
    }

    if (raw.startsWith('/')) return raw;
    return raw;
  } catch {
    // Never throw from native-intent — fall back to home.
    return '/';
  }
}
