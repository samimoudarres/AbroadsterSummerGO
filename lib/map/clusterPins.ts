import type { ProgramPin, TripPin, UserProfile } from '../../data/types';
import { hasRealProfilePhoto as profileHasPhoto } from '../social/friendMatch';
import { lookupHostCityCenter } from './resolveProfileCoords';

export type ClusterGlowKind =
  | 'person'
  | 'upcoming'
  | 'planning'
  | 'past'
  | 'program';

export type MapClusterMember =
  | { kind: 'person'; person: UserProfile }
  | { kind: 'trip'; trip: TripPin }
  | { kind: 'program'; program: ProgramPin };

export interface MapCluster {
  id: string;
  latitude: number;
  longitude: number;
  members: MapClusterMember[];
  /** Highest-priority glow for the stack. */
  glowKind: ClusterGlowKind;
  title: string;
  subtitle?: string;
  /** Avatar / logo sources for stacked faces (people first). */
  faceSources: unknown[];
  /** True when only one underlying entity (forward presses). */
  isSingleton: boolean;
  /**
   * Find-friends city crowd: render avatars side-by-side (Snapchat Bitmoji style)
   * instead of a tiny overlapping stack.
   */
  crowdLayout?: boolean;
}

function cellSizeDegrees(zoom: number): number {
  // Larger cells when zoomed out → more clustering; shrink as you zoom in.
  if (zoom >= 14.5) return 0;
  if (zoom >= 13) return 0.004;
  if (zoom >= 12) return 0.01;
  if (zoom >= 11) return 0.02;
  if (zoom >= 10) return 0.04;
  if (zoom >= 8) return 0.08;
  return 0.16;
}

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

/** How tightly Find friends keeps a city cohort together by zoom. */
function findFriendsGroupKm(zoom: number): number {
  // Stay as one city crowd until you're quite zoomed in, then expand to
  // individual Bitmoji-style pins (spreadCityCrowds handles fan-out).
  if (zoom >= 11.8) return 0;
  if (zoom >= 10) return 6;
  if (zoom >= 8) return 18;
  if (zoom >= 6) return 45;
  return 90;
}

function memberPriority(m: MapClusterMember): number {
  if (m.kind === 'person') return 0;
  if (m.kind === 'trip' && m.trip.status === 'upcoming') return 1;
  if (m.kind === 'trip' && m.trip.status === 'planning') return 2;
  if (m.kind === 'trip') return 3;
  return 4;
}

function sortMembers(members: MapClusterMember[]): MapClusterMember[] {
  return [...members].sort((a, b) => memberPriority(a) - memberPriority(b));
}

function glowFor(members: MapClusterMember[]): ClusterGlowKind {
  const sorted = sortMembers(members);
  const top = sorted[0];
  if (!top) return 'person';
  if (top.kind === 'person') return 'person';
  if (top.kind === 'trip') {
    if (top.trip.status === 'upcoming') return 'upcoming';
    if (top.trip.status === 'past') return 'past';
    return 'planning';
  }
  return 'program';
}

function normalizeCityToken(raw: string | null | undefined): string | undefined {
  const city = (raw || '').trim();
  if (!city) return undefined;
  const lower = city.toLowerCase();
  if (
    lower === 'abroad' ||
    lower === 'study abroad' ||
    lower === 'current location'
  ) {
    return undefined;
  }
  if (lower === 'firenze') return 'Florence';
  if (lower === 'roma') return 'Rome';
  if (lower === 'milano') return 'Milan';
  return city;
}

function cityLabelForPeople(
  people: Extract<MapClusterMember, { kind: 'person' }>[],
): string | undefined {
  const counts = new Map<string, number>();
  for (const m of people) {
    const fromHost = normalizeCityToken(m.person.hostCity);
    const fromLabel = normalizeCityToken(
      (m.person.locationLabel || '').split(',')[0],
    );
    const city = fromHost || fromLabel;
    if (!city) continue;
    counts.set(city, (counts.get(city) ?? 0) + 1);
  }
  let best: string | undefined;
  let bestN = 0;
  for (const [city, n] of counts) {
    if (n > bestN) {
      best = city;
      bestN = n;
    }
  }
  return best;
}

