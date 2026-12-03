/**
 * Official Abroadster product account — special cased in profile + onboarding feed.
 */
export const ABROADSTER_OFFICIAL_ID = 'fa989cf9-6770-48d3-a715-dd095c6dee38';

/** Test / placeholder account — never show in suggestions. */
export const JOHN_DOE_ID = '52236d8c-1360-45dd-b18c-db322ab8482e';

/** Accounts that must never appear in friend-match / suggested lists. */
export const SUGGEST_EXCLUDE_IDS = new Set<string>([
  ABROADSTER_OFFICIAL_ID,
  JOHN_DOE_ID,
]);

export function isSuggestExcluded(
  userId: string | null | undefined,
  fullName?: string | null,
): boolean {
  if (!userId) return true;
  if (SUGGEST_EXCLUDE_IDS.has(userId)) return true;
  const name = (fullName || '').trim().toLowerCase();
  return name === 'john doe' || name === 'abroadster';
}

/** Hardcoded cities stat on the official profile header. */
export const ABROADSTER_OFFICIAL_CITIES = 197;

/**
 * Curated onboarding posts (create trip → post to feed → join everyone).
 * Order is intentional for the first-3 home-feed visits.
 */
export const ABROADSTER_CURATED_POST_IDS = {
  createTrip: 'adfe5362-4d8d-4086-aace-916d91012970',
  makePost: '9c6daa39-9472-4cc6-880d-05edc73ad073',
  joinEveryone: '48fdba81-c90c-4d9a-8ac4-204718aab1dd',
} as const;

export function isAbroadsterOfficial(
  userId: string | null | undefined,
): boolean {
  return Boolean(userId && userId === ABROADSTER_OFFICIAL_ID);
}
