import { getSupabaseAdmin } from './supabaseAdmin';
import { addDaysToDayKey, nyDayKey, nyIsoDaysAgo } from './time';

export type DayCount = { date: string; count: number };

export type UserListRow = {
  id: string;
  name: string;
  avatarUrl: string | null;
  school: string;
  program: string;
  createdAt: string;
  lastActiveAt: string | null;
  lastSignInAt: string | null;
  posts: number;
  stampsGiven: number;
  messages: number;
  activeDays7d: number;
  hasPush: boolean;
};

export type UserActivityDetail = {
  generatedAt: string;
  profile: {
    id: string;
    name: string;
    firstName: string;
    lastName: string;
    school: string;
    program: string;
    hostCity: string | null;
    hostCountry: string | null;
    avatarUrl: string | null;
    createdAt: string;
    lastActiveAt: string | null;
    explorerScoreMiles: number;
    citiesVisited: number | null;
    isVerifiedStudent: boolean;
  };
  auth: {
    lastSignInAt: string | null;
    email: string | null;
    phone: string | null;
  };
  totals: {
    posts: number;
    stampsGiven: number;
    stampsReceived: number;
    messagesSent: number;
    friends: number;
    tripsMember: number;
    tripsOwned: number;
    albumPhotos: number;
    notificationsReceived: number;
    notificationsUnread: number;
    notificationsRead: number;
    pushTokens: number;
    appOpens: number;
    homeFeedViews: number;
    notificationsOpens: number;
  };
  windows: {
    posts7d: number;
    posts30d: number;
    stampsGiven7d: number;
    stampsGiven30d: number;
    messages7d: number;
    messages30d: number;
    activeDaysToday: number;
    activeDays7d: number;
    activeDays30d: number;
    avgActiveDaysPerDay7d: number;
  };
  series: {
    activeDaysByDay: DayCount[];
    postsByDay: DayCount[];
    stampsByDay: DayCount[];
  };
  notificationsByKind: { kind: string; count: number }[];
  recent: {
    posts: { id: string; caption: string; createdAt: string }[];
    appOpens: { createdAt: string; source: string }[];
  };
  activityTrackingEnabled: boolean;
};

type ActivityOpenRow = {
  created_at: string;
  meta?: Record<string, unknown> | null;
  user_id?: string;
};

function isoDaysAgo(days: number) {
  return nyIsoDaysAgo(days);
}

function dayKey(iso: string) {
  return nyDayKey(iso);
}

function emptySeries(days: number): Map<string, number> {
  const counts = new Map<string, number>();
  const startKey = addDaysToDayKey(nyDayKey(new Date()), -(days - 1));
  for (let i = 0; i < days; i += 1) {
    counts.set(addDaysToDayKey(startKey, i), 0);
  }
  return counts;
}

function toSeries(map: Map<string, number>): DayCount[] {
  return Array.from(map.entries()).map(([date, count]) => ({ date, count }));
}

function fillSeries(
  rows: { created_at: string }[],
  days: number,
): DayCount[] {
  const counts = emptySeries(days);
  for (const row of rows) {
    const key = dayKey(row.created_at);
    if (counts.has(key)) counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return toSeries(counts);
}

/** One per day with any activity (0/1), for active-day series. */
function fillDistinctDaySeries(
  rows: { created_at: string }[],
  days: number,
): DayCount[] {
  const counts = emptySeries(days);
  for (const row of rows) {
    const key = dayKey(row.created_at);
    if (counts.has(key)) counts.set(key, 1);
  }
  return toSeries(counts);
}

function countDistinctDays(
  rows: { created_at: string }[],
  sinceIso: string,
): number {
  const days = new Set<string>();
  for (const row of rows) {
    if (row.created_at >= sinceIso) days.add(dayKey(row.created_at));
  }
  return days.size;
}

/**
 * Fetch every row matching an .in() filter. PostgREST caps one select at
 * 1,000 rows, so a single unpaged select silently drops rows — that is
 * how the newest users showed 0 active days in the roster while their
 * per-user drawer (a small, unpaged query) found their activity.
 */
async function fetchAllIn(
  table: string,
  select: string,
  column: string,
  ids: string[],
  sinceIso?: string,
): Promise<{ [key: string]: string }[]> {
  const admin = getSupabaseAdmin();
  const rows: { [key: string]: string }[] = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    let q = admin
      .from(table)
      .select(select)
      .in(column, ids)
      .order('created_at', { ascending: true });
    if (sinceIso) q = q.gte('created_at', sinceIso);
    const { data, error } = await q.range(from, from + pageSize - 1);
    if (error) {
      if (isMissingRelation(error)) return [];
      throw error;
    }
    rows.push(...((data ?? []) as unknown as { [key: string]: string }[]));
    if ((data ?? []).length < pageSize) break;
  }
  return rows;
}

