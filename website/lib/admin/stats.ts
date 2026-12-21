import { getSupabaseAdmin } from './supabaseAdmin';
import {
  addDaysToDayKey,
  nyDayKey,
  nyDayStartIso,
  nyHour,
  nyIsoDaysAgo,
} from './time';

export type SignupPoint = { date: string; count: number };

export type RankedRow = { name: string; count: number };

export type RecentSignup = {
  id: string;
  name: string;
  school: string;
  program: string;
  createdAt: string;
};

export type RecentReport = {
  id: string;
  targetType: string;
  reason: string;
  status: string;
  createdAt: string;
};

export type ActivityPoint = {
  date: string;
  activeUsers: number;
  opens: number;
};

export type ActivityStats = {
  byDay: ActivityPoint[];
  liveNow: number;
  activeToday: number;
  active7d: number;
  active30d: number;
  opensToday: number;
  opens7d: number;
  opens30d: number;
  peakDay: { date: string; activeUsers: number } | null;
  peakOpensDay: { date: string; opens: number } | null;
  trackingEnabled: boolean;
};

export type HourlyPoint = { hour: number; users: number };

export type HourlyStats = {
  date: string; // New York date (YYYY-MM-DD) these hours belong to
  points: HourlyPoint[]; // 24 points, hour 0-23 New York
  totalUsers: number; // distinct users active today (New York)
  peakHour: number | null;
  peakUsers: number;
  trackingEnabled: boolean;
};

export type RetentionCell = {
  day: number;
  retained: number;
  eligible: number;
  pct: number | null;
};

export type RetentionCohort = {
  cohortStart: string;
  size: number;
  cells: RetentionCell[];
};

export type RetentionCurvePoint = {
  day: number;
  retained: number;
  eligible: number;
  pct: number | null;
};

export type RetentionStats = {
  trackingEnabled: boolean;
  trackingStart: string | null;
  cohorts: RetentionCohort[];
  day1: RetentionCell;
  day7: RetentionCell;
  day30: RetentionCell;
  curve: RetentionCurvePoint[];
};

export type DashboardStats = {
  generatedAt: string;
  users: {
    total: number;
    last24h: number;
    last7d: number;
    last30d: number;
    signupsByDay: SignupPoint[];
    recent: RecentSignup[];
    topSchools: RankedRow[];
    topPrograms: RankedRow[];
  };
  activity: ActivityStats;
  hourly: HourlyStats;
  retention: RetentionStats;
  engagement: {
    trips: number;
    tripsUpcoming: number;
    posts: number;
    messages: number;
    friendships: number;
    friendRequestsPending: number;
    tripJoinRequestsPending: number;
    albumPhotos: number;
    pushTokens: number;
  };
  moderation: {
    openReports: number;
    recentReports: RecentReport[];
  };
};

function isoDaysAgo(days: number) {
  return nyIsoDaysAgo(days);
}

function dayKey(iso: string) {
  return nyDayKey(iso);
}

function buildSignupSeries(
  rows: { created_at: string }[],
  days: number,
): SignupPoint[] {
  const counts = new Map<string, number>();
  const startKey = addDaysToDayKey(nyDayKey(new Date()), -(days - 1));
  for (let i = 0; i < days; i += 1) {
    counts.set(addDaysToDayKey(startKey, i), 0);
  }

  for (const row of rows) {
    const key = dayKey(row.created_at);
    if (counts.has(key)) {
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }

  return Array.from(counts.entries()).map(([date, count]) => ({ date, count }));
}

function rankField(
  rows: Record<string, unknown>[],
  field: string,
  limit = 8,
): RankedRow[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const raw = row[field];
    const name = typeof raw === 'string' ? raw.trim() : '';
    if (!name) continue;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }

  return Array.from(counts.entries())
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, limit);
}

async function countRows(table: string) {
  const admin = getSupabaseAdmin();
  const { count, error } = await admin
    .from(table)
    .select('*', { count: 'exact', head: true });
  if (error) throw error;
  return count ?? 0;
}

async function countRowsGte(table: string, column: string, value: string) {
  const admin = getSupabaseAdmin();
  const { count, error } = await admin
    .from(table)
    .select('*', { count: 'exact', head: true })
    .gte(column, value);
  if (error) throw error;
  return count ?? 0;
}

async function countRowsEq(table: string, column: string, value: string) {
  const admin = getSupabaseAdmin();
  const { count, error } = await admin
    .from(table)
    .select('*', { count: 'exact', head: true })
    .eq(column, value);
  if (error) throw error;
  return count ?? 0;
}

