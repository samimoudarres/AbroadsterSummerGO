// Dashboard timezone: all admin times/days are New York (EST/EDT).
export const ADMIN_TIME_ZONE = 'America/New_York';

const dayFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: ADMIN_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const hourFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: ADMIN_TIME_ZONE,
  hour: '2-digit',
  hour12: false,
});

function toDate(input: string | Date): Date {
  return typeof input === 'string' ? new Date(input) : input;
}

/** YYYY-MM-DD calendar day in New York for an instant. */
export function nyDayKey(input: string | Date): string {
  const parts = Object.fromEntries(
    dayFmt.formatToParts(toDate(input)).map((p) => [p.type, p.value]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** Hour 0-23 in New York for an instant. */
export function nyHour(input: string | Date): number {
  const hour = Number(hourFmt.format(toDate(input)));
  return Number.isFinite(hour) ? hour % 24 : 0;
}

export function addDaysToDayKey(key: string, days: number): string {
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
}

/**
 * ISO instant of midnight in New York at the start of a YYYY-MM-DD day.
 * EST is UTC-5 and EDT is UTC-4; pick the offset whose candidate instant
 * actually falls on the requested New York day at hour 0.
 */
export function nyDayStartIso(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  for (const offsetHours of [5, 4]) {
    const candidate = new Date(Date.UTC(y, m - 1, d, offsetHours));
    if (nyDayKey(candidate) === key && nyHour(candidate) === 0) {
      return candidate.toISOString();
    }
  }
  // Fallback (should not happen for America/New_York): EST offset.
  return new Date(Date.UTC(y, m - 1, d, 5)).toISOString();
}

/** ISO instant of NY midnight `days` days before today (NY). */
export function nyIsoDaysAgo(days: number): string {
  return nyDayStartIso(addDaysToDayKey(nyDayKey(new Date()), -days));
}