function isMissingRelation(error: { code?: string; message?: string } | null) {
  if (!error) return false;
  return (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    /does not exist|schema cache/i.test(error.message || '')
  );
}

async function countEq(
  table: string,
  column: string,
  value: string,
  since?: string,
  sinceColumn = 'created_at',
) {
  const admin = getSupabaseAdmin();
  let q = admin
    .from(table)
    .select('*', { count: 'exact', head: true })
    .eq(column, value);
  if (since) q = q.gte(sinceColumn, since);
  const { count, error } = await q;
  if (error) {
    if (isMissingRelation(error)) return 0;
    throw error;
  }
  return count ?? 0;
}

async function safeCount(
  run: () => PromiseLike<{ count: number | null; error: { code?: string; message?: string } | null }>,
) {
  try {
    const { count, error } = await run();
    if (error) {
      if (isMissingRelation(error)) return 0;
      throw error;
    }
    return count ?? 0;
  } catch (e) {
    const err = e as { code?: string; message?: string };
    if (isMissingRelation(err)) return 0;
    throw e;
  }
}

/** Real SELECT probe — HEAD requests can falsely succeed for missing tables. */
async function tableExists(table: string) {
  const admin = getSupabaseAdmin();
  const { error } = await admin.from(table).select('*').limit(1);
  if (!error) return true;
  if (isMissingRelation(error)) return false;
  // Permission / other issues: treat as unavailable for optional features.
  return false;
}

function countMap(
  rows: Record<string, string | null | undefined>[] | null | undefined,
  key: string,
) {
  const m = new Map<string, number>();
  for (const row of rows ?? []) {
    const id = row[key];
    if (!id) continue;
    m.set(id, (m.get(id) ?? 0) + 1);
  }
  return m;
}

