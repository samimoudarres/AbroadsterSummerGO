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

function metersPerPixel(latitude: number, zoom: number) {
  return (156543.03392 * Math.cos((latitude * Math.PI) / 180)) / 2 ** zoom;
}

function offsetByMeters(
  latitude: number,
  longitude: number,
  eastMeters: number,
  northMeters: number,
) {
  const dLat = northMeters / 111320;
  const cosLat = Math.cos((latitude * Math.PI) / 180);
  const dLng = eastMeters / (111320 * Math.max(0.2, cosLat));
  return { latitude: latitude + dLat, longitude: longitude + dLng };
}

export function spreadCityPins(programs: MapProgramPin[], zoom: number, minPx = 46): MapProgramPin[] {
  if (programs.length < 2) return programs;
  const sorted = [...programs].sort(
    (a, b) => b.studentCount - a.studentCount || a.name.localeCompare(b.name),
  );
  const originLat = sorted.reduce((sum, program) => sum + program.latitude, 0) / sorted.length;
  const pxMeters = metersPerPixel(originLat, zoom);
  const minMeters = minPx * pxMeters;
  const points = sorted.map((program, index) => {
    const east = ((program.longitude - sorted[0].longitude) * 111320 * Math.cos((originLat * Math.PI) / 180));
    const north = (program.latitude - sorted[0].latitude) * 111320;
    const jitter = index === 0 ? 0 : 0.8;
    const angle = index * 2.399963;
    return {
      program,
      east: east + Math.cos(angle) * jitter,
      north: north + Math.sin(angle) * jitter,
    };
  });

  for (let iter = 0; iter < 48; iter += 1) {
    for (let i = 0; i < points.length; i += 1) {
      for (let j = i + 1; j < points.length; j += 1) {
        let dx = points[j].east - points[i].east;
        let dy = points[j].north - points[i].north;
        let dist = Math.hypot(dx, dy);
        if (dist >= minMeters) continue;
        if (dist < 0.01) {
          const angle = (i + 1) * 2.399963;
          dx = Math.cos(angle);
          dy = Math.sin(angle);
          dist = 1;
        }
        const push = (minMeters - dist) / 2;
        dx /= dist;
        dy /= dist;
        points[i].east -= dx * push;
        points[i].north -= dy * push;
        points[j].east += dx * push;
        points[j].north += dy * push;
      }
    }
  }

  return points.map(({ program, east, north }) => {
    const next = offsetByMeters(sorted[0].latitude, sorted[0].longitude, east, north);
    return {
      ...program,
      latitude: next.latitude,
      longitude: next.longitude,
    };
  });
}

export function clusterPrograms(programs: MapProgramPin[], zoom: number): ProgramCluster[] {
  if (zoom >= 11.4) {
    return spreadCityPins(programs, zoom).map((program) => ({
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
