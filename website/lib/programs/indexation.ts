import type { ProgramDraft, ProgramIdentity } from './types';

/**
 * Indexation quality gate for public program pages (SEO plan §3.2).
 *
 * A program page is indexable only when the program itself has published a
 * complete profile: a substantial overview plus the facts students search
 * for (cost, terms, courses, housing, eligibility, credits, how to apply),
 * an official website, and a photo or logo, published within the last
 * 180 days. Everything else stays reachable and crawlable in the directory
 * but is noindex,follow, so hundreds of name-and-city stubs cannot become
 * scaled thin content. All fields are free text as submitted; presence and
 * substance are checked, never invented or parsed into structured facts.
 */

export const PROGRAM_INDEX_MAX_AGE_DAYS = 180;
// Report §3.2 suggests >=120 words as a heuristic; 80 is used here because
// the gate additionally requires every detail field below, which yields a
// richer page than a long overview alone. Overview is capped at 1,600 chars.
export const PROGRAM_OVERVIEW_MIN_WORDS = 80;

const PLACEHOLDER_VALUES = new Set([
  'information not uploaded by program',
  'not uploaded',
  'n/a',
  'na',
  'none',
  'tbd',
  'tba',
  'coming soon',
  'unknown',
  '-',
  '--',
]);

function isSubstantive(value: string | null | undefined, minLength = 3): boolean {
  const text = (value || '').trim();
  if (text.length < minLength) return false;
  const lower = text.toLowerCase();
  if (PLACEHOLDER_VALUES.has(lower)) return false;
  return !/^(n\/?a|tbd|none|see website|contact us)[.!]?$/i.test(lower);
}

export function countWords(text: string): number {
  return text.trim().split(/\s+/u).filter(Boolean).length;
}

export type ProgramIndexation = {
  indexable: boolean;
  /** Human-readable reasons the page is not indexable (empty when it is). */
  missing: string[];
};

export function evaluateProgramIndexation({
  program,
  draft,
  publishedAt,
  now = new Date(),
}: {
  program: Pick<ProgramIdentity, 'id' | 'slug' | 'name' | 'city' | 'country' | 'website' | 'logoUrl'>;
  draft: ProgramDraft;
  publishedAt: string | null;
  now?: Date;
}): ProgramIndexation {
  const missing: string[] = [];

  // Slug falls back to the row id in mapIdentity when unset; an id URL is
  // not a canonical program page.
  if (!program.slug.trim() || program.slug === program.id) missing.push('program slug');
  const name = program.name.trim();
  if (
    name.length < 3 ||
    /^[^a-z0-9]+$/i.test(name) ||
    name.toLowerCase() === program.city.trim().toLowerCase() ||
    name.toLowerCase() === program.country.trim().toLowerCase() ||
    name.toLowerCase() === 'study abroad program'
  ) {
    missing.push('program name');
  }
  if (!isSubstantive(program.city, 2)) missing.push('city');
  if (!isSubstantive(program.country, 2)) missing.push('country');

  const published = publishedAt ? new Date(publishedAt) : null;
  if (!published || Number.isNaN(published.getTime())) {
    missing.push('published profile');
  } else {
    const ageMs = now.getTime() - published.getTime();
    if (ageMs < -24 * 60 * 60 * 1000 || ageMs > PROGRAM_INDEX_MAX_AGE_DAYS * 24 * 60 * 60 * 1000) {
      missing.push(`profile verified within ${PROGRAM_INDEX_MAX_AGE_DAYS} days`);
    }
  }

  if (countWords(draft.overview) < PROGRAM_OVERVIEW_MIN_WORDS) {
    missing.push(`overview of at least ${PROGRAM_OVERVIEW_MIN_WORDS} words`);
  }
  // Cost/terms are free text: require an actual figure / term token so
  // "contact us" or "see website" cannot pass as substantive content.
  if (!isSubstantive(draft.programCost) || !/\d/.test(draft.programCost)) {
    missing.push('program cost with a figure');
  }
  if (
    !isSubstantive(draft.availableTerms) ||
    !/(spring|summer|fall|autumn|winter|semester|quarter|january|february|march|april|may|june|july|august|september|october|november|december|20\d\d)/i.test(
      draft.availableTerms,
    )
  ) {
    missing.push('available terms');
  }
  if (!isSubstantive(draft.coursesMajors)) missing.push('courses and majors');
  if (!isSubstantive(draft.housingOptions)) missing.push('housing options');
  if (!isSubstantive(draft.eligibility)) missing.push('eligibility');
  if (!isSubstantive(draft.creditsAcademics)) missing.push('credits and academics');
  if (!isSubstantive(draft.howToApply)) missing.push('how to apply');
  if (!isSubstantive(draft.officialWebsite || program.website)) {
    missing.push('official website');
  }
  const hasImage = [draft.photoUrls[0], draft.logoUrl, program.logoUrl].some(
    (url) => typeof url === 'string' && /^https?:\/\//i.test(url.trim()),
  );
  if (!hasImage) missing.push('photo or logo');

  return { indexable: missing.length === 0, missing };
}
