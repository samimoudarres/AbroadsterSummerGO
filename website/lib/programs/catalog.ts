import { getSupabaseAdmin } from '@/lib/admin/supabaseAdmin';
import { evaluateProgramIndexation } from './indexation';
import { sanitizeDraft, websiteFromDomains } from './sanitize';
import {
  emptyProgramDraft,
  type ProgramDraft,
  type ProgramIdentity,
  type PublicProgramListing,
} from './types';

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
};

export function mapIdentity(row: ProgramRow, officialWebsite?: string | null): ProgramIdentity {
  return {
    id: String(row.id),
    slug: String(row.slug || row.id).trim(),
    name: String(row.name || 'Study abroad program'),
    shortName: String(row.short_name || row.name || 'Program'),
    provider: String(row.provider || ''),
    city: String(row.city || ''),
    country: String(row.country || ''),
    logoUrl: row.logo_url || null,
    accent: row.accent_hex || '#175864',
    website: officialWebsite || websiteFromDomains(row.domains),
  };
}

const PROGRAM_SELECT =
  'id, slug, name, short_name, provider, city, country, logo_url, accent_hex, domains';

export async function loadProgramIdentity(programId: string): Promise<ProgramIdentity | null> {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('study_programs')
    .select(PROGRAM_SELECT)
    .eq('id', programId)
    .eq('is_active', true)
    .maybeSingle();
  if (error || !data) return null;
  return mapIdentity(data as ProgramRow);
}

export async function loadProgramBySlug(slug: string): Promise<ProgramIdentity | null> {
  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('study_programs')
    .select(PROGRAM_SELECT)
    .eq('slug', slug)
    .eq('is_active', true)
    .maybeSingle();
  if (error || !data) return null;
  return mapIdentity(data as ProgramRow);
}

function draftFromProfile(row: Record<string, unknown> | null, logoUrl: string | null): ProgramDraft {
  const draft = emptyProgramDraft();
  if (!row) {
    draft.logoUrl = logoUrl || '';
    return draft;
  }
  return sanitizeDraft({
    overview: row.overview,
    highlights: row.highlights,
    photoUrls: row.photo_urls,
    logoUrl: logoUrl || '',
    officialWebsite: row.official_website,
    locations: row.locations,
    programCost: row.program_cost,
    availableTerms: row.available_terms,
    coursesMajors: row.courses_majors,
    housingOptions: row.housing_options,
    eligibility: row.eligibility,
    language: row.language,
    programLength: row.program_length,
    howToApply: row.how_to_apply,
    creditsAcademics: row.credits_academics,
    social: {
      facebook: row.social_facebook,
      x: row.social_x,
      instagram: row.social_instagram,
      youtube: row.social_youtube,
      linkedin: row.social_linkedin,
      blog: row.social_blog,
      tiktok: row.social_tiktok,
    },
  });
}

export async function loadEditorDraft(programId: string, logoUrl: string | null): Promise<{
  draft: ProgramDraft;
  savedAt: string | null;
  publishedAt: string | null;
}> {
  const admin = getSupabaseAdmin();
  const [{ data: draftRow }, { data: profile }] = await Promise.all([
    admin.from('program_profile_drafts').select('payload, updated_at').eq('program_id', programId).maybeSingle(),
    admin
      .from('study_program_profiles')
      .select(
        'overview, highlights, photo_urls, locations, program_cost, available_terms, courses_majors, housing_options, eligibility, language, program_length, how_to_apply, credits_academics, social_facebook, social_x, social_instagram, social_youtube, social_linkedin, social_blog, social_tiktok, official_website, published_at',
      )
      .eq('program_id', programId)
      .maybeSingle(),
  ]);

  if (draftRow?.payload) {
    const draft = sanitizeDraft(draftRow.payload);
    if (!draft.logoUrl && logoUrl) draft.logoUrl = logoUrl;
    return {
      draft,
      savedAt: draftRow.updated_at ? String(draftRow.updated_at) : null,
      publishedAt: profile?.published_at ? String(profile.published_at) : null,
    };
  }

  return {
    draft: draftFromProfile((profile as Record<string, unknown> | null) ?? null, logoUrl),
    savedAt: null,
    publishedAt: profile?.published_at ? String(profile.published_at) : null,
  };
}

