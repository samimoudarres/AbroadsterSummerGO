// Dashboard timezone: all admin times/days are New York (EST/EDT).
export const ADMIN_TIME_ZONE = 'America/New_York';

const partsFmt = new Intl.DateTimeFormat('en-US', {
  timeZone: ADMIN_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  hourCycle: 'h23',
});

function nyParts(date: Date) {
  const parts = Object.fromEntries(
    partsFmt.formatToParts(date).map((p) => [p.type, p.value]),
  );
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour) % 24,
  };
}

/** YYYY-MM-DD calendar day in New York for an instant. */
export function nyDayKey(input: string | Date): string {
  const { year, month, day } = nyParts(
    typeof input === 'string' ? new Date(input) : input,
  );
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Hour 0-23 in New York for an instant. */
export function nyHour(input: string | Date): number {
  return nyParts(typeof input === 'string' ? new Date(input) : input).hour;
}

export function addDaysToDayKey(key: string, days: number): string {
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
}

/** ISO instant of midnight in New York at the start of a YYYY-MM-DD day. */
export function nyDayStartIso(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  // Guess UTC midnight, then correct by the NY offset at that instant.
  let guess = Date.UTC(y, m - 1, d);
  for (let i = 0; i < 2; i += 1) {
    const p = nyParts(new Date(guess));
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour);
    guess += Date.UTC(y, m - 1, d) - asUtc;
  }
  return new Date(guess).toISOString();
}

/** ISO instant of NY midnight `days` days before today (NY). */
export function nyIsoDaysAgo(days: number): string {
  return nyDayStartIso(addDaysToDayKey(nyDayKey(new Date()), -days));
}