export async function fetchUsersActivityList(query = ''): Promise<UserListRow[]> {
  const admin = getSupabaseAdmin();
  const since7d = isoDaysAgo(7);
  const hasActivity = await tableExists('user_activity_events');

  let profiles: {
    id: string;
    full_name: string | null;
    avatar_url?: string | null;
    home_university: string | null;
    study_abroad_program: string | null;
    created_at: string;
    last_active_at?: string | null;
  }[] = [];

  {
    // Search the full profiles table server-side, but return at most 50
    // matches so typing in the dashboard never pulls the whole roster or
    // its activity counts. Strip PostgREST pattern/control characters.
    const term = query.trim().replace(/[%_,()\\]/g, ' ').replace(/\s+/g, ' ').slice(0, 80);
    const pattern = term ? `%${term}%` : '';
    const searchFilter = pattern
      ? `full_name.ilike.${pattern},home_university.ilike.${pattern},study_abroad_program.ilike.${pattern}`
      : '';
    let withActiveQuery = admin
      .from('profiles')
      .select(
        'id, full_name, avatar_url, home_university, study_abroad_program, created_at, last_active_at',
      )
      .order('created_at', { ascending: false })
      .limit(50);
    if (searchFilter) withActiveQuery = withActiveQuery.or(searchFilter);
    const withActive = await withActiveQuery;
    if (withActive.error) {
      let fallbackQuery = admin
        .from('profiles')
        .select(
          'id, full_name, avatar_url, home_university, study_abroad_program, created_at',
        )
        .order('created_at', { ascending: false })
        .limit(50);
      if (searchFilter) fallbackQuery = fallbackQuery.or(searchFilter);
      const fallback = await fallbackQuery;
      if (fallback.error) throw fallback.error;
      profiles = fallback.data ?? [];
    } else {
      profiles = withActive.data ?? [];
    }
  }

  const ids = profiles.map((p) => p.id);
  if (!ids.length) return [];

  const [posts, stamps, messages, pushTokens, activityRows] =
    await Promise.all([
      fetchAllIn('posts', 'author_id, created_at', 'author_id', ids),
      fetchAllIn('post_stamps', 'user_id, created_at', 'user_id', ids),
      // Paged: message counts are unbounded and a single select caps
      // at 1,000 rows.
      fetchAllIn('messages', 'sender_id, created_at', 'sender_id', ids),
      admin.from('user_push_tokens').select('user_id').in('user_id', ids).limit(1000),
      hasActivity
        ? fetchAllIn(
            'user_activity_events',
            'user_id, created_at',
            'user_id',
            ids,
            since7d,
          )
        : Promise.resolve(
            [] as { user_id: string; created_at: string }[],
          ),
    ]);

  // Paged fetches never fail the whole roster on a missing table.
  const messageRows = messages as unknown as { sender_id: string }[];
  // Activity table is optional — never fail the whole roster on it.
  const activityRowsData = activityRows as unknown as {
    user_id: string;
    created_at: string;
  }[];

  const postCounts = countMap(
    posts as Record<string, string>[],
    'author_id',
  );
  const stampCounts = countMap(
    stamps as Record<string, string>[],
    'user_id',
  );
  const messageCounts = countMap(
    messageRows as Record<string, string>[],
    'sender_id',
  );
  // Active days in the last 7d (any recorded activity): app_open alone
  // undercounts since Nov 17, 2026, when the app stopped logging the
  // first open for many new users while other events kept logging.
  const activeDaysByUser = new Map<string, Set<string>>();
  for (const row of activityRowsData) {
    const days = activeDaysByUser.get(row.user_id) ?? new Set<string>();
    days.add(dayKey(row.created_at));
    activeDaysByUser.set(row.user_id, days);
  }
  if (pushTokens.error) throw pushTokens.error;
  const pushSet = new Set((pushTokens.data ?? []).map((r) => r.user_id));
  return profiles.map((p) => ({
    id: p.id,
    name: p.full_name || 'User',
    avatarUrl: p.avatar_url ?? null,
    school: p.home_university || '—',
    program: p.study_abroad_program || '—',
    createdAt: p.created_at,
    lastActiveAt: p.last_active_at ?? null,
    lastSignInAt: null,
    posts: postCounts.get(p.id) ?? 0,
    stampsGiven: stampCounts.get(p.id) ?? 0,
    messages: messageCounts.get(p.id) ?? 0,
    activeDays7d: activeDaysByUser.get(p.id)?.size ?? 0,
    hasPush: pushSet.has(p.id),
  }));
}

