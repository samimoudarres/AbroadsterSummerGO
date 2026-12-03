import type { LocationPrivacy, UserProfile } from '../data/types';

/** Known study-abroad / trip city centers used when privacy is "city" or GPS is off. */
export const CITY_CENTERS: Record<
  string,
  { latitude: number; longitude: number; label: string }
> = {
  paris: { latitude: 48.8566, longitude: 2.3522, label: 'Paris, France' },
  london: { latitude: 51.5074, longitude: -0.1278, label: 'London, UK' },
  barcelona: { latitude: 41.3874, longitude: 2.1686, label: 'Barcelona, Spain' },
  // Slightly offset from NYU Florence campus (43.7696, 11.2558) so city-only
  // pins don't sit under the NYU logo before program-ring spread runs.
  florence: { latitude: 43.7725, longitude: 11.2535, label: 'Florence, Italy' },
  rome: { latitude: 41.9028, longitude: 12.4964, label: 'Rome, Italy' },
  prague: { latitude: 50.0755, longitude: 14.4378, label: 'Prague, Czechia' },
  amsterdam: { latitude: 52.3676, longitude: 4.9041, label: 'Amsterdam, Netherlands' },
  berlin: { latitude: 52.52, longitude: 13.405, label: 'Berlin, Germany' },
  madrid: { latitude: 40.4168, longitude: -3.7038, label: 'Madrid, Spain' },
  milan: { latitude: 45.4642, longitude: 9.19, label: 'Milan, Italy' },
  valencia: { latitude: 39.4699, longitude: -0.3763, label: 'Valencia, Spain' },
  alicante: { latitude: 38.3452, longitude: -0.481, label: 'Alicante, Spain' },
  seville: { latitude: 37.3891, longitude: -5.9845, label: 'Seville, Spain' },
  sevilla: { latitude: 37.3891, longitude: -5.9845, label: 'Seville, Spain' },
  copenhagen: { latitude: 55.6761, longitude: 12.5683, label: 'Copenhagen, Denmark' },
  dublin: { latitude: 53.3498, longitude: -6.2603, label: 'Dublin, Ireland' },
  lisbon: { latitude: 38.7223, longitude: -9.1393, label: 'Lisbon, Portugal' },
  vienna: { latitude: 48.2082, longitude: 16.3738, label: 'Vienna, Austria' },
  athens: { latitude: 37.9838, longitude: 23.7275, label: 'Athens, Greece' },
  modena: { latitude: 44.6471, longitude: 10.9252, label: 'Modena, Italy' },
  urbino: { latitude: 43.7262, longitude: 12.6366, label: 'Urbino, Italy' },
  bologna: { latitude: 44.4949, longitude: 11.3426, label: 'Bologna, Italy' },
  venice: { latitude: 45.4408, longitude: 12.3155, label: 'Venice, Italy' },
  munich: { latitude: 48.1351, longitude: 11.582, label: 'Munich, Germany' },
};

export function lookupCityCenter(cityName: string) {
  const raw = cityName.trim().toLowerCase();
  if (!raw) return null;
  // Accept "Florence", "Florence, Italy", "Firenze", etc.
  const primary = raw.split(',')[0]?.trim() || raw;
  const aliases: Record<string, string> = {
    firenze: 'florence',
    milano: 'milan',
    roma: 'rome',
    munchen: 'munich',
    'münchen': 'munich',
  };
  const key = aliases[primary] || primary;
  return CITY_CENTERS[key] ?? CITY_CENTERS[raw] ?? null;
}

/**
 * Deterministic 0–1 noise from a string (stable across reloads, not a real RNG API).
 * Used only for demo scatter / city jitter — never for real GPS users.
 */
