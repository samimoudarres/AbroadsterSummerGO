import type { ChatProfile } from '../../data/chatTypes';
import type { UserProfile } from '../../data/types';
import {
  resolveProfileMapCoords,
  resolveStudyAbroadMapCoords,
} from './resolveProfileCoords';

function toMapUser(
  p: ChatProfile,
  resolved: {
    latitude: number;
    longitude: number;
    locationLabel: string;
  },
  opts?: {
    isFriend?: boolean;
    isCurrentUser?: boolean;
    liveLat?: number | null;
    liveLng?: number | null;
  },
): UserProfile {
  const privacy = p.locationPrivacy ?? 'exact';
  const rawCity = (p.hostCity || '').trim();
  const city =
    !rawCity || rawCity.toLowerCase() === 'abroad' ? '' : rawCity;
  const fromLabel = (resolved.locationLabel || '').split(',')[0]?.trim() || '';
  const badLabels = new Set([
    'abroad',
    'study abroad',
    'current location',
  ]);
  const labelCity =
    fromLabel && !badLabels.has(fromLabel.toLowerCase()) ? fromLabel : '';
  return {
    id: p.id,
    firstName: p.firstName,
    lastName: p.lastName,
    fullName: p.fullName,
    avatar: (p.avatar as any) ?? null,
    homeUniversity: p.homeUniversity || '',
    studyAbroadProgram: p.studyAbroadProgram || '',
    hostCity: city || labelCity || '',
    hostCountry: p.hostCountry || '',
    semester: p.semester || '',
    bio: p.bio ?? undefined,
    countriesVisited: 0,
    isFriend: opts?.isCurrentUser ? true : Boolean(opts?.isFriend),
    isCurrentUser: Boolean(opts?.isCurrentUser),
    locationPrivacy: privacy,
    liveLatitude: opts?.liveLat ?? null,
    liveLongitude: opts?.liveLng ?? null,
    latitude: resolved.latitude,
    longitude: resolved.longitude,
    locationLabel: resolved.locationLabel,
    passportBadges: [],
    albums: [],
    posts: [],
    isVerifiedStudent: p.isVerifiedStudent,
  };
}

/** Map a live/demo chat profile onto a map pin at their accurate host/program location. */
export function chatProfileToMapUser(
  p: ChatProfile,
  opts?: {
    isFriend?: boolean;
    isCurrentUser?: boolean;
    liveLat?: number | null;
    liveLng?: number | null;
  },
): UserProfile | null {
  const privacy = p.locationPrivacy ?? 'exact';
  const allowLive = privacy === 'exact';
  const liveLat = allowLive ? opts?.liveLat ?? p.liveLatitude ?? null : null;
  const liveLng = allowLive ? opts?.liveLng ?? p.liveLongitude ?? null : null;
  if (privacy === 'hidden' && !opts?.isCurrentUser) {
    return null;
  }
  const resolved = resolveProfileMapCoords({
    id: p.id,
    hostCity: p.hostCity,
    hostCountry: p.hostCountry,
    studyAbroadProgram: p.studyAbroadProgram,
    hostLatitude: p.hostLatitude,
    hostLongitude: p.hostLongitude,
    liveLatitude: liveLat,
    liveLongitude: liveLng,
    liveLocationLabel: allowLive ? p.liveLocationLabel : null,
    isCurrentUser: opts?.isCurrentUser,
  });
  if (!resolved) return null;
  return toMapUser(p, resolved, {
    ...opts,
    liveLat,
    liveLng,
  });
}

/**
 * Find-friends / guest discovery: pin at study-abroad city/program only.
 * Never uses live GPS or precise stored host coords (those can mirror GPS).
 * Friends who should see live location must use `chatProfileToMapUser` instead.
 */
export function chatProfileToStudyAbroadMapUser(
  p: ChatProfile,
  opts?: { isFriend?: boolean; isCurrentUser?: boolean },
): UserProfile | null {
  const resolved = resolveStudyAbroadMapCoords(
    {
      id: p.id,
      hostCity: p.hostCity,
      hostCountry: p.hostCountry,
      studyAbroadProgram: p.studyAbroadProgram,
      // City/program only — ignore precise host lat/lng for non-friend privacy.
      hostLatitude: null,
      hostLongitude: null,
      isCurrentUser: false,
    },
    // City-scale scatter so pins read as “in Florence”, not a street address.
    { scatterKm: 1.6 },
  );
  if (!resolved) return null;
  const mapped = toMapUser(p, resolved, {
    isFriend: opts?.isFriend,
    isCurrentUser: opts?.isCurrentUser,
    liveLat: null,
    liveLng: null,
  });
  return { ...mapped, locationPrivacy: 'city' };
}
