import type { DirectoryProgram } from './directory';

export type MapProgramPin = DirectoryProgram & {
  latitude: number;
  longitude: number;
};

export type ProgramCluster = {
  id: string;
  latitude: number;
  longitude: number;
  members: MapProgramPin[];
  studentCount: number;
};

export type CityHeatPoint = {
  city: string;
  country: string;
  latitude: number;
  longitude: number;
  students: number;
};

/**
 * Same zoom cell sizes the Abroadster app uses once the map is close enough
 * to read campus pins. Continent and country overviews cluster more tightly
 * so hundreds of program logos do not stack on top of each other.
 */
export function cellSizeDegrees(zoom: number): number {
  if (zoom >= 14.5) return 0;
  if (zoom >= 13) return 0.004;
  if (zoom >= 12) return 0.01;
  if (zoom >= 11) return 0.02;
  if (zoom >= 10) return 0.04;
  if (zoom >= 8) return 0.08;
  if (zoom >= 6.5) return 0.16;
  if (zoom >= 5) return 0.42;
  return 0.85;
}

export function programsWithCoords(programs: DirectoryProgram[]): MapProgramPin[] {
  return programs.filter(
    (program): program is MapProgramPin =>
      typeof program.latitude === 'number' &&
      typeof program.longitude === 'number' &&
      Number.isFinite(program.latitude) &&
      Number.isFinite(program.longitude),
  );
}

function spreadCoincident(programs: MapProgramPin[], radiusKm = 0.18): MapProgramPin[] {
  if (programs.length < 2) return programs;
  const groups = new Map<string, MapProgramPin[]>();
  for (const program of programs) {
    const key = `${program.latitude.toFixed(4)},${program.longitude.toFixed(4)}`;
    const list = groups.get(key);
    if (list) list.push(program);
    else groups.set(key, [program]);
  }
  const spread: MapProgramPin[] = [];
  for (const members of groups.values()) {
    if (members.length === 1) {
      spread.push(members[0]);
      continue;
    }
    const ring = radiusKm + Math.min(0.7, (members.length - 2) * 0.014);
    members.forEach((program, index) => {
      const theta = (2 * Math.PI * index) / members.length - Math.PI / 2;
      const dLat = (ring * Math.cos(theta)) / 111.32;
      const cosLat = Math.cos((program.latitude * Math.PI) / 180);
      const dLng = (ring * Math.sin(theta)) / (111.32 * Math.max(0.2, cosLat));
      spread.push({
        ...program,
        latitude: program.latitude + dLat,
        longitude: program.longitude + dLng,
      });
    });
  }
  return spread;
}

export function clusterPrograms(programs: MapProgramPin[], zoom: number): ProgramCluster[] {
  if (zoom >= 11.4) {
    return spreadCoincident(programs).map((program) => ({
      id: `program:${program.id}`,
      latitude: program.latitude,
      longitude: program.longitude,
      members: [program],
      studentCount: program.studentCount,
    }));
  }
  const size = cellSizeDegrees(zoom);
  if (size <= 0) {
    return programs.map((program) => ({
      id: `program:${program.id}`,
      latitude: program.latitude,
      longitude: program.longitude,
      members: [program],
      studentCount: program.studentCount,
    }));
  }

  const buckets = new Map<string, MapProgramPin[]>();
  for (const program of programs) {
    const gx = Math.floor(program.longitude / size);
    const gy = Math.floor(program.latitude / size);
    const key = `${gx}:${gy}`;
    const list = buckets.get(key);
    if (list) list.push(program);
    else buckets.set(key, [program]);
  }

  const clusters: ProgramCluster[] = [];
  let idx = 0;
  for (const members of buckets.values()) {
    let lat = 0;
    let lng = 0;
    let students = 0;
    for (const member of members) {
      lat += member.latitude;
      lng += member.longitude;
      students += member.studentCount;
    }
    clusters.push({
      id:
        members.length === 1
          ? `program:${members[0].id}`
          : `cluster:${idx}:${members.map((member) => member.id).join('+')}`,
      latitude: lat / members.length,
      longitude: lng / members.length,
      members,
      studentCount: students,
    });
    idx += 1;
  }
  return clusters;
}

export function cityHeatPoints(programs: MapProgramPin[]): CityHeatPoint[] {
  const cities = new Map<string, CityHeatPoint & { count: number }>();
  for (const program of programs) {
    const city = program.city.trim();
    const country = program.country.trim();
    if (!city) continue;
    const key = `${city.toLowerCase()}|${country.toLowerCase()}`;
    const existing = cities.get(key);
    if (existing) {
      existing.latitude += program.latitude;
      existing.longitude += program.longitude;
      existing.students += program.studentCount;
      existing.count += 1;
    } else {
      cities.set(key, {
        city,
        country,
        latitude: program.latitude,
        longitude: program.longitude,
        students: program.studentCount,
        count: 1,
      });
    }
  }

  return [...cities.values()]
    .filter((city) => city.students > 0)
    .map((city) => ({
      city: city.city,
      country: city.country,
      latitude: city.latitude / city.count,
      longitude: city.longitude / city.count,
      students: city.students,
    }));
}

export function boundsForPrograms(programs: MapProgramPin[]): [[number, number], [number, number]] | null {
  if (!programs.length) return null;
  const lats = programs.map((program) => program.latitude).sort((a, b) => a - b);
  const lngs = programs.map((program) => program.longitude).sort((a, b) => a - b);
  const pick = (values: number[], ratio: number) =>
    values[Math.min(values.length - 1, Math.max(0, Math.round((values.length - 1) * ratio)))];
  // Ignore a few far-flung geocodes so one outlier cannot pull the camera off the region.
  let west = programs.length >= 12 ? pick(lngs, 0.02) : lngs[0];
  let east = programs.length >= 12 ? pick(lngs, 0.98) : lngs[lngs.length - 1];
  let south = programs.length >= 12 ? pick(lats, 0.02) : lats[0];
  let north = programs.length >= 12 ? pick(lats, 0.98) : lats[lats.length - 1];
  if (west === east) {
    west -= 0.08;
    east += 0.08;
  }
  if (south === north) {
    south -= 0.06;
    north += 0.06;
  }
  return [
    [west, south],
    [east, north],
  ];
}