function captionFor(members: MapClusterMember[]): {
  title: string;
  subtitle?: string;
} {
  const people = members.filter((m) => m.kind === 'person') as Extract<
    MapClusterMember,
    { kind: 'person' }
  >[];
  const trips = members.filter((m) => m.kind === 'trip') as Extract<
    MapClusterMember,
    { kind: 'trip' }
  >[];
  const programs = members.filter((m) => m.kind === 'program') as Extract<
    MapClusterMember,
    { kind: 'program' }
  >[];

  if (members.length === 1) {
    const only = members[0];
    if (only.kind === 'person') {
      const p = only.person;
      return {
        title: p.isCurrentUser ? 'You' : p.firstName,
        subtitle: p.isCurrentUser
          ? p.hostCity || p.homeUniversity
          : p.homeUniversity,
      };
    }
    if (only.kind === 'trip') {
      const names = only.trip.members.map((m) => m.firstName);
      const title =
        names.length === 0
          ? only.trip.destinationCity
          : names.length === 1
            ? names[0]
            : names.length === 2
              ? `${names[0]} & ${names[1]}`
              : `${names[0]}, ${names[1].slice(0, 3)}...`;
      return { title, subtitle: only.trip.destinationCity };
    }
    return {
      title: only.program.shortName || only.program.name,
      subtitle: only.program.city,
    };
  }

  // Find-friends / person crowds: city + headcount reads as population.
  if (people.length === members.length && people.length > 1) {
    const city = cityLabelForPeople(people);
    return {
      title: city || `${people.length} students`,
      subtitle: city ? `${people.length} students` : undefined,
    };
  }

  if (people.length > 0) {
    const lead = people[0].person;
    const name = lead.isCurrentUser ? 'You' : lead.firstName;
    const others = members.length - 1;
    return {
      title: others > 0 ? `${name} & ${others} others` : name,
      subtitle:
        trips.length > 0
          ? `${trips.length} trip${trips.length === 1 ? '' : 's'}`
          : programs.length > 0
            ? `${programs.length} program${programs.length === 1 ? '' : 's'}`
            : undefined,
    };
  }

  if (trips.length > 0) {
    return {
      title: `${trips.length} trip${trips.length === 1 ? '' : 's'}`,
      subtitle:
        programs.length > 0
          ? `${programs.length} program${programs.length === 1 ? '' : 's'}`
          : trips[0].trip.destinationCity,
    };
  }

  return {
    title: `${programs.length} program${programs.length === 1 ? '' : 's'}`,
    subtitle: programs[0]?.program.city,
  };
}

/** Named face slots so missing avatars still get letter defaults. */
export type ClusterFaceSlot = { source: unknown; name: string };

/**
 * True when the avatar is a real uploaded photo (not ui-avatars initials).
 * Preview-order only — does not change clustering.
 */
function memberHasPhoto(avatar: unknown): boolean {
  if (typeof avatar === 'number') return true; // bundled require() assets
  return profileHasPhoto(avatar as string | null | undefined);
}

/**
 * Prefer every person in the cluster, then trip mates, then program logos —
 * fills the circle instead of leaving blank slots when only one URI loads.
 *
 * Among people (and trip mates), real profile photos are shown first in the
 * visible ~4–5 face preview so clusters look more “alive” when choosing who
 * fits in the stack. Cluster membership / counts / sheet order are unchanged.
 */
export function clusterFaceSlots(
  members: MapClusterMember[],
  maxFaces = 4,
): ClusterFaceSlot[] {
  const out: ClusterFaceSlot[] = [];
  const seen = new Set<string>();
  const push = (source: unknown, name: string, key: string) => {
    if (out.length >= maxFaces) return;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ source, name: name || 'A' });
  };

  const people = members.filter(
    (m): m is Extract<MapClusterMember, { kind: 'person' }> =>
      m.kind === 'person',
  );
  // Preview-only sort: photos first, then stable id (does not mutate `members`).
  const peopleForPreview = [...people].sort((a, b) => {
    const ap = memberHasPhoto(a.person.avatar) ? 0 : 1;
    const bp = memberHasPhoto(b.person.avatar) ? 0 : 1;
    if (ap !== bp) return ap - bp;
    return String(a.person.id).localeCompare(String(b.person.id));
  });
  for (const m of peopleForPreview) {
    const p = m.person;
    push(
      p.avatar,
      p.fullName || p.firstName || 'A',
      `person:${p.id}`,
    );
  }

  if (out.length < maxFaces) {
    for (const m of members) {
      if (m.kind !== 'trip') continue;
      const mates = [...m.trip.members].sort((a, b) => {
        const ap = memberHasPhoto(a.avatar) ? 0 : 1;
        const bp = memberHasPhoto(b.avatar) ? 0 : 1;
        if (ap !== bp) return ap - bp;
        return String(a.userId || a.firstName || '').localeCompare(
          String(b.userId || b.firstName || ''),
        );
      });
      for (const mem of mates) {
        push(
          mem.avatar,
          mem.firstName || 'A',
          `tripmem:${mem.userId || mem.firstName}`,
        );
        if (out.length >= maxFaces) break;
      }
      if (out.length >= maxFaces) break;
    }
  }

  if (out.length < maxFaces) {
    for (const m of members) {
      if (m.kind !== 'program' || !m.program.logo) continue;
      push(
        m.program.logo,
        m.program.shortName || m.program.name || 'P',
        `program:${m.program.id}`,
      );
    }
  }

  return out;
}

