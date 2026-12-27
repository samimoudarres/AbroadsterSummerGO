import { getSupabaseAdmin } from '@/lib/admin/supabaseAdmin';
import { mapIdentity } from './catalog';
import { programLabelMatches, studentCountsForPrograms } from './match';
import { realProfilePhotoUrl } from './photo';
import { regionForCountry } from './regions';

export type DirectoryStudentPreview = {
  firstName: string;
  avatarUrl: string | null;
};

export type DirectoryProgram = {
  id: string;
  slug: string;
  name: string;
  shortName: string;
  provider: string;
  city: string;
  country: string;
  region: string | null;
  logoUrl: string | null;
  accent: string;
  website: string | null;
  latitude: number | null;
  longitude: number | null;
  boosted: boolean;
  photoUrl: string | null;
  hasInfo: boolean;
  studentCount: number;
  helperCount: number;
  previewStudents: DirectoryStudentPreview[];
  publishedAt: string | null;
};

export type DirectoryPayload = {
  programs: DirectoryProgram[];
  regions: string[];
  countries: string[];
  generatedAt: string;
};

export type PublicHelper = {
  firstName: string;
  avatarUrl: string | null;
  homeUniversity: string;
  semester: string | null;
  verified: boolean;
  participantStatus: string;
};

type ProgramRow = {
  id: string;
  slug: string | null;
  name: string | null;
  short_name: string | null;
  provider: string | null;
  city: string | null;
  country: string | null;
  logo_url: string | null;
  accent_hex: string | null;
  domains: string[] | null;
  latitude: number | null;
  longitude: number | null;
};

type ProfileLite = {
  id: string;
  first_name: string | null;
  avatar_url: string | null;
  home_university: string | null;
  study_abroad_program: string | null;
  semester: string | null;
  is_verified_student: boolean | null;
  location_privacy: string | null;
};

const PROGRAM_SELECT =
  'id, slug, name, short_name, provider, city, country, logo_url, accent_hex, domains, latitude, longitude';

const DIRECTORY_TTL_MS = 45_000;
const HELPER_TTL_MS = 60_000;

let directoryCache: { at: number; payload: DirectoryPayload } | null = null;
let directoryInflight: Promise<DirectoryPayload> | null = null;
let rosterCache: {
  at: number;
  profiles: ProfileLite[];
  helpPrefs: Map<string, boolean>;
} | null = null;
const helperCache = new Map<string, { at: number; rows: PublicHelper[] }>();

function isPlaceholderProgram(row: { name?: string | null; city?: string | null; country?: string | null }) {
  const name = String(row.name || '').trim().toLowerCase();
  const city = String(row.city || '').trim().toLowerCase();
  const country = String(row.country || '').trim().toLowerCase();
  if (!name || name.length < 3 || /^[^a-z0-9]+$/.test(name)) return true;
  return name === city || name === country;
}

function participantStatus(semester: string | null): string {
  if (!semester || !semester.trim()) return 'Participant';
  if (/2024|2025/i.test(semester)) return 'Former student';
  return 'Current student';
}

async function loadAllActivePrograms(): Promise<ProgramRow[]> {
  const admin = getSupabaseAdmin();
  const collected: ProgramRow[] = [];
  for (let from = 0; from < 4000; from += 500) {
    const { data, error } = await admin
      .from('study_programs')
      .select(PROGRAM_SELECT)
      .eq('is_active', true)
      .order('name')
      .order('id')
      .range(from, from + 499);
    if (error) throw new Error(error.message);
    collected.push(...((data ?? []) as ProgramRow[]));
    if (!data || data.length < 500) break;
  }
  return collected.filter((row) => !isPlaceholderProgram(row));
}

async function loadRoster(): Promise<{
  profiles: ProfileLite[];
  helpPrefs: Map<string, boolean>;
}> {
  if (rosterCache && Date.now() - rosterCache.at < DIRECTORY_TTL_MS) {
    return rosterCache;
  }
  const [profiles, helpPrefs] = await Promise.all([loadProfilesLite(), loadHelpPrefs()]);
  rosterCache = { at: Date.now(), profiles, helpPrefs };
  return rosterCache;
}

async function loadProfilesLite(): Promise<ProfileLite[]> {
  const admin = getSupabaseAdmin();
  const collected: ProfileLite[] = [];
  for (let from = 0; from < 8000; from += 500) {
    const { data, error } = await admin
      .from('profiles')
      .select(
        'id, first_name, avatar_url, home_university, study_abroad_program, semester, is_verified_student, location_privacy',
      )
      .is('deleted_at', null)
      .not('study_abroad_program', 'is', null)
      .order('id')
      .range(from, from + 499);
    if (error) throw new Error(error.message);
    collected.push(...((data ?? []) as ProfileLite[]));
    if (!data || data.length < 500) break;
  }
  return collected.filter((row) => String(row.study_abroad_program || '').trim());
}

async function loadHelpPrefs(): Promise<Map<string, boolean>> {
  const admin = getSupabaseAdmin();
  const map = new Map<string, boolean>();
  for (let from = 0; from < 8000; from += 500) {
    const { data, error } = await admin
      .from('student_help_prefs')
      .select('user_id, help_future_students')
      .range(from, from + 499);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) {
      map.set(String(row.user_id), row.help_future_students !== false);
    }
    if (!data || data.length < 500) break;
  }
  return map;
}