async function countRowsIn(table: string, column: string, values: string[]) {
  const admin = getSupabaseAdmin();
  const { count, error } = await admin
    .from(table)
    .select('*', { count: 'exact', head: true })
    .in(column, values);
  if (error) throw error;
  return count ?? 0;
}

function buildActivitySeries(
  rows: { user_id: string; kind: string; created_at: string }[],
  days: number,
): ActivityPoint[] {
  const perDay = new Map<string, { users: Set<string>; opens: number }>();
  const startKey = addDaysToDayKey(nyDayKey(new Date()), -(days - 1));
  for (let i = 0; i < days; i += 1) {
    perDay.set(addDaysToDayKey(startKey, i), { users: new Set(), opens: 0 });
  }

  for (const row of rows) {
    const day = perDay.get(dayKey(row.created_at));
    if (!day) continue;
    // A user is active on a day if ANY activity was recorded (app_open,
    // home_feed, ...). "Opens" still counts app_open events only.
    day.users.add(row.user_id);
    if (row.kind === 'app_open') day.opens += 1;
  }

  return Array.from(perDay.entries()).map(([date, day]) => ({
    date,
    activeUsers: day.users.size,
    opens: day.opens,
  }));
}

function emptyActivityStats(): ActivityStats {
  return {
    byDay: buildActivitySeries([], 30),
    liveNow: 0,
    activeToday: 0,
    active7d: 0,
    active30d: 0,
    opensToday: 0,
    opens7d: 0,
    opens30d: 0,
    peakDay: null,
    peakOpensDay: null,
    trackingEnabled: false,
  };
}

function isMissingActivityTable(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  return (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    /does not exist|schema cache/i.test(error.message || '')
  );
}

/**
 * Daily active users + app opens for the last 30 days, from
 * user_activity_events. A user counts as active on a day when ANY activity
 * was recorded (app_open, home_feed, ...), not app_open alone: the app
 * stopped logging the first app_open for many new users from Nov 17,
 * 2026, while home_feed kept logging, so app_open-only activity
 * understates real usage. "Opens" still counts app_open events only.
 * "Live now" is profiles whose last_active_at is within the last 15
 * minutes (any recorded activity). Never throws: if activity tracking
 * is unavailable the dashboard still loads with zeroed activity stats.
 */
async function fetchActivityStats(): Promise<ActivityStats> {
  try {
    const admin = getSupabaseAdmin();
    // Calendar-day windows (29/6 days back from today at midnight New York) so the
    // totals match the 30-day chart day for day.
    const since30d = isoDaysAgo(29);
    const since7d = isoDaysAgo(6);
    const sinceToday = isoDaysAgo(0);
    const liveSince = new Date(Date.now() - 15 * 60 * 1000).toISOString();

    // Paginate: the client caps a single select at 1,000 rows.
    // All kinds: active = any recorded activity (see the doc comment).
    const rows: { user_id: string; kind: string; created_at: string }[] = [];
    const pageSize = 1000;
    for (let from = 0; ; from += pageSize) {
      const { data, error } = await admin
        .from('user_activity_events')
        .select('user_id, kind, created_at')
        .gte('created_at', since30d)
        .order('created_at', { ascending: true })
        .range(from, from + pageSize - 1);
      if (error) {
        if (isMissingActivityTable(error)) return emptyActivityStats();
        throw error;
      }
      rows.push(...(data ?? []));
      if ((data ?? []).length < pageSize) break;
    }

    const byDay = buildActivitySeries(rows, 30);
    const usersToday = new Set<string>();
    const users7d = new Set<string>();
    const users30d = new Set<string>();
    let opensToday = 0;
    let opens7d = 0;
    let opens30d = 0;
    for (const row of rows) {
      users30d.add(row.user_id);
      const isOpen = row.kind === 'app_open';
      if (isOpen) opens30d += 1;
      if (row.created_at >= since7d) {
        users7d.add(row.user_id);
        if (isOpen) opens7d += 1;
      }
      if (row.created_at >= sinceToday) {
        usersToday.add(row.user_id);
        if (isOpen) opensToday += 1;
      }
    }

    let liveNow = 0;
    try {
      liveNow = await countRowsGte('profiles', 'last_active_at', liveSince);
    } catch {
      liveNow = 0;
    }

    let peakDay: { date: string; activeUsers: number } | null = null;
    for (const point of byDay) {
      if (!peakDay || point.activeUsers > peakDay.activeUsers) {
        peakDay = { date: point.date, activeUsers: point.activeUsers };
      }
    }
    if (peakDay && peakDay.activeUsers === 0) peakDay = null;

    let peakOpensDay: { date: string; opens: number } | null = null;
    for (const point of byDay) {
      if (!peakOpensDay || point.opens > peakOpensDay.opens) {
        peakOpensDay = { date: point.date, opens: point.opens };
      }
    }
    if (peakOpensDay && peakOpensDay.opens === 0) peakOpensDay = null;

    return {
      byDay,
      liveNow,
      activeToday: usersToday.size,
      active7d: users7d.size,
      active30d: users30d.size,
      opensToday,
      opens7d,
      opens30d,
      peakDay,
      peakOpensDay,
      trackingEnabled: true,
    };
  } catch {
    return emptyActivityStats();
  }
}

