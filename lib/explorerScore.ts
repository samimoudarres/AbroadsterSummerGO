import { distanceMiles } from './geo';
import { schoolMapTarget } from './schoolMapTarget';
import {
  getInstitutionByName,
  getProgramByCity,
  getProgramByName,
} from './schools/catalog';
import { lookupTripCoords } from './tripCoords';
import { resolveUsUniversityCoords } from './usUniversityCoords';
import { lookupCityCenter } from './userLocation';

export type ExplorerTripInput = {
  status: 'upcoming' | 'planning';
  destinationCity: string;
  destinationCountry: string;
  latitude?: number | null;
  longitude?: number | null;
};

export type LatLng = { latitude: number; longitude: number };

function validPoint(
  lat: number | null | undefined,
  lng: number | null | undefined,
): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    !(lat === 0 && lng === 0)
  );
}

/**
 * Home university pin — catalog coords (all schools) → known campus list.
 * Never resolve home schools via the study-abroad program catalog.
 */
export function resolvePointForHomeUniversity(
  name: string | null | undefined,
): LatLng | null {
  if (!name?.trim()) return null;

  const inst = getInstitutionByName(name);
  if (inst && validPoint(inst.latitude, inst.longitude)) {
    return {
      latitude: inst.latitude as number,
      longitude: inst.longitude as number,
    };
  }

  const direct = resolveUsUniversityCoords(name);
  if (direct) {
    return { latitude: direct.latitude, longitude: direct.longitude };
  }

  if (inst) {
    const fromInst = resolveUsUniversityCoords(inst.name);
    if (fromInst) {
      return { latitude: fromInst.latitude, longitude: fromInst.longitude };
    }
  }

  return null;
}

/**
 * Study-abroad program pin — catalog coords first, then city fallback.
 */
export function resolvePointForAbroadProgram(
  name: string | null | undefined,
): LatLng | null {
  if (!name?.trim()) return null;
  const prog = getProgramByName(name);
  if (prog) {
    if (validPoint(prog.latitude, prog.longitude)) {
      return { latitude: prog.latitude, longitude: prog.longitude };
    }
    const cityPt =
      lookupTripCoords(prog.city, prog.country) ||
      lookupCityCenter(prog.city);
    if (cityPt) {
      return { latitude: cityPt.latitude, longitude: cityPt.longitude };
    }
  }
  // City-named searches / short labels
  const cityHit = lookupCityCenter(name) || getProgramByCity(name);
  if (cityHit && validPoint(cityHit.latitude, cityHit.longitude)) {
    return { latitude: cityHit.latitude, longitude: cityHit.longitude };
  }
  const cam = schoolMapTarget(name);
  if (cam) return { latitude: cam.latitude, longitude: cam.longitude };
  return null;
}

/** @deprecated Prefer resolvePointForHomeUniversity / resolvePointForAbroadProgram */
export function resolvePointForSchool(
  name: string | null | undefined,
): LatLng | null {
  return (
    resolvePointForAbroadProgram(name) || resolvePointForHomeUniversity(name)
  );
}

/** Resolve a city (+ optional country) to coordinates (sync, local only). */
export function resolvePointForCity(
  city: string | null | undefined,
  country: string | null | undefined,
): LatLng | null {
  if (!city?.trim()) return null;
  const known = lookupTripCoords(city, country ?? '');
  if (known) return known;
  const center = lookupCityCenter(city);
  if (center) {
    return { latitude: center.latitude, longitude: center.longitude };
  }
  return null;
}

function tripPoint(t: ExplorerTripInput): LatLng | null {
  if (
    typeof t.latitude === 'number' &&
    typeof t.longitude === 'number' &&
    Number.isFinite(t.latitude) &&
    Number.isFinite(t.longitude)
  ) {
    return { latitude: t.latitude, longitude: t.longitude };
  }
  return resolvePointForCity(t.destinationCity, t.destinationCountry);
}

/**
 * Explorer Score (miles):
 * baseline = home university → abroad program (straight line)
 * + unique locked-in (upcoming) trip destinations from abroad program
 *   (fallback: host city / explicit host coords when program coords are missing)
 */
export function computeExplorerScoreMiles(input: {
  homeUniversity: string | null | undefined;
  studyAbroadProgram: string | null | undefined;
  hostCity: string | null | undefined;
  hostCountry: string | null | undefined;
  hostLatitude?: number | null;
  hostLongitude?: number | null;
  trips: ExplorerTripInput[];
}): number {
  let total = 0;

  const home = resolvePointForHomeUniversity(input.homeUniversity);
  const abroadFromProgram = resolvePointForAbroadProgram(
    input.studyAbroadProgram,
  );
  const abroadFromHostCoords = validPoint(
    input.hostLatitude,
    input.hostLongitude,
  )
    ? {
        latitude: input.hostLatitude as number,
        longitude: input.hostLongitude as number,
      }
    : null;
  const abroadFromCity = resolvePointForCity(
    input.hostCity,
    input.hostCountry,
  );
  const abroad =
    abroadFromProgram || abroadFromHostCoords || abroadFromCity;

  if (home && abroad) {
    total += Math.round(
      distanceMiles(
        home.latitude,
        home.longitude,
        abroad.latitude,
        abroad.longitude,
      ),
    );
  }

  const origin = abroad || abroadFromCity || abroadFromProgram;
  if (origin) {
    const seen = new Set<string>();
    for (const t of input.trips) {
      if (t.status !== 'upcoming') continue;
      const destKey = `${t.destinationCity.trim().toLowerCase()}|${(
        t.destinationCountry || ''
      )
        .trim()
        .toLowerCase()}`;
      if (!destKey.startsWith('|') && seen.has(destKey)) continue;
      if (destKey !== '|') seen.add(destKey);

      const dest = tripPoint(t);
      if (!dest) continue;
      total += Math.round(
        distanceMiles(
          origin.latitude,
          origin.longitude,
          dest.latitude,
          dest.longitude,
        ),
      );
    }
  }

  return Math.max(0, total);
}

export function formatExplorerScore(miles: number): string {
  return Math.round(miles).toLocaleString('en-US');
}
