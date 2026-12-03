import { getProgramByCity, getProgramByName } from '../schools/catalog';
import { lookupCityCenter, scatterAround } from '../userLocation';

export type ProfileCoordsInput = {
  id: string;
  hostCity?: string | null;
  hostCountry?: string | null;
  studyAbroadProgram?: string | null;
  hostLatitude?: number | null;
  hostLongitude?: number | null;
  /** Device GPS — used for the live pin when present. */
  liveLatitude?: number | null;
  liveLongitude?: number | null;
  /** Reverse-geocoded label for live GPS (e.g. "Boston, United States"). */
  liveLocationLabel?: string | null;
  /** When true, skip city/program scatter so the pin sits on the exact host point. */
  isCurrentUser?: boolean;
};

export type ResolvedProfileCoords = {
  latitude: number;
  longitude: number;
  locationLabel: string;
  source: 'host' | 'program' | 'city' | 'live' | 'fallback';
};

function validCoord(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

/** City center from hard-coded table or study-program catalog. */
export function lookupHostCityCenter(
  cityName: string | null | undefined,
): { latitude: number; longitude: number; label: string } | null {
  const city = (cityName || '').trim();
  if (!city) return null;
  const known = lookupCityCenter(city);
  if (known) return known;

  const aliases: Record<string, string> = {
    firenze: 'florence',
    milano: 'milan',
    roma: 'rome',
    munchen: 'munich',
    'münchen': 'munich',
  };
  const primary = city.split(',')[0]?.trim() || city;
  const q = (aliases[primary.toLowerCase()] || primary).toLowerCase();
  const hit = getProgramByCity(q);
  if (hit && validCoord(hit.latitude, hit.longitude)) {
    return {
      latitude: hit.latitude,
      longitude: hit.longitude,
      label: hit.country ? `${hit.city}, ${hit.country}` : hit.city,
    };
  }
  return null;
}

/**
 * Single source of truth for where a profile pin appears on the map.
 * Live GPS (when published) is the actual current location. Host city / program
 * is the fallback when the user is not sharing device location.
 */
export function resolveProfileMapCoords(
  p: ProfileCoordsInput,
): ResolvedProfileCoords | null {
  const city = (p.hostCity || '').trim();
  const country = (p.hostCountry || '').trim();
  const cityLabel = city
    ? country
      ? `${city}, ${country}`
      : city
    : '';

  let base: ResolvedProfileCoords | null = null;

  if (validCoord(p.hostLatitude, p.hostLongitude)) {
    const progHint = cityHintFromProgram(p.studyAbroadProgram || '');
    const prog = getProgramByName(p.studyAbroadProgram || '');
    const fallbackCity = (prog?.city || progHint || '').trim();
    let lat = p.hostLatitude as number;
    let lng = p.hostLongitude as number;
    // Host coords often equal the catalog campus point (Florence city used to
    // match NYU Florence exactly). Scatter classmates off the logo; keep me.
    if (
      !p.isCurrentUser &&
      prog &&
      validCoord(prog.latitude, prog.longitude) &&
      Math.abs(lat - prog.latitude) < 0.0008 &&
      Math.abs(lng - prog.longitude) < 0.0008
    ) {
      const scattered = scatterAround(prog.latitude, prog.longitude, p.id, 0.55);
      lat = scattered.latitude;
      lng = scattered.longitude;
    }
    base = {
      latitude: lat,
      longitude: lng,
      locationLabel:
        cityLabel ||
        (fallbackCity
          ? country
            ? `${fallbackCity}, ${country}`
            : fallbackCity
          : country || 'Study abroad'),
      source: 'host',
    };
  }

  // Prefer explicit host city over program campus when the user set a city
  // (e.g. host Firenze should not jump to a London program pin).
  if (!base && city) {
    const center = lookupHostCityCenter(city);
    if (center) {
      // Your own pin sits on the city center; others scatter slightly so they don't stack
      const point = p.isCurrentUser
        ? { latitude: center.latitude, longitude: center.longitude }
        : scatterAround(center.latitude, center.longitude, p.id, 1.2);
      base = {
        latitude: point.latitude,
        longitude: point.longitude,
        locationLabel: cityLabel || center.label,
        source: 'city',
      };
    }
  }

  if (!base) {
    const prog = getProgramByName(p.studyAbroadProgram || '');
    if (prog && validCoord(prog.latitude, prog.longitude)) {
      const point = p.isCurrentUser
        ? { latitude: prog.latitude, longitude: prog.longitude }
        : scatterAround(prog.latitude, prog.longitude, p.id, 0.8);
      base = {
        latitude: point.latitude,
        longitude: point.longitude,
        locationLabel:
          cityLabel ||
          (prog.city
            ? `${prog.city}${prog.country ? `, ${prog.country}` : ''}`
            : prog.name),
        source: 'program',
      };
    }
  }

  if (!base) {
    const prog = getProgramByName(p.studyAbroadProgram || '');
    const fromProgCity = prog ? lookupHostCityCenter(prog.city) : null;
    if (fromProgCity) {
      const point = p.isCurrentUser
        ? {
            latitude: fromProgCity.latitude,
            longitude: fromProgCity.longitude,
          }
        : scatterAround(
            fromProgCity.latitude,
            fromProgCity.longitude,
            p.id,
            1.2,
          );
      base = {
        latitude: point.latitude,
        longitude: point.longitude,
        locationLabel: cityLabel || fromProgCity.label,
        source: 'city',
      };
    }
  }

  if (validCoord(p.liveLatitude, p.liveLongitude)) {
    const liveLabel = (p.liveLocationLabel || '').trim();
    return {
      latitude: p.liveLatitude as number,
      longitude: p.liveLongitude as number,
      locationLabel: liveLabel || 'Current location',
      source: 'live',
    };
  }

  if (base) return base;

  // Always resolvable so search / profile open never drops a real user.
  // Soft Europe fallback with deterministic scatter (not shown as "live").
  const fallback = scatterAround(48.2, 10.5, p.id, 180);
  const progHint = cityHintFromProgram(p.studyAbroadProgram || '');
  const prog = getProgramByName(p.studyAbroadProgram || '');
  const fallbackCity = (prog?.city || progHint || '').trim();
  return {
    latitude: fallback.latitude,
    longitude: fallback.longitude,
    locationLabel:
      cityLabel ||
      (fallbackCity
        ? country
          ? `${fallbackCity}, ${country}`
          : fallbackCity
        : country || 'Study abroad'),
    source: 'fallback',
  };
}

const COUNTRY_CENTERS: Record<
  string,
  { latitude: number; longitude: number; label: string }
> = {
  italy: { latitude: 41.9028, longitude: 12.4964, label: 'Italy' },
  spain: { latitude: 40.4168, longitude: -3.7038, label: 'Spain' },
  france: { latitude: 48.8566, longitude: 2.3522, label: 'France' },
  'united kingdom': { latitude: 51.5074, longitude: -0.1278, label: 'United Kingdom' },
  uk: { latitude: 51.5074, longitude: -0.1278, label: 'United Kingdom' },
  ireland: { latitude: 53.3498, longitude: -6.2603, label: 'Ireland' },
  'czech republic': { latitude: 50.0755, longitude: 14.4378, label: 'Czechia' },
  czechia: { latitude: 50.0755, longitude: 14.4378, label: 'Czechia' },
  denmark: { latitude: 55.6761, longitude: 12.5683, label: 'Denmark' },
  germany: { latitude: 52.52, longitude: 13.405, label: 'Germany' },
  netherlands: { latitude: 52.3676, longitude: 4.9041, label: 'Netherlands' },
  portugal: { latitude: 38.7223, longitude: -9.1393, label: 'Portugal' },
  austria: { latitude: 48.2082, longitude: 16.3738, label: 'Austria' },
  greece: { latitude: 37.9838, longitude: 23.7275, label: 'Greece' },
};

/** Pull a known city token out of a program name (e.g. "CIEE Madrid" → Madrid). */
export function cityHintFromProgram(program: string): string | null {
  const raw = (program || '').trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  const cities = [
    'madrid',
    'barcelona',
    'florence',
    'firenze',
    'rome',
    'roma',
    'milan',
    'milano',
    'prague',
    'paris',
    'london',
    'dublin',
    'copenhagen',
    'valencia',
    'alicante',
    'seville',
    'sevilla',
    'modena',
    'urbino',
    'bologna',
    'venice',
    'munich',
    'berlin',
    'amsterdam',
    'lisbon',
    'vienna',
    'athens',
  ];
  for (const c of cities) {
    if (lower.includes(c)) return c;
  }
  return null;
}

const CITY_DISPLAY: Record<string, string> = {
  firenze: 'Florence',
  florence: 'Florence',
  roma: 'Rome',
  rome: 'Rome',
  milano: 'Milan',
  milan: 'Milan',
  sevilla: 'Seville',
  seville: 'Seville',
  london: 'London',
  paris: 'Paris',
  madrid: 'Madrid',
  barcelona: 'Barcelona',
  prague: 'Prague',
  dublin: 'Dublin',
  copenhagen: 'Copenhagen',
  berlin: 'Berlin',
  munich: 'Munich',
  amsterdam: 'Amsterdam',
  lisbon: 'Lisbon',
  vienna: 'Vienna',
  athens: 'Athens',
};

function normCityKey(city: string): string {
  const primary = city.split(',')[0]?.trim().toLowerCase() || '';
  if (primary === 'firenze') return 'florence';
  if (primary === 'roma') return 'rome';
  if (primary === 'milano') return 'milan';
  if (primary === 'sevilla') return 'seville';
  return primary;
}

/**
 * Prefer study-abroad catalog (or city token in the program name) over a stale
 * profile host city — e.g. "NYU in London" must not keep "Firenze, Italy".
 */
export function resolveHostLocationFromProgram(
  programName: string,
  fallback?: { city?: string | null; country?: string | null },
): {
  city: string;
  country: string;
  source: 'catalog' | 'hint' | 'fallback' | 'empty';
} {
  const program = (programName || '').trim();
  const fbCity = (fallback?.city || '').trim();
  const fbCountry = (fallback?.country || '').trim();

  const prog = getProgramByName(program);
  if (prog?.city?.trim()) {
    return {
      city: prog.city.trim(),
      country: (prog.country || fbCountry || '').trim(),
      source: 'catalog',
    };
  }

  const hint = cityHintFromProgram(program);
  if (hint) {
    const center = lookupHostCityCenter(hint);
    if (center?.label) {
      const parts = center.label.split(',').map((s) => s.trim());
      return {
        city: parts[0] || CITY_DISPLAY[hint] || hint,
        country: parts.slice(1).join(', ') || fbCountry,
        source: 'hint',
      };
    }
    return {
      city: CITY_DISPLAY[hint] || hint.replace(/\b\w/g, (c) => c.toUpperCase()),
      country: fbCountry,
      source: 'hint',
    };
  }

  if (fbCity) {
    return { city: fbCity, country: fbCountry, source: 'fallback' };
  }
  return { city: '', country: '', source: 'empty' };
}

/** True when profile/host city disagrees with the city implied by the program. */
export function hostCityConflictsWithProgram(
  programName: string,
  hostCity: string | null | undefined,
): boolean {
  const resolved = resolveHostLocationFromProgram(programName);
  if (resolved.source !== 'catalog' && resolved.source !== 'hint') return false;
  const current = normCityKey(hostCity || '');
  if (!current) return false;
  return current !== normCityKey(resolved.city);
}

/**
 * Study-abroad school / host-city pin only — never live GPS.
 * Used by Find friends semester mode so future/current cohorts appear at
 * their program city, spread so dense cities stay readable when zoomed in.
 */
export function resolveStudyAbroadMapCoords(
  p: ProfileCoordsInput,
  opts?: { scatterKm?: number },
): ResolvedProfileCoords | null {
  const scatterKm = opts?.scatterKm ?? 2.4;
  const city = (p.hostCity || '').trim();
  const country = (p.hostCountry || '').trim();

  const withScatter = (
    lat: number,
    lng: number,
    label: string,
    source: ResolvedProfileCoords['source'],
  ): ResolvedProfileCoords => {
    const point = scatterAround(lat, lng, p.id, scatterKm);
    return {
      latitude: point.latitude,
      longitude: point.longitude,
      locationLabel: label,
      source,
    };
  };

  const usableCity =
    city && city.toLowerCase() !== 'abroad' ? city : '';
  const usableCityLabel = usableCity
    ? country
      ? `${usableCity}, ${country}`
      : usableCity
    : '';

  // Prefer city / program centers first (privacy-safe for discovery).
  // Precise host lat/lng is a last resort — it can mirror someone's live GPS.
  if (usableCity) {
    const center = lookupHostCityCenter(usableCity);
    if (center) {
      return withScatter(
        center.latitude,
        center.longitude,
        usableCityLabel || center.label,
        'city',
      );
    }
  }

  const progHint = cityHintFromProgram(p.studyAbroadProgram || '');
  if (progHint) {
    const center = lookupHostCityCenter(progHint);
    if (center) {
      return withScatter(
        center.latitude,
        center.longitude,
        usableCityLabel || center.label,
        'city',
      );
    }
  }

  const prog = getProgramByName(p.studyAbroadProgram || '');
  if (prog && validCoord(prog.latitude, prog.longitude)) {
    return withScatter(
      prog.latitude,
      prog.longitude,
      usableCityLabel ||
        (prog.city
          ? `${prog.city}${prog.country ? `, ${prog.country}` : ''}`
          : prog.name),
      'program',
    );
  }

  const fromProgCity = prog ? lookupHostCityCenter(prog.city) : null;
  if (fromProgCity) {
    return withScatter(
      fromProgCity.latitude,
      fromProgCity.longitude,
      usableCityLabel || fromProgCity.label,
      'city',
    );
  }

  const countryCenter = COUNTRY_CENTERS[country.toLowerCase()];
  if (countryCenter) {
    return withScatter(
      countryCenter.latitude,
      countryCenter.longitude,
      usableCityLabel || countryCenter.label,
      'city',
    );
  }

  if (validCoord(p.hostLatitude, p.hostLongitude)) {
    const prettyProgCity = (prog?.city || progHint || '').trim();
    const label =
      usableCityLabel ||
      (prettyProgCity
        ? country
          ? `${prettyProgCity}, ${country}`
          : prettyProgCity
        : '') ||
      country ||
      'Europe';
    return withScatter(
      p.hostLatitude as number,
      p.hostLongitude as number,
      label,
      'host',
    );
  }

  return null;
}

/** Best-effort coords to persist on profiles.host_latitude/longitude. */
export function coordsForHostPersistence(input: {
  hostCity?: string | null;
  studyAbroadProgram?: string | null;
  hostLatitude?: number | null;
  hostLongitude?: number | null;
}): { latitude: number; longitude: number } | null {
  if (validCoord(input.hostLatitude, input.hostLongitude)) {
    return {
      latitude: input.hostLatitude as number,
      longitude: input.hostLongitude as number,
    };
  }
  const center = lookupHostCityCenter(input.hostCity);
  if (center) {
    return { latitude: center.latitude, longitude: center.longitude };
  }
  const prog = getProgramByName(input.studyAbroadProgram || '');
  if (prog && validCoord(prog.latitude, prog.longitude)) {
    return { latitude: prog.latitude, longitude: prog.longitude };
  }
  return null;
}