export function hashUnit(seed: string, salt = 0): number {
  let h = 2166136261 ^ salt;
  const s = `${seed}:${salt}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  // unsigned → 0..1
  return (h >>> 0) / 4294967295;
}

/** Organic scatter around a point (km). Deterministic per seed. */
export function scatterAround(
  latitude: number,
  longitude: number,
  seed: string,
  radiusKm = 6,
): { latitude: number; longitude: number } {
  const u = hashUnit(seed, 1);
  const v = hashUnit(seed, 2);
  // Uniform-in-disk: radius ~ sqrt(u), angle ~ 2πv
  const rKm = radiusKm * Math.sqrt(u);
  const theta = v * Math.PI * 2;
  const dLat = (rKm * Math.cos(theta)) / 111.32;
  const dLng =
    (rKm * Math.sin(theta)) / (111.32 * Math.cos((latitude * Math.PI) / 180));
  return {
    latitude: latitude + dLat,
    longitude: longitude + dLng,
  };
}

export interface ResolvedMapLocation {
  latitude: number;
  longitude: number;
  locationLabel: string;
  /** How the pin was derived — useful for UI / privacy badges later */
  source: 'exact' | 'approximate' | 'city' | 'hidden';
}

/**
 * Single source of truth for where a user appears on the map.
 *
 * Priority (production-ready):
 * 1. hidden → do not show (caller should skip)
 * 2. exact + live GPS coords → use them
 * 3. approximate / coarse device location → use those coords
 * 4. city privacy OR no GPS → host city center (+ light deterministic jitter so pins don’t stack)
 *
 * Demo/seed users just populate the same fields; real accounts will fill
 * `liveLatitude` / `liveLongitude` from the device when permission allows.
 */
export function resolveMapLocation(
  user: Pick<
    UserProfile,
    | 'id'
    | 'locationPrivacy'
    | 'latitude'
    | 'longitude'
    | 'locationLabel'
    | 'hostCity'
    | 'hostCountry'
  > & {
    liveLatitude?: number | null;
    liveLongitude?: number | null;
    approximateLatitude?: number | null;
    approximateLongitude?: number | null;
  },
): ResolvedMapLocation | null {
  if (user.locationPrivacy === 'hidden') {
    return null;
  }

  const hasLiveGps =
    user.liveLatitude != null &&
    user.liveLongitude != null &&
    Number.isFinite(user.liveLatitude) &&
    Number.isFinite(user.liveLongitude);

  // Live GPS only when the profile opted into exact sharing (friends map).
  // City/discovery pins must never jump to a precise live point.
  if (hasLiveGps && user.locationPrivacy === 'exact') {
    return {
      latitude: user.liveLatitude as number,
      longitude: user.liveLongitude as number,
      locationLabel: user.locationLabel,
      source: 'exact',
    };
  }

  if (
    user.approximateLatitude != null &&
    user.approximateLongitude != null
  ) {
    return {
      latitude: user.approximateLatitude,
      longitude: user.approximateLongitude,
      locationLabel: user.locationLabel,
      source: 'approximate',
    };
  }

  // Prefer already-resolved host / program coordinates on the profile
  if (
    user.latitude != null &&
    user.longitude != null &&
    Number.isFinite(user.latitude) &&
    Number.isFinite(user.longitude)
  ) {
    return {
      latitude: user.latitude,
      longitude: user.longitude,
      locationLabel: user.locationLabel,
      source: user.locationPrivacy === 'exact' ? 'exact' : 'city',
    };
  }

  // City-only fallback from hard-coded centers
  const city =
    lookupCityCenter(user.hostCity) ||
    lookupCityCenter(user.locationLabel.split(',')[0] ?? '');

  if (city) {
    const jittered = scatterAround(city.latitude, city.longitude, user.id, 1.8);
    return {
      latitude: jittered.latitude,
      longitude: jittered.longitude,
      locationLabel: city.label,
      source: 'city',
    };
  }

  // Soft fallback so search never drops a real profile
  const fallback = scatterAround(48.2, 10.5, user.id, 180);
  return {
    latitude: fallback.latitude,
    longitude: fallback.longitude,
    locationLabel: user.locationLabel || user.hostCity || 'Abroad',
    source: 'city',
  };
}

export type LocationPrivacySetting = LocationPrivacy;