function emptyHourlyStats(date: string): HourlyStats {
  return {
    date,
    points: Array.from({ length: 24 }, (_, hour) => ({ hour, users: 0 })),
    totalUsers: 0,
    peakHour: null,
    peakUsers: 0,
    trackingEnabled: false,
  };
}

/**
 * Hour-by-hour active users for one New York day, from user_activity_events.
 * Same "active" definition as the daily stats: a user counts in an hour
 * when ANY activity was recorded in that hour. Hours are New York
 * (EST/EDT), matching the dashboard's New York-day convention; future hours read 0. `dateKey`
 * defaults to today; an invalid or future date is clamped to today.
 * Never throws: if activity tracking is unavailable the intraday view
 * loads with zeroed points.
 */
export async function fetchHourlyActivityStats(
  dateKey?: string,
): Promise<HourlyStats> {
  const todayKey = nyDayKey(new Date());
  const key =
    dateKey && /^\d{4}-\d{2}-\d{2}$/.test(dateKey) && dateKey <= todayKey
      ? dateKey
      : todayKey;
  try {
    const admin = getSupabaseAdmin();
    const since = nyDayStartIso(key);
    const until = nyDayStartIso(addDaysToKey(key, 1));
    // Paginate: the client caps a single select at 1,000 rows.
    const rows: { user_id: string; created_at: string }[] = [];
    const pageSize = 1000;
    for (let from = 0; ; from += pageSize) {
      const { data, error } = await admin
        .from('user_activity_events')
        .select('user_id, created_at')
        .gte('created_at', since)
        .lt('created_at', until)
        .order('created_at', { ascending: true })
        .range(from, from + pageSize - 1);
      if (error) {
        if (isMissingActivityTable(error)) return emptyHourlyStats(key);
        throw error;
      }
      rows.push(...(data ?? []));
      if ((data ?? []).length < pageSize) break;
    }

    const perHour: Set<string>[] = Array.from(
      { length: 24 },
      () => new Set<string>(),
    );
    const allUsers = new Set<string>();
    for (const row of rows) {
      const hour = nyHour(row.created_at);
      if (hour >= 0 && hour < 24) perHour[hour].add(row.user_id);
      allUsers.add(row.user_id);
    }

    const points = perHour.map((users, hour) => ({ hour, users: users.size }));
    let peakHour: number | null = null;
    let peakUsers = 0;
    for (const point of points) {
      if (point.users > peakUsers) {
        peakUsers = point.users;
        peakHour = point.hour;
      }
    }
    if (peakUsers === 0) peakHour = null;

    return {
      date: key,
      points,
      totalUsers: allUsers.size,
      peakHour,
      peakUsers,
      trackingEnabled: true,
    };
  } catch (err) {
    console.error('fetchHourlyActivityStats failed', err);
    return emptyHourlyStats(key);
  }
}

function emptyRetentionStats(): RetentionStats {
  const emptyCell = (day: number): RetentionCell => ({
    day,
    retained: 0,
    eligible: 0,
    pct: null,
  });
  return {
    trackingEnabled: false,
    trackingStart: null,
    cohorts: [],
    day1: emptyCell(1),
    day7: emptyCell(7),
    day30: emptyCell(30),
    curve: Array.from({ length: 31 }, (_, day) => ({
      day,
      retained: 0,
      eligible: 0,
      pct: null,
    })),
  };
}