async function buildDirectory(): Promise<DirectoryPayload> {
  const admin = getSupabaseAdmin();
  const [programRows, roster, profileRows] = await Promise.all([
    loadAllActivePrograms(),
    loadRoster(),
    admin
      .from('study_program_profiles')
      .select('program_id, overview, photo_urls, official_website, listing_boosted_at, published_at')
      .limit(2000),
  ]);

  const publishedById = new Map(
    (profileRows.data ?? []).map((row) => [String(row.program_id), row]),
  );

  const identities = programRows.map((row) => {
    const published = publishedById.get(String(row.id));
    return mapIdentity(
      row,
      typeof published?.official_website === 'string' ? published.official_website : null,
    );
  });

  const { profiles, helpPrefs } = roster;
  const labelCounts: Record<string, number> = {};
  for (const profile of profiles) {
    const label = String(profile.study_abroad_program || '').trim();
    if (!label) continue;
    labelCounts[label] = (labelCounts[label] || 0) + 1;
  }
  const studentCounts = studentCountsForPrograms(identities, labelCounts);

  const byExactLabel = new Map<string, string>();
  for (const program of identities) {
    byExactLabel.set(program.name.trim().toLowerCase(), program.id);
    const shortName = program.shortName.trim().toLowerCase();
    if (shortName && !byExactLabel.has(shortName)) byExactLabel.set(shortName, program.id);
  }

  const helpersByProgram = new Map<string, ProfileLite[]>();
  for (const profile of profiles) {
    if (helpPrefs.get(profile.id) === false) continue;
    const programId = byExactLabel.get(String(profile.study_abroad_program || '').trim().toLowerCase());
    if (!programId) continue;
    const list = helpersByProgram.get(programId) ?? [];
    list.push(profile);
    helpersByProgram.set(programId, list);
  }

  const programs: DirectoryProgram[] = identities.map((identity, index) => {
    const published = publishedById.get(identity.id);
    const photos = Array.isArray(published?.photo_urls) ? published.photo_urls : [];
    const helpers = helpersByProgram.get(identity.id) ?? [];
    const photoUrl = typeof photos[0] === 'string' ? photos[0] : null;
    const row = programRows[index];
    const latitude = Number(row?.latitude);
    const longitude = Number(row?.longitude);
    return {
      ...identity,
      region: regionForCountry(identity.country),
      latitude: Number.isFinite(latitude) ? latitude : null,
      longitude: Number.isFinite(longitude) ? longitude : null,
      boosted: Boolean(published?.listing_boosted_at),
      photoUrl,
      hasInfo: Boolean(
        (typeof published?.overview === 'string' && published.overview.trim()) ||
          photoUrl ||
          published?.published_at,
      ),
      studentCount: studentCounts[identity.id] ?? 0,
      helperCount: helpers.length,
      previewStudents: helpers
        .filter((helper) => realProfilePhotoUrl(helper.avatar_url))
        .slice(0, 4)
        .map((helper) => ({
          firstName: helper.first_name?.trim() || 'Student',
          avatarUrl: realProfilePhotoUrl(helper.avatar_url),
        })),
      publishedAt: published?.published_at ? String(published.published_at) : null,
    };
  });

  programs.sort(
    (a, b) =>
      b.studentCount - a.studentCount ||
      Number(b.boosted) - Number(a.boosted) ||
      a.name.localeCompare(b.name),
  );

  const countries = [...new Set(programs.map((row) => row.country).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b),
  );
  const regions = [...new Set(programs.map((row) => row.region).filter(Boolean))] as string[];

  return {
    programs,
    regions,
    countries,
    generatedAt: new Date().toISOString(),
  };
}

export async function loadProgramDirectory(): Promise<DirectoryPayload> {
  if (directoryCache && Date.now() - directoryCache.at < DIRECTORY_TTL_MS) {
    return directoryCache.payload;
  }
  if (directoryInflight) return directoryInflight;
  directoryInflight = buildDirectory()
    .then((payload) => {
      directoryCache = { at: Date.now(), payload };
      return payload;
    })
    .finally(() => {
      directoryInflight = null;
    });
  return directoryInflight;
}

export async function loadPublicHelpers(program: {
  id: string;
  name: string;
  shortName: string;
}): Promise<PublicHelper[]> {
  const cached = helperCache.get(program.id);
  if (cached && Date.now() - cached.at < HELPER_TTL_MS) return cached.rows;

  const { profiles, helpPrefs } = await loadRoster();
  const rows = profiles
    .filter((profile) => helpPrefs.get(profile.id) !== false)
    .filter((profile) => programLabelMatches(program, String(profile.study_abroad_program || '')))
    .sort((a, b) => {
      const photoDelta = Number(Boolean(realProfilePhotoUrl(b.avatar_url))) - Number(Boolean(realProfilePhotoUrl(a.avatar_url)));
      return photoDelta || String(a.first_name || '').localeCompare(String(b.first_name || ''));
    })
    .slice(0, 40)
    .map((profile) => ({
      firstName: profile.first_name?.trim() || 'Student',
      avatarUrl: realProfilePhotoUrl(profile.avatar_url),
      homeUniversity:
        profile.location_privacy === 'hidden' ? '' : String(profile.home_university || ''),
      semester: profile.semester,
      verified: Boolean(profile.is_verified_student),
      participantStatus: participantStatus(profile.semester),
    }));

  helperCache.set(program.id, { at: Date.now(), rows });
  return rows;
}