function faceSourcesFor(
  members: MapClusterMember[],
  maxFaces = 4,
): unknown[] {
  return clusterFaceSlots(members, maxFaces).map((s) => s.source);
}

function personCityKey(person: UserProfile): string | undefined {
  const fromHost = normalizeCityToken(person.hostCity);
  const fromLabel = normalizeCityToken(
    (person.locationLabel || '').split(',')[0],
  );
  const city = fromHost || fromLabel;
  return city ? city.toLowerCase() : undefined;
}

/**
 * Find friends: one crowd per study-abroad city until zoomed in, pinned at the
 * real city center (avoids duplicate "Barcelona" stacks from program scatter).
 */
function clusterFindFriendsPeople(
  people: UserProfile[],
  zoom: number,
): MapCluster[] {
  if (people.length === 0) return [];

  const groupKm = findFriendsGroupKm(zoom);
  if (groupKm <= 0) {
    return people.map((person, i) =>
      singletonCluster({ kind: 'person', person }, i),
    );
  }

  const byCity = new Map<string, UserProfile[]>();
  const leftovers: UserProfile[] = [];
  for (const person of people) {
    const key = personCityKey(person);
    if (!key) {
      leftovers.push(person);
      continue;
    }
    const list = byCity.get(key);
    if (list) list.push(person);
    else byCity.set(key, [person]);
  }

  const clusters: MapCluster[] = [];
  let idx = 0;

  const cityKeys = [...byCity.keys()].sort();
  for (const key of cityKeys) {
    const group = byCity.get(key)!;
    group.sort((a, b) => a.id.localeCompare(b.id));

    const prettyRaw =
      normalizeCityToken(group[0].hostCity) ||
      normalizeCityToken(
        (group[0].locationLabel || '').split(',')[0],
      ) ||
      normalizeCityToken(key) ||
      key;
    const pretty = prettyRaw.replace(/\b\w/g, (c) => c.toUpperCase());
    const center = lookupHostCityCenter(pretty) || lookupHostCityCenter(key);

    if (group.length === 1) {
      const alone = group[0];
      const members: MapClusterMember[] = [
        { kind: 'person', person: alone },
      ];
      clusters.push({
        id: `crowd:${idx++}:${alone.id}`,
        latitude: center?.latitude ?? alone.latitude,
        longitude: center?.longitude ?? alone.longitude,
        members,
        glowKind: 'person',
        title: pretty,
        subtitle: '1 student',
        faceSources: faceSourcesFor(members, 6),
        isSingleton: true,
        crowdLayout: false,
      });
      continue;
    }

    let lat = 0;
    let lng = 0;
    for (const p of group) {
      lat += p.latitude;
      lng += p.longitude;
    }
    lat /= group.length;
    lng /= group.length;

    const members: MapClusterMember[] = group.map((person) => ({
      kind: 'person' as const,
      person,
    }));
    clusters.push({
      id: `crowd:${idx++}:${key}:${group.length}`,
      latitude: center?.latitude ?? lat,
      longitude: center?.longitude ?? lng,
      members,
      glowKind: 'person',
      title: pretty,
      subtitle: `${group.length} students`,
      faceSources: faceSourcesFor(members, 6),
      isSingleton: false,
      crowdLayout: true,
    });
  }

  // Rare: no city label — fall back to proximity clustering
  if (leftovers.length) {
    const sorted = [...leftovers].sort((a, b) => a.id.localeCompare(b.id));
    const assigned = new Set<string>();
    for (const seed of sorted) {
      if (assigned.has(seed.id)) continue;
      const group = sorted.filter((p) => {
        if (assigned.has(p.id)) return false;
        if (p.id === seed.id) return true;
        return (
          haversineKm(seed.latitude, seed.longitude, p.latitude, p.longitude) <=
          groupKm
        );
      });
      for (const p of group) assigned.add(p.id);
      if (group.length === 1) {
        clusters.push(
          singletonCluster({ kind: 'person', person: group[0] }, idx++),
        );
        continue;
      }
      let lat = 0;
      let lng = 0;
      for (const p of group) {
        lat += p.latitude;
        lng += p.longitude;
      }
      const members: MapClusterMember[] = group.map((person) => ({
        kind: 'person' as const,
        person,
      }));
      const { title, subtitle } = captionFor(members);
      clusters.push({
        id: `crowd:${idx++}:geo:${group.map((p) => p.id).join('+').slice(0, 80)}`,
        latitude: lat / group.length,
        longitude: lng / group.length,
        members,
        glowKind: 'person',
        title,
        subtitle,
        faceSources: faceSourcesFor(members, 6),
        isSingleton: false,
        crowdLayout: true,
      });
    }
  }

  return clusters;
}