function parseDayKey(key: string) {
  const [y, m, d] = key.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function daysBetween(fromKey: string, toKey: string) {
  return Math.round(
    (parseDayKey(toKey) - parseDayKey(fromKey)) / (24 * 60 * 60 * 1000),
  );
}

function addDaysToKey(key: string, days: number) {
  // Pure calendar arithmetic on the key itself; do NOT run this through
  // dayKey()/nyDayKey(), which would shift it back a day in New York.
  return addDaysToDayKey(key, days);
}

function mondayKey(key: string) {
  const ms = parseDayKey(key);
  const dayOfWeek = new Date(ms).getUTCDay();
  const back = (dayOfWeek + 6) % 7;
  return addDaysToKey(key, -back);
}

const RETENTION_COHORT_DAYS = [0, 1, 3, 7, 14, 30];

// Cohorts go back to the start of October 2026.
const RETENTION_SINCE = '2026-10-01';

/**
 * Cohort retention — the standard way consumer apps track it. Rows are
 * weekly signup cohorts (Monday-start, New York) going back to Oct 1, 2026;
 * each cell is the share of that cohort who were active in the app N days
 * after signing up. "Active" means ANY recorded activity event that day
 * (app_open, home_feed, ...), not app_open alone: the app stopped logging
 * the first app_open for many new users from Nov 17, 2026, while
 * home_feed kept logging, so app_open-only retention understates real
 * retention. A user only counts as eligible for day N once N days have
 * passed since their own signup, so recent cohorts show "—" for days they
 * have not reached yet. Days before app-open tracking began (Oct 18,
 * 2026) were never recorded, so they are not measurable either: a user
 * only counts for day N when signup day + N falls on/after tracking
 * started. That keeps early-October cohorts honest instead of reading
 * 0% for days with no data. Never throws.
 */
async function fetchRetentionStats(): Promise<RetentionStats> {
  try {
    const admin = getSupabaseAdmin();
    const today = nyDayKey(new Date());
    const sinceUsers = isoDaysAgo(84);
    const sinceEvents = isoDaysAgo(120);
    const pageSize = 1000;

    const profiles: { id: string; created_at: string }[] = [];
    for (let from = 0; ; from += pageSize) {
      const { data, error } = await admin
        .from('profiles')
        .select('id, created_at')
        .gte('created_at', sinceUsers)
        .order('created_at', { ascending: true })
        .range(from, from + pageSize - 1);
      if (error) throw error;
      profiles.push(...(data ?? []));
      if ((data ?? []).length < pageSize) break;
    }

    const events: { user_id: string; kind: string; created_at: string }[] = [];
    for (let from = 0; ; from += pageSize) {
      const { data, error } = await admin
        .from('user_activity_events')
        .select('user_id, kind, created_at')
        .gte('created_at', sinceEvents)
        .order('created_at', { ascending: true })
        .range(from, from + pageSize - 1);
      if (error) {
        if (isMissingActivityTable(error)) return emptyRetentionStats();
        throw error;
      }
      events.push(...(data ?? []));
      if ((data ?? []).length < pageSize) break;
    }

    if (events.length === 0) return emptyRetentionStats();
    // Earliest APP_OPEN date: retention is only measurable from when
    // tracking began, even though any activity counts as active.
    const trackingStart = dayKey(
      (events.find((e) => e.kind === 'app_open') ?? events[0]).created_at,
    );

    const activeDays = new Map<string, Set<string>>();
    for (const event of events) {
      const days = activeDays.get(event.user_id) ?? new Set<string>();
      days.add(dayKey(event.created_at));
      activeDays.set(event.user_id, days);
    }

    const users = profiles
      .map((p) => ({ id: p.id, signupDay: dayKey(p.created_at) }))
      .filter((u) => u.signupDay >= RETENTION_SINCE);
    if (users.length === 0) {
      return { ...emptyRetentionStats(), trackingEnabled: true, trackingStart };
    }

    const cellFor = (members: { id: string; signupDay: string }[], day: number): RetentionCell => {
      let eligible = 0;
      let retained = 0;
      for (const user of members) {
        const targetDay = addDaysToKey(user.signupDay, day);
        // Day falls before tracking began — never recorded, not measurable.
        if (targetDay < trackingStart) continue;
        if (daysBetween(user.signupDay, today) < day) continue;
        eligible += 1;
        if (activeDays.get(user.id)?.has(targetDay)) {
          retained += 1;
        }
      }
      return {
        day,
        retained,
        eligible,
        pct: eligible > 0 ? Math.round((retained / eligible) * 100) : null,
      };
    };

    const byCohort = new Map<string, { id: string; signupDay: string }[]>();
    for (const user of users) {
      const key = mondayKey(user.signupDay);
      const members = byCohort.get(key) ?? [];
      members.push(user);
      byCohort.set(key, members);
    }
    const cohorts: RetentionCohort[] = Array.from(byCohort.entries())
      .map(([cohortStart, members]) => ({
        cohortStart,
        size: members.length,
        cells: RETENTION_COHORT_DAYS.map((day) => cellFor(members, day)),
      }))
      .sort((a, b) => (a.cohortStart < b.cohortStart ? 1 : -1));

    const curve: RetentionCurvePoint[] = Array.from(
      { length: 31 },
      (_, day) => {
        const cell = cellFor(users, day);
        return { day, retained: cell.retained, eligible: cell.eligible, pct: cell.pct };
      },
    );

    return {
      trackingEnabled: true,
      trackingStart,
      cohorts,
      day1: cellFor(users, 1),
      day7: cellFor(users, 7),
      day30: cellFor(users, 30),
      curve,
    };
  } catch {
    return emptyRetentionStats();
  }
}

/**
 * Page through profiles for one field. PostgREST caps a single select at
 * 1,000 rows; the unpaged signup query (ascending) silently dropped the
 * newest signups once the 30-day window passed 1,000, zeroing today's bar.
 */
async function fetchProfileFieldRows(
  field: 'created_at' | 'home_university' | 'study_abroad_program',
  since?: string,
): Promise<Record<string, unknown>[]> {
  const admin = getSupabaseAdmin();
  const rows: Record<string, unknown>[] = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    let query = admin.from('profiles').select(field);
    if (since) query = query.gte('created_at', since);
    const { data, error } = await query
      .order('id', { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as Record<string, unknown>[]));
    if ((data ?? []).length < pageSize) break;
  }
  return rows;
}