export async function loadPublishedProfile(programId: string, logoUrl: string | null) {
  const admin = getSupabaseAdmin();
  const { data } = await admin
    .from('study_program_profiles')
    .select(
      'overview, highlights, photo_urls, locations, program_cost, available_terms, courses_majors, housing_options, eligibility, language, program_length, how_to_apply, credits_academics, social_facebook, social_x, social_instagram, social_youtube, social_linkedin, social_blog, social_tiktok, official_website, listing_boosted_at, published_at',
    )
    .eq('program_id', programId)
    .maybeSingle();

  const draft = draftFromProfile((data as Record<string, unknown> | null) ?? null, logoUrl);
  return {
    draft,
    boosted: Boolean(data?.listing_boosted_at),
    publishedAt: data?.published_at ? String(data.published_at) : null,
  };
}

export async function searchPublicPrograms(query: string, limit = 24): Promise<PublicProgramListing[]> {
  const admin = getSupabaseAdmin();
  const needle = query.trim().slice(0, 80);
  let request = admin
    .from('study_programs')
    .select(PROGRAM_SELECT)
    .eq('is_active', true)
    .order('name')
    .limit(80);

  if (needle.length >= 2) {
    const safe = needle.replace(/[%_,]/g, ' ').trim();
    request = admin
      .from('study_programs')
      .select(PROGRAM_SELECT)
      .eq('is_active', true)
      .or(`name.ilike.%${safe}%,short_name.ilike.%${safe}%,city.ilike.%${safe}%,country.ilike.%${safe}%,provider.ilike.%${safe}%`)
      .order('name')
      .limit(80);
  }

  const { data, error } = await request;
  if (error || !data?.length) return [];
  const usable = (data as ProgramRow[]).filter((row) => {
    const name = String(row.name || '').trim();
    return name.length >= 3 && !/^[^a-z0-9]+$/i.test(name);
  });
  if (!usable.length) return [];

  const ids = usable.map((row) => row.id);
  const { data: profiles } = await admin
    .from('study_program_profiles')
    .select('program_id, overview, photo_urls, official_website, listing_boosted_at')
    .in('program_id', ids);

  const profileById = new Map((profiles ?? []).map((row) => [String(row.program_id), row]));
  const listings = usable.map((row) => {
    const profile = profileById.get(String(row.id));
    const photos = Array.isArray(profile?.photo_urls) ? profile.photo_urls : [];
    const identity = mapIdentity(row, typeof profile?.official_website === 'string' ? profile.official_website : null);
    return {
      ...identity,
      boosted: Boolean(profile?.listing_boosted_at),
      overview: typeof profile?.overview === 'string' ? profile.overview : null,
      photoUrl: typeof photos[0] === 'string' ? photos[0] : null,
    };
  });

  listings.sort((a, b) => Number(b.boosted) - Number(a.boosted) || a.name.localeCompare(b.name));
  if (!needle) {
    const boosted = await listBoostedPrograms(limit);
    const seen = new Set(boosted.map((row) => row.id));
    return [...boosted, ...listings.filter((row) => !seen.has(row.id))].slice(0, limit);
  }
  return listings.slice(0, limit);
}

