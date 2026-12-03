import type { ProgramPin, UserProfile } from '../../data/types';
import { getProgramByName } from '../schools/catalog';
import { matchesStudyProgram } from '../schools/matchSchool';

function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const r = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * r * Math.asin(Math.sqrt(a));
}

function normName(raw: string | null | undefined): string {
  return (raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function hashAngle(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) {
    h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return ((h % 360) * Math.PI) / 180;
}

/** Place pins on a ring around a program logo so they stay visible. */
function ringAround(
  latitude: number,
  longitude: number,
  index: number,
  total: number,
  radiusKm: number,
  seed: string,
): { latitude: number; longitude: number } {
  const n = Math.max(total, 1);
  // Even spacing + per-person hash so a lone student never lands due-south
  // of every campus logo the same way.
  const theta =
    (2 * Math.PI * index) / n - Math.PI / 2 + hashAngle(seed) * 0.35;
  const rKm = radiusKm + (n > 6 ? 0.06 * Math.floor(index / 6) : 0);
  const dLat = (rKm * Math.cos(theta)) / 111.32;
  const dLng =
    (rKm * Math.sin(theta)) / (111.32 * Math.cos((latitude * Math.PI) / 180));
  return {
    latitude: latitude + dLat,
    longitude: longitude + dLng,
  };
}

function catalogAnchorFromPerson(person: UserProfile): ProgramPin | null {
  const cat = getProgramByName(person.studyAbroadProgram || '');
  if (
    !cat ||
    !Number.isFinite(cat.latitude) ||
    !Number.isFinite(cat.longitude)
  ) {
    return null;
  }
  return {
    id: cat.slug || cat.name,
    name: cat.name,
    shortName: cat.short_name || cat.name,
    logo: cat.logo_url || '',
    latitude: cat.latitude,
    longitude: cat.longitude,
    studentCount: 0,
    city: cat.city,
    country: cat.country,
    accent: cat.accent_hex,
  };
}

function personMatchesProgram(
  person: UserProfile,
  program: ProgramPin,
): boolean {
  const study = person.studyAbroadProgram || '';
  if (!study.trim()) return false;
  return (
    matchesStudyProgram(study, program.name) ||
    matchesStudyProgram(study, program.shortName || '')
  );
}

function applyRing(
  group: UserProfile[],
  program: ProgramPin,
  radiusKm: number,
  overrides: Map<string, UserProfile>,
  claimed: Set<string>,
) {
  if (group.length === 0) return;
  group.sort((a, b) => a.id.localeCompare(b.id));
  group.forEach((person, index) => {
    claimed.add(person.id);
    const pos = ringAround(
      program.latitude,
      program.longitude,
      index,
      group.length,
      radiusKm,
      person.id,
    );
    overrides.set(person.id, {
      ...person,
      latitude: pos.latitude,
      longitude: pos.longitude,
    });
  });
}

/**
 * Fan student pins off campus logos so they sit nearby in the city instead of
 * hiding under the university marker.
 *
 * Assignment order (critical):
 * 1) Everyone whose studyAbroadProgram matches a program → that program's ring
 * 2) Anyone still sitting on/near a logo (city center == campus coords) → nearest
 *
 * Florence's city center historically matched NYU Florence lat/lng exactly, so
 * proximity-only claiming used to leave classmates stacked under the logo.
 */
export function spreadPeopleAroundProgramPins(
  people: UserProfile[],
  programs: ProgramPin[],
): UserProfile[] {
  if (people.length === 0) return people;

  const anchors = new Map<string, ProgramPin>();
  const addAnchor = (program: ProgramPin) => {
    const key = normName(program.name) || program.id;
    if (!key || anchors.has(key)) return;
    anchors.set(key, program);
  };
  for (const program of programs) addAnchor(program);
  for (const person of people) {
    const fromCatalog = catalogAnchorFromPerson(person);
    if (fromCatalog) addAnchor(fromCatalog);
  }

  if (anchors.size === 0) return people;

  const anchorList = [...anchors.values()];
  // Clear of a 65px logo at city zoom (~500–600m).
  const RING_KM = 0.55;
  // City-center stacks that land on a campus (Florence == NYU coords).
  const ON_PIN_KM = 0.9;

  const claimed = new Set<string>();
  const overrides = new Map<string, UserProfile>();

  // Pass 1: honor each student's study-abroad program (catalog / pin match).
  for (const program of anchorList) {
    const group = people.filter((person) => {
      if (claimed.has(person.id)) return false;
      if (person.isCurrentUser) return false;
      if (person.locationPrivacy === 'hidden') return false;
      return personMatchesProgram(person, program);
    });
    applyRing(group, program, RING_KM, overrides, claimed);
  }

  // Pass 2: anyone still on top of a logo (no/unknown program string).
  for (const program of anchorList) {
    const group = people.filter((person) => {
      if (claimed.has(person.id)) return false;
      if (person.isCurrentUser) return false;
      if (person.locationPrivacy === 'hidden') return false;
      const d = haversineKm(
        person.latitude,
        person.longitude,
        program.latitude,
        program.longitude,
      );
      return d <= ON_PIN_KM;
    });
    applyRing(group, program, RING_KM, overrides, claimed);
  }

  if (overrides.size === 0) return people;
  return people.map((p) => overrides.get(p.id) ?? p);
}
