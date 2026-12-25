export type ProgramSocialDraft = {
  facebook: string;
  x: string;
  instagram: string;
  youtube: string;
  linkedin: string;
  blog: string;
  tiktok: string;
};

export type ProgramDraft = {
  overview: string;
  highlights: string[];
  photoUrls: string[];
  logoUrl: string;
  officialWebsite: string;
  locations: string;
  programCost: string;
  availableTerms: string;
  coursesMajors: string;
  housingOptions: string;
  eligibility: string;
  language: string;
  programLength: string;
  howToApply: string;
  creditsAcademics: string;
  social: ProgramSocialDraft;
};

export type ProgramIdentity = {
  id: string;
  slug: string;
  name: string;
  shortName: string;
  provider: string;
  city: string;
  country: string;
  logoUrl: string | null;
  accent: string;
  website: string | null;
};

export type PublicProgramListing = ProgramIdentity & {
  boosted: boolean;
  overview: string | null;
  photoUrl: string | null;
};

export const SOCIAL_FIELDS: { key: keyof ProgramSocialDraft; label: string }[] = [
  { key: 'instagram', label: 'Instagram' },
  { key: 'tiktok', label: 'TikTok' },
  { key: 'facebook', label: 'Facebook' },
  { key: 'youtube', label: 'YouTube' },
  { key: 'linkedin', label: 'LinkedIn' },
  { key: 'x', label: 'X' },
  { key: 'blog', label: 'Blog' },
];

export function emptyProgramDraft(): ProgramDraft {
  return {
    overview: '',
    highlights: [''],
    photoUrls: [],
    logoUrl: '',
    officialWebsite: '',
    locations: '',
    programCost: '',
    availableTerms: '',
    coursesMajors: '',
    housingOptions: '',
    eligibility: '',
    language: '',
    programLength: '',
    howToApply: '',
    creditsAcademics: '',
    social: {
      facebook: '',
      x: '',
      instagram: '',
      youtube: '',
      linkedin: '',
      blog: '',
      tiktok: '',
    },
  };
}

export function draftHasContent(draft: ProgramDraft): boolean {
  const text = [
    draft.overview,
    draft.logoUrl,
    draft.officialWebsite,
    draft.locations,
    draft.programCost,
    draft.availableTerms,
    draft.coursesMajors,
    draft.housingOptions,
    draft.eligibility,
    draft.language,
    draft.programLength,
    draft.howToApply,
    draft.creditsAcademics,
    ...draft.highlights,
    ...draft.photoUrls,
    ...Object.values(draft.social),
  ];
  return text.some((value) => value.trim().length > 0);
}