/**
 * Proximity-cluster map pins by zoom. Priority: people > upcoming trips >
 * planning trips > programs. Zoomed in enough → every pin is a singleton.
 *
 * `loose` = Find friends mode: city crowds with Bitmoji-style layout.
 */
export function clusterMapPins(
  people: UserProfile[],
  trips: TripPin[],
  programs: ProgramPin[],
  zoom: number,
  opts?: { loose?: boolean },
): MapCluster[] {
  if (opts?.loose) {
    // Find friends only shows people — dedicated city-crowd clustering.
    return clusterFindFriendsPeople(people, zoom);
  }

  const size = cellSizeDegrees(zoom);
  // People + trips cluster together. Programs stay solo so campus logos never
  // swallow student avatars into one empty circle.
  const movable: MapClusterMember[] = [
    ...people.map((person) => ({ kind: 'person' as const, person })),
    ...trips.map((trip) => ({ kind: 'trip' as const, trip })),
  ];
  const programItems: MapClusterMember[] = programs.map((program) => ({
    kind: 'program' as const,
    program,
  }));

  if (movable.length === 0 && programItems.length === 0) return [];

  const clusters: MapCluster[] = [];
  let idx = 0;

  for (const m of programItems) {
    clusters.push(singletonCluster(m, idx++));
  }

  if (size <= 0 || movable.length === 0) {
    for (const m of movable) {
      clusters.push(singletonCluster(m, idx++));
    }
    return clusters;
  }

  const buckets = new Map<string, MapClusterMember[]>();
  for (const m of movable) {
    const { latitude, longitude } = coordsOf(m);
    const gx = Math.floor(longitude / size);
    const gy = Math.floor(latitude / size);
    const key = `${gx}:${gy}`;
    const list = buckets.get(key);
    if (list) list.push(m);
    else buckets.set(key, [m]);
  }

  for (const group of buckets.values()) {
    if (group.length === 1) {
      clusters.push(singletonCluster(group[0], idx++));
      continue;
    }
    const sorted = sortMembers(group);
    let lat = 0;
    let lng = 0;
    for (const m of sorted) {
      const c = coordsOf(m);
      lat += c.latitude;
      lng += c.longitude;
    }
    lat /= sorted.length;
    lng /= sorted.length;
    const { title, subtitle } = captionFor(sorted);
    const peopleCount = sorted.filter((m) => m.kind === 'person').length;
    clusters.push({
      id: `cluster:${idx++}:${sorted
        .map((m) =>
          m.kind === 'person'
            ? `p${m.person.id}`
            : m.kind === 'trip'
              ? `t${m.trip.id}`
              : `g${m.program.id}`,
        )
        .join('+')}`,
      latitude: lat,
      longitude: lng,
      members: sorted,
      glowKind: glowFor(sorted),
      title,
      subtitle,
      faceSources: faceSourcesFor(sorted, peopleCount >= 2 ? 6 : 4),
      isSingleton: false,
      // Same Bitmoji-style face row as Find friends when multiple people share a cell.
      crowdLayout: peopleCount >= 2,
    });
  }
  return clusters;
}

function coordsOf(m: MapClusterMember): {
  latitude: number;
  longitude: number;
} {
  if (m.kind === 'person') {
    return { latitude: m.person.latitude, longitude: m.person.longitude };
  }
  if (m.kind === 'trip') {
    return { latitude: m.trip.latitude, longitude: m.trip.longitude };
  }
  return { latitude: m.program.latitude, longitude: m.program.longitude };
}

function singletonCluster(m: MapClusterMember, idx: number): MapCluster {
  const c = coordsOf(m);
  const { title, subtitle } = captionFor([m]);
  return {
    id:
      m.kind === 'person'
        ? `person:${m.person.id}`
        : m.kind === 'trip'
          ? `trip:${m.trip.id}`
          : `program:${m.program.id}`,
    latitude: c.latitude,
    longitude: c.longitude,
    members: [m],
    glowKind: glowFor([m]),
    title,
    subtitle,
    faceSources: faceSourcesFor([m]),
    isSingleton: true,
  };
}