export async function fetchUserActivityDetail(
  userId: string,
): Promise<UserActivityDetail> {
  const admin = getSupabaseAdmin();
  const since30d = isoDaysAgo(30);
  const since7d = isoDaysAgo(7);
  const sinceToday = isoDaysAgo(0);
  const hasActivity = await tableExists('user_activity_events');

  const { data: profileData, error: profileErr } = await admin
    .from('profiles')
    .select(
      'id, first_name, last_name, full_name, home_university, study_abroad_program, host_city, host_country, avatar_url, created_at, last_active_at, explorer_score_miles, cities_visited, is_verified_student, login_email, phone_number, student_email',
    )
    .eq('id', userId)
    .maybeSingle();

  let profileRow = profileData as
    | (NonNullable<typeof profileData> & { last_active_at?: string | null })
    | null;
  if (profileErr) {
    const fallback = await admin
      .from('profiles')
      .select(
        'id, first_name, last_name, full_name, home_university, study_abroad_program, host_city, host_country, avatar_url, created_at, explorer_score_miles, cities_visited, is_verified_student, login_email, phone_number, student_email',
      )
      .eq('id', userId)
      .maybeSingle();
    if (fallback.error) throw fallback.error;
    profileRow = fallback.data as typeof profileRow;
  }
  if (!profileRow) throw new Error('User not found');
  const profile = {
    ...profileRow,
    last_active_at: profileRow.last_active_at ?? null,
  };

  let lastSignInAt: string | null = null;
  let authEmail: string | null = null;
  let authPhone: string | null = null;
  try {
    const authUser = await admin.auth.admin.getUserById(userId);
    lastSignInAt = authUser.data.user?.last_sign_in_at ?? null;
    authEmail = authUser.data.user?.email ?? null;
    authPhone = authUser.data.user?.phone ?? null;
  } catch {
    // Auth lookup is optional for the metrics panel.
  }

  const postIdsRes = await admin
    .from('posts')
    .select('id')
    .eq('author_id', userId);
  if (postIdsRes.error && !isMissingRelation(postIdsRes.error)) {
    throw postIdsRes.error;
  }
  const postIds = (postIdsRes.data ?? []).map((p) => p.id);

  const [
    postsTotal,
    posts7d,
    posts30d,
    stampsGiven,
    stampsGiven7d,
    stampsGiven30d,
    stampsReceived,
    messagesSent,
    messages7d,
    messages30d,
    friends,
    tripsMember,
    tripsOwned,
    albumPhotos,
    notificationsReceived,
    notificationsUnread,
    pushTokens,
    appOpens,
    homeFeedViews,
    notificationsOpens,
    postsSeriesRows,
    stampsSeriesRows,
    activityRows30d,
    notifKinds,
    recentPosts,
    recentOpens,
  ] = await Promise.all([
    countEq('posts', 'author_id', userId),
    countEq('posts', 'author_id', userId, since7d),
    countEq('posts', 'author_id', userId, since30d),
    countEq('post_stamps', 'user_id', userId),
    countEq('post_stamps', 'user_id', userId, since7d),
    countEq('post_stamps', 'user_id', userId, since30d),
    postIds.length
      ? safeCount(() =>
          admin
            .from('post_stamps')
            .select('*', { count: 'exact', head: true })
            .in('post_id', postIds),
        )
      : Promise.resolve(0),
    countEq('messages', 'sender_id', userId),
    countEq('messages', 'sender_id', userId, since7d),
    countEq('messages', 'sender_id', userId, since30d),
    countEq('friendships', 'user_id', userId),
    countEq('trip_members', 'user_id', userId),
    countEq('trips', 'owner_id', userId),
    countEq('album_photos', 'uploader_id', userId),
    countEq('notifications', 'user_id', userId),
    safeCount(() =>
      admin
        .from('notifications')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', userId)
        .is('read_at', null),
    ),
    countEq('user_push_tokens', 'user_id', userId),
    hasActivity
      ? safeCount(() =>
          admin
            .from('user_activity_events')
            .select('*', { count: 'exact', head: true })
            .eq('user_id', userId)
            .eq('kind', 'app_open'),
        )
      : Promise.resolve(0),
    hasActivity
      ? safeCount(() =>
          admin
            .from('user_activity_events')
            .select('*', { count: 'exact', head: true })
            .eq('user_id', userId)
            .eq('kind', 'home_feed'),
        )
      : Promise.resolve(0),
    hasActivity
      ? safeCount(() =>
          admin
            .from('user_activity_events')
            .select('*', { count: 'exact', head: true })
            .eq('user_id', userId)
            .eq('kind', 'notifications_open'),
        )
      : Promise.resolve(0),
    admin
      .from('posts')
      .select('created_at')
      .eq('author_id', userId)
      .gte('created_at', since30d),
    admin
      .from('post_stamps')
      .select('created_at')
      .eq('user_id', userId)
      .gte('created_at', since30d),
    // Any activity in the last 30d (all kinds): active days, not app_open
    // events — app_open alone undercounts since Nov 17, 2026.
    hasActivity
      ? admin
          .from('user_activity_events')
          .select('created_at')
          .eq('user_id', userId)
          .gte('created_at', since30d)
      : Promise.resolve({ data: [] as { created_at: string }[], error: null }),
    admin.from('notifications').select('kind').eq('user_id', userId),
    admin
      .from('posts')
      .select('id, caption, created_at')
      .eq('author_id', userId)
      .order('created_at', { ascending: false })
      .limit(8),
    hasActivity
      ? admin
          .from('user_activity_events')
          .select('created_at, meta')
          .eq('user_id', userId)
          .eq('kind', 'app_open')
          .order('created_at', { ascending: false })
          .limit(12)
      : Promise.resolve({
          data: [] as ActivityOpenRow[],
          error: null,
        }),
  ]);

  if (postsSeriesRows.error && !isMissingRelation(postsSeriesRows.error)) {
    throw postsSeriesRows.error;
  }
  if (stampsSeriesRows.error && !isMissingRelation(stampsSeriesRows.error)) {
    throw stampsSeriesRows.error;
  }
  if (notifKinds.error && !isMissingRelation(notifKinds.error)) {
    throw notifKinds.error;
  }
  if (recentPosts.error && !isMissingRelation(recentPosts.error)) {
    throw recentPosts.error;
  }

  const activityRowsData = isMissingRelation(activityRows30d.error)
    ? []
    : ((activityRows30d.data ?? []) as { created_at: string }[]);
  const activeDaysToday = countDistinctDays(activityRowsData, sinceToday);
  const activeDays7d = countDistinctDays(activityRowsData, since7d);
  const activeDays30d = countDistinctDays(activityRowsData, since30d);
  const recentOpenData = isMissingRelation(recentOpens.error)
    ? []
    : ((recentOpens.data ?? []) as ActivityOpenRow[]);

  const kindCounts = new Map<string, number>();
  for (const row of notifKinds.data ?? []) {
    const k = row.kind || 'unknown';
    kindCounts.set(k, (kindCounts.get(k) ?? 0) + 1);
  }

  const notificationsRead = Math.max(
    0,
    notificationsReceived - notificationsUnread,
  );

  return {
    generatedAt: new Date().toISOString(),
    profile: {
      id: profile.id,
      name: profile.full_name || 'User',
      firstName: profile.first_name || '',
      lastName: profile.last_name || '',
      school: profile.home_university || '—',
      program: profile.study_abroad_program || '—',
      hostCity: profile.host_city,
      hostCountry: profile.host_country,
      avatarUrl: profile.avatar_url,
      createdAt: profile.created_at,
      lastActiveAt: profile.last_active_at,
      explorerScoreMiles: profile.explorer_score_miles ?? 0,
      citiesVisited: profile.cities_visited,
      isVerifiedStudent: Boolean(profile.is_verified_student),
    },
    auth: {
      lastSignInAt,
      email:
        profile.login_email || profile.student_email || authEmail || null,
      phone: profile.phone_number || authPhone || null,
    },
    totals: {
      posts: postsTotal,
      stampsGiven,
      stampsReceived,
      messagesSent,
      friends,
      tripsMember,
      tripsOwned,
      albumPhotos,
      notificationsReceived,
      notificationsUnread,
      notificationsRead,
      pushTokens,
      appOpens,
      homeFeedViews,
      notificationsOpens,
    },
    windows: {
      posts7d,
      posts30d,
      stampsGiven7d,
      stampsGiven30d,
      messages7d,
      messages30d,
      activeDaysToday,
      activeDays7d,
      activeDays30d,
      avgActiveDaysPerDay7d: Math.round((activeDays7d / 7) * 10) / 10,
    },
    series: {
      activeDaysByDay: fillDistinctDaySeries(activityRowsData, 30),
      postsByDay: fillSeries(
        (postsSeriesRows.data ?? []) as { created_at: string }[],
        30,
      ),
      stampsByDay: fillSeries(
        (stampsSeriesRows.data ?? []) as { created_at: string }[],
        30,
      ),
    },
    notificationsByKind: Array.from(kindCounts.entries())
      .map(([kind, count]) => ({ kind, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 12),
    recent: {
      posts: (recentPosts.data ?? []).map((p) => ({
        id: p.id,
        caption: (p.caption || '').slice(0, 120),
        createdAt: p.created_at,
      })),
      appOpens: recentOpenData.map((r) => ({
        createdAt: r.created_at,
        source:
          typeof r.meta?.source === 'string'
            ? r.meta.source
            : typeof r.meta?.platform === 'string'
              ? r.meta.platform
              : 'app',
      })),
    },
    activityTrackingEnabled: hasActivity,
  };
}
