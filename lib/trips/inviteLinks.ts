import type { ChatTrip } from '../../data/chatTypes';
import { shortCalendarRange } from './dates';

/** App Store listing for Abroadster (ASC App Apple ID). */
export const APP_STORE_URL =
  'https://apps.apple.com/us/app/abroadster-student-network/id6800081262';

/**
 * Public HTTPS host for invite smart links.
 * Canonical production marketing site (modern landing) — not Storage, not legacy HTML hosts.
 */
const INVITE_WEB_BASE = 'https://abroadster.org';

/**
 * Custom scheme — opens Abroadster when installed.
 * Triple-slash form keeps an empty host so Expo Router resolves `/trip/TOKEN`
 * (avoids host=`trip` / path=`/TOKEN` mismatches on some iOS handoffs).
 */
export function tripInviteDeepLink(token: string): string {
  return `abroadster:///trip/${encodeURIComponent(token)}`;
}

/**
 * HTTPS smart link: opens the app when installed, otherwise the App Store.
 * Next route `/invite` (also accepts legacy `/invite.html?t=` → redirect).
 */
export function tripInviteHttpsLink(token: string): string {
  return `${INVITE_WEB_BASE}/invite?t=${encodeURIComponent(token)}`;
}

/** Public share URL used in copy / Messages (HTTPS so it works in SMS). */
export function tripInviteShareUrl(trip: Pick<ChatTrip, 'id' | 'inviteToken'>): string {
  const token = trip.inviteToken ?? trip.id;
  return tripInviteHttpsLink(token);
}

function tripPlaceLabel(trip: Pick<ChatTrip, 'destinationCity' | 'destinationCountry'>): string {
  const city = (trip.destinationCity || '').trim() || 'a trip';
  const country = (trip.destinationCountry || '').trim();
  return country ? `${city}, ${country}` : city;
}

function tripDatesLabel(
  trip: Pick<ChatTrip, 'dateStart' | 'dateEnd' | 'dateLabel'>,
): string | null {
  if (trip.dateStart && trip.dateEnd) {
    return shortCalendarRange(trip.dateStart, trip.dateEnd) || null;
  }
  const label = (trip.dateLabel || '').trim();
  return label || null;
}

/**
 * Natural clipboard / Messages copy for trip album + create-trip invites.
 */
export function buildTripInviteShareMessage(opts: {
  inviterName?: string;
  trip: Pick<
    ChatTrip,
    | 'id'
    | 'inviteToken'
    | 'destinationCity'
    | 'destinationCountry'
    | 'dateStart'
    | 'dateEnd'
    | 'dateLabel'
  >;
}): string {
  const { trip } = opts;
  const place = tripPlaceLabel(trip);
  const dates = tripDatesLabel(trip);
  const link = tripInviteShareUrl(trip);
  const when = dates ? ` on ${dates}` : '';
  return [
    `Join my trip to ${place}${when}.`,
    `Click this link to join my trip on the Abroadster app:`,
    link,
    '',
    `Don’t have Abroadster yet? Download it free: ${APP_STORE_URL}`,
  ].join('\n');
}

/** Casual share copy for draft / tentative trip schedule. */
export function buildDraftTripShareMessage(opts: {
  trip: ChatTrip;
}): string {
  const { trip } = opts;
  const place = tripPlaceLabel(trip);
  const dates = tripDatesLabel(trip);
  const link = tripInviteShareUrl(trip);
  const when = dates ? ` on ${dates}` : '';
  return [
    `hey — i'm planning a trip to ${place}${when}.`,
    `join on Abroadster so we can plan it together`,
    '',
    link,
    '',
    `don't have the app yet? grab it free: ${APP_STORE_URL}`,
  ].join('\n');
}

/** Parse trip invite token from abroadster:// or HTTPS invite URLs. */
export function parseTripInviteTokenFromUrl(url: string): string | null {
  if (!url) return null;
  try {
    const trimmed = url.trim();
    if (!trimmed) return null;

    // URL API: abroadster://trip/TOKEN → host=trip, path=/TOKEN
    try {
      const u = new URL(trimmed);
      if (u.protocol.replace(/:$/, '').toLowerCase() === 'abroadster') {
        if (u.hostname.toLowerCase() === 'trip') {
          const tok = decodeURIComponent(u.pathname.replace(/^\/+/, ''));
          if (tok && tok !== 'preview') return tok;
        }
        const pathTok = u.pathname.match(/\/trip\/([^/?#]+)/i)?.[1];
        if (pathTok) {
          const tok = decodeURIComponent(pathTok);
          if (tok && tok !== 'preview') return tok;
        }
        const qt = u.searchParams.get('t');
        if (qt?.trim()) return decodeURIComponent(qt.trim());
      }
      if (u.protocol === 'http:' || u.protocol === 'https:') {
        const qt = u.searchParams.get('t');
        if (qt?.trim() && /\/invite/i.test(u.pathname)) {
          return decodeURIComponent(qt.trim());
        }
      }
    } catch {
      // fall through to regex
    }

    // abroadster://trip/TOKEN or abroadster:///trip/TOKEN
    const scheme = trimmed.match(
      /^abroadster:\/\/(?:\/)?trip\/([^/?#]+)/i,
    );
    if (scheme?.[1]) return decodeURIComponent(scheme[1]);

    // expo-dev / linking may produce exp://.../--/trip/TOKEN
    const path = trimmed.match(/\/trip\/([^/?#]+)/i);
    if (path?.[1] && !/invite\.html/i.test(trimmed)) {
      const tok = decodeURIComponent(path[1]);
      if (tok && tok !== 'preview') return tok;
    }

    const q = trimmed.match(/[?&#]t=([^&#]+)/i);
    if (q?.[1]) return decodeURIComponent(q[1]);
  } catch {
    // ignore
  }
  return null;
}
