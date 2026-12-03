import type { MapCamera } from '../components/map/mapTypes';
import {
  getInstitutionByName,
  getLocalStudyPrograms,
  getProgramByName,
} from './schools/catalog';
import { resolveUsUniversityCoords } from './usUniversityCoords';

const CITY_CAMERAS: Record<string, MapCamera> = {
  madrid: { latitude: 40.4168, longitude: -3.7038, zoom: 12.6 },
  florence: { latitude: 43.7696, longitude: 11.2558, zoom: 12.6 },
  firenze: { latitude: 43.7696, longitude: 11.2558, zoom: 12.6 },
  barcelona: { latitude: 41.3874, longitude: 2.1686, zoom: 12.6 },
  rome: { latitude: 41.9028, longitude: 12.4964, zoom: 12.6 },
  paris: { latitude: 48.8566, longitude: 2.3522, zoom: 12.6 },
};

/** Resolve a school / program / city label to a map camera target. */
export function schoolMapTarget(label: string): MapCamera | null {
  const q = label.trim().toLowerCase();
  if (!q) return null;

  // Exact city labels (e.g. map search "Florence")
  const cityCam = CITY_CAMERAS[q];
  if (cityCam) return cityCam;

  // Exact study-abroad program before US campus lookup — "NYU London" /
  // "Florence University of the Arts" must fly to the host city, not a
  // similarly named home campus.
  const progExact = getProgramByName(label);
  if (
    progExact &&
    Number.isFinite(progExact.latitude) &&
    Number.isFinite(progExact.longitude)
  ) {
    return {
      latitude: progExact.latitude,
      longitude: progExact.longitude,
      zoom: 13.2,
    };
  }

  // Home campuses / institutions (Explorer Score + university filter).
  const campus = resolveUsUniversityCoords(label);
  if (campus) return campus;

  const inst = getInstitutionByName(label);
  if (inst) {
    if (
      Number.isFinite(inst.latitude) &&
      Number.isFinite(inst.longitude) &&
      !(inst.latitude === 0 && inst.longitude === 0)
    ) {
      return {
        latitude: inst.latitude as number,
        longitude: inst.longitude as number,
        zoom: 12,
      };
    }
    const fromInst = resolveUsUniversityCoords(inst.name);
    if (fromInst) return fromInst;
  }

  const prog = getLocalStudyPrograms().find(
    (p) =>
      p.name.toLowerCase().includes(q) ||
      p.short_name.toLowerCase().includes(q) ||
      q.includes(p.short_name.toLowerCase()) ||
      (p.city || '').toLowerCase() === q,
  );

  if (prog && Number.isFinite(prog.latitude) && Number.isFinite(prog.longitude)) {
    return { latitude: prog.latitude, longitude: prog.longitude, zoom: 13.2 };
  }

  // Last resort: city token inside the label ("… Florence", "Madrid …").
  for (const [city, cam] of Object.entries(CITY_CAMERAS)) {
    if (q.includes(city)) return cam;
  }

  return null;
}
