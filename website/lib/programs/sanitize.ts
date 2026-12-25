import { emptyProgramDraft, type ProgramDraft, type ProgramSocialDraft } from './types';

const TEXT_LIMIT = 2000;
const OVERVIEW_LIMIT = 1600;
const URL_LIMIT = 400;

export function cleanText(value: unknown, limit = TEXT_LIMIT): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, limit);
}

export function cleanMultiline(value: unknown, limit = OVERVIEW_LIMIT): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\r\n/g, '\n').trim().slice(0, limit);
}

export function cleanHttpUrl(value: unknown): string {
  const text = cleanText(value, URL_LIMIT);
  if (!text) return '';
  const withProtocol = /^https?:\/\//i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(withProtocol);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    if (!url.hostname.includes('.')) return '';
    return url.toString();
  } catch {
    return '';
  }
}

export function cleanPhotoUrl(value: unknown): string {
  const text = cleanText(value, 500);
  if (!/^https:\/\//i.test(text)) return '';
  try {
    const url = new URL(text);
    if (url.protocol !== 'https:') return '';
    return url.toString();
  } catch {
    return '';
  }
}

function cleanSocial(input: unknown): ProgramSocialDraft {
  const row = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  return {
    facebook: cleanHttpUrl(row.facebook),
    x: cleanHttpUrl(row.x),
    instagram: cleanHttpUrl(row.instagram),
    youtube: cleanHttpUrl(row.youtube),
    linkedin: cleanHttpUrl(row.linkedin),
    blog: cleanHttpUrl(row.blog),
    tiktok: cleanHttpUrl(row.tiktok),
  };
}

export function sanitizeDraft(input: unknown): ProgramDraft {
  const base = emptyProgramDraft();
  const row = input && typeof input === 'object' ? (input as Record<string, unknown>) : {};
  const highlights = Array.isArray(row.highlights)
    ? row.highlights.map((item) => cleanText(item, 180)).filter(Boolean).slice(0, 8)
    : [];
  const photoUrls = Array.isArray(row.photoUrls)
    ? row.photoUrls.map(cleanPhotoUrl).filter(Boolean).slice(0, 8)
    : [];

  return {
    ...base,
    overview: cleanMultiline(row.overview),
    highlights: highlights.length ? highlights : [''],
    photoUrls,
    logoUrl: cleanPhotoUrl(row.logoUrl),
    officialWebsite: cleanHttpUrl(row.officialWebsite),
    locations: cleanText(row.locations, 240),
    programCost: cleanText(row.programCost, 400),
    availableTerms: cleanText(row.availableTerms, 400),
    coursesMajors: cleanMultiline(row.coursesMajors, 800),
    housingOptions: cleanMultiline(row.housingOptions, 800),
    eligibility: cleanMultiline(row.eligibility, 800),
    language: cleanText(row.language, 240),
    programLength: cleanText(row.programLength, 240),
    howToApply: cleanMultiline(row.howToApply, 800),
    creditsAcademics: cleanMultiline(row.creditsAcademics, 800),
    social: cleanSocial(row.social),
  };
}

export function websiteFromDomains(domains: unknown): string | null {
  const first = Array.isArray(domains) ? String(domains[0] || '').trim() : '';
  if (!first) return null;
  return cleanHttpUrl(first) || null;
}