export async function listBoostedPrograms(limit = 12): Promise<PublicProgramListing[]> {
  const admin = getSupabaseAdmin();
  const { data: profiles } = await admin
    .from('study_program_profiles')
    .select('program_id, overview, photo_urls, official_website, listing_boosted_at')
    .not('listing_boosted_at', 'is', null)
    .order('listing_boosted_at', { ascending: false })
    .limit(limit);

  if (!profiles?.length) return [];
  const ids = profiles.map((row) => row.program_id);
  const { data: programs } = await admin
    .from('study_programs')
    .select(PROGRAM_SELECT)
    .in('id', ids)
    .eq('is_active', true);

  const programById = new Map((programs ?? []).map((row) => [String(row.id), row as ProgramRow]));
  return profiles
    .map((profile) => {
      const row = programById.get(String(profile.program_id));
      if (!row) return null;
      const photos = Array.isArray(profile.photo_urls) ? profile.photo_urls : [];
      return {
        ...mapIdentity(row, typeof profile.official_website === 'string' ? profile.official_website : null),
        boosted: true,
        overview: typeof profile.overview === 'string' ? profile.overview : null,
        photoUrl: typeof photos[0] === 'string' ? photos[0] : null,
      };
    })
    .filter((row): row is PublicProgramListing => Boolean(row));
}

/**
 * Programs that pass the indexation quality gate, for the sitemap.
 * Throws on database errors so the sitemap can fall back to static URLs.
 */
export async function loadIndexableProgramsForSitemap(): Promise<
  { slug: string; lastModified: Date }[]
> {
  const admin = getSupabaseAdmin();

  type ProfileRow = Record<string, unknown> & {
    program_id: string;
    published_at: string | null;
    updated_at: string | null;
  };
  const profiles: ProfileRow[] = [];
  for (let from = 0; from < 10000; from += 500) {
    const { data, error } = await admin
      .from('study_program_profiles')
      .select(
        'program_id, overview, highlights, photo_urls, locations, program_cost, available_terms, courses_majors, housing_options, eligibility, language, program_length, how_to_apply, credits_academics, social_facebook, social_x, social_instagram, social_youtube, social_linkedin, social_blog, social_tiktok, official_website, published_at, updated_at',
      )
      .not('published_at', 'is', null)
      .gte('published_at', new Date(Date.now() - 180 * 24 * 60 * 60 * 1000).toISOString())
      .order('program_id')
      .range(from, from + 499);
    if (error) throw new Error(error.message);
    profiles.push(...((data ?? []) as ProfileRow[]));
    if (!data || data.length < 500) break;
  }
  if (!profiles.length) return [];

  const programsById = new Map<string, ProgramRow>();
  const ids = profiles.map((row) => String(row.program_id));
  for (let index = 0; index < ids.length; index += 200) {
    const { data, error } = await admin
      .from('study_programs')
      .select(PROGRAM_SELECT)
      .in('id', ids.slice(index, index + 200))
      .eq('is_active', true);
    if (error) throw new Error(error.message);
    for (const row of (data ?? []) as ProgramRow[]) {
      programsById.set(String(row.id), row);
    }
  }

  const seenSlugs = new Set<string>();
  const seenNameCity = new Set<string>();
  const indexable: { slug: string; lastModified: Date }[] = [];
  for (const profile of profiles) {
    const row = programsById.get(String(profile.program_id));
    if (!row || !row.slug || !String(row.name || '').trim()) continue;
    const slug = String(row.slug).trim();
    if (!slug || seenSlugs.has(slug)) continue;
    const program = mapIdentity(
      row,
      typeof profile.official_website === 'string' ? profile.official_website : null,
    );
    const draft = draftFromProfile(profile, program.logoUrl);
    const publishedAt = profile.published_at ? String(profile.published_at) : null;
    if (!evaluateProgramIndexation({ program, draft, publishedAt }).indexable) continue;
    const nameCity = `${program.name.trim().toLowerCase()}|${program.city.trim().toLowerCase()}`;
    if (seenNameCity.has(nameCity)) continue;
    seenNameCity.add(nameCity);
    const updated = profile.updated_at ? new Date(String(profile.updated_at)) : null;
    const published = publishedAt ? new Date(publishedAt) : null;
    const lastModified =
      updated && !Number.isNaN(updated.getTime())
        ? updated
        : published && !Number.isNaN(published.getTime())
          ? published
          : new Date();
    seenSlugs.add(slug);
    indexable.push({ slug, lastModified });
  }
  return indexable.sort((a, b) => a.slug.localeCompare(b.slug));
}
