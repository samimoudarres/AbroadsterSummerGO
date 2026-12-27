import type { DirectoryProgram } from './directory';

const CITY_ALIASES: Record<string, string> = {
  sevilla: 'Seville',
  firenze: 'Florence',
  roma: 'Rome',
  lisboa: 'Lisbon',
  praha: 'Prague',
  wien: 'Vienna',
  munchen: 'Munich',
  muenchen: 'Munich',
  kobenhavn: 'Copenhagen',
  koebenhavn: 'Copenhagen',
  athina: 'Athens',
  athinai: 'Athens',
  napoli: 'Naples',
  milano: 'Milan',
  torino: 'Turin',
  genova: 'Genoa',
  venezia: 'Venice',
  padova: 'Padua',
  'den haag': 'The Hague',
  's-gravenhage': 'The Hague',
  bruxelles: 'Brussels',
  brussel: 'Brussels',
  antwerpen: 'Antwerp',
  gent: 'Ghent',
  geneve: 'Geneva',
  zuerich: 'Zurich',
  koln: 'Cologne',
  koeln: 'Cologne',
};

function foldCity(city: string) {
  return city
    .trim()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();
}

export function canonicalCity(city: string | null | undefined) {
  const trimmed = (city || '').trim();
  if (!trimmed) return '';
  return CITY_ALIASES[foldCity(trimmed)] || trimmed;
}

export function sameCity(left: string | null | undefined, right: string | null | undefined) {
  const a = canonicalCity(left);
  const b = canonicalCity(right);
  return Boolean(a) && a.toLowerCase() === b.toLowerCase();
}

function usableCity(city: string, country: string) {
  const canonical = canonicalCity(city);
  if (!canonical) return '';
  if (canonical.toLowerCase() === country.trim().toLowerCase()) return '';
  return canonical;
}

type RankRow = {
  name: string;
  students: number;
  programs: number;
};

function rankByName(
  programs: DirectoryProgram[],
  nameFor: (program: DirectoryProgram) => string,
) {
  const rows = new Map<string, RankRow>();
  for (const program of programs) {
    const name = nameFor(program);
    if (!name) continue;
    const existing = rows.get(name);
    if (existing) {
      existing.students += program.studentCount;
      existing.programs += 1;
    } else {
      rows.set(name, { name, students: program.studentCount, programs: 1 });
    }
  }
  return [...rows.values()].sort(
    (a, b) => b.students - a.students || b.programs - a.programs || a.name.localeCompare(b.name),
  );
}

export function topCountries(
  programs: DirectoryProgram[],
  region: string | null,
  limit = 10,
) {
  const source = region ? programs.filter((program) => program.region === region) : programs;
  return rankByName(source, (program) => program.country.trim()).slice(0, limit).map((row) => row.name);
}

export function topCities(
  programs: DirectoryProgram[],
  country: string,
  limit = 7,
) {
  const source = programs.filter((program) => program.country === country);
  return rankByName(source, (program) => usableCity(program.city, program.country))
    .slice(0, limit)
    .map((row) => row.name);
}

export function mapLogoUrl(url: string | null | undefined) {
  const trimmed = (url || '').trim();
  if (!trimmed) return null;
  if (trimmed.includes('google.com/s2/favicons')) {
    if (/[?&]sz=\d+/i.test(trimmed)) return trimmed.replace(/([?&]sz=)\d+/i, '$1256');
    return `${trimmed}${trimmed.includes('?') ? '&' : '?'}sz=256`;
  }
  return trimmed;
}
