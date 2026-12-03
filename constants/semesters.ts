/** Shared semester options for edit profile / friend-match quiz / Find friends. */
export const SEMESTER_OPTIONS = [
  'Spring 2026',
  'Summer 2026',
  'Fall 2026',
  'School year 2026–27',
  'Spring 2027',
  'Summer 2027',
  'Fall 2027',
] as const;

export type SemesterOption = (typeof SEMESTER_OPTIONS)[number];