export async function fetchDashboardStats(): Promise<DashboardStats> {
  const admin = getSupabaseAdmin();
  // Calendar-day windows so the card totals match the 30-day chart exactly
  // (30 calendar days ending today, 7 calendar days ending today).
  const since30d = isoDaysAgo(29);
  const since7d = isoDaysAgo(6);
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  const [
    totalUsers,
    users24h,
    users7d,
    users30d,
    signupRows,
    recentProfiles,
    schoolRows,
    programRows,
    trips,
    tripsUpcoming,
    posts,
    messages,
    friendships,
    friendRequestsPending,
    tripJoinRequestsPending,
    albumPhotos,
    pushTokens,
    openReports,
    recentReports,
    activity,
    hourly,
    retention,
  ] = await Promise.all([
    countRows('profiles'),
    countRowsGte('profiles', 'created_at', since24h),
    countRowsGte('profiles', 'created_at', since7d),
    countRowsGte('profiles', 'created_at', since30d),
    fetchProfileFieldRows('created_at', since30d),
    admin
      .from('profiles')
      .select('id, full_name, home_university, study_abroad_program, created_at')
      .order('created_at', { ascending: false })
      .limit(12),
    fetchProfileFieldRows('home_university'),
    fetchProfileFieldRows('study_abroad_program'),
    countRows('trips'),
    countRowsIn('trips', 'status', ['upcoming', 'planning']),
    countRows('posts'),
    countRows('messages'),
    countRows('friendships'),
    countRowsEq('friend_requests', 'status', 'pending'),
    countRowsEq('trip_join_requests', 'status', 'pending'),
    countRows('album_photos'),
    countRows('user_push_tokens'),
    countRowsEq('content_reports', 'status', 'open'),
    admin
      .from('content_reports')
      .select('id, target_type, reason, status, created_at')
      .order('created_at', { ascending: false })
      .limit(8),
    fetchActivityStats(),
    fetchHourlyActivityStats(),
    fetchRetentionStats(),
  ]);

  if (recentProfiles.error) throw recentProfiles.error;
  if (recentReports.error) throw recentReports.error;

  return {
    generatedAt: new Date().toISOString(),
    users: {
      total: totalUsers,
      last24h: users24h,
      last7d: users7d,
      last30d: users30d,
      signupsByDay: buildSignupSeries(signupRows as { created_at: string }[], 30),
      recent: (recentProfiles.data ?? []).map((p) => ({
        id: p.id,
        name: p.full_name,
        school: p.home_university,
        program: p.study_abroad_program,
        createdAt: p.created_at,
      })),
      topSchools: rankField(schoolRows, 'home_university'),
      topPrograms: rankField(programRows, 'study_abroad_program'),
    },
    activity,
    hourly,
    retention,
    engagement: {
      trips,
      tripsUpcoming,
      posts,
      messages,
      friendships,
      friendRequestsPending,
      tripJoinRequestsPending,
      albumPhotos,
      pushTokens,
    },
    moderation: {
      openReports,
      recentReports: (recentReports.data ?? []).map((r) => ({
        id: r.id,
        targetType: r.target_type,
        reason: r.reason,
        status: r.status,
        createdAt: r.created_at,
      })),
    },
  };
}
