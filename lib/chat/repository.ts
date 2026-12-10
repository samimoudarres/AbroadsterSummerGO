import { hasSupabase, supabase } from '../supabase';
import { demoChat, loadDemoState, subscribeDemo, DEMO_ME_ID } from './demoStore';
import { defaultAvatarUrl } from '../images';
import {
  contentTypeForUpload,
  extensionForUpload,
  optimizeLocalImageForUpload,
  optimizeLocalImagePair,
  thumbStoragePath,
} from '../images/uploadOptimize';
import { mapPool } from '../async/mapPool';
import { withTimeout, withTimeoutFallback } from '../async/withTimeout';
import type {
  AlbumPhoto,
  ChatChannel,
  ChatCommunity,
  ChatMessage,
  ChatProfile,
  ChatTarget,
  ChatTrip,
  CreatePostInput,
  CreateTripInput,
  DmThread,
  FeedAlbumCard,
  FeedPost,
  PassportCityRank,
  PassportData,
  PollData,
  PostComment,
  TripChannel,
} from '../../data/chatTypes';
import { shortWeekdayRange, tripChatTitle } from '../trips/dates';
import { usablePostPhotos } from '../feed/feedPhotos';
import { DEFAULT_CROP } from '../feed/collageLayouts';
import { ALBUM_PLACEHOLDER_PHOTOS } from '../trips/albumPlaceholders';
import { computeExplorerScoreMiles } from '../explorerScore';
import {
  getProgramByName,
  programToPin,
  resolveSchoolVisual as resolveSchoolVisualLocal,
  searchInstitutionsLocal,
  type CatalogInstitution,
} from '../schools/catalog';
import { coordsForHostPersistence } from '../map/resolveProfileCoords';
import { getTripDisplayStatus } from '../trips/status';
import {
  ensureHostCity,
  passportForUser,
  type StoredCity,
  type StoredUnlock,
} from '../passport/demoPassport';
import { countryKeyFromName } from '../passport/countries';
import { tripInviteShareUrl } from '../trips/inviteLinks';

export { DEMO_ME_ID };
import {
  allowDemoSeedMerge,
  allowOfflineDemoDirectory,
} from '../demoFlags';

/** Auth user id when signed into Supabase (hybrid with demo directory). */
let cachedAuthUserId: string | null = null;
/** In-memory me profile — map cold start must not re-hit the network every time. */
let cachedMeProfile: ChatProfile | null = null;
let cachedMeAt = 0;
const ME_CACHE_MS = 90_000;
let ensureMyProfileDone = false;
let ensureMyProfileInflight: Promise<void> | null = null;

/** Deduplicate / short-cache trip channel list (stops GET+PATCH storms). */
let listMyTripChannelsInflight: Promise<TripChannel[]> | null = null;
let listMyTripChannelsCache: { at: number; value: TripChannel[] } | null =
  null;
const LIST_MY_TRIP_CHANNELS_TTL_MS = 30_000;

const AUTH_SESSION_MS = 5000;
const PROFILE_ENSURE_MS = 10_000;

/** Prefer local session (fast) over getUser() network round-trip. */
async function getAuthUser() {
  if (!supabase) return null;
  const {
    data: { session },
  } = await withTimeoutFallback(
    supabase.auth.getSession(),
    AUTH_SESSION_MS,
    { data: { session: null }, error: null },
    'getAuthUser.getSession',
  );
  if (session?.user) return session.user;
  // Don't block cold open on a hung getUser network call.
  try {
    const {
      data: { user },
    } = await withTimeout(
      supabase.auth.getUser(),
      AUTH_SESSION_MS,
      'getAuthUser.getUser',
    );
    return user ?? null;
  } catch {
    return null;
  }
}

/** Best-effort me pin for instant map paint (may be slightly stale). */
export function peekCachedMe(): ChatProfile | null {
  return cachedMeProfile;
}

export function clearCachedMe() {
  cachedMeProfile = null;
  cachedMeAt = 0;
  ensureMyProfileDone = false;
  cachedAuthUserId = null;
  void import('../startupCache')
    .then((m) => m.clearStartupCaches())
    .catch(() => {});
}

/**
 * Bind the signed-in user id from AuthProvider so useLive() stays true during
 * Auth API outages (getSession timeout) instead of falling through to demo.
 */
export function bindSessionUserId(userId: string | null) {
  cachedAuthUserId = userId && isUuid(userId) ? userId : null;
}

/** Hydrate in-memory me from disk so map/home paint before network. */
export async function hydrateCachedMeFromDisk(): Promise<ChatProfile | null> {
  try {
    const { loadCachedMeProfile } = await import('../startupCache');
    const disk = await loadCachedMeProfile();
    if (!disk?.id) return null;
    if (
      cachedAuthUserId &&
      disk.id !== cachedAuthUserId &&
      isUuid(cachedAuthUserId)
    ) {
      return null;
    }
    cachedMeProfile = disk;
    cachedMeAt = Date.now();
    if (isUuid(disk.id)) cachedAuthUserId = disk.id;
    return disk;
  } catch {
    return null;
  }
}

function persistMeProfile(profile: ChatProfile) {
  cachedMeProfile = profile;
  cachedMeAt = Date.now();
  void import('../startupCache')
    .then((m) => m.saveCachedMeProfile(profile))
    .catch(() => {});
}

/** Personal data when Supabase is configured but there is no live session. */
function emptyWhenLiveApp<T>(demoValue: T, empty: T): T {
  if (!allowOfflineDemoDirectory()) return empty;
  return demoValue;
}

/** True when this sender is the person currently using the app. */
export function isOwnSender(
  senderId: string | null | undefined,
  meId: string | null | undefined,
): boolean {
  if (!senderId) return false;
  if (meId && senderId === meId) return true;
  // Demo-store messages use user-me; live session uses a UUID — same person in hybrid mode
  if (senderId === DEMO_ME_ID) return true;
  if (meId === DEMO_ME_ID && cachedAuthUserId && senderId === cachedAuthUserId) {
    return true;
  }
  if (cachedAuthUserId && senderId === cachedAuthUserId) return true;
  return false;
}

/** Normalize member id lists from RPC/jsonb (array, stringified JSON, or {user_id} rows). */
export function normalizeMemberIds(ids: unknown): string[] {
  if (!ids) return [];
  if (typeof ids === 'string') {
    const trimmed = ids.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        return normalizeMemberIds(JSON.parse(trimmed));
      } catch {
        return [];
      }
    }
    return [trimmed];
  }
  if (!Array.isArray(ids)) return [];
  const out: string[] = [];
  for (const item of ids) {
    if (typeof item === 'string' && item) out.push(item);
    else if (item && typeof item === 'object') {
      const id =
        (item as { user_id?: string; userId?: string; id?: string }).user_id ||
        (item as { userId?: string }).userId ||
        (item as { id?: string }).id;
      if (typeof id === 'string' && id) out.push(id);
    }
  }
  return out;
}

/**
 * True when the viewer owns or is already on this trip.
 * Uses auth cache so join CTAs stay hidden even before React meId state loads.
 */
export function isTripParticipant(
  trip: {
    ownerId?: string | null;
    memberIds?: unknown;
    myJoinStatus?: string | null;
  } | null | undefined,
  meId?: string | null,
): boolean {
  if (!trip) return false;
  if (trip.myJoinStatus === 'accepted') return true;
  if (isOwnSender(trip.ownerId, meId)) return true;
  return normalizeMemberIds(trip.memberIds).some((id) =>
    isOwnSender(id, meId),
  );
}

/** Use live Supabase only when keys exist AND a user session is present. */
async function useLive(): Promise<boolean> {
  if (!hasSupabase || !supabase) return false;
  // Fast path: we already know who is signed in from a prior call this session.
  if (cachedAuthUserId) return true;
  const {
    data: { session },
  } = await withTimeoutFallback(
    supabase.auth.getSession(),
    AUTH_SESSION_MS,
    { data: { session: null }, error: null },
    'useLive.getSession',
  );
  if (session?.user) {
    cachedAuthUserId = session.user.id;
    return true;
  }
  // Outage / lock stall: if we have a cached me profile, keep treating as live
  // so feed/map/profile don't fall through to empty demo results.
  return Boolean(cachedMeProfile?.id);
}

/**
 * Stricter than useLive for real UUID chat targets. getSession() can be briefly
 * empty after resume; falling through to the demo store then makes AirMail look
 * like it "sent" while Messages (live) stays empty.
 */
async function useLiveStrict(): Promise<boolean> {
  if (await useLive()) return true;
  if (!hasSupabase || !supabase) return false;
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    return Boolean(user);
  } catch {
    return false;
  }
}

/** Demo directory ids are like user-chelsea / dm-abc123 — not Postgres UUIDs. */
function isUuid(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    id,
  );
}

function isDemoTarget(target: ChatTarget): boolean {
  if (target.type === 'dm') return !isUuid(target.threadId);
  return !isUuid(target.channelId);
}

export const chatMeId = () => (hasSupabase ? undefined : DEMO_ME_ID);

export { allowDemoSeedMerge };

export async function initChat() {
  // Live session: ensure profile first; never hydrate demo identity with Supabase.
  if (hasSupabase && supabase) {
    const {
      data: { session },
    } = await withTimeoutFallback(
      supabase.auth.getSession(),
      AUTH_SESSION_MS,
      { data: { session: null }, error: null },
      'initChat.getSession',
    );
    if (session?.user?.id) {
      cachedAuthUserId = session.user.id;
    }
    if (session || cachedAuthUserId || cachedMeProfile) {
      try {
        await withTimeout(
          ensureMyProfile(),
          PROFILE_ENSURE_MS,
          'initChat.ensureMyProfile',
        );
      } catch {
        // Profile ensure stalled — open the shell on cache; retry next call.
      }
    }
    // Production: never load the fake Sam Rivera directory.
    return;
  }
  // Offline / no Supabase keys — local demo directory only
  await loadDemoState();
}

/** Create/backfill the signed-in user's profile + default avatar_url (Instagram-style). */
async function ensureMyProfile(): Promise<void> {
  if (!hasSupabase || !supabase) return;
  if (ensureMyProfileDone) return;
  if (ensureMyProfileInflight) {
    try {
      await withTimeout(
        ensureMyProfileInflight,
        PROFILE_ENSURE_MS,
        'ensureMyProfile.wait',
      );
    } catch {
      // Prior attempt stuck — don't block this caller forever.
    }
    return;
  }

  ensureMyProfileInflight = (async () => {
    const user = await getAuthUser();
    if (!user) return;
    cachedAuthUserId = user.id;

    const { data: existing } = await supabase!
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle();

    const meta = user.user_metadata ?? {};
    const firstName =
      (meta.first_name as string) ||
      (meta.full_name as string)?.split(' ')[0] ||
      user.email?.split('@')[0] ||
      'Abroadster';
    const lastName =
      (meta.last_name as string) ||
      (meta.full_name as string)?.split(' ').slice(1).join(' ') ||
      '';
    const fullName =
      (meta.full_name as string) ||
      [firstName, lastName].filter(Boolean).join(' ') ||
      firstName;
    // Never invent UT Austin / NYU — only schools the user actually selected (auth metadata)
    const homeUniversity = String(meta.home_university ?? '').trim();
    const studyAbroadProgram = String(meta.study_abroad_program ?? '').trim();
    const homeVisual = homeUniversity
      ? resolveSchoolVisualLocal({ name: homeUniversity })
      : null;
    const abroadVisual = studyAbroadProgram
      ? resolveSchoolVisualLocal({ name: studyAbroadProgram })
      : null;
    const avatarUrl =
      (existing?.avatar_url as string | null) ||
      (meta.avatar_url as string) ||
      defaultAvatarUrl(fullName);

    let row = existing;
    if (!existing) {
      // profiles.home_university / study_abroad_program are NOT NULL — only insert when we
      // have real schools (auth trigger usually created the row already).
      if (homeUniversity && studyAbroadProgram) {
        await supabase!.from('profiles').insert({
          id: user.id,
          first_name: firstName,
          last_name: lastName,
          full_name: fullName,
          avatar_url: avatarUrl,
          home_university: homeUniversity,
          study_abroad_program: studyAbroadProgram,
          home_accent: homeVisual?.accent || '#175864',
          abroad_accent: abroadVisual?.accent || '#175864',
          phone_number: (meta.phone_number as string) || null,
          date_of_birth: (meta.date_of_birth as string) || null,
          student_email: (meta.student_email as string) || null,
          is_verified_student: Boolean(meta.is_verified_student),
          login_email: user.email ?? null,
        });
        const { data: created } = await supabase!
          .from('profiles')
          .select('*')
          .eq('id', user.id)
          .maybeSingle();
        row = created;
      }
    } else {
      const patch: Record<string, unknown> = {};
      if (!existing.avatar_url) patch.avatar_url = avatarUrl;
      // Backfill schools from auth metadata when profile row is missing them
      if (homeUniversity && !String(existing.home_university ?? '').trim()) {
        patch.home_university = homeUniversity;
        if (homeVisual?.accent) patch.home_accent = homeVisual.accent;
      }
      if (
        studyAbroadProgram &&
        !String(existing.study_abroad_program ?? '').trim()
      ) {
        patch.study_abroad_program = studyAbroadProgram;
        if (abroadVisual?.accent) patch.abroad_accent = abroadVisual.accent;
      }
      if (Object.keys(patch).length) {
        await supabase!.from('profiles').update(patch).eq('id', user.id);
        row = { ...existing, ...patch };
      }
    }

    if (row) {
      persistMeProfile(mapProfile(row));
    }

    const home =
      String(row?.home_university ?? '').trim() || homeUniversity;
    const abroad =
      String(row?.study_abroad_program ?? '').trim() || studyAbroadProgram;
    if (home || abroad) {
      // Never block profile/chat open on community sync (RLS / RPC can be slow).
      void (async () => {
        try {
          await supabase!.rpc('sync_profile_communities', {
            p_user_id: user.id,
          });
        } catch {
          // ignore
        }
      })();
    }
    ensureMyProfileDone = true;
  })().finally(() => {
    ensureMyProfileInflight = null;
  });

  return ensureMyProfileInflight;
}

/** Normalize jsonb / array RPC payloads from Supabase. */
function asRpcRows(data: unknown): any[] {
  if (Array.isArray(data)) return data;
  if (typeof data === 'string') {
    try {
      const parsed = JSON.parse(data);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

/**
 * Refresh accent/logo from the community's real name.
 * Does NOT rename communities (avoids showing Duke on a UT Austin channel).
 */
function decorateCommunityVisuals(
  communities: ChatCommunity[],
): ChatCommunity[] {
  return communities.map((c) => {
    const v = resolveSchoolVisualLocal({ name: c.name });
    return {
      ...c,
      accent: v.accent || c.accent,
      logoUri: v.logoUrl || c.logoUri,
    };
  });
}

/** Prefer one city + one abroad + one home (matching profile names when possible). */
function pickPrimarySchoolCommunities(
  communities: ChatCommunity[],
  me: ChatProfile,
): ChatCommunity[] {
  const norm = (s: string) => s.trim().toLowerCase();
  const hostCity = (me.hostCity || '').split(',')[0]?.trim() || '';
  const city =
    communities.find(
      (c) =>
        c.kind === 'city' &&
        hostCity &&
        norm(c.name) === norm(hostCity),
    ) ?? communities.find((c) => c.kind === 'city');
  const abroad =
    communities.find(
      (c) =>
        c.kind === 'abroad' &&
        me.studyAbroadProgram &&
        norm(c.name) === norm(me.studyAbroadProgram),
    ) ?? communities.find((c) => c.kind === 'abroad');
  const home =
    communities.find(
      (c) =>
        c.kind === 'home' &&
        me.homeUniversity &&
        norm(c.name) === norm(me.homeUniversity),
    ) ?? communities.find((c) => c.kind === 'home');
  return [city, abroad, home].filter(Boolean) as ChatCommunity[];
}

async function uriToDataUrl(uri: string): Promise<string> {
  if (uri.startsWith('data:')) return uri;
  try {
    const res = await fetch(uri);
    const blob = await res.blob();
    if (typeof FileReader !== 'undefined') {
      return await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(reader.error ?? new Error('read failed'));
        reader.readAsDataURL(blob);
      });
    }
  } catch {
    // fall through to legacy FileSystem (native file:// URIs)
  }
  const FileSystem = await import('expo-file-system/legacy');
  const b64 = await FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  const ext = uri.split('.').pop()?.split('?')[0]?.toLowerCase() || 'jpg';
  const mime =
    ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
  return `data:${mime};base64,${b64}`;
}

function isBucketMissingError(err: unknown): boolean {
  const msg = String((err as any)?.message ?? err ?? '').toLowerCase();
  const status = (err as any)?.statusCode ?? (err as any)?.status;
  return (
    msg.includes('bucket') && msg.includes('not found')
  ) || status === 404 || msg.includes('bucket not found');
}

function mapPassportPayload(data: any): PassportData {
  const unlocks = Array.isArray(data?.unlocks) ? data.unlocks : [];
  const cities = Array.isArray(data?.cities) ? data.cities : [];
  return {
    unlocks: unlocks.map((u: any) => ({
      countryKey: u.country_key ?? u.countryKey,
      countryName: u.country_name ?? u.countryName,
      unlockedAt: u.unlocked_at ?? u.unlockedAt,
      sourceTripId: u.source_trip_id ?? u.sourceTripId ?? null,
    })),
    cities: cities.map((c: any) => ({
      id: c.id,
      cityName: c.city_name ?? c.cityName,
      countryName: c.country_name ?? c.countryName ?? '',
      sortOrder: c.sort_order ?? c.sortOrder ?? 0,
      source: c.source,
      tripId: c.trip_id ?? c.tripId ?? null,
      latitude: c.latitude ?? null,
      longitude: c.longitude ?? null,
    })),
  };
}

/** Normalize live notification JSON keys so the UI can read camelCase. */
function normalizeNotificationData(data: Record<string, unknown> | null | undefined) {
  const d = data ?? {};
  return {
    ...d,
    actorId:
      (d.actorId as string) ||
      (d.actor_id as string) ||
      undefined,
    fromUserId:
      (d.fromUserId as string) ||
      (d.from_user_id as string) ||
      (d.actorId as string) ||
      (d.actor_id as string) ||
      (d.userId as string) ||
      (d.user_id as string) ||
      (d.ownerId as string) ||
      (d.owner_id as string) ||
      (d.inviterId as string) ||
      (d.inviter_id as string) ||
      (d.requesterId as string) ||
      (d.requester_id as string) ||
      undefined,
    tripId: (d.tripId as string) || (d.trip_id as string) || undefined,
    postId: (d.postId as string) || (d.post_id as string) || undefined,
    albumId: (d.albumId as string) || (d.album_id as string) || undefined,
    ownerId: (d.ownerId as string) || (d.owner_id as string) || undefined,
    inviterId: (d.inviterId as string) || (d.inviter_id as string) || undefined,
    inviteId: (d.inviteId as string) || (d.invite_id as string) || undefined,
    requestId: (d.requestId as string) || (d.request_id as string) || undefined,
    requesterId:
      (d.requesterId as string) || (d.requester_id as string) || undefined,
    inviteeId: (d.inviteeId as string) || (d.invitee_id as string) || undefined,
  };
}

function onlyUuids(ids: string[] | null | undefined): string[] {
  return (ids ?? []).filter((id) => typeof id === 'string' && isUuid(id));
}

async function persistHostPassportDirect(
  userId: string,
  hostCity: string,
  hostCountry: string | null | undefined,
): Promise<void> {
  if (!supabase) return;
  const city = hostCity.trim();
  if (!city) return;
  const country = (hostCountry ?? '').trim();
  const key = countryKeyFromName(country);

  if (key) {
    await supabase.from('passport_country_unlocks').upsert(
      {
        user_id: userId,
        country_key: key,
        country_name: country || key,
        unlocked_at: new Date().toISOString(),
        source_trip_id: null,
      },
      { onConflict: 'user_id,country_key' },
    );
  }

  const { data: existing } = await supabase
    .from('passport_city_ranks')
    .select('id, sort_order')
    .eq('user_id', userId)
    .ilike('city_name', city)
    .limit(1)
    .maybeSingle();

  if (existing?.id) {
    // Already ranked — refresh country/source only; never force sort_order 0
    await supabase
      .from('passport_city_ranks')
      .update({
        source: 'host',
        country_name: country || undefined,
      })
      .eq('id', existing.id);
    return;
  }

  // New host city: append at end of rankings (don't reshuffle existing order)
  const { data: all } = await supabase
    .from('passport_city_ranks')
    .select('id, sort_order')
    .eq('user_id', userId);
  const maxOrder = (all ?? []).reduce(
    (m, row) => Math.max(m, row.sort_order ?? 0),
    -1,
  );
  await supabase.from('passport_city_ranks').insert({
    user_id: userId,
    city_name: city,
    country_name: country,
    sort_order: maxOrder + 1,
    source: 'host',
    trip_id: null,
  });
}

const chatListeners = new Set<() => void>();

/** Short TTL for block-list RPC — called from feed/search/DM paths; blocks change rarely. */
let blockedEitherCache: { ids: string[]; at: number } | null = null;
const BLOCKED_EITHER_CACHE_MS = 60_000;

/** School community pills — avoid hammering get_my_school_communities on every tab. */
let myCommunitiesCache: { rows: ChatCommunity[]; at: number } | null = null;
const MY_COMMUNITIES_CACHE_MS = 45_000;

function invalidateBlockedEitherCache() {
  blockedEitherCache = null;
}

function invalidateMyCommunitiesCache() {
  myCommunitiesCache = null;
}

/** Bust trip-channel list cache (call only on trip join/leave/create). */
export function invalidateMyTripChannelsCache() {
  listMyTripChannelsCache = null;
}

/** Notify hybrid/demo + live UI listeners (messages, trips, nav badges). */
export function notifyChatListeners() {
  chatListeners.forEach((l) => l());
  // Demo bus still drives offline / seed-directory updates
}

/** Short TTL so ChannelSidebar + unread badge share one inbox RPC. */
let dmInboxCache: { at: number; threads: DmThread[] } | null = null;
let dmInboxInflight: Promise<DmThread[]> | null = null;
const DM_INBOX_TTL_MS = 2500;

export function invalidateDmInboxCache() {
  dmInboxCache = null;
}

export function subscribeChat(listener: () => void) {
  chatListeners.add(listener);
  const unsubDemo = subscribeDemo(listener);
  return () => {
    chatListeners.delete(listener);
    unsubDemo();
  };
}

const MESSAGE_PAGE_SIZE = 50;

/** Live postgres_changes on the active thread; falls back to no-op cleanup. */
export function subscribeMessages(
  target: ChatTarget,
  onChange: () => void,
): () => void {
  let cancelled = false;
  let channel: { unsubscribe: () => void } | null = null;

  void (async () => {
    if (cancelled) return;
    if (!(await useLive()) || isDemoTarget(target) || !supabase) {
      // Demo: any store emit refreshes the open thread
      return;
    }
    const filter =
      target.type === 'dm'
        ? `dm_thread_id=eq.${target.threadId}`
        : `channel_id=eq.${target.channelId}`;
    const ch = supabase
      .channel(`messages:${filter}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'messages',
          filter,
        },
        () => {
          if (!cancelled) onChange();
        },
      )
      .subscribe();
    channel = {
      unsubscribe: () => {
        void supabase!.removeChannel(ch);
      },
    };
  })();

  return () => {
    cancelled = true;
    channel?.unsubscribe();
  };
}

export const chatRepo = {
  async getMe(): Promise<ChatProfile> {
    if (!(await useLive())) {
      if (!allowOfflineDemoDirectory()) {
        const warm = peekCachedMe();
        if (warm) return warm;
        throw new Error('Not signed in');
      }
      return demoChat.getMe();
    }
    const warm = peekCachedMe();
    if (warm) return warm;

    const user = await getAuthUser();
    const userId = user?.id || cachedAuthUserId;
    if (!userId) {
      if (!allowOfflineDemoDirectory()) {
        throw new Error('Not signed in');
      }
      return demoChat.getMe();
    }
    cachedAuthUserId = userId;
    await ensureMyProfile();
    if (cachedMeProfile && cachedMeProfile.id === userId) {
      return cachedMeProfile;
    }
    const { data, error } = await supabase!
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();
    if (data) {
      persistMeProfile(mapProfile(data));
      return cachedMeProfile!;
    }
    // Auth outage / profile lag: never fall back to demo identity.
    if (cachedMeProfile?.id === userId) return cachedMeProfile;
    try {
      const { loadAuthSnapshot } = await import('../auth/authStorage');
      const snap = await loadAuthSnapshot();
      if (snap?.userId === userId) {
        const stub: ChatProfile = {
          id: userId,
          firstName: snap.firstName || 'Abroadster',
          lastName: snap.lastName || '',
          fullName:
            `${snap.firstName || ''} ${snap.lastName || ''}`.trim() ||
            'Abroadster',
          avatar: defaultAvatarUrl(
            `${snap.firstName || ''} ${snap.lastName || ''}`.trim() ||
              'Abroadster',
          ),
          homeUniversity: '',
          studyAbroadProgram: '',
          homeAccent: '#175864',
          abroadAccent: '#E8A838',
        };
        persistMeProfile(stub);
        return stub;
      }
    } catch {
      // ignore
    }
    throw error ?? new Error('No profile');
  },

  async getProfile(userId: string) {
    if (!isUuid(userId) || !(await useLive())) {
      return emptyWhenLiveApp(await demoChat.getProfile(userId), null);
    }
    const { data } = await supabase!.from('profiles').select('*').eq('id', userId).maybeSingle();
    if (data) return mapProfile(data);
    if (!allowOfflineDemoDirectory()) {
      throw new Error('Profile not found');
    }
    return demoChat.getProfile(userId);
  },

  async listProfiles() {
    if (!(await useLive())) {
      return emptyWhenLiveApp(await demoChat.listProfiles(), []);
    }
    const { data } = await supabase!.from('profiles').select('*');
    return (data ?? []).map(mapProfile);
  },

  /**
   * Guest map browse — study-abroad pins without a signed-in session.
   * Uses a security-definer RPC granted to anon (Supabase, not Node).
   */
  async listGuestMapProfiles(limit = 1200): Promise<ChatProfile[]> {
    if (!hasSupabase || !supabase) {
      return demoChat.listProfiles();
    }
    try {
      const { data, error } = await supabase.rpc('list_guest_map_profiles', {
        p_limit: limit,
      });
      if (!error && Array.isArray(data)) {
        return data.map(mapProfile);
      }
    } catch {
      // fall through
    }
    try {
      // profiles read policy is public; still works with the anon key
      const { data } = await supabase.from('profiles').select('*').limit(limit);
      return (data ?? []).map(mapProfile);
    } catch {
      return demoChat.listProfiles();
    }
  },

  /** Batch profile fetch by ids (chunked) — avoids N× getProfile. */
  async listProfilesByIds(ids: string[]): Promise<ChatProfile[]> {
    const unique = [...new Set(ids.filter((id) => isUuid(id)))];
    if (!unique.length) return [];
    if (!(await useLive())) {
      const out: ChatProfile[] = [];
      for (const id of unique) {
        const p = await demoChat.getProfile(id);
        if (p) out.push(p);
      }
      return out;
    }
    const out: ChatProfile[] = [];
    for (let i = 0; i < unique.length; i += 80) {
      const chunk = unique.slice(i, i + 80);
      const { data } = await supabase!
        .from('profiles')
        .select('*')
        .in('id', chunk);
      for (const row of data ?? []) out.push(mapProfile(row));
    }
    return out;
  },

  /**
   * Every Abroadster profile at a home university or study-abroad program
   * (map school filter — not friends-only). Prefers the security-definer RPC.
   */
  async listStudentsAtSchool(opts: {
    kind: 'program' | 'university';
    label: string;
    limit?: number;
  }): Promise<{ profiles: ChatProfile[]; total: number }> {
    const label = (opts.label || '').trim();
    const kind = opts.kind;
    const limit = opts.limit ?? 500;
    if (!label) return { profiles: [], total: 0 };

    const { schoolMatchAliases, matchesStudyProgram, matchesHomeUniversity } =
      await import('../schools/matchSchool');
    const aliases = schoolMatchAliases(kind, label);

    const matchClient = (p: ChatProfile) =>
      kind === 'program'
        ? matchesStudyProgram(p.studyAbroadProgram || '', label)
        : matchesHomeUniversity(p.homeUniversity || '', label);

    if ((await useLive()) && supabase) {
      try {
        const [{ data: rows, error: listErr }, { data: countRaw, error: countErr }] =
          await Promise.all([
            supabase.rpc('list_students_at_school', {
              p_kind: kind,
              p_label: label,
              p_limit: limit,
              p_aliases: aliases,
            }),
            supabase.rpc('count_students_at_school', {
              p_kind: kind,
              p_label: label,
              p_aliases: aliases,
            }),
          ]);
        if (!listErr && Array.isArray(rows)) {
          const profiles = rows.map(mapProfile);
          const total =
            !countErr && typeof countRaw === 'number'
              ? countRaw
              : profiles.length;
          return { profiles, total };
        }
      } catch {
        // fall through to client scan
      }
      try {
        const all = await this.listProfiles();
        const matched = all.filter(matchClient);
        return {
          profiles: matched.slice(0, limit),
          total: matched.length,
        };
      } catch {
        // fall through to demo
      }
    }

    const all = await demoChat.listProfiles();
    const matched = all.filter(matchClient);
    return {
      profiles: matched.slice(0, limit),
      total: matched.length,
    };
  },

  /**
   * Find friends by semester — everyone on Abroadster studying abroad that term,
   * for map pins at study-abroad school/city (not live GPS).
   */
  async listFindFriendsBySemester(
    semester: string,
    limit = 800,
  ): Promise<ChatProfile[]> {
    const sem = (semester || '').trim();
    if (!sem) return [];
    const { semesterMatchesFilter } = await import('../semesters');
    if ((await useLive()) && supabase) {
      try {
        const { data, error } = await supabase.rpc(
          'list_find_friends_by_semester',
          {
            p_semester: sem,
            p_limit: limit,
          },
        );
        if (!error && Array.isArray(data)) {
          return data.map(mapProfile);
        }
      } catch {
        // fall through
      }
      try {
        const all = await this.listProfiles();
        return all
          .filter(
            (p) =>
              semesterMatchesFilter(p.semester, sem) &&
              (p.locationPrivacy ?? 'exact') !== 'hidden',
          )
          .slice(0, limit);
      } catch {
        return [];
      }
    }
    const all = await demoChat.listProfiles();
    return all
      .filter((p) => semesterMatchesFilter(p.semester, sem))
      .slice(0, limit);
  },

  async getMyCommunities(): Promise<ChatCommunity[]> {
    if (!(await useLive())) {
      return emptyWhenLiveApp(await demoChat.getMyCommunities(), []);
    }
    const cachedAt = Date.now();
    if (
      myCommunitiesCache &&
      cachedAt - myCommunitiesCache.at < MY_COMMUNITIES_CACHE_MS
    ) {
      return myCommunitiesCache.rows;
    }
    // ensureMyProfile backfills schools from auth metadata + syncs memberships
    let me = await this.getMe();

    const kindOrder = (k: ChatCommunity['kind']) =>
      k === 'city' ? 0 : k === 'abroad' ? 1 : 2;
    const sortPills = (list: ChatCommunity[]) =>
      decorateCommunityVisuals(pickPrimarySchoolCommunities(list, me)).sort(
        (a, b) => kindOrder(a.kind) - kindOrder(b.kind),
      );

    // Preferred path: security-definer RPC returns memberships (read-only).
    try {
      const { data, error } = await supabase!.rpc('get_my_school_communities');
      const rows = asRpcRows(data);
      if (!error && rows.length > 0) {
        const mapped = rows.map((c: any) => ({
          id: c.id,
          name: c.name,
          kind: c.kind,
          accent: c.accent,
          logoUri: c.logo_url ?? null,
          channelIds: (c.channel_ids ?? {}) as ChatCommunity['channelIds'],
        })) as ChatCommunity[];
        const sorted = sortPills(mapped);
        myCommunitiesCache = { rows: sorted, at: Date.now() };
        return sorted;
      }
    } catch {
      // fall through to sync + table read
    }

    try {
      await supabase!.rpc('sync_profile_communities', { p_user_id: me.id });
    } catch {
      // migration may not be applied
    }

    // Re-read profile after sync/backfill (schools may have been written from metadata)
    me = await this.getMe();

    // ensure_community creates the school chat; membership join requires sync RPC (RLS)
    const pairs: Array<{
      name: string;
      kind: 'home' | 'abroad';
      accent: string;
    }> = [];
    if (me.studyAbroadProgram?.trim()) {
      pairs.push({
        name: me.studyAbroadProgram.trim(),
        kind: 'abroad',
        accent: me.abroadAccent || '#9B51E0',
      });
    }
    if (me.homeUniversity?.trim()) {
      pairs.push({
        name: me.homeUniversity.trim(),
        kind: 'home',
        accent: me.homeAccent || '#BF5700',
      });
    }
    for (const pair of pairs) {
      try {
        await supabase!.rpc('ensure_community', {
          p_name: pair.name,
          p_kind: pair.kind,
          p_accent: pair.accent,
        });
      } catch {
        // grant may be missing until 022
      }
    }
    // Second sync after ensure_community so memberships exist
    if (pairs.length) {
      try {
        await supabase!.rpc('sync_profile_communities', { p_user_id: me.id });
      } catch {
        // ignore
      }
    }

    // Prefer security-definer RPC (avoids community_members RLS recursion).
    // Do not hit community_members table directly while peer policies recurse.
    try {
      const { data: rpcRows, error: rpcErr } = await supabase!.rpc(
        'get_my_school_communities',
      );
      if (!rpcErr) {
        const rows = asRpcRows(rpcRows);
        if (rows.length) {
          const sorted = sortPills(
            rows.map((c: any) => ({
              id: c.id,
              name: c.name,
              kind: c.kind,
              accent: c.accent,
              logoUri: c.logo_url,
              channelIds: (c.channel_ids ?? {}) as ChatCommunity['channelIds'],
            })),
          );
          myCommunitiesCache = { rows: sorted, at: Date.now() };
          return sorted;
        }
      }
    } catch {
      // fall through
    }

    const { data: memberships, error: memErr } = await supabase!
      .from('community_members')
      .select('community_id, communities(*)')
      .eq('user_id', me.id);
    if (memErr) return [];
    const communities: ChatCommunity[] = [];
    for (const row of memberships ?? []) {
      const c = (row as any).communities;
      if (!c) continue;
      if (c.kind !== 'home' && c.kind !== 'abroad' && c.kind !== 'city') {
        continue;
      }
      const { data: channels } = await supabase!
        .from('channels')
        .select('*')
        .eq('community_id', c.id);
      const channelIds = Object.fromEntries(
        (channels ?? []).map((ch: any) => [ch.slug, ch.id]),
      ) as ChatCommunity['channelIds'];
      communities.push({
        id: c.id,
        name: c.name,
        kind: c.kind,
        accent: c.accent,
        logoUri: c.logo_url,
        channelIds,
      });
    }

    if (communities.length === 0) return [];
    return sortPills(communities);
  },

  async getChannels(communityId: string): Promise<ChatChannel[]> {
    if (!(await useLive()) || !isUuid(communityId)) {
      return demoChat.getChannels(communityId);
    }
    const { data } = await supabase!
      .from('channels')
      .select('*')
      .eq('community_id', communityId);
    return (data ?? []).map((c: any) => ({
      id: c.id,
      communityId: c.community_id,
      slug: c.slug,
      name: c.name,
    }));
  },

  async getCommunityMembers(communityId: string) {
    if (!(await useLive()) || !isUuid(communityId)) {
      return demoChat.getCommunityMembers(communityId);
    }
    // Prefer security-definer RPC (reliable for city/home/abroad; avoids RLS empties)
    try {
      const { data, error } = await supabase!.rpc('list_community_members', {
        p_community_id: communityId,
      });
      if (!error && Array.isArray(data)) {
        return data.map((row: any) =>
          mapProfile({
            id: row.id,
            first_name: row.first_name,
            last_name: row.last_name,
            full_name: row.full_name,
            avatar_url: row.avatar_url,
            home_university: row.home_university,
            study_abroad_program: row.study_abroad_program,
            host_city: row.host_city,
            host_country: row.host_country,
            semester: row.semester,
          }),
        );
      }
    } catch {
      // fall through
    }
    const { data, error } = await supabase!
      .from('community_members')
      .select('profiles(*)')
      .eq('community_id', communityId);
    if (error) {
      console.warn('getCommunityMembers', error.message);
      return [];
    }
    return (data ?? [])
      .map((r: any) => r.profiles)
      .filter(Boolean)
      .map(mapProfile);
  },

  async getMessages(
    target: ChatTarget,
    opts?: { limit?: number; before?: string },
  ): Promise<ChatMessage[]> {
    const limit = opts?.limit ?? MESSAGE_PAGE_SIZE;
    if (!(await useLive()) || isDemoTarget(target)) {
      return demoChat.getMessages(target, { limit, before: opts?.before });
    }

    let rows: any[] = [];
    // Prefer security-definer RPC (avoids community_members RLS recursion).
    const { data: rpcRows, error: rpcErr } = await supabase!.rpc(
      'list_chat_messages',
      {
        p_channel_id: target.type === 'channel' ? target.channelId : null,
        p_dm_thread_id: target.type === 'dm' ? target.threadId : null,
        p_limit: limit,
        p_before: opts?.before ?? null,
      },
    );
    if (!rpcErr && Array.isArray(rpcRows)) {
      rows = rpcRows;
    } else {
      let q = supabase!
        .from('messages')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(limit);
      if (target.type === 'dm') q = q.eq('dm_thread_id', target.threadId);
      else q = q.eq('channel_id', target.channelId);
      if (opts?.before) q = q.lt('created_at', opts.before);
      const { data, error } = await q;
      if (error) {
        // Until 054 is applied, SELECT on messages can recurse — degrade soft.
        if (/infinite recursion|community_members/i.test(error.message || '')) {
          console.warn('list messages blocked by RLS; apply migration 054', error.message);
          return [];
        }
        throw error;
      }
      rows = data ?? [];
    }

    const ids = rows.map((r: any) => r.id as string).filter(Boolean);
    let reactionsByMsg: Record<string, any[]> = {};
    if (ids.length) {
      const { data: reacts } = await supabase!
        .from('message_reactions')
        .select('*')
        .in('message_id', ids);
      for (const r of reacts ?? []) {
        (reactionsByMsg[r.message_id] ??= []).push(r);
      }
    }
    return rows
      .map((row: any) =>
        mapMessage({
          ...row,
          message_reactions: reactionsByMsg[row.id] ?? [],
        }),
      )
      .reverse();
  },

  async sendMessage(input: {
    target: ChatTarget;
    kind: ChatMessage['kind'];
    body?: string;
    replyToId?: string;
    tripId?: string;
    pollId?: string;
    imageUrl?: string;
    postId?: string;
    metadata?: Record<string, unknown>;
  }) {
    // Demo ids stay in the local seed store. UUID threads must hit Postgres —
    // never demo (a brief empty getSession used to swallow AirMail silently).
    if (isDemoTarget(input.target)) {
      return demoChat.sendMessage({ ...input, senderId: DEMO_ME_ID });
    }
    if (!(await useLiveStrict())) {
      throw new Error('Sign in to send messages.');
    }
    const me = await this.getMe();
    if (input.target.type === 'dm' && isUuid(input.target.threadId)) {
      const { data: others } = await supabase!
        .from('dm_participants')
        .select('user_id')
        .eq('thread_id', input.target.threadId)
        .neq('user_id', me.id)
        .limit(1);
      const otherId = others?.[0]?.user_id as string | undefined;
      if (otherId && (await this.isBlockedEither(otherId))) {
        throw new Error('Messaging isn’t available with this account.');
      }
    }

    const channelId =
      input.target.type === 'channel' ? input.target.channelId : null;
    const dmThreadId =
      input.target.type === 'dm' ? input.target.threadId : null;

    // 1) Prefer security-definer RPC (no SELECT policy recursion on RETURNING).
    const { data: rpcRow, error: rpcErr } = await supabase!.rpc(
      'send_chat_message',
      {
        p_channel_id: channelId,
        p_dm_thread_id: dmThreadId,
        p_kind: input.kind,
        p_body: input.body ?? null,
        p_reply_to_id: input.replyToId ?? null,
        p_trip_id: input.tripId ?? null,
        p_poll_id: input.pollId ?? null,
        p_image_url: input.imageUrl ?? null,
        p_post_id: input.postId ?? null,
        p_metadata: input.metadata ?? {},
      },
    );
    const rpcMessage = Array.isArray(rpcRow) ? rpcRow[0] : rpcRow;
    if (!rpcErr && rpcMessage) {
      notifyChatListeners();
      const mapped = mapMessage(rpcMessage);
      if (!mapped.tripId && input.tripId) {
        return {
          ...mapped,
          tripId: input.tripId,
          metadata: { ...mapped.metadata, tripId: input.tripId },
        };
      }
      return mapped;
    }

    // 2) Fallback: insert without RETURNING (SELECT on messages can recurse).
    const id =
      globalThis.crypto?.randomUUID?.() ??
      'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        const v = c === 'x' ? r : (r & 0x3) | 0x8;
        return v.toString(16);
      });
    const now = new Date().toISOString();
    const row: any = {
      id,
      sender_id: me.id,
      kind: input.kind,
      body: input.body ?? null,
      reply_to_id: input.replyToId ?? null,
      trip_id: input.tripId ?? null,
      poll_id: input.pollId ?? null,
      image_url: input.imageUrl ?? null,
      post_id: input.postId ?? null,
      metadata: input.metadata ?? {},
      created_at: now,
    };
    if (dmThreadId) row.dm_thread_id = dmThreadId;
    else row.channel_id = channelId;

    const { error } = await supabase!.from('messages').insert(row);
    if (error) {
      throw rpcErr ?? error;
    }
    notifyChatListeners();
    const mapped = mapMessage(row);
    if (!mapped.tripId && input.tripId) {
      return {
        ...mapped,
        tripId: input.tripId,
        metadata: { ...mapped.metadata, tripId: input.tripId },
      };
    }
    return mapped;
  },

  /** Update editable profile fields (name, bio, schools, etc.). */
  async updateMyProfile(patch: {
    firstName?: string;
    lastName?: string;
    bio?: string | null;
    homeUniversity?: string;
    studyAbroadProgram?: string;
    semester?: string | null;
    hostCity?: string | null;
    hostCountry?: string | null;
    hostLatitude?: number | null;
    hostLongitude?: number | null;
  }): Promise<ChatProfile> {
    const firstName = patch.firstName?.trim();
    const lastName = patch.lastName?.trim();
    const fullName =
      firstName != null || lastName != null
        ? `${firstName ?? ''} ${lastName ?? ''}`.trim()
        : undefined;
    invalidateMyCommunitiesCache();

    if (!(await useLive()) || !supabase) {
      const me = await demoChat.getMe();
      const { applyOnboardingToDemoMe } = await import('./demoMeOnboarding');
      const nextFirst = firstName ?? me.firstName;
      const nextLast = lastName ?? me.lastName;
      await applyOnboardingToDemoMe({
        firstName: nextFirst,
        lastName: nextLast,
        avatarUri: typeof me.avatar === 'string' ? me.avatar : null,
        isVerifiedStudent: Boolean(me.isVerifiedStudent),
        studentEmail: me.studentEmail ?? null,
        phoneNumber: me.phoneNumber ?? null,
        dateOfBirth: me.dateOfBirth ?? null,
        bio: patch.bio !== undefined ? patch.bio : me.bio ?? null,
        homeUniversity: patch.homeUniversity ?? me.homeUniversity,
        studyAbroadProgram:
          patch.studyAbroadProgram ?? me.studyAbroadProgram,
        semester:
          patch.semester !== undefined ? patch.semester : me.semester ?? null,
        hostCity:
          patch.hostCity !== undefined ? patch.hostCity : me.hostCity ?? null,
        hostCountry:
          patch.hostCountry !== undefined
            ? patch.hostCountry
            : me.hostCountry ?? null,
      });
      if (
        patch.studyAbroadProgram != null &&
        patch.studyAbroadProgram.trim() &&
        patch.studyAbroadProgram.trim() !== (me.studyAbroadProgram || '').trim()
      ) {
        try {
          const { logStudyAbroadProgramSelected } = await import(
            '../analytics/conversionEvents'
          );
          logStudyAbroadProgramSelected(patch.studyAbroadProgram);
        } catch {
          // analytics must never block profile updates
        }
      }
      return demoChat.getMe();
    }

    const me = await this.getMe();
    const row: Record<string, unknown> = {};
    if (firstName != null) row.first_name = firstName;
    if (lastName != null) row.last_name = lastName;
    if (fullName) row.full_name = fullName;
    if (patch.bio !== undefined) row.bio = patch.bio;
    if (patch.homeUniversity != null) row.home_university = patch.homeUniversity;
    if (patch.studyAbroadProgram != null) {
      row.study_abroad_program = patch.studyAbroadProgram;
    }
    if (patch.semester !== undefined) row.semester = patch.semester;
    if (patch.hostCity !== undefined) row.host_city = patch.hostCity;
    if (patch.hostCountry !== undefined) row.host_country = patch.hostCountry;

    const nextHostCity =
      patch.hostCity !== undefined ? patch.hostCity : me.hostCity;
    const nextAbroadProg =
      patch.studyAbroadProgram ?? me.studyAbroadProgram ?? '';
    if (
      patch.hostCity !== undefined ||
      patch.studyAbroadProgram !== undefined ||
      patch.hostLatitude !== undefined ||
      patch.hostLongitude !== undefined
    ) {
      const coords = coordsForHostPersistence({
        hostCity: nextHostCity,
        studyAbroadProgram: nextAbroadProg,
        hostLatitude: patch.hostLatitude,
        hostLongitude: patch.hostLongitude,
      });
      if (coords) {
        row.host_latitude = coords.latitude;
        row.host_longitude = coords.longitude;
      } else if (patch.hostCity !== undefined && !nextHostCity) {
        row.host_latitude = null;
        row.host_longitude = null;
      }
    }

    const nextHome = patch.homeUniversity ?? me.homeUniversity;
    const nextAbroad = patch.studyAbroadProgram ?? me.studyAbroadProgram;
    const homeVisual = resolveSchoolVisualLocal({ name: nextHome || '' });
    const abroadVisual = resolveSchoolVisualLocal({ name: nextAbroad || '' });
    row.home_accent = homeVisual.accent;
    row.abroad_accent = abroadVisual.accent;

    const { error } = await supabase
      .from('profiles')
      .update(row)
      .eq('id', me.id);
    if (error) throw error;

    try {
      await supabase.rpc('recompute_explorer_score', { p_user_id: me.id });
    } catch {
      // optional if migration not applied
    }
    // Always sync with client-accurate miles (home→abroad + trip legs).
    // Covers gaps until SQL explorer_lookup_point includes all schools.
    try {
      const trips = await this.listExplorerTripsForUser(me.id);
      const nextHostLat =
        patch.hostLatitude !== undefined
          ? patch.hostLatitude
          : me.hostLatitude;
      const nextHostLng =
        patch.hostLongitude !== undefined
          ? patch.hostLongitude
          : me.hostLongitude;
      const clientMiles = computeExplorerScoreMiles({
        homeUniversity: nextHome,
        studyAbroadProgram: nextAbroad,
        hostCity:
          patch.hostCity !== undefined ? patch.hostCity : me.hostCity,
        hostCountry:
          patch.hostCountry !== undefined ? patch.hostCountry : me.hostCountry,
        hostLatitude: nextHostLat,
        hostLongitude: nextHostLng,
        trips,
      });
      await supabase
        .from('profiles')
        .update({ explorer_score_miles: Math.max(0, Math.round(clientMiles)) })
        .eq('id', me.id);
    } catch {
      // non-fatal
    }
    try {
      await supabase.rpc('passport_ensure_host_city', { p_user_id: me.id });
    } catch {
      // optional if migration not applied
    }
    try {
      await supabase.rpc('sync_profile_communities', { p_user_id: me.id });
    } catch {
      // optional if migration 020 not applied
    }
    // Client-side host passport persistence when RPCs are unavailable
    const nextCity =
      patch.hostCity !== undefined ? patch.hostCity : me.hostCity;
    const nextCountry =
      patch.hostCountry !== undefined ? patch.hostCountry : me.hostCountry;
    if (nextCity?.trim()) {
      try {
        await persistHostPassportDirect(me.id, nextCity, nextCountry);
      } catch {
        // best-effort
      }
    }

    // Keep hybrid demo mirror in sync so community pills / passport update immediately
    try {
      const { applyOnboardingToDemoMe } = await import('./demoMeOnboarding');
      await applyOnboardingToDemoMe({
        firstName: firstName ?? me.firstName,
        lastName: lastName ?? me.lastName,
        avatarUri: typeof me.avatar === 'string' ? me.avatar : null,
        isVerifiedStudent: Boolean(me.isVerifiedStudent),
        studentEmail: me.studentEmail ?? null,
        phoneNumber: me.phoneNumber ?? null,
        dateOfBirth: me.dateOfBirth ?? null,
        bio: patch.bio !== undefined ? patch.bio : me.bio ?? null,
        homeUniversity: nextHome,
        studyAbroadProgram: nextAbroad,
        semester:
          patch.semester !== undefined ? patch.semester : me.semester ?? null,
        hostCity: nextCity ?? null,
        hostCountry: nextCountry ?? null,
      });
    } catch {
      demoChat.notify();
    }

    if (
      patch.studyAbroadProgram != null &&
      patch.studyAbroadProgram.trim() &&
      patch.studyAbroadProgram.trim() !== (me.studyAbroadProgram || '').trim()
    ) {
      try {
        const { logStudyAbroadProgramSelected } = await import(
          '../analytics/conversionEvents'
        );
        logStudyAbroadProgramSelected(patch.studyAbroadProgram);
      } catch {
        // analytics must never block profile updates
      }
    }

    return this.getMe();
  },

  /** Publish When-In-Use GPS so friends see the same live city (does not change host city). */
  async publishLiveLocation(input: {
    latitude: number;
    longitude: number;
    locationLabel: string;
  }): Promise<void> {
    if (!(await useLive()) || !supabase) return;
    const me = await this.getMe();
    if (me.locationPrivacy && me.locationPrivacy !== 'exact') return;
    const { error } = await supabase
      .from('profiles')
      .update({
        live_latitude: input.latitude,
        live_longitude: input.longitude,
        live_location_label: input.locationLabel,
        live_location_at: new Date().toISOString(),
      })
      .eq('id', me.id);
    if (error) throw error;
  },

  /** Upload a profile photo and persist avatar_url on profiles (public avatars bucket). */
  async updateMyAvatar(localUri: string): Promise<ChatProfile> {
    if (!(await useLive()) || !supabase) {
      const me = await demoChat.getMe();
      const { applyOnboardingToDemoMe } = await import('./demoMeOnboarding');
      await applyOnboardingToDemoMe({
        firstName: me.firstName,
        lastName: me.lastName,
        avatarUri: localUri,
        isVerifiedStudent: Boolean(me.isVerifiedStudent),
        studentEmail: me.studentEmail ?? null,
        phoneNumber: me.phoneNumber ?? null,
        dateOfBirth: me.dateOfBirth ?? null,
      });
      return demoChat.getMe();
    }
    const me = await this.getMe();
    const optimized = await optimizeLocalImageForUpload(localUri, {
      preset: 'avatar',
    });
    const ext = extensionForUpload(optimized.uri, optimized.jpeg);
    const path = `${me.id}/avatar.${ext}`;
    let avatarUrl: string | null = null;

    const tryUpload = async (): Promise<string | null> => {
      const res = await fetch(optimized.uri);
      const blob = await res.blob();
      const contentType = contentTypeForUpload(optimized.uri, optimized.jpeg);
      const { error: upErr } = await supabase!.storage
        .from('avatars')
        .upload(path, blob, {
          upsert: true,
          contentType,
          cacheControl: '31536000',
        });
      if (upErr) throw upErr;
      const { data: pub } = supabase!.storage.from('avatars').getPublicUrl(path);
      return `${pub.publicUrl}?t=${Date.now()}`;
    };

    try {
      try {
        avatarUrl = await tryUpload();
      } catch (e1) {
        // One retry for transient failures
        if (isBucketMissingError(e1)) throw e1;
        await new Promise((r) => setTimeout(r, 400));
        avatarUrl = await tryUpload();
      }
    } catch (e) {
      if (!isBucketMissingError(e)) throw e;
      // Bucket missing on remote — last resort so the profile still updates
      avatarUrl = await uriToDataUrl(localUri);
    }

    const { error } = await supabase
      .from('profiles')
      .update({ avatar_url: avatarUrl })
      .eq('id', me.id);
    if (error) throw error;

    // Mirror into demo store so hybrid UI (BottomNav etc.) refreshes immediately
    try {
      const { applyOnboardingToDemoMe } = await import('./demoMeOnboarding');
      await applyOnboardingToDemoMe({
        firstName: me.firstName,
        lastName: me.lastName,
        avatarUri: avatarUrl,
        isVerifiedStudent: Boolean(me.isVerifiedStudent),
        studentEmail: me.studentEmail ?? null,
        phoneNumber: me.phoneNumber ?? null,
        dateOfBirth: me.dateOfBirth ?? null,
      });
    } catch {
      // demo mirror is best-effort
    }

    notifyChatListeners();
    return this.getMe();
  },

  async toggleReaction(messageId: string, emoji: string) {
    if (!(await useLive()) || !isUuid(messageId)) {
      return demoChat.toggleReaction(messageId, emoji);
    }
    const me = await this.getMe();
    const { data: existing } = await supabase!
      .from('message_reactions')
      .select('*')
      .eq('message_id', messageId)
      .eq('user_id', me.id)
      .eq('emoji', emoji)
      .maybeSingle();
    if (existing) {
      await supabase!
        .from('message_reactions')
        .delete()
        .eq('message_id', messageId)
        .eq('user_id', me.id)
        .eq('emoji', emoji);
    } else {
      await supabase!.from('message_reactions').insert({
        message_id: messageId,
        user_id: me.id,
        emoji,
      });
    }
  },

  async getTripsForMe() {
    if (!(await useLive())) {
      return emptyWhenLiveApp(await demoChat.getTripsForMe(), []);
    }
    const me = await this.getMe();
    const live = await fetchTripsFeedBatched(me.id, true);
    if (!allowDemoSeedMerge()) return live;
    const trips = [...live];
    const seen = new Set(trips.map((t) => t.id));
    const demo = await demoChat.getTripsForMe();
    for (const t of demo) {
      if (!seen.has(t.id)) trips.push(t);
    }
    return trips;
  },

  /** Trips feed — upcoming trips are members + friends only (server + client). */
  async listTripsFeed(): Promise<ChatTrip[]> {
    if (!(await useLive())) {
      return emptyWhenLiveApp(await demoChat.listTripsFeed(), []);
    }
    const me = await this.getMe();
    let out = await fetchTripsFeedBatched(me.id, false);
    if (allowDemoSeedMerge()) {
      const demo = await demoChat.listTripsFeed();
      const seen = new Set(out.map((t) => t.id));
      for (const t of demo) {
        if (!seen.has(t.id)) out.push(t);
      }
    }
    // Defense in depth: you / your invites / friends on the trip — never strangers.
    const friendIds = new Set(await this.getFriendIds());
    out = out.filter((t) => {
      if (isTripParticipant(t, me.id)) return true;
      if (t.myPendingInviteId) return true;
      return t.memberIds.some((id) => friendIds.has(id));
    });
    return out;
  },

  async getMutualFriendIds(): Promise<string[]> {
    if (!(await useLive())) {
      return emptyWhenLiveApp(await demoChat.getFriendIds(), []);
    }
    try {
      const { data, error } = await supabase!.rpc('list_mutual_friend_ids');
      if (!error && Array.isArray(data)) {
        const live = data.filter((id): id is string => typeof id === 'string');
        if (!allowDemoSeedMerge()) return live;
        const demoFriends = await demoChat.getFriendIds();
        return [...new Set([...live, ...demoFriends])];
      }
    } catch {
      // fall through
    }
    const me = await this.getMe();
    const { data: outbound } = await supabase!
      .from('friendships')
      .select('friend_id')
      .eq('user_id', me.id);
    const outIds = (outbound ?? []).map((r: any) => r.friend_id as string);
    if (outIds.length === 0) return [];
    const { data: inbound } = await supabase!
      .from('friendships')
      .select('user_id')
      .eq('friend_id', me.id)
      .in('user_id', outIds);
    const inSet = new Set((inbound ?? []).map((r: any) => r.user_id as string));
    return outIds.filter((id) => inSet.has(id));
  },

  async syncPassportTripCities(): Promise<number> {
    if (!(await useLive()) || !supabase) {
      return demoChat.syncPassportTripCities?.() ?? 0;
    }
    const { data, error } = await supabase.rpc('passport_sync_my_trip_cities');
    if (error) throw error;
    // Silent — must NOT notifyChatListeners. That reloads Profile + Home feed
    // mid-passport edit and wiped posts / made cities vanish.
    return typeof data === 'number' ? data : 0;
  },

  async getFriendIds(): Promise<string[]> {
    if (!(await useLive())) {
      return emptyWhenLiveApp(await demoChat.getFriendIds(), []);
    }
    const me = await this.getMe();
    const { data } = await supabase!
      .from('friendships')
      .select('friend_id')
      .eq('user_id', me.id);
    const live = (data ?? []).map((r: any) => r.friend_id as string);
    if (!allowDemoSeedMerge()) return live;
    const demoFriends = await demoChat.getFriendIds();
    return [...new Set([...live, ...demoFriends])];
  },

  /** Friends that `userId` has added (Instagram-style following). */
  async listFriendsForUser(userId: string): Promise<ChatProfile[]> {
    if (!(await useLive()) || !isUuid(userId)) {
      return emptyWhenLiveApp(await demoChat.listFriendsForUser(userId), []);
    }
    // Prefer SECURITY DEFINER RPC so anyone can open another user's friends list
    // (direct `friendships` selects are RLS-scoped to the signed-in user).
    try {
      const { data, error } = await supabase!.rpc('list_user_friends', {
        p_user_id: userId,
      });
      if (!error && Array.isArray(data)) {
        // RPC already returns profile fields (+ coords after migration 112).
        // Skip the extra listProfilesByIds round-trip on cold open.
        const live = data
          .map((row: any) =>
            mapProfile({
              id: row.user_id,
              first_name: row.first_name,
              last_name: row.last_name,
              full_name: row.full_name,
              avatar_url: row.avatar_url,
              home_university: row.home_university,
              study_abroad_program: row.study_abroad_program,
              host_city: row.host_city,
              host_country: row.host_country,
              host_latitude: row.host_latitude,
              host_longitude: row.host_longitude,
              location_privacy: row.location_privacy,
              semester: row.semester,
            }),
          )
          .filter((p) => isUuid(p.id));
        live.sort((a, b) =>
          (a.fullName || '').localeCompare(b.fullName || '', undefined, {
            sensitivity: 'base',
          }),
        );
        if (cachedAuthUserId && userId === cachedAuthUserId) {
          void import('../startupCache')
            .then((m) => m.saveCachedFriends(userId, live))
            .catch(() => {});
        }
        if (!allowDemoSeedMerge()) return live;
        const demo = await demoChat.listFriendsForUser(userId);
        const seen = new Set(live.map((p) => p.id));
        return [...live, ...demo.filter((p) => !seen.has(p.id))];
      }
    } catch {
      // fall through
    }
    try {
      const { data: rows } = await supabase!
        .from('friendships')
        .select('friend_id')
        .eq('user_id', userId);
      const ids = (rows ?? [])
        .map((r: any) => r.friend_id as string)
        .filter((id) => isUuid(id));
      if (ids.length) {
        const live = await this.listProfilesByIds(ids);
        live.sort((a, b) =>
          (a.fullName || '').localeCompare(b.fullName || '', undefined, {
            sensitivity: 'base',
          }),
        );
        return live;
      }
    } catch {
      // ignore
    }
    return emptyWhenLiveApp(await demoChat.listFriendsForUser(userId), []);
  },

  async countFriendsForUser(userId: string): Promise<number> {
    if (!(await useLive()) || !isUuid(userId)) {
      return emptyWhenLiveApp(await demoChat.countFriendsForUser(userId), 0);
    }
    try {
      const { data, error } = await supabase!.rpc('count_user_friends', {
        p_user_id: userId,
      });
      if (!error && typeof data === 'number') {
        if (!allowDemoSeedMerge()) return data;
        const demoCount = await demoChat.countFriendsForUser(userId);
        return Math.max(data, demoCount);
      }
    } catch {
      // fall through
    }
    const list = await this.listFriendsForUser(userId);
    return list.length;
  },

  async getTrip(tripId: string) {
    let trip: ChatTrip | null = null;
    if (!(await useLive()) || !isUuid(tripId)) {
      trip = await demoChat.getTrip(tripId);
    } else {
      const me = await this.getMe();
      const { data: t } = await supabase!
        .from('trips')
        .select('*')
        .eq('id', tripId)
        .maybeSingle();
      trip = t ? await hydrateTrip(t, me.id) : await demoChat.getTrip(tripId);
    }
    if (!trip) return null;
    if (!allowDemoSeedMerge() || isUuid(tripId)) {
      return trip;
    }
    const demoPending = await demoChat.listPendingInviteeIds(tripId);
    return {
      ...trip,
      pendingInviteeIds: [
        ...new Set([...(trip.pendingInviteeIds ?? []), ...demoPending]),
      ],
    };
  },

  async requestTripJoin(tripId: string) {
    const trip = await this.getTrip(tripId);
    if (trip && isTripParticipant(trip, (await this.getMe()).id)) {
      return; // already on the trip — never send a join request to yourself
    }
    if (!(await useLive()) || !isUuid(tripId)) {
      return demoChat.requestTripJoin(tripId);
    }
    const { error } = await supabase!.rpc('request_trip_join', { p_trip_id: tripId });
    if (error) throw error;
    notifyChatListeners();
  },

  /** Withdraw a pending join request (tap Request again to unrequest). */
  async cancelTripJoin(tripId: string) {
    if (!(await useLive()) || !isUuid(tripId)) {
      return demoChat.cancelTripJoin(tripId);
    }
    const { error } = await supabase!.rpc('cancel_trip_join', {
      p_trip_id: tripId,
    });
    if (error) {
      // Fallback if RPC not yet applied: delete own pending row
      const me = await this.getMe();
      const { error: delErr } = await supabase!
        .from('trip_join_requests')
        .delete()
        .eq('trip_id', tripId)
        .eq('requester_id', me.id)
        .eq('status', 'pending');
      if (delErr) throw error;
    }
    notifyChatListeners();
  },

  /** Ensure the trip group channel exists and return its id + title. */
  async ensureTripChannel(
    tripId: string,
  ): Promise<{ channelId: string; title: string } | null> {
    const trip = await this.getTrip(tripId);
    if (!trip) return null;
    const title = tripChatTitle(trip.destinationCity, trip.destinationCountry);

    if (!(await useLive()) || !isUuid(tripId)) {
      const channels = await demoChat.listMyTripChannels();
      const hit = channels.find((c) => c.tripId === tripId);
      if (hit) return { channelId: hit.id, title: hit.name || title };
      return trip.channelId
        ? { channelId: trip.channelId, title }
        : null;
    }

    let channelId: string | null = trip.channelId ?? null;
    try {
      const { data: ensured } = await supabase!.rpc('ensure_trip_channel', {
        p_trip_id: tripId,
      });
      if (ensured) channelId = ensured as string;
    } catch {
      // RPC may be missing
    }
    if (!channelId) {
      const { data: channel } = await supabase!
        .from('channels')
        .select('id')
        .eq('slug', 'trip')
        .eq('trip_id', tripId)
        .maybeSingle();
      channelId = channel?.id ?? null;
    }
    if (!channelId) return null;
    return { channelId, title };
  },

  async followTripAlbum(tripId: string) {
    if (!(await useLive()) || !isUuid(tripId)) {
      await demoChat.followTripAlbum(tripId);
      return;
    }
    const { error } = await supabase!.rpc('follow_trip_album', { p_trip_id: tripId });
    if (error) throw error;
  },

  async unfollowTripAlbum(tripId: string) {
    if (!(await useLive()) || !isUuid(tripId)) {
      await demoChat.unfollowTripAlbum(tripId);
      return;
    }
    const me = await this.getMe();
    const { data: album } = await supabase!
      .from('trip_albums')
      .select('id')
      .eq('trip_id', tripId)
      .maybeSingle();
    if (!album) return;
    await supabase!
      .from('album_followers')
      .delete()
      .eq('album_id', album.id)
      .eq('user_id', me.id);
  },

  async getNotifications() {
    if (!(await useLive())) {
      return emptyWhenLiveApp(await demoChat.getNotifications(), []);
    }
    const me = await this.getMe();
    // Do NOT seed invite notifications here — that blasted existing users.
    // New accounts get invite_friends via profiles AFTER INSERT trigger only.
    // Cap history for faster cold start (inbox still has plenty of pages).
    const { data, error } = await supabase!
      .from('notifications')
      .select('*')
      .eq('user_id', me.id)
      .order('created_at', { ascending: false })
      .limit(120);
    if (error) {
      console.warn('[notifications] load failed', error.message);
      return [];
    }
    // Live session: only real notifications (no seed/demo pollution)
    return (data ?? []).map((n: any) => ({
      id: n.id,
      userId: n.user_id,
      kind: n.kind,
      title: n.title,
      body: n.body,
      data: normalizeNotificationData(n.data ?? {}),
      readAt: n.read_at,
      createdAt: n.created_at,
    }));
  },

  /** @deprecated Prefer DB trigger on profile insert — do not call for existing users. */
  async ensureInviteFriendsNotification(_userId?: string): Promise<void> {
    // Intentionally no-op: seeding existing accounts was unwanted.
  },

  async getUnreadNotificationCount(): Promise<number> {
    if (!(await useLive())) {
      return emptyWhenLiveApp(await demoChat.getUnreadNotificationCount(), 0);
    }
    try {
      const { data, error } = await supabase!.rpc('unread_notification_count');
      if (!error && typeof data === 'number') return data;
    } catch {
      // fall through
    }
    const all = await this.getNotifications();
    return all.filter((n) => !n.readAt).length;
  },

  async markNotificationsRead(ids?: string[]): Promise<void> {
    if (!(await useLive())) {
      await demoChat.markNotificationsRead(ids);
      return;
    }
    try {
      await supabase!.rpc('mark_notifications_read', {
        p_ids: ids?.filter(isUuid) ?? null,
      });
    } catch {
      // RPC may be missing until 010 is applied
    }
  },

  /**
   * Mark a notification opened from a push / deep link and attribute campaign metrics.
   * Safe no-op when id is missing — server falls back to latest Core Four row.
   */
  async recordNotificationOpen(
    notificationId?: string | null,
    meta: Record<string, unknown> = {},
  ): Promise<void> {
    if (!(await useLive())) return;
    try {
      const id =
        typeof notificationId === 'string' && isUuid(notificationId)
          ? notificationId
          : null;
      const { error } = await supabase!.rpc('record_notification_open', {
        p_notification_id: id,
        p_meta: meta,
      });
      if (error) console.warn('record_notification_open', error.message);
    } catch (e: any) {
      console.warn('record_notification_open', e?.message);
    }
  },

  async listHomeFeed(limit = 30, offset = 0): Promise<FeedPost[]> {
    if (!(await useLive())) {
      return emptyWhenLiveApp(await demoChat.listHomeFeed(limit, offset), []);
    }
    const { sortHomeFeedChronological } = await import(
      '../feed/homeFeedRank'
    );
    const normalizeRpc = (data: unknown): FeedPost[] => {
      const rows = Array.isArray(data)
        ? data
        : typeof data === 'string'
          ? (() => {
              try {
                const parsed = JSON.parse(data);
                return Array.isArray(parsed) ? parsed : [];
              } catch {
                return [];
              }
            })()
          : [];
      return rows.map(mapFeedPostRow).filter((p) => Boolean(p?.id));
    };

    /** Direct table fallback if RPC is broken / missing schema. */
    const fallbackFeed = async (blocked: Set<string>): Promise<FeedPost[]> => {
      const me = await this.getMe();
      const friendIds = new Set(await this.getFriendIds());
      const { data, error } = await supabase!
        .from('posts')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(Math.max(limit * 3, 60));
      if (error || !data) return [];
      const visible = data.filter((row: any) => {
        const authorId = row.author_id as string;
        if (!authorId || blocked.has(authorId)) return false;
        if (authorId === me.id) return true;
        const audience = (row.audience as string) || 'all';
        if (audience === 'all') return true;
        if (audience === 'friends') return friendIds.has(authorId);
        return false;
      });
      const mapped = await Promise.all(
        visible.slice(0, limit).map(async (row: any) => {
          try {
            const full = await this.getPost(row.id);
            if (full) return full;
          } catch {
            // fall through to thin map
          }
          return mapFeedPostRow({
            ...row,
            photo_urls: [],
            stamp_count: 0,
            i_stamped: false,
            stamper_preview_ids: [],
            comment_count: 0,
          });
        }),
      );
      return sortHomeFeedChronological(
        mapped.filter((p): p is FeedPost => Boolean(p?.id)),
      );
    };

    try {
      const [blockedIds, feedRes] = await Promise.all([
        this.listBlockedEitherIds().catch(() => [] as string[]),
        supabase!.rpc('list_home_feed', {
          p_limit: limit,
          p_offset: offset,
        }),
      ]);
      const blocked = new Set(blockedIds);
      const { data, error } = feedRes;
      let ranked: FeedPost[] = [];
      if (!error) {
        ranked = sortHomeFeedChronological(
          normalizeRpc(data).filter((p) => !blocked.has(p.authorId)),
        );
      }
      if (!ranked.length) {
        ranked = await fallbackFeed(blocked);
      }

      if (allowDemoSeedMerge()) {
        const demo = (await demoChat.listHomeFeed(limit, offset)).filter(
          (p) => !blocked.has(p.authorId),
        );
        if (!ranked.length) {
          ranked = demo;
        } else {
          const seen = new Set(ranked.map((p) => p.id));
          ranked = sortHomeFeedChronological([
            ...ranked,
            ...demo.filter((p) => !seen.has(p.id)),
          ]);
        }
      }

      return ranked.slice(0, limit);
    } catch {
      try {
        const blocked = new Set(await this.listBlockedEitherIds());
        const fallback = await fallbackFeed(blocked);
        if (fallback.length) return fallback.slice(0, limit);
      } catch {
        // ignore
      }
      if (!allowDemoSeedMerge()) return [];
      return demoChat.listHomeFeed(limit, offset);
    }
  },

  /** Locked-in trips for explorer score (member of + status upcoming). */
  async listExplorerTripsForUser(
    userId: string,
  ): Promise<
    {
      status: 'upcoming' | 'planning';
      destinationCity: string;
      destinationCountry: string;
      latitude?: number | null;
      longitude?: number | null;
    }[]
  > {
    if (!(await useLive()) || !isUuid(userId)) return [];
    try {
      const { data: memberRows } = await supabase!
        .from('trip_members')
        .select('trip_id')
        .eq('user_id', userId);
      const tripIds = (memberRows ?? [])
        .map((r: any) => r.trip_id as string)
        .filter(Boolean);
      if (!tripIds.length) return [];
      const { data: trips } = await supabase!
        .from('trips')
        .select(
          'destination_city, destination_country, status, latitude, longitude',
        )
        .in('id', tripIds)
        .eq('status', 'upcoming');
      return (trips ?? []).map((t: any) => ({
        status: 'upcoming' as const,
        destinationCity: t.destination_city ?? '',
        destinationCountry: t.destination_country ?? '',
        latitude: t.latitude,
        longitude: t.longitude,
      }));
    } catch {
      return [];
    }
  },

  async createPost(input: CreatePostInput): Promise<FeedPost> {
    if (!(await useLive())) {
      return demoChat.createPost(input);
    }
    const me = await this.getMe();
    const uploaded = await mapPool(input.photos, 3, async (photo, i) => {
      let imageUrl: string;
      let thumbUrl: string | null = null;
      if (typeof photo.uri === 'string' && /^https?:\/\//i.test(photo.uri)) {
        imageUrl = photo.uri;
        // Existing remote (edit) — if it's already a `_t`, keep as thumb.
        if (/_t\.[a-z0-9]+($|\?)/i.test(imageUrl)) {
          thumbUrl = imageUrl;
        }
      } else if (typeof photo.uri === 'string') {
        const up = await uploadPostPhoto(me.id, photo.uri, i);
        imageUrl = up.imageUrl;
        thumbUrl = up.thumbUrl;
      } else {
        throw new Error(
          'Could not upload that photo. Please pick an image from your library and try again.',
        );
      }
      const crop = photo.crop ?? DEFAULT_CROP;
      return {
        image_url: imageUrl,
        thumb_url: thumbUrl,
        sort_order: i,
        crop_json: {
          scale: crop.scale,
          offsetX: crop.offsetX,
          offsetY: crop.offsetY,
        },
      };
    });

    const taggedTripId =
      input.taggedTripId && isUuid(input.taggedTripId)
        ? input.taggedTripId
        : null;
    const taggedUserIds = onlyUuids(input.taggedUserIds);
    const audienceCommunityIds = onlyUuids(input.audienceCommunityIds);

    const { data, error } = await supabase!.rpc('create_post', {
      p_caption: input.caption ?? '',
      p_location_label: input.locationLabel,
      p_latitude: input.latitude,
      p_longitude: input.longitude,
      p_display_mode: input.displayMode,
      p_collage_layout_id: input.collageLayoutId ?? null,
      p_audience: input.audience,
      p_tagged_trip_id: taggedTripId,
      p_photos: uploaded,
      p_tagged_user_ids: taggedUserIds,
      p_audience_community_ids: audienceCommunityIds,
    });
    if (error || !data) {
      throw new Error(
        error?.message ||
          'Could not share your post. Check your connection and try again.',
      );
    }
    notifyChatListeners();
    demoChat.notify();
    const mapped = mapFeedPostRow(data);
    if (input.commentsDisabled) {
      try {
        await this.setPostCommentsDisabled(mapped.id, true);
        mapped.commentsDisabled = true;
      } catch {
        // Column / RPC may be missing until migration 056
      }
    }
    return mapped;
  },

  async deletePost(postId: string): Promise<void> {
    if (!(await useLive()) || !isUuid(postId)) {
      await demoChat.deletePost(postId);
      return;
    }
    const { error } = await supabase!.rpc('delete_post', { p_post_id: postId });
    if (error) {
      // Fallback: direct delete (RLS own-row)
      const { error: delErr } = await supabase!
        .from('posts')
        .delete()
        .eq('id', postId);
      if (delErr) throw error;
    }
    notifyChatListeners();
    demoChat.notify();
  },

  async updatePost(
    postId: string,
    input: CreatePostInput,
  ): Promise<FeedPost> {
    if (!(await useLive()) || !isUuid(postId)) {
      return demoChat.updatePost(postId, input);
    }
    const me = await this.getMe();
    const uploaded = await mapPool(input.photos, 3, async (photo, i) => {
      let imageUrl: string;
      let thumbUrl: string | null = null;
      if (typeof photo.uri === 'string' && /^https?:\/\//i.test(photo.uri)) {
        imageUrl = photo.uri;
        if (/_t\.[a-z0-9]+($|\?)/i.test(imageUrl)) {
          thumbUrl = imageUrl;
        }
      } else if (typeof photo.uri === 'string') {
        const up = await uploadPostPhoto(me.id, photo.uri, i);
        imageUrl = up.imageUrl;
        thumbUrl = up.thumbUrl;
      } else {
        throw new Error('Could not upload that photo.');
      }
      const crop = photo.crop ?? DEFAULT_CROP;
      return {
        image_url: imageUrl,
        thumb_url: thumbUrl,
        sort_order: i,
        crop_json: {
          scale: crop.scale,
          offsetX: crop.offsetX,
          offsetY: crop.offsetY,
        },
      };
    });

    const { error } = await supabase!.rpc('update_post', {
      p_post_id: postId,
      p_caption: input.caption ?? '',
      p_location_label: input.locationLabel,
      p_latitude: input.latitude,
      p_longitude: input.longitude,
      p_display_mode: input.displayMode,
      p_collage_layout_id: input.collageLayoutId ?? null,
      p_audience: input.audience,
      p_tagged_trip_id:
        input.taggedTripId && isUuid(input.taggedTripId)
          ? input.taggedTripId
          : null,
      p_photos: uploaded,
      p_tagged_user_ids: onlyUuids(input.taggedUserIds),
      p_audience_community_ids: onlyUuids(input.audienceCommunityIds),
    });
    if (error) throw error;
    if (typeof input.commentsDisabled === 'boolean') {
      try {
        await this.setPostCommentsDisabled(postId, input.commentsDisabled);
      } catch {
        // ignore until 056
      }
    }
    const full = await this.getPost(postId);
    if (!full) throw new Error('Post updated but could not reload');
    notifyChatListeners();
    demoChat.notify();
    return full;
  },

  /**
   * Guest Home FOMO preview — Abroadster official posts without a signed-in session.
   */
  async listGuestOfficialPosts(): Promise<FeedPost[]> {
    const { ABROADSTER_OFFICIAL_ID } = await import(
      '../social/abroadsterOfficial'
    );
    if (!hasSupabase || !supabase) {
      return demoChat.listAuthorPosts(ABROADSTER_OFFICIAL_ID);
    }
    try {
      const { data: rows, error } = await supabase
        .from('posts')
        .select(
          `
          id,
          author_id,
          caption,
          location_label,
          latitude,
          longitude,
          created_at,
          display_mode,
          collage_layout_id,
          audience,
          tagged_trip_id,
          post_photos ( image_url, crop_json, sort_order ),
          post_stamps ( user_id, created_at ),
          post_tags ( user_id )
        `,
        )
        .eq('author_id', ABROADSTER_OFFICIAL_ID)
        .order('created_at', { ascending: false })
        .limit(12);
      if (error) throw error;
      const mapped = (rows ?? []).map((row) =>
        mapEmbeddedAuthorPost(row, ''),
      );
      if (mapped.length) return mapped;
    } catch {
      // fall through
    }
    try {
      return await demoChat.listAuthorPosts(ABROADSTER_OFFICIAL_ID);
    } catch {
      return [];
    }
  },

  async listAuthorPosts(authorId: string): Promise<FeedPost[]> {
    if (!(await useLive()) || !isUuid(authorId)) {
      return demoChat.listAuthorPosts(authorId);
    }
    try {
      // Parallel: block check + posts query (don't wait on block before fetch).
      const mePromise = this.getMe().catch(() => ({
        id: cachedAuthUserId || '',
      }));
      const blockedPromise = this.isBlockedEither(authorId).catch(() => false);
      const postsPromise = supabase!
        .from('posts')
        .select(
          `
          id,
          author_id,
          caption,
          location_label,
          latitude,
          longitude,
          created_at,
          display_mode,
          collage_layout_id,
          audience,
          tagged_trip_id,
          post_photos ( image_url, crop_json, sort_order ),
          post_stamps ( user_id, created_at ),
          post_tags ( user_id )
        `,
        )
        .eq('author_id', authorId)
        .order('created_at', { ascending: false })
        .limit(36);
      const [blocked, me, postsRes] = await Promise.all([
        blockedPromise,
        mePromise,
        postsPromise,
      ]);
      if (blocked) return [];
      const { data: rows, error } = postsRes;
      if (error) throw error;
      const mapped = (rows ?? []).map((row) =>
        mapEmbeddedAuthorPost(row, me.id || ''),
      );
      if (!allowDemoSeedMerge()) return mapped;
      const demo = await demoChat.listAuthorPosts(authorId);
      if (!mapped.length) return demo;
      const seen = new Set(mapped.map((x) => x.id));
      return [...mapped, ...demo.filter((d) => !seen.has(d.id))];
    } catch (err) {
      console.warn('listAuthorPosts nested load failed', err);
      if (!allowDemoSeedMerge()) return [];
      return demoChat.listAuthorPosts(authorId);
    }
  },

  async togglePostStamp(
    postId: string,
  ): Promise<{ iStamped: boolean; stampCount: number } | null> {
    if (!(await useLive()) || !isUuid(postId)) {
      const post = await demoChat.togglePostStamp(postId);
      if (!post) return null;
      return { iStamped: post.iStamped, stampCount: post.stampCount };
    }
    const { data, error } = await supabase!.rpc('toggle_post_stamp', {
      p_post_id: postId,
    });
    if (error) throw error;
    if (!data) return null;
    return {
      iStamped: Boolean((data as any).stamped),
      stampCount: Number((data as any).stamp_count ?? 0),
    };
  },

  async listPostStampers(postId: string): Promise<ChatProfile[]> {
    if (!(await useLive()) || !isUuid(postId)) {
      return demoChat.listPostStampers(postId);
    }
    try {
      const { data, error } = await supabase!.rpc('list_post_stampers', {
        p_post_id: postId,
      });
      let ids: string[] = [];
      if (!error && data?.length) {
        ids = (data as any[]).map((r) => r.user_id as string);
      } else {
        const { data: stamps } = await supabase!
          .from('post_stamps')
          .select('user_id')
          .eq('post_id', postId)
          .order('created_at', { ascending: false });
        ids = (stamps ?? []).map((s: any) => s.user_id as string);
      }
      const out: ChatProfile[] = [];
      for (const id of ids) {
        const p = await this.getProfile(id);
        if (p) out.push(p);
      }
      return out.length ? out : demoChat.listPostStampers(postId);
    } catch {
      return demoChat.listPostStampers(postId);
    }
  },

  async getPost(postId: string): Promise<FeedPost | null> {
    if (!(await useLive()) || !isUuid(postId)) {
      return demoChat.getPost(postId);
    }
    const { data: p } = await supabase!
      .from('posts')
      .select('*')
      .eq('id', postId)
      .maybeSingle();
    if (!p) return demoChat.getPost(postId);
    const me = await this.getMe();
    const { data: photos } = await supabase!
      .from('post_photos')
      .select('image_url, crop_json')
      .eq('post_id', postId)
      .order('sort_order');
    const { data: stamps } = await supabase!
      .from('post_stamps')
      .select('user_id')
      .eq('post_id', postId)
      .order('created_at', { ascending: false });
    const stampIds = (stamps ?? []).map((s: any) => s.user_id as string);
    const { data: tags } = await supabase!
      .from('post_tags')
      .select('user_id')
      .eq('post_id', postId);
    return {
      id: p.id,
      authorId: p.author_id,
      caption: p.caption ?? '',
      locationLabel: p.location_label,
      latitude: p.latitude,
      longitude: p.longitude,
      createdAt: p.created_at,
      photoUrls: (photos ?? []).map((x: any) => x.image_url),
      photoCrops: (photos ?? []).map((x: any) => {
        const c = x.crop_json;
        if (!c || typeof c !== 'object') return { ...DEFAULT_CROP };
        return {
          scale: Number(c.scale) || 1,
          offsetX: Number(c.offsetX) || 0,
          offsetY: Number(c.offsetY) || 0,
        };
      }),
      stampCount: stampIds.length,
      iStamped: stampIds.includes(me.id),
      stamperPreviewIds: stampIds.slice(0, 3),
      displayMode: (p.display_mode as FeedPost['displayMode']) ?? 'carousel',
      collageLayoutId: p.collage_layout_id ?? null,
      audience: (p.audience as FeedPost['audience']) ?? 'all',
      taggedTripId: p.tagged_trip_id ?? null,
      taggedUserIds: (tags ?? []).map((t: any) => t.user_id as string),
    };
  },

  async listFeedAlbums(limit = 12): Promise<FeedAlbumCard[]> {
    if (!(await useLive())) {
      return emptyWhenLiveApp(await demoChat.listFeedAlbums(limit), []);
    }
    try {
      const { data, error } = await supabase!.rpc('list_feed_albums', {
        p_limit: limit,
      });
      if (error) throw error;
      const blocked = new Set(await this.listBlockedEitherIds());
      const live: FeedAlbumCard[] = (Array.isArray(data) ? data : [])
        .map((row: any) => ({
          albumId: row.album_id,
          tripId: row.trip_id,
          destinationCity: row.destination_city,
          destinationCountry: row.destination_country ?? '',
          dateStart: row.date_start,
          dateEnd: row.date_end,
          dateLabel: row.date_label,
          ownerId: row.owner_id,
          memberIds: row.member_ids ?? [],
          coverUrls:
            Array.isArray(row.cover_urls) && row.cover_urls.length > 0
              ? row.cover_urls
              : [...ALBUM_PLACEHOLDER_PHOTOS],
          isFollowing: Boolean(row.is_following),
        }))
        .filter((a) => !blocked.has(a.ownerId));
      if (!allowDemoSeedMerge()) return live;
      const demo = (await demoChat.listFeedAlbums(limit)).filter(
        (a) => !blocked.has(a.ownerId),
      );
      if (!live.length) return demo;
      const seen = new Set(live.map((a) => a.tripId));
      return [...live, ...demo.filter((a) => !seen.has(a.tripId))].slice(
        0,
        limit,
      );
    } catch {
      if (!allowDemoSeedMerge()) return [];
      return demoChat.listFeedAlbums(limit);
    }
  },

  async listAuthorAlbums(userId: string, limit = 40): Promise<FeedAlbumCard[]> {
    if (!(await useLive()) || !isUuid(userId)) {
      return demoChat.listAuthorAlbums(userId, limit);
    }
    try {
      const { data, error } = await supabase!.rpc('list_author_albums', {
        p_user_id: userId,
        p_limit: limit,
      });
      if (error) throw error;
      const live: FeedAlbumCard[] = (Array.isArray(data) ? data : []).map(
        (row: any) => {
          const photosPrivate = Boolean(row.photos_private);
          const covers =
            Array.isArray(row.cover_urls) && row.cover_urls.length > 0
              ? row.cover_urls
              : photosPrivate
                ? []
                : [...ALBUM_PLACEHOLDER_PHOTOS];
          return {
            albumId: row.album_id,
            tripId: row.trip_id,
            destinationCity: row.destination_city,
            destinationCountry: row.destination_country ?? '',
            dateStart: row.date_start,
            dateEnd: row.date_end,
            dateLabel: row.date_label,
            ownerId: row.owner_id,
            memberIds: row.member_ids ?? [],
            coverUrls: covers,
            isFollowing: Boolean(row.is_following),
            photosPrivate,
          };
        },
      );
      // Show all albums the RPC returns (past + upcoming for self/friends).
      // Do not strip upcoming trips — they belong on the profile as albums.
      if (!allowDemoSeedMerge()) {
        return live;
      }
      const demo = await demoChat.listAuthorAlbums(userId, limit);
      if (!live.length) return demo;
      const seen = new Set(live.map((a) => a.tripId));
      return [...live, ...demo.filter((a) => !seen.has(a.tripId))].slice(
        0,
        limit,
      );
    } catch {
      if (!allowDemoSeedMerge()) return [];
      return demoChat.listAuthorAlbums(userId, limit);
    }
  },

  async getTripAlbumPhotos(
    tripId: string,
    opts?: { withLikes?: boolean },
  ): Promise<AlbumPhoto[]> {
    const demo = await demoChat.getTripAlbumPhotos(tripId);
    if (!(await useLive()) || !isUuid(tripId)) return demo;
    try {
      const { data: album } = await supabase!
        .from('trip_albums')
        .select('id')
        .eq('trip_id', tripId)
        .maybeSingle();
      if (!album?.id) return demo;
      const { data: photos } = await supabase!
        .from('album_photos')
        .select('id, album_id, uploader_id, image_url, created_at')
        .eq('album_id', album.id)
        .order('created_at', { ascending: false });
      const live: AlbumPhoto[] = (photos ?? []).map((p: any) => ({
        id: p.id,
        albumId: p.album_id,
        tripId,
        uploaderId: p.uploader_id,
        imageUrl: p.image_url,
        createdAt: p.created_at,
        likeCount: 0,
        likedByMe: false,
      }));
      if (!live.length) return demo;

      // Likes are only needed in the full-screen viewer — skip on album open.
      if (opts?.withLikes) {
        try {
          const me = await this.getMe();
          const ids = live.map((p) => p.id);
          const { data: likes } = await supabase!
            .from('album_photo_likes')
            .select('photo_id, user_id')
            .in('photo_id', ids);
          const countBy = new Map<string, number>();
          const likedMine = new Set<string>();
          for (const row of likes ?? []) {
            const pid = (row as any).photo_id as string;
            countBy.set(pid, (countBy.get(pid) ?? 0) + 1);
            if ((row as any).user_id === me.id) likedMine.add(pid);
          }
          for (const p of live) {
            p.likeCount = countBy.get(p.id) ?? 0;
            p.likedByMe = likedMine.has(p.id);
          }
        } catch {
          // likes table may not exist yet
        }
      }

      // Prefer live rows; never pad with demo photos that share the same URL
      const seenIds = new Set(live.map((p) => p.id));
      const seenUrls = new Set(live.map((p) => p.imageUrl));
      const extras = demo.filter(
        (d) => !seenIds.has(d.id) && !seenUrls.has(d.imageUrl),
      );
      return [...live, ...extras];
    } catch {
      return demo;
    }
  },

  async toggleAlbumPhotoLike(
    photoId: string,
  ): Promise<{ liked: boolean; likeCount: number }> {
    if (!(await useLive()) || !isUuid(photoId) || !supabase) {
      return { liked: false, likeCount: 0 };
    }
    const { data, error } = await supabase.rpc('toggle_album_photo_like', {
      p_photo_id: photoId,
    });
    if (error) throw error;
    const liked = Boolean((data as any)?.liked);
    const likeCount = Number((data as any)?.like_count ?? 0);
    return { liked, likeCount };
  },

  async uploadTripAlbumPhotos(
    tripId: string,
    localUris: string[],
    opts?: { onProgress?: (done: number, total: number) => void },
  ): Promise<AlbumPhoto[]> {
    if (!localUris.length) return [];
    if (!(await useLive()) || !isUuid(tripId)) {
      return demoChat.uploadTripAlbumPhotos(tripId, localUris);
    }
    const me = await this.getMe();
    const total = localUris.length;
    const uploadedUrls: string[] = [];
    // Always serial optimize+upload — parallel manipulate/ArrayBuffers freeze/OOM
    // (especially on small batches that previously used concurrency 4).
    const CONCURRENCY = 1;
    const RPC_CHUNK = 12;
    let done = 0;

    const urls = await mapPool(localUris, CONCURRENCY, async (uri, i) => {
      // Tick progress as soon as this photo starts so the bar never looks stuck.
      opts?.onProgress?.(done, total);
      const url = await uploadAlbumPhoto(me.id, uri, i);
      done += 1;
      opts?.onProgress?.(done, total);
      // Brief yield so the UI can paint between photos (also eases Storage rate).
      await new Promise<void>((r) => setTimeout(r, 16));
      return url;
    });

    for (let i = 0; i < urls.length; i += RPC_CHUNK) {
      const chunk = urls.slice(i, i + RPC_CHUNK);
      const { error } = await supabase!.rpc('upload_album_photos', {
        p_trip_id: tripId,
        p_image_urls: chunk,
      });
      if (error) throw error;
      uploadedUrls.push(...chunk);
    }

    demoChat.notify();
    notifyChatListeners();
    return this.getTripAlbumPhotos(tripId);
  },

  async shareAlbumPhotoToChat(
    photo: AlbumPhoto,
    target: ChatTarget,
    uploaderName?: string,
  ): Promise<ChatMessage> {
    let imageUrl: string | undefined;
    try {
      const { ensureImageUri } = await import('../images');
      imageUrl = await ensureImageUri(photo.imageUrl as any);
    } catch {
      if (typeof photo.imageUrl === 'string') imageUrl = photo.imageUrl;
    }
    return this.sendMessage({
      target,
      kind: 'image',
      body: uploaderName
        ? `Album photo · ${uploaderName}`
        : 'Shared an album photo',
      imageUrl,
      metadata: {
        albumPhotoId: photo.id,
        tripId: photo.tripId,
        uploaderId: photo.uploaderId,
      },
    });
  },

  async sharePostToChat(
    postId: string,
    target: ChatTarget,
  ): Promise<ChatMessage> {
    const post = await this.getPost(postId);
    const author = post
      ? await this.getProfile(post.authorId)
      : null;
    const first = usablePostPhotos(postId, post?.photoUrls)[0];
    // Always persist a concrete URI so every recipient can render without
    // depending on require() module ids (those change across Metro restarts).
    let imageUrl: string | undefined;
    try {
      const { ensureImageUri } = await import('../images');
      imageUrl = await ensureImageUri(first as any);
    } catch {
      if (typeof first === 'string') imageUrl = first;
    }
    return this.sendMessage({
      target,
      kind: 'post',
      postId,
      body: author
        ? `${author.fullName} · ${post?.locationLabel ?? 'Post'}`
        : 'Shared a post',
      imageUrl,
      metadata: {
        locationLabel: post?.locationLabel,
        authorId: post?.authorId,
        // Seed key only — never rely on numeric module ids after reload
        seedPostId: postId,
      },
    });
  },

  /**
   * AirMail about someone's About You — DM with Instagram-style preview card
   * for the whole post, a specific photo, or a trip city.
   */
  async sendAboutYouAirmail(input: {
    target: ChatTarget;
    aboutYouPostId: string;
    authorId: string;
    authorName: string;
    authorAvatar?: string | null;
    locationLabel?: string;
    message: string;
    targetType: 'post' | 'slide' | 'city';
    targetKey?: string;
    slideIndex?: number;
    slideCount?: number;
    cityName?: string;
    imageUri?: string | null;
  }): Promise<ChatMessage> {
    const body = input.message.trim();
    if (!body) throw new Error('Message cannot be empty');
    if (input.target.type !== 'dm' || !input.target.threadId) {
      throw new Error('Missing DM thread');
    }

    // Prefer a concrete https URL — avoid hanging asset resolution.
    let imageUrl: string | undefined;
    if (typeof input.imageUri === 'string' && input.imageUri.trim()) {
      const raw = input.imageUri.trim();
      if (/^https?:\/\//i.test(raw) || raw.startsWith('data:')) {
        imageUrl = raw;
      } else {
        try {
          const { ensureImageUri } = await import('../images');
          const resolved = await ensureImageUri(raw as any);
          if (resolved?.trim()) imageUrl = resolved.trim();
        } catch {
          imageUrl = raw;
        }
      }
    }

    const slideNum =
      typeof input.slideIndex === 'number' ? input.slideIndex + 1 : null;
    const slideTotal =
      typeof input.slideCount === 'number' && input.slideCount > 0
        ? input.slideCount
        : null;

    // Human labels so DMs clearly show city vs specific photo vs whole post.
    const previewLabel =
      input.targetType === 'city' && input.cityName
        ? input.cityName
        : input.targetType === 'slide' && slideNum != null
          ? slideTotal && slideTotal > 1
            ? `Photo ${slideNum} of ${slideTotal}`
            : `Photo ${slideNum}`
          : input.locationLabel || 'About You';

    const contextLabel =
      input.targetType === 'city' && input.cityName
        ? `Replying to ${input.cityName}`
        : input.targetType === 'slide'
          ? slideNum != null
            ? slideTotal && slideTotal > 1
              ? `Replying to photo ${slideNum} of ${slideTotal}`
              : `Replying to photo ${slideNum}`
            : 'Replying to a photo'
          : 'Replying to About You';

    const metadata = {
      source: 'about_you',
      aboutYouPostId: input.aboutYouPostId,
      authorId: input.authorId,
      authorName: input.authorName,
      authorAvatar: input.authorAvatar ?? null,
      targetType: input.targetType,
      targetKey: input.targetKey ?? '',
      slideIndex:
        typeof input.slideIndex === 'number' ? input.slideIndex : null,
      slideCount:
        typeof input.slideCount === 'number' ? input.slideCount : null,
      cityName: input.cityName ?? null,
      previewLabel,
      contextLabel,
      locationLabel: input.locationLabel ?? null,
    };

    if (
      input.target.type !== 'dm' ||
      !isUuid(input.target.threadId)
    ) {
      throw new Error('Could not open a live conversation. Try again.');
    }

    // Use proven `text` kind + metadata so delivery matches normal DMs.
    // MessageBubble renders the About You card when metadata.source === 'about_you'.
    const sent = await this.sendMessage({
      target: input.target,
      kind: 'text',
      body,
      imageUrl,
      metadata,
    });
    if (!sent?.id) {
      throw new Error('Message was not delivered. Try again.');
    }
    return sent;
  },

  async isFriend(userId: string) {
    // Demo ids (user-jack, …) are not Postgres UUIDs — never query friendships with them.
    if (!(await useLive()) || !isUuid(userId)) return demoChat.isFriend(userId);
    const me = await this.getMe();
    const { data } = await supabase!
      .from('friendships')
      .select('*')
      .eq('user_id', me.id)
      .eq('friend_id', userId)
      .maybeSingle();
    if (data) return true;
    return demoChat.isFriend(userId);
  },

  /** Both users have added each other (required to see/join upcoming trips). */
  async isMutualFriend(userId: string): Promise<boolean> {
    if (!(await useLive()) || !isUuid(userId)) {
      return demoChat.isFriend(userId);
    }
    const me = await this.getMe();
    const [{ data: a }, { data: b }] = await Promise.all([
      supabase!
        .from('friendships')
        .select('user_id')
        .eq('user_id', me.id)
        .eq('friend_id', userId)
        .maybeSingle(),
      supabase!
        .from('friendships')
        .select('user_id')
        .eq('user_id', userId)
        .eq('friend_id', me.id)
        .maybeSingle(),
    ]);
    return Boolean(a) && Boolean(b);
  },

  async setMyLocationPrivacy(
    privacy: 'exact' | 'city' | 'hidden',
  ): Promise<'exact' | 'city' | 'hidden'> {
    if (!(await useLive()) || !supabase) return privacy;
    const { data, error } = await supabase.rpc('set_my_location_privacy', {
      p_privacy: privacy,
    });
    if (error) {
      // Fallback if migration not applied yet
      const me = await this.getMe();
      const { error: upErr } = await supabase
        .from('profiles')
        .update({
          location_privacy: privacy,
          ...(privacy === 'exact'
            ? {}
            : {
                live_latitude: null,
                live_longitude: null,
                live_location_label: null,
                live_location_at: null,
              }),
        })
        .eq('id', me.id);
      if (upErr) throw error;
      return privacy;
    }
    const next =
      data === 'city' || data === 'hidden' || data === 'exact' ? data : privacy;
    notifyChatListeners();
    return next;
  },

  async setAlbumPhotosPrivate(tripId: string, photosPrivate: boolean) {
    if (!(await useLive()) || !isUuid(tripId)) return;
    const { error } = await supabase!.rpc('set_album_photos_private', {
      p_trip_id: tripId,
      p_private: photosPrivate,
    });
    if (error) throw error;
    notifyChatListeners();
  },

  async addFriend(userId: string) {
    const { isAbroadsterOfficial } = await import('../social/abroadsterOfficial');
    if (!(await useLive()) || !isUuid(userId)) {
      await demoChat.addFriend(userId);
      notifyChatListeners();
      if (!isAbroadsterOfficial(userId)) {
        try {
          const { logFriendConnected } = await import(
            '../analytics/conversionEvents'
          );
          logFriendConnected();
        } catch {
          // analytics must never block friends
        }
      }
      try {
        const { noteFriendAddedForReview } = await import(
          '../reviews/appStoreReview'
        );
        await noteFriendAddedForReview();
      } catch {
        // review prompt is best-effort
      }
      return;
    }
    const { error } = await supabase!.rpc('add_friend', { p_friend_id: userId });
    if (error) throw error;
    try {
      await demoChat.addFriend(userId);
    } catch {
      // demo mirror best-effort
    }
    notifyChatListeners();
    if (!isAbroadsterOfficial(userId)) {
      try {
        const { logFriendConnected } = await import(
          '../analytics/conversionEvents'
        );
        logFriendConnected();
      } catch {
        // analytics must never block friends
      }
    }
    try {
      const { noteFriendAddedForReview } = await import(
        '../reviews/appStoreReview'
      );
      await noteFriendAddedForReview();
    } catch {
      // review prompt is best-effort
    }
  },

  async removeFriend(userId: string) {
    if (!(await useLive()) || !isUuid(userId)) {
      await demoChat.removeFriend(userId);
      notifyChatListeners();
      return;
    }
    const { error } = await supabase!.rpc('remove_friend', {
      p_friend_id: userId,
    });
    if (error) throw error;
    try {
      await demoChat.removeFriend(userId);
    } catch {
      // demo mirror best-effort
    }
    notifyChatListeners();
  },

  async registerPushToken(token: string, platform?: string) {
    if (!(await useLive()) || !token) return;
    const { error } = await supabase!.rpc('register_push_token', {
      p_token: token,
      p_platform: platform ?? null,
    });
    if (error) throw error;
  },

  async unregisterPushToken(token: string) {
    if (!(await useLive()) || !token) return;
    try {
      await supabase!.rpc('unregister_push_token', { p_token: token });
    } catch {
      // ignore
    }
  },

  async muteChannel(channelId: string) {
    if (!(await useLive()) || !supabase) {
      return demoChat.muteChannel(channelId);
    }
    const { error } = await supabase.rpc('mute_channel', {
      p_channel_id: channelId,
    });
    if (error) throw error;
    await demoChat.muteChannel(channelId);
  },

  async unmuteChannel(channelId: string) {
    if (!(await useLive()) || !supabase) {
      return demoChat.unmuteChannel(channelId);
    }
    const { error } = await supabase.rpc('unmute_channel', {
      p_channel_id: channelId,
    });
    if (error) throw error;
    await demoChat.unmuteChannel(channelId);
  },

  async isChannelMuted(channelId: string): Promise<boolean> {
    if (!(await useLive()) || !supabase) {
      return demoChat.isChannelMuted(channelId);
    }
    const { data, error } = await supabase.rpc('is_channel_muted', {
      p_channel_id: channelId,
    });
    if (error) return demoChat.isChannelMuted(channelId);
    return Boolean(data);
  },

  async isBlocked(userId: string) {
    if (!(await useLive()) || !isUuid(userId)) {
      return demoChat.isBlocked(userId);
    }
    const me = await this.getMe();
    const { data } = await supabase!
      .from('user_blocks')
      .select('blocked_id')
      .eq('blocker_id', me.id)
      .eq('blocked_id', userId)
      .maybeSingle();
    return Boolean(data);
  },

  /** True if either user blocked the other. */
  async isBlockedEither(userId: string) {
    if (!(await useLive()) || !isUuid(userId)) {
      return demoChat.isBlocked(userId);
    }
    const me = await this.getMe();
    if (userId === me.id) return false;
    try {
      const { data, error } = await supabase!.rpc('users_blocked_either', {
        p_a: me.id,
        p_b: userId,
      });
      if (!error) return Boolean(data);
    } catch {
      // fall through
    }
    return this.isBlocked(userId);
  },

  /** Users blocked in either direction (for feed / search / DMs). */
  async listBlockedEitherIds(): Promise<string[]> {
    if (!(await useLive())) {
      return demoChat.listBlockedUsers().then((rows) => rows.map((p) => p.id));
    }
    const now = Date.now();
    if (
      blockedEitherCache &&
      now - blockedEitherCache.at < BLOCKED_EITHER_CACHE_MS
    ) {
      return blockedEitherCache.ids;
    }
    try {
      const { data, error } = await supabase!.rpc('list_blocked_either_ids');
      if (!error && Array.isArray(data)) {
        const ids = data.filter((id): id is string => typeof id === 'string');
        blockedEitherCache = { ids, at: now };
        return ids;
      }
    } catch {
      // fall through
    }
    const me = await this.getMe();
    const { data } = await supabase!
      .from('user_blocks')
      .select('blocked_id')
      .eq('blocker_id', me.id);
    const ids = (data ?? []).map((r: any) => r.blocked_id as string);
    blockedEitherCache = { ids, at: now };
    return ids;
  },

  async blockUser(userId: string) {
    invalidateBlockedEitherCache();
    await demoChat.blockUser(userId);
    if (!(await useLive()) || !isUuid(userId)) return;
    const { error } = await supabase!.rpc('block_user', {
      p_blocked_id: userId,
    });
    if (error) {
      // Fallback if RPC missing
      const me = await this.getMe();
      const { error: insErr } = await supabase!.from('user_blocks').insert({
        blocker_id: me.id,
        blocked_id: userId,
      });
      if (insErr && !/duplicate|unique/i.test(String(insErr.message || ''))) {
        throw error;
      }
      try {
        await this.removeFriend(userId);
      } catch {
        // ignore
      }
    }
    notifyChatListeners();
  },

  async unblockUser(userId: string) {
    invalidateBlockedEitherCache();
    await demoChat.unblockUser(userId);
    if (!(await useLive()) || !isUuid(userId)) return;
    const { error } = await supabase!.rpc('unblock_user', {
      p_blocked_id: userId,
    });
    if (error) {
      const me = await this.getMe();
      const { error: delErr } = await supabase!
        .from('user_blocks')
        .delete()
        .eq('blocker_id', me.id)
        .eq('blocked_id', userId);
      if (delErr) throw error;
    }
    notifyChatListeners();
  },

  async reportContent(input: {
    targetType: 'user' | 'post' | 'message' | 'trip' | 'album_photo';
    targetId?: string | null;
    reportedUserId?: string | null;
    reason: string;
    details?: string;
  }) {
    if (!(await useLive())) {
      // Demo: acknowledge locally
      return { id: `report-${Date.now()}` };
    }
    const { data, error } = await supabase!.rpc('report_content', {
      p_target_type: input.targetType,
      p_target_id: input.targetId ?? null,
      p_reported_user_id: input.reportedUserId ?? null,
      p_reason: input.reason,
      p_details: input.details ?? null,
    });
    if (error) throw error;
    return { id: data as string };
  },

  async isTripNotifyEnabled(userId: string) {
    return demoChat.isTripNotifyEnabled(userId);
  },

  async setTripNotify(userId: string, enabled: boolean) {
    return demoChat.setTripNotify(userId, enabled);
  },

  async searchUsers(query: string) {
    const q = query.trim();
    if (!q) return [];

    if (!(await useLive())) {
      return emptyWhenLiveApp(await demoChat.searchUsers(query), []);
    }

    const me = await this.getMe();
    const blockedSet = new Set(await this.listBlockedEitherIds());
    let liveHits: ReturnType<typeof mapProfile>[] = [];

    // Prefer RPC: tokenized name match, higher limit, block-aware
    try {
      const { data, error } = await supabase!.rpc('search_users', {
        p_query: q,
        p_limit: 80,
      });
      if (!error && Array.isArray(data)) {
        liveHits = data.map(mapProfile);
      }
    } catch {
      // fall through to client query
    }

    if (!liveHits.length) {
      // Escape PostgREST filter special chars so exact names always work
      const esc = q.replace(/[%_,.()]/g, ' ').replace(/\s+/g, ' ').trim();
      const tokens = esc.split(/\s+/).filter(Boolean);
      const orParts = [
        `full_name.ilike.%${esc}%`,
        `first_name.ilike.%${esc}%`,
        `last_name.ilike.%${esc}%`,
      ];
      for (const t of tokens) {
        if (t === esc) continue;
        orParts.push(`full_name.ilike.%${t}%`);
        orParts.push(`first_name.ilike.%${t}%`);
        orParts.push(`last_name.ilike.%${t}%`);
      }
      const { data } = await supabase!
        .from('profiles')
        .select('*')
        .or(orParts.join(','))
        .neq('id', me.id)
        .limit(80);
      liveHits = (data ?? []).map(mapProfile);

      // Multi-token: require every token to appear in the combined name
      if (tokens.length > 1) {
        liveHits = liveHits.filter((p) => {
          const hay =
            `${p.fullName} ${p.firstName} ${p.lastName}`.toLowerCase();
          return tokens.every((t) => hay.includes(t.toLowerCase()));
        });
      }
    }

    const filteredHits = liveHits.filter((p) => !blockedSet.has(p.id));
    const qLower = q.toLowerCase();
    filteredHits.sort((a, b) => {
      const aExact = a.fullName.toLowerCase() === qLower ? 0 : 1;
      const bExact = b.fullName.toLowerCase() === qLower ? 0 : 1;
      if (aExact !== bExact) return aExact - bExact;
      return a.fullName.localeCompare(b.fullName);
    });

    if (!allowDemoSeedMerge()) {
      return filteredHits;
    }

    const demoHits = await demoChat.searchUsers(query);
    const seen = new Set(filteredHits.map((p) => p.id));
    const merged = [...filteredHits];
    for (const p of demoHits) {
      if (!seen.has(p.id) && !blockedSet.has(p.id)) {
        merged.push(p);
        seen.add(p.id);
      }
    }
    return merged;
  },

  async listDmThreads(): Promise<DmThread[]> {
    if (dmInboxCache && Date.now() - dmInboxCache.at < DM_INBOX_TTL_MS) {
      return dmInboxCache.threads;
    }
    if (dmInboxInflight) return dmInboxInflight;
    dmInboxInflight = this.fetchDmThreadsFresh()
      .then((threads) => {
        dmInboxCache = { at: Date.now(), threads };
        return threads;
      })
      .finally(() => {
        dmInboxInflight = null;
      });
    return dmInboxInflight;
  },

  async fetchDmThreadsFresh(): Promise<DmThread[]> {
    if (!(await useLive())) {
      return emptyWhenLiveApp(await demoChat.listDmThreads(), []);
    }

    const mapInboxRow = (row: any): DmThread | null => {
      const otherUserId = String(row.other_user_id ?? row.otherUserId ?? '');
      if (!otherUserId) return null;
      const fullName =
        (row.other_full_name as string)?.trim() ||
        [row.other_first_name, row.other_last_name]
          .filter(Boolean)
          .join(' ')
          .trim() ||
        'Traveler';
      const otherProfile: ChatProfile = {
        id: otherUserId,
        firstName: row.other_first_name ?? '',
        lastName: row.other_last_name ?? '',
        fullName,
        avatar: row.other_avatar || defaultAvatarUrl(fullName),
        homeUniversity: row.other_home_university ?? '',
        studyAbroadProgram: row.other_study_abroad ?? '',
        homeAccent: '#175864',
        abroadAccent: '#E8A838',
      };
      return {
        id: String(row.id),
        otherUserId,
        updatedAt: row.updated_at ?? new Date().toISOString(),
        lastPreview: row.last_preview ?? row.lastPreview ?? '',
        unreadCount: Number(row.unread_count ?? row.unreadCount ?? 0),
        otherProfile,
      };
    };

    // Fast path: single RPC with preview + unread + other profile
    try {
      const { data, error } = await supabase!.rpc('list_dm_inbox');
      if (!error && data != null) {
        const rows = Array.isArray(data)
          ? data
          : Array.isArray((data as any)?.data)
            ? (data as any).data
            : typeof data === 'object' && !Array.isArray(data)
              ? Object.values(data as Record<string, unknown>).flatMap((v) =>
                  Array.isArray(v) ? v : [],
                )
              : [];
        if (Array.isArray(rows)) {
          const blocked = new Set(await this.listBlockedEitherIds());
          const live = rows
            .map(mapInboxRow)
            .filter(Boolean)
            .filter((t) => !blocked.has(t!.otherUserId)) as DmThread[];
          if (live.length > 0 || !allowDemoSeedMerge()) {
            return live.sort(
              (a, b) =>
                new Date(b.updatedAt).getTime() -
                new Date(a.updatedAt).getTime(),
            );
          }
          const demoThreads = (await demoChat.listDmThreads()).filter(
            (t) => !blocked.has(t.otherUserId),
          );
          const seen = new Set(live.map((t) => t.id));
          return [
            ...live,
            ...demoThreads.filter((t) => !seen.has(t.id)),
          ].sort(
            (a, b) =>
              new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
          );
        }
      }
    } catch {
      // fall through to legacy path until migration applied
    }

    const me = await this.getMe();
    const { data: parts } = await supabase!
      .from('dm_participants')
      .select('thread_id, last_read_at, dm_threads(updated_at)')
      .eq('user_id', me.id);
    const threadIds = (parts ?? [])
      .map((r: any) => r.thread_id as string)
      .filter(Boolean);
    if (!threadIds.length) {
      if (!allowDemoSeedMerge()) return [];
      return demoChat.listDmThreads();
    }

    const { data: others } = await supabase!
      .from('dm_participants')
      .select('thread_id, user_id')
      .in('thread_id', threadIds)
      .neq('user_id', me.id);

    const otherByThread = new Map<string, string>();
    for (const row of others ?? []) {
      otherByThread.set(
        (row as any).thread_id as string,
        (row as any).user_id as string,
      );
    }

    const { data: recentMsgs } = await supabase!
      .from('messages')
      .select('dm_thread_id, body, kind, created_at, sender_id, metadata')
      .in('dm_thread_id', threadIds)
      .order('created_at', { ascending: false })
      .limit(Math.min(threadIds.length * 8, 400));

    const lastByThread = new Map<string, any>();
    const unreadByThread = new Map<string, number>();
    const lastReadByThread = new Map<string, string | null>();
    for (const row of parts ?? []) {
      lastReadByThread.set(
        (row as any).thread_id,
        (row as any).last_read_at ?? null,
      );
    }
    for (const m of recentMsgs ?? []) {
      const tid = (m as any).dm_thread_id as string;
      if (!lastByThread.has(tid)) lastByThread.set(tid, m);
      const lastRead = lastReadByThread.get(tid);
      const sender = (m as any).sender_id as string | null;
      const created = (m as any).created_at as string;
      if (
        sender &&
        sender !== me.id &&
        (!lastRead || new Date(created).getTime() > new Date(lastRead).getTime())
      ) {
        unreadByThread.set(tid, (unreadByThread.get(tid) ?? 0) + 1);
      }
    }

    const liveThreads: DmThread[] = [];
    for (const row of parts ?? []) {
      const threadId = (row as any).thread_id as string;
      const otherUserId = otherByThread.get(threadId);
      if (!otherUserId) continue;
      const last = lastByThread.get(threadId);
      const meta = (row as any).dm_threads;
      let lastPreview = '';
      if (last) {
        const meta = (last as any).metadata ?? {};
        const body = ((last.body as string) ?? '').trim();
        const isAboutYou =
          last.kind === 'about_you' || meta?.source === 'about_you';
        if (isAboutYou) {
          const ctx =
            typeof meta.contextLabel === 'string' && meta.contextLabel.trim()
              ? meta.contextLabel.trim()
              : typeof meta.cityName === 'string' && meta.cityName.trim()
                ? `Replying to ${meta.cityName.trim()}`
                : typeof meta.previewLabel === 'string' && meta.previewLabel.trim()
                  ? `Replying to ${meta.previewLabel.trim()}`
                  : 'About You reply';
          lastPreview = body ? `${ctx}: ${body}` : ctx;
        } else {
          lastPreview =
            body ||
            (last.kind === 'image'
              ? 'Photo'
              : last.kind === 'post'
                ? 'Shared a post'
                : last.kind === 'trip'
                  ? 'Shared a trip'
                  : 'Message');
        }
      }
      const otherProfile = await this.getProfile(otherUserId);
      liveThreads.push({
        id: threadId,
        otherUserId,
        updatedAt:
          last?.created_at ??
          meta?.updated_at ??
          new Date().toISOString(),
        lastPreview: lastPreview.slice(0, 120),
        unreadCount: unreadByThread.get(threadId) ?? 0,
        otherProfile: otherProfile ?? {
          id: otherUserId,
          firstName: '',
          lastName: '',
          fullName: 'Traveler',
          avatar: defaultAvatarUrl('Traveler'),
          homeUniversity: '',
          studyAbroadProgram: '',
          homeAccent: '#175864',
          abroadAccent: '#E8A838',
        },
      });
    }
    const blocked = new Set(await this.listBlockedEitherIds());
    const visibleLive = liveThreads.filter((t) => !blocked.has(t.otherUserId));
    if (!allowDemoSeedMerge()) {
      return visibleLive.sort(
        (a, b) =>
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
      );
    }
    const demoThreads = (await demoChat.listDmThreads()).filter(
      (t) => !blocked.has(t.otherUserId),
    );
    const merged = [...visibleLive, ...demoThreads];
    return merged.sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
    );
  },

  async markDmThreadRead(threadId: string): Promise<void> {
    if (!(await useLive()) || !isUuid(threadId)) {
      await demoChat.markDmThreadRead(threadId);
      invalidateDmInboxCache();
      return;
    }
    const me = await this.getMe();
    try {
      await supabase!.rpc('mark_dm_thread_read', { p_thread_id: threadId });
    } catch {
      try {
        await supabase!
          .from('dm_participants')
          .update({ last_read_at: new Date().toISOString() })
          .eq('thread_id', threadId)
          .eq('user_id', me.id);
      } catch {
        // column / policy may be missing
      }
    }
    // Patch local inbox cache so badge clears without another list_dm_inbox.
    if (dmInboxCache) {
      dmInboxCache = {
        at: Date.now(),
        threads: dmInboxCache.threads.map((t) =>
          t.id === threadId ? { ...t, unreadCount: 0 } : t,
        ),
      };
    }
    // Also mark matching notification rows if RPC didn't
    try {
      const notes = await this.getNotifications();
      const ids = notes
        .filter((n) => {
          if (n.kind !== 'dm_message' || n.readAt) return false;
          const d = n.data as Record<string, unknown> | undefined;
          const tid = String(d?.thread_id ?? d?.threadId ?? '');
          return tid === threadId;
        })
        .map((n) => n.id);
      if (ids.length) await this.markNotificationsRead(ids);
    } catch {
      // ignore
    }
    // Do NOT notifyChatListeners here — that re-fired ChannelSidebar +
    // countDmUnread → dual list_dm_inbox storms (~hundreds of thousands/day).
  },

  async countDmUnread(): Promise<number> {
    const threads = await this.listDmThreads();
    return threads.reduce((sum, t) => sum + (t.unreadCount ?? 0), 0);
  },

  /**
   * Open or create a DM thread.
   * Default requires friendship (AirMail list / share sheets).
   * Pass `{ requireFriend: false }` from profile AirMail (Instagram-style).
   */
  async openDm(
    otherUserId: string,
    opts?: { requireFriend?: boolean; threadId?: string | null },
  ): Promise<DmThread> {
    const requireFriend = opts?.requireFriend !== false;
    // Prefer an explicit thread from a notification — never create a second empty DM
    if (opts?.threadId && isUuid(opts.threadId)) {
      return {
        id: opts.threadId,
        otherUserId,
        updatedAt: new Date().toISOString(),
      };
    }
    // Seed/local users are not in auth.users — keep those DMs in the demo store.
    // Real UUID users must use live open_dm (never demo) so AirMail lands in Messages.
    if (!isUuid(otherUserId)) {
      if (await demoChat.isBlocked(otherUserId)) {
        throw new Error('You blocked this account.');
      }
      if (requireFriend) {
        const friends = await demoChat.getFriendIds();
        if (!friends.includes(otherUserId)) {
          throw new Error('Add them as a friend to send a message.');
        }
      }
      return demoChat.openDm(otherUserId);
    }
    if (!(await useLiveStrict())) {
      throw new Error('Sign in to send messages.');
    }
    if (await this.isBlockedEither(otherUserId)) {
      throw new Error('Messaging isn’t available with this account.');
    }

    // Prefer RPC so we always reuse the real 1:1 thread (avoids empty duplicate threads)
    try {
      const { data: threadId, error: rpcErr } = await supabase!.rpc('open_dm', {
        p_other_user_id: otherUserId,
      });
      if (!rpcErr && threadId) {
        return {
          id: threadId as string,
          otherUserId,
          updatedAt: new Date().toISOString(),
        };
      }
    } catch {
      // fall through
    }

    const liveThreads = await this.listDmThreads();
    const existing = liveThreads.find(
      (t) => t.otherUserId === otherUserId && isUuid(t.id),
    );
    if (existing) return existing;

    if (requireFriend) {
      const friended = await this.isFriend(otherUserId);
      if (!friended) {
        throw new Error('Add them as a friend to send a message.');
      }
    }

    const me = await this.getMe();
    const { data: thread, error } = await supabase!
      .from('dm_threads')
      .insert({})
      .select('*')
      .single();
    if (error) throw error;
    const { error: partErr } = await supabase!.from('dm_participants').insert([
      { thread_id: thread.id, user_id: me.id },
      { thread_id: thread.id, user_id: otherUserId },
    ]);
    if (partErr) throw partErr;
    notifyChatListeners();
    return {
      id: thread.id,
      otherUserId,
      updatedAt: thread.updated_at ?? new Date().toISOString(),
    };
  },

  async listPostComments(postId: string): Promise<PostComment[]> {
    if (!(await useLive()) || !isUuid(postId)) {
      return demoChat.listPostComments(postId);
    }
    try {
      const { data, error } = await supabase!.rpc('list_post_comments', {
        p_post_id: postId,
        p_limit: 100,
      });
      if (!error && Array.isArray(data)) {
        return data.map((row: any) => mapPostCommentRow(row));
      }
    } catch {
      // fall through
    }
    const { data, error } = await supabase!
      .from('post_comments')
      .select('*')
      .eq('post_id', postId)
      .order('created_at', { ascending: true })
      .limit(100);
    if (error) {
      if (/does not exist|relation/i.test(error.message || '')) return [];
      throw error;
    }
    const authorIds = [
      ...new Set((data ?? []).map((r: any) => r.author_id as string)),
    ];
    const profiles = await Promise.all(
      authorIds.map((id) => this.getProfile(id)),
    );
    const byId = new Map(profiles.filter(Boolean).map((p) => [p!.id, p!]));
    return (data ?? []).map((row: any) => ({
      id: row.id,
      postId: row.post_id,
      authorId: row.author_id,
      body: row.body,
      createdAt: row.created_at,
      author: byId.get(row.author_id) ?? null,
    }));
  },

  async addPostComment(postId: string, body: string): Promise<PostComment> {
    const cleaned = body.trim();
    if (!cleaned) throw new Error('Comment cannot be empty');
    if (!(await useLive()) || !isUuid(postId)) {
      return demoChat.addPostComment(postId, cleaned);
    }
    const { data, error } = await supabase!.rpc('add_post_comment', {
      p_post_id: postId,
      p_body: cleaned,
    });
    if (error) throw error;
    const me = await this.getMe();
    notifyChatListeners();
    return {
      id: data.id ?? data?.id,
      postId: data.post_id ?? postId,
      authorId: data.author_id ?? me.id,
      body: data.body ?? cleaned,
      createdAt: data.created_at ?? new Date().toISOString(),
      author: me,
    };
  },

  async deletePostComment(commentId: string): Promise<void> {
    if (!(await useLive()) || !isUuid(commentId)) {
      await demoChat.deletePostComment(commentId);
      return;
    }
    const { error } = await supabase!.rpc('delete_post_comment', {
      p_comment_id: commentId,
    });
    if (error) throw error;
    notifyChatListeners();
  },

  async setPostCommentsDisabled(
    postId: string,
    disabled: boolean,
  ): Promise<void> {
    if (!(await useLive()) || !isUuid(postId)) {
      await demoChat.setPostCommentsDisabled(postId, disabled);
      return;
    }
    const { error } = await supabase!.rpc('set_post_comments_disabled', {
      p_post_id: postId,
      p_disabled: disabled,
    });
    if (error) {
      const { error: upErr } = await supabase!
        .from('posts')
        .update({ comments_disabled: disabled })
        .eq('id', postId);
      if (upErr) throw error;
    }
    notifyChatListeners();
  },

  async createPoll(question: string, options: string[]) {
    if (!(await useLive())) return demoChat.createPoll(question, options);
    const me = await this.getMe();
    const { data: poll, error } = await supabase!
      .from('polls')
      .insert({ question, created_by: me.id })
      .select('*')
      .single();
    if (error) throw error;
    const opts = options.map((label, i) => ({
      poll_id: poll.id,
      label,
      sort_order: i,
    }));
    const { data: created } = await supabase!.from('poll_options').insert(opts).select('*');
    return {
      id: poll.id,
      question,
      options: (created ?? []).map((o: any) => ({ id: o.id, label: o.label, votes: 0 })),
      myVoteOptionId: null,
    } as PollData;
  },

  async getPoll(pollId: string) {
    if (!(await useLive())) return demoChat.getPoll(pollId);
    const { data: poll } = await supabase!.from('polls').select('*').eq('id', pollId).maybeSingle();
    if (!poll) return null;
    const { data: options } = await supabase!
      .from('poll_options')
      .select('*')
      .eq('poll_id', pollId)
      .order('sort_order');
    const { data: votes } = await supabase!.from('poll_votes').select('*').eq('poll_id', pollId);
    const me = await this.getMe();
    const my = votes?.find((v: any) => v.user_id === me.id);
    return {
      id: poll.id,
      question: poll.question,
      options: (options ?? []).map((o: any) => ({
        id: o.id,
        label: o.label,
        votes: (votes ?? []).filter((v: any) => v.option_id === o.id).length,
      })),
      myVoteOptionId: my?.option_id ?? null,
    } as PollData;
  },

  async votePoll(pollId: string, optionId: string) {
    if (!(await useLive())) return demoChat.votePoll(pollId, optionId);
    const me = await this.getMe();
    await supabase!.from('poll_votes').upsert({
      poll_id: pollId,
      option_id: optionId,
      user_id: me.id,
    });
  },

  async createTentativeTrip(
    input: import('../../data/chatTypes').CreateTentativeTripInput,
  ): Promise<ChatTrip> {
    const liveInvitees = input.inviteeIds.filter(isUuid);
    const demoInvitees = input.inviteeIds.filter((id) => !isUuid(id));
    const dateLabel =
      input.dateLabel ||
      shortWeekdayRange(input.dateStart, input.dateEnd, '') ||
      null;

    if (!(await useLive()) || !supabase) {
      return demoChat.createTentativeTrip({
        ...input,
        dateLabel,
        inviteeIds: input.inviteeIds,
      });
    }

    const { data, error } = await supabase.rpc('create_tentative_trip', {
      p_destination_city: input.destinationCity,
      p_destination_country: input.destinationCountry,
      p_latitude: input.latitude ?? null,
      p_longitude: input.longitude ?? null,
      p_date_start: input.dateStart,
      p_date_end: input.dateEnd,
      p_date_label: dateLabel,
      p_description: input.description ?? null,
      p_max_members: input.maxMembers ?? null,
      p_invitee_ids: liveInvitees,
    });
    if (error) throw error;
    const tripId = (data as any)?.trip_id as string;
    let channelId = (data as any)?.channel_id as string | undefined;
    if (isUuid(tripId)) {
      const { data: ensured } = await supabase.rpc('ensure_trip_channel', {
        p_trip_id: tripId,
      });
      if (ensured) channelId = ensured as string;
    }
    let trip = await this.getTrip(tripId);
    if (!trip) throw new Error('Draft trip created but not found');
    if (channelId && !trip.channelId) trip = { ...trip, channelId };
    if (demoInvitees.length) {
      await demoChat.attachPendingInvites(
        tripId,
        demoInvitees,
        trip.destinationCity,
      );
      trip = {
        ...trip,
        pendingInviteeIds: [
          ...new Set([...(trip.pendingInviteeIds ?? []), ...demoInvitees]),
        ],
      };
    }
    await demoChat.mirrorLiveTrip(trip);
    invalidateMyTripChannelsCache();
    return trip;
  },

  async updateTentativeTrip(
    tripId: string,
    input: import('../../data/chatTypes').CreateTentativeTripInput,
  ): Promise<ChatTrip> {
    const liveInvitees = input.inviteeIds.filter(isUuid);
    const dateLabel =
      input.dateLabel ||
      shortWeekdayRange(input.dateStart, input.dateEnd, '') ||
      null;

    if (!(await useLive()) || !supabase || !isUuid(tripId)) {
      return demoChat.updateTentativeTrip(tripId, {
        ...input,
        dateLabel,
      });
    }

    const { error } = await supabase.rpc('update_tentative_trip', {
      p_trip_id: tripId,
      p_destination_city: input.destinationCity,
      p_destination_country: input.destinationCountry,
      p_latitude: input.latitude ?? null,
      p_longitude: input.longitude ?? null,
      p_date_start: input.dateStart,
      p_date_end: input.dateEnd,
      p_date_label: dateLabel,
      p_description: input.description ?? null,
      p_max_members: input.maxMembers ?? null,
      p_invitee_ids: liveInvitees,
    });
    if (error) throw error;
    const trip = await this.getTrip(tripId);
    if (!trip) throw new Error('Draft trip not found');
    await demoChat.mirrorLiveTrip(trip);
    return trip;
  },

  async listMyTentativeTrips(): Promise<ChatTrip[]> {
    if ((await useLive()) && supabase) {
      try {
        const { data, error } = await supabase.rpc('list_my_tentative_trips');
        if (!error && Array.isArray(data)) {
          return data.map((row: any) => mapTripFeedRow(row));
        }
      } catch {
        // fall through
      }
    }
    return demoChat.listMyTentativeTrips();
  },

  async publishTentativeTrip(
    input: import('../../data/chatTypes').PublishTentativeTripInput,
  ): Promise<ChatTrip> {
    const liveInvitees = input.inviteeIds.filter(isUuid);
    if (!(await useLive()) || !supabase || !isUuid(input.tripId)) {
      return demoChat.publishTentativeTrip(input);
    }
    const { error } = await supabase.rpc('publish_tentative_trip', {
      p_trip_id: input.tripId,
      p_open_to_join: input.openToJoin,
      p_max_members: input.maxMembers ?? null,
      p_notify_friends: input.notifyFriends,
      p_invitee_ids: liveInvitees,
      p_feed_visibility: input.feedVisibility ?? 'friends',
    });
    if (error) throw error;
    const trip = await this.getTrip(input.tripId);
    if (!trip) throw new Error('Published trip not found');
    await demoChat.mirrorLiveTrip(trip);
    invalidateMyTripChannelsCache();
    try {
      const { logTripCreated } = await import('../analytics/conversionEvents');
      logTripCreated(trip.destinationCity);
    } catch {
      // ignore
    }
    return trip;
  },

  async createTrip(input: CreateTripInput): Promise<ChatTrip> {
    // Non-UUID invitees or offline → demo create (hybrid-safe)
    const liveInvitees = input.inviteeIds.filter(isUuid);
    const demoInvitees = input.inviteeIds.filter((id) => !isUuid(id));

    if (!(await useLive())) {
      const demoTrip = await demoChat.createTrip(input);
      try {
        const { logTripCreated } = await import('../analytics/conversionEvents');
        logTripCreated(demoTrip.destinationCity);
      } catch {
        // analytics must never block trip create
      }
      return demoTrip;
    }

    const dateLabel =
      input.dateLabel ||
      shortWeekdayRange(input.dateStart, input.dateEnd, '') ||
      null;

    const { data, error } = await supabase!.rpc('create_trip', {
      p_destination_city: input.destinationCity,
      p_destination_country: input.destinationCountry,
      p_latitude: input.latitude ?? null,
      p_longitude: input.longitude ?? null,
      p_date_start: input.dateStart ?? null,
      p_date_end: input.dateEnd ?? null,
      p_date_label: dateLabel,
      p_description: input.description ?? null,
      p_open_to_join: input.openToJoin,
      p_max_members: input.maxMembers ?? null,
      p_invitee_ids: liveInvitees,
      p_notify_friends: input.notifyFriends,
      p_feed_visibility: input.feedVisibility ?? 'friends',
    });
    if (error) throw error;

    const tripId = (data as any)?.trip_id as string;
    let channelId = (data as any)?.channel_id as string | undefined;
    // Ensure chat channel exists + named even if older create_trip omitted it
    if (isUuid(tripId)) {
      const { data: ensured } = await supabase!.rpc('ensure_trip_channel', {
        p_trip_id: tripId,
      });
      if (ensured) channelId = ensured as string;
    }

    let trip = await this.getTrip(tripId);
    if (!trip) throw new Error('Trip created but not found');
    if (channelId && !trip.channelId) {
      trip = { ...trip, channelId };
    }

    // Demo-directory friends can't hit Supabase UUID invites — record local pending + notifs
    if (demoInvitees.length) {
      await demoChat.attachPendingInvites(
        tripId,
        demoInvitees,
        trip.destinationCity,
      );
      trip = {
        ...trip,
        pendingInviteeIds: [
          ...new Set([...(trip.pendingInviteeIds ?? []), ...demoInvitees]),
        ],
      };
    }

    // Mirror into demo so Messages sidebar always lists this trip chat
    await demoChat.mirrorLiveTrip(trip);
    invalidateMyTripChannelsCache();
    try {
      const { logTripCreated } = await import('../analytics/conversionEvents');
      logTripCreated(trip.destinationCity);
    } catch {
      // analytics must never block trip create
    }
    return trip;
  },

  async inviteToTrip(tripId: string, inviteeId: string) {
    // Live UUID friends → Supabase; always also record demo pending for hybrid friends.
    if ((await useLive()) && isUuid(tripId) && isUuid(inviteeId)) {
      const { error } = await supabase!.rpc('invite_to_trip', {
        p_trip_id: tripId,
        p_invitee_id: inviteeId,
      });
      if (error) throw error;
    }
    await demoChat.inviteToTrip(tripId, inviteeId);
  },

  async uninviteFromTrip(tripId: string, inviteeId: string) {
    if ((await useLive()) && isUuid(tripId) && isUuid(inviteeId)) {
      const { error } = await supabase!.rpc('cancel_trip_invite', {
        p_trip_id: tripId,
        p_invitee_id: inviteeId,
      });
      if (error) throw error;
    }
    await demoChat.uninviteFromTrip(tripId, inviteeId);
  },

  async confirmTrip(tripId: string) {
    let liveOk = false;
    if ((await useLive()) && isUuid(tripId)) {
      const { error } = await supabase!.rpc('confirm_trip', {
        p_trip_id: tripId,
      });
      if (error) throw error;
      liveOk = true;
      // Keep explorer score accurate even if SQL lookups lag the client catalog.
      try {
        const me = await this.getMe();
        const trips = await this.listExplorerTripsForUser(me.id);
        const miles = Math.max(
          0,
          Math.round(
            computeExplorerScoreMiles({
              homeUniversity: me.homeUniversity,
              studyAbroadProgram: me.studyAbroadProgram,
              hostCity: me.hostCity,
              hostCountry: me.hostCountry,
              trips,
            }),
          ),
        );
        await supabase!
          .from('profiles')
          .update({ explorer_score_miles: miles })
          .eq('id', me.id);
      } catch {
        // non-fatal
      }
    }
    await demoChat.confirmTrip(tripId);
    if (liveOk) demoChat.notify();
  },

  async getPassport(userId: string): Promise<PassportData> {
    let result: PassportData = { unlocks: [], cities: [] };

    if ((await useLive()) && isUuid(userId)) {
      // Ensure host city only for self — other profiles just need the read RPC.
      const mePromise = this.getMe().catch(() => null);
      try {
        const meEarly = await mePromise;
        if (meEarly?.id === userId) {
          await supabase!.rpc('passport_ensure_host_city', {
            p_user_id: userId,
          });
        }
      } catch {
        // optional
      }
      try {
        const { data, error } = await supabase!.rpc('get_passport', {
          p_user_id: userId,
        });
        if (!error && data) {
          result = mapPassportPayload(data);
        }
      } catch {
        // fall through to client ensure
      }

      const me = (await mePromise) ?? (await this.getMe());
      const profile =
        userId === me.id ? me : await this.getProfile(userId);

      if (profile?.hostCity?.trim()) {
        // Persist when RPC/ensure failed or returned empty for own profile
        if (userId === me.id) {
          const missingCity = !result.cities.some(
            (c) =>
              c.cityName.toLowerCase() === profile.hostCity!.trim().toLowerCase(),
          );
          const key = countryKeyFromName(profile.hostCountry);
          const missingStamp =
            Boolean(key) &&
            !result.unlocks.some((u) => u.countryKey === key);
          if (missingCity || missingStamp) {
            try {
              await persistHostPassportDirect(
                userId,
                profile.hostCity,
                profile.hostCountry,
              );
              const { data } = await supabase!.rpc('get_passport', {
                p_user_id: userId,
              });
              if (data) {
                result = mapPassportPayload(data);
              }
            } catch {
              // client-side merge below still shows host city/stamp
            }
          }
        }

        const unlocks: StoredUnlock[] = result.unlocks.map((u) => ({
          ...u,
          userId,
        }));
        const cities: StoredCity[] = result.cities.map((c) => ({
          ...c,
          userId,
        }));
        ensureHostCity({
          unlocks,
          cities,
          userId,
          hostCity: profile.hostCity,
          hostCountry: profile.hostCountry,
        });
        result = passportForUser(userId, unlocks, cities);
      }

      // Live path: never fall back to another user's / seed passport
      return result;
    }

    return demoChat.getPassport(userId);
  },

  async reorderPassportCities(cityIds: string[]): Promise<void> {
    if ((await useLive()) && cityIds.every(isUuid)) {
      const { error } = await supabase!.rpc('reorder_passport_cities', {
        p_city_ids: cityIds,
      });
      if (error) throw error;
      // Silent — never notifyChatListeners (profile/feed reload storms).
      return;
    }
    await demoChat.reorderPassportCities(cityIds);
  },

  async addPassportCity(input: {
    cityName: string;
    countryName: string;
    latitude?: number | null;
    longitude?: number | null;
  }): Promise<PassportCityRank> {
    if (await useLive()) {
      try {
        const { data, error } = await supabase!.rpc('add_passport_city', {
          p_city: input.cityName,
          p_country: input.countryName,
          p_lat: input.latitude ?? null,
          p_lng: input.longitude ?? null,
        });
        if (!error && data) {
          demoChat.notify();
          return {
            id: data.id,
            cityName: data.city_name,
            countryName: data.country_name ?? '',
            sortOrder: data.sort_order ?? 0,
            source: data.source,
            tripId: data.trip_id ?? null,
            latitude: data.latitude ?? null,
            longitude: data.longitude ?? null,
          };
        }
      } catch {
        // fall through
      }
    }
    return demoChat.addPassportCity(input);
  },

  async unconfirmTrip(tripId: string) {
    if ((await useLive()) && isUuid(tripId)) {
      const { error } = await supabase!.rpc('unconfirm_trip', {
        p_trip_id: tripId,
      });
      if (error) {
        // Fallback if RPC missing / RLS: direct host update
        const me = await this.getMe();
        const { error: updateError } = await supabase!
          .from('trips')
          .update({ status: 'planning' })
          .eq('id', tripId)
          .eq('owner_id', me.id);
        if (updateError) {
          throw new Error(
            error.message ||
              updateError.message ||
              'Could not unlock trip. Run 007_unconfirm_trip.sql in Supabase.',
          );
        }
      }
    }
    await demoChat.unconfirmTrip(tripId);
    demoChat.notify();
  },

  async setTripOpenToJoin(tripId: string, open: boolean) {
    let liveOk = false;
    if ((await useLive()) && isUuid(tripId)) {
      const { error } = await supabase!.rpc('set_trip_open_to_join', {
        p_trip_id: tripId,
        p_open: open,
      });
      if (error) throw error;
      liveOk = true;
    }
    await demoChat.setTripOpenToJoin(tripId, open);
    if (liveOk) demoChat.notify();
  },

  async setTripFeedVisibility(
    tripId: string,
    visibility: import('../../data/chatTypes').TripFeedVisibility,
  ) {
    const vis = visibility === 'anyone' ? 'anyone' : 'friends';
    let liveOk = false;
    if ((await useLive()) && isUuid(tripId)) {
      const { error } = await supabase!.rpc('set_trip_feed_visibility', {
        p_trip_id: tripId,
        p_visibility: vis,
      });
      if (error) throw error;
      liveOk = true;
    }
    await demoChat.setTripFeedVisibility(tripId, vis);
    if (liveOk) demoChat.notify();
  },

  async respondTripInvite(inviteId: string, accept: boolean) {
    if (!(await useLive()) || !isUuid(inviteId)) {
      return demoChat.respondTripInvite(inviteId, accept);
    }
    const { error } = await supabase!.rpc('respond_trip_invite', {
      p_invite_id: inviteId,
      p_accept: accept,
    });
    if (error) throw error;
    invalidateMyTripChannelsCache();
    demoChat.notify();
  },

  /** Host accepts or declines an open-to-join request. */
  async respondTripJoinRequest(requestId: string, accept: boolean) {
    if (!(await useLive()) || !isUuid(requestId)) {
      return demoChat.respondTripJoinRequest(requestId, accept);
    }
    const { error } = await supabase!.rpc('respond_trip_join_request', {
      p_request_id: requestId,
      p_accept: accept,
    });
    if (error) throw error;
    invalidateMyTripChannelsCache();
    demoChat.notify();
  },

  /** Pending join requests for a trip (host manage UI). */
  async listTripJoinRequests(
    tripId: string,
  ): Promise<Array<{ id: string; requesterId: string; status: string }>> {
    if (!(await useLive()) || !isUuid(tripId)) {
      return demoChat.listTripJoinRequests(tripId);
    }
    const { data, error } = await supabase!
      .from('trip_join_requests')
      .select('id, requester_id, status')
      .eq('trip_id', tripId)
      .eq('status', 'pending')
      .order('created_at', { ascending: false });
    if (error) throw error;
    return (data ?? []).map((r: any) => ({
      id: r.id as string,
      requesterId: r.requester_id as string,
      status: r.status as string,
    }));
  },

  /** Count of pending join requests (for confirm-trip warning). */
  async countPendingJoinRequests(tripId: string): Promise<number> {
    const rows = await this.listTripJoinRequests(tripId);
    return rows.length;
  },

  async removeTripMember(tripId: string, userId: string) {
    if ((await useLive()) && isUuid(tripId) && isUuid(userId)) {
      const { error } = await supabase!.rpc('remove_trip_member', {
        p_trip_id: tripId,
        p_user_id: userId,
      });
      if (error) throw error;
    }
    await demoChat.removeTripMember(tripId, userId);
    invalidateMyTripChannelsCache();
    demoChat.notify();
  },

  async listMyTripChannels(): Promise<TripChannel[]> {
    // Share one in-flight load; short TTL stops render/subscribe storms.
    const now = Date.now();
    if (
      listMyTripChannelsCache &&
      now - listMyTripChannelsCache.at < LIST_MY_TRIP_CHANNELS_TTL_MS
    ) {
      return listMyTripChannelsCache.value;
    }
    if (listMyTripChannelsInflight) return listMyTripChannelsInflight;

    listMyTripChannelsInflight = (async () => {
      try {
        const result = await this._listMyTripChannelsUncached();
        listMyTripChannelsCache = { at: Date.now(), value: result };
        return result;
      } finally {
        listMyTripChannelsInflight = null;
      }
    })();
    return listMyTripChannelsInflight;
  },

  async _listMyTripChannelsUncached(): Promise<TripChannel[]> {
    const demo = await demoChat.listMyTripChannels();
    if (!(await useLive())) return demo;

    const me = await this.getMe();
    const { data: memberships, error: memErr } = await supabase!
      .from('trip_members')
      .select('trip_id')
      .eq('user_id', me.id);
    if (memErr) throw memErr;
    const tripIds = (memberships ?? []).map((r: any) => r.trip_id as string);
    if (!tripIds.length) {
      return demo.map((d) => ({
        ...d,
        name: tripChatTitle(d.destinationCity, d.destinationCountry),
      }));
    }

    // Batch trips + channels (no per-trip GET/PATCH storm).
    const [{ data: tripRows }, { data: channelRows }] = await Promise.all([
      supabase!
        .from('trips')
        .select('id, destination_city, destination_country')
        .in('id', tripIds),
      supabase!
        .from('channels')
        .select('id, trip_id, name')
        .eq('slug', 'trip')
        .in('trip_id', tripIds),
    ]);

    const tripById = new Map(
      (tripRows ?? []).map((t: any) => [t.id as string, t]),
    );
    const channelByTrip = new Map(
      (channelRows ?? []).map((c: any) => [c.trip_id as string, c]),
    );

    // Ensure missing channels once (RPC also renames) — never PATCH from list.
    const missing = tripIds.filter((id) => !channelByTrip.has(id));
    if (missing.length) {
      await mapPool(missing, 4, async (tripId) => {
        try {
          const { data: ensured } = await supabase!.rpc('ensure_trip_channel', {
            p_trip_id: tripId,
          });
          if (ensured) {
            channelByTrip.set(tripId, {
              id: ensured,
              trip_id: tripId,
              name: null,
            });
          }
        } catch {
          // RPC may be unavailable in demo / older envs
        }
      });
    }

    const live: TripChannel[] = [];
    for (const tripId of tripIds) {
      const tripRow = tripById.get(tripId);
      const channel = channelByTrip.get(tripId);
      let city =
        (tripRow?.destination_city as string | undefined)?.trim() ?? '';
      let country =
        (tripRow?.destination_country as string | undefined)?.trim() ?? '';

      if (!city && typeof channel?.name === 'string') {
        const raw = channel.name.replace(/\s+trip$/i, '').trim();
        if (raw && !/^trip$/i.test(raw)) {
          const parts = raw.split(',').map((s: string) => s.trim());
          city = parts[0] ?? raw;
          country = parts.slice(1).join(', ');
        }
      }

      const id = channel?.id as string | undefined;
      if (!id) continue;

      live.push({
        id,
        tripId,
        name: tripChatTitle(city, country),
        destinationCity: city || 'Trip',
        destinationCountry: country,
      });
    }

    const seen = new Set(live.map((c) => c.tripId));
    for (const d of demo) {
      if (!seen.has(d.tripId)) {
        live.push({
          ...d,
          name: tripChatTitle(d.destinationCity, d.destinationCountry),
        });
      }
    }
    return live;
  },

  async suggestTripInvitees(): Promise<ChatProfile[]> {
    if (!(await useLive())) return demoChat.suggestTripInvitees();
    const me = await this.getMe();
    const { data } = await supabase!
      .from('friendships')
      .select('friend_id')
      .eq('user_id', me.id);
    const ids = (data ?? [])
      .map((r: any) => r.friend_id as string)
      .filter((id) => isUuid(id) && id !== me.id);
    const profiles = await Promise.all(ids.map((id) => this.getProfile(id)));
    return profiles.filter(Boolean) as ChatProfile[];
  },

  async resolveTripInviteToken(token: string): Promise<ChatTrip | null> {
    if (!(await useLive())) return demoChat.resolveTripInviteToken(token);
    const { data: tripId, error } = await supabase!.rpc(
      'resolve_trip_invite_token',
      { p_token: token },
    );
    if (error || !tripId) {
      return demoChat.resolveTripInviteToken(token);
    }
    return this.getTrip(tripId as string);
  },

  /** Join via shared invite link token (adds caller as member). */
  async joinTripViaInviteToken(token: string): Promise<ChatTrip | null> {
    const trimmed = token.trim();
    if (!trimmed || trimmed === 'preview') return null;
    if (!(await useLive())) {
      return demoChat.joinTripViaInviteToken(trimmed);
    }
    const { data: tripId, error } = await supabase!.rpc(
      'join_trip_via_invite_token',
      { p_token: trimmed },
    );
    if (error) throw error;
    invalidateMyTripChannelsCache();
    notifyChatListeners();
    return tripId ? this.getTrip(tripId as string) : null;
  },

  tripInviteLink(trip: ChatTrip): string {
    return tripInviteShareUrl(trip);
  },

  async searchInstitutions(
    q: string,
    limit = 20,
  ): Promise<CatalogInstitution[]> {
    if (!(await useLive())) {
      return searchInstitutionsLocal(q, limit);
    }
    try {
      const { data, error } = await supabase!.rpc('search_institutions', {
        q,
        lim: limit,
      });
      if (error || !data?.length) return searchInstitutionsLocal(q, limit);
      return (data as any[]).map((row) => ({
        slug: row.slug,
        name: row.name,
        country: row.country ?? '',
        state: row.state,
        domains: row.domains ?? [],
        website: row.website,
        logo_url: row.logo_url,
        accent_hex: row.accent_hex ?? '#175864',
        kind: row.kind ?? 'university',
        id: row.id,
      }));
    } catch {
      return searchInstitutionsLocal(q, limit);
    }
  },

  async listStudyPrograms() {
    // Never materialize the full bundled catalog as pins — map/search use
    // indexed local lookups. This RPC is only for remote custom programs.
    if (!(await useLive()) || !supabase) return [];
    try {
      const { data, error } = await supabase.rpc('list_study_programs');
      if (error || !data?.length) return [];
      return (data as any[]).map((row) =>
        programToPin({
          slug: row.slug,
          name: row.name,
          short_name: row.short_name,
          provider: row.provider ?? '',
          city: row.city,
          country: row.country,
          latitude: row.latitude,
          longitude: row.longitude,
          address: row.address,
          domains: row.domains ?? [],
          logo_url: row.logo_url,
          accent_hex: row.accent_hex ?? '#175864',
          id: row.id,
        }),
      );
    } catch {
      return [];
    }
  },

  async searchStudyPrograms(q: string, limit = 25) {
    const needle = q.trim().toLowerCase();
    const { searchProgramsLocal } = await import('../schools/catalog');
    const local = searchProgramsLocal(q, limit);
    if (!(await useLive()) || !supabase || needle.length < 2) return local;
    try {
      const { data, error } = await supabase.rpc('search_study_programs', {
        q: q.trim(),
        lim: limit,
      });
      if (error || !Array.isArray(data)) return local;
      const remote = data as any[];
      const bySlug = new Map<string, (typeof local)[number]>();
      for (const p of local) bySlug.set(p.slug, p);
      for (const row of remote) {
        if (!row?.slug || bySlug.has(row.slug)) continue;
        bySlug.set(row.slug, {
          slug: row.slug,
          name: row.name,
          short_name: row.short_name,
          provider: row.provider ?? '',
          city: row.city,
          country: row.country,
          latitude: row.latitude,
          longitude: row.longitude,
          address: row.address,
          domains: row.domains ?? [],
          logo_url: row.logo_url,
          accent_hex: row.accent_hex ?? '#175864',
          id: row.id,
          is_active: true,
        });
      }
      return [...bySlug.values()].slice(0, limit);
    } catch {
      return local;
    }
  },

  /** Persist a user-created program so future students can pick it. */
  async upsertCustomStudyProgram(input: {
    name: string;
    city: string;
    country: string;
    latitude: number;
    longitude: number;
  }) {
    if (!(await useLive()) || !supabase) return null;
    try {
      const { data, error } = await supabase.rpc('upsert_custom_study_program', {
        p_name: input.name.trim(),
        p_city: input.city.trim(),
        p_country: input.country.trim(),
        p_latitude: input.latitude,
        p_longitude: input.longitude,
      });
      if (error) return null;
      return data;
    } catch {
      return null;
    }
  },

  resolveSchoolVisual(name: string) {
    return resolveSchoolVisualLocal({ name });
  },

  async getMySettings() {
    const {
      emptyUserSettings,
      mergeNotifPrefs,
      mergeOnboarding,
    } = await import('../social/userSettings');
    const {
      cacheFriendQuizDone,
      isFriendQuizDoneCached,
    } = await import('../social/friendQuizDoneCache');
    if (!(await useLive()) || !supabase) {
      return demoChat.getMySettings();
    }
    try {
      const { data, error } = await supabase.rpc('get_my_settings');
      if (error) throw error;
      const row = (data ?? {}) as any;
      const onboarding = mergeOnboarding(row.onboarding);
      if (onboarding.friend_quiz_done) {
        try {
          const me = await this.getMe();
          void cacheFriendQuizDone(me.id);
        } catch {
          // ignore
        }
      }
      return {
        notificationPrefs: mergeNotifPrefs(row.notification_prefs),
        onboarding,
        updatedAt:
          row.updated_at ?? new Date().toISOString(),
      };
    } catch {
      // Never treat a fetch failure as "quiz incomplete" — that re-opens
      // the questionnaire for people who already finished it.
      try {
        const me = await this.getMe();
        if (await isFriendQuizDoneCached(me.id)) {
          const empty = emptyUserSettings();
          return {
            ...empty,
            onboarding: { ...empty.onboarding, friend_quiz_done: true },
          };
        }
      } catch {
        // ignore
      }
      return emptyUserSettings();
    }
  },

  async updateMySettings(patch: {
    notificationPrefs?: Partial<
      import('../social/userSettings').UserSettings['notificationPrefs']
    >;
    onboarding?: import('../social/userSettings').OnboardingFlags;
  }) {
    const {
      mergeNotifPrefs,
      mergeOnboarding,
    } = await import('../social/userSettings');
    const { cacheFriendQuizDone } = await import(
      '../social/friendQuizDoneCache'
    );
    // Always mirror demo for hybrid / offline
    const demoNext = await demoChat.updateMySettings(patch);
    if (patch.onboarding?.friend_quiz_done) {
      try {
        const me = await this.getMe();
        await cacheFriendQuizDone(me.id);
      } catch {
        // ignore
      }
    }
    if (!(await useLive()) || !supabase) return demoNext;
    try {
      const { data, error } = await supabase.rpc('upsert_my_settings', {
        p_notification_prefs: patch.notificationPrefs
          ? patch.notificationPrefs
          : null,
        p_onboarding: patch.onboarding ? patch.onboarding : null,
      });
      if (error) throw error;
      const row = (data ?? {}) as any;
      return {
        notificationPrefs: mergeNotifPrefs(row.notification_prefs),
        onboarding: mergeOnboarding(row.onboarding),
        updatedAt: row.updated_at ?? new Date().toISOString(),
      };
    } catch {
      return demoNext;
    }
  },

  async listBlockedUsers(): Promise<ChatProfile[]> {
    if (!(await useLive())) {
      return emptyWhenLiveApp(await demoChat.listBlockedUsers(), []);
    }
    const me = await this.getMe();
    const { data, error } = await supabase!
      .from('user_blocks')
      .select('blocked_id')
      .eq('blocker_id', me.id);
    if (error) return demoChat.listBlockedUsers();
    const ids = (data ?? []).map((r: any) => r.blocked_id as string);
    const profiles = await Promise.all(ids.map((id) => this.getProfile(id)));
    return profiles.filter(Boolean) as ChatProfile[];
  },

  /**
   * People to hide from Suggested accounts: anyone you've added OR who
   * already added you. Keeps the list from feeling redundant.
   */
  async getSuggestionExcludeIds(): Promise<Set<string>> {
    const ids = new Set<string>(await this.getFriendIds());
    if (!(await useLive()) || !supabase) return ids;
    try {
      const me = await this.getMe();
      const { data } = await supabase
        .from('friendships')
        .select('user_id')
        .eq('friend_id', me.id);
      for (const row of data ?? []) {
        const id = (row as { user_id?: string }).user_id;
        if (id) ids.add(id);
      }
    } catch {
      // outbound set is still enough
    }
    return ids;
  },

  async suggestAccounts(limit = 40) {
    const { scoreSuggestedAccounts } = await import(
      '../social/suggestAccounts'
    );
    const mapRpcRow = (row: any): import('../social/suggestAccounts').SuggestedAccount => ({
      profile: mapProfile({
        id: row.user_id,
        first_name: row.first_name,
        last_name: row.last_name,
        full_name: row.full_name,
        avatar_url: row.avatar_url,
        home_university: row.home_university,
        study_abroad_program: row.study_abroad_program,
        host_city: row.host_city,
        host_country: row.host_country,
        semester: row.semester,
      }),
      score: Number(row.score) || 0,
      homeUniversity: row.home_university || '',
      studyAbroadProgram: row.study_abroad_program || '',
      reason:
        (typeof row.reason === 'string' &&
          row.reason.trim() &&
          !/school communities/i.test(row.reason)
          ? row.reason.trim()
          : null) ||
        (Number(row.shared_friends) > 0
          ? `${row.shared_friends} mutual friend${
              Number(row.shared_friends) === 1 ? '' : 's'
            }`
          : 'Suggested for you'),
    });

    const stripFriends = async <
      T extends { profile: { id: string } },
    >(
      items: T[],
    ): Promise<T[]> => {
      const exclude = await this.getSuggestionExcludeIds();
      if (exclude.size === 0) return items;
      return items.filter((x) => !exclude.has(x.profile.id));
    };

    if ((await useLive()) && supabase) {
      try {
        const { data, error } = await supabase.rpc('suggest_accounts', {
          p_limit: limit,
        });
        if (!error && Array.isArray(data)) {
          let live: import('../social/suggestAccounts').SuggestedAccount[] =
            await stripFriends(data.map(mapRpcRow));

          // RPC already ranks by relevance (program / host / home / mutuals).
          // Do not force "New on Abroadster" to the top — that buried stronger matches.

          if (live.length >= Math.min(8, limit) || !allowDemoSeedMerge()) {
            return live;
          }
          // Dev/hybrid: top up thin live lists with seeded demo people
          const demo = await stripFriends(
            await demoChat.suggestAccounts(limit, scoreSuggestedAccounts),
          );
          const seen = new Set(live.map((x) => x.profile.id));
          for (const d of demo) {
            if (seen.has(d.profile.id)) continue;
            live.push(d);
            seen.add(d.profile.id);
            if (live.length >= limit) break;
          }
          return live;
        }
      } catch {
        // fall through to client scorer
      }

      // RPC missing/failed — score a bounded recent slice (never full table).
      try {
        const me = await this.getMe();
        const friendIds = await this.getSuggestionExcludeIds();
        const { data: recent } = await supabase
          .from('profiles')
          .select('*')
          .neq('id', me.id)
          .order('created_at', { ascending: false })
          .limit(Math.max(limit * 3, 60));
        const profiles = (recent ?? []).map(mapProfile);
        const profilesById = new Map(profiles.map((p) => [p.id, p]));
        const liveScored = scoreSuggestedAccounts({
          me,
          candidates: profiles,
          friendIds,
          profilesById,
          limit,
        });
        if (liveScored.length > 0 || !allowDemoSeedMerge()) {
          return liveScored;
        }
      } catch {
        // fall through
      }
    }
    return stripFriends(
      await demoChat.suggestAccounts(limit, scoreSuggestedAccounts),
    );
  },

  async saveMatchPreferences(input: {
    semester: string;
    friendsKnownCount: number;
    travelBucket: Array<{
      cityName: string;
      countryName?: string | null;
      latitude?: number | null;
      longitude?: number | null;
    }>;
  }) {
    const semester = input.semester.trim();
    const known = Math.max(
      0,
      Math.min(30, Math.round(Number(input.friendsKnownCount) || 0)),
    );
    const bucket = (input.travelBucket || [])
      .map((c) => ({
        cityName: (c.cityName || '').trim(),
        countryName: c.countryName ?? null,
        latitude: typeof c.latitude === 'number' ? c.latitude : null,
        longitude: typeof c.longitude === 'number' ? c.longitude : null,
      }))
      .filter((c) => c.cityName.length > 0)
      .slice(0, 5);

    if (!(await useLive()) || !supabase) {
      return demoChat.saveMatchPreferences({
        semester,
        friendsKnownCount: known,
        travelBucket: bucket,
      });
    }

    const payload = bucket.map((c) => ({
      city_name: c.cityName,
      country_name: c.countryName,
      latitude: c.latitude,
      longitude: c.longitude,
    }));

    try {
      const { error } = await supabase.rpc('save_match_preferences', {
        p_semester: semester,
        p_friends_known: known,
        p_travel_bucket: payload,
      });
      if (error) throw error;
    } catch {
      // RPC missing — write columns directly
      const me = await this.getMe();
      const { error } = await supabase
        .from('profiles')
        .update({
          semester,
          friends_known_count: known,
          travel_bucket: payload,
        })
        .eq('id', me.id);
      if (error) throw error;
    }

    clearCachedMe();
    return this.getMe();
  },

  async matchFriendCandidates(limit = 60) {
    const { scoreFriendMatches } = await import('../social/friendMatch');
    const mapRpcRow = (
      row: any,
    ): import('../social/friendMatch').FriendMatchCandidate => ({
      profile: mapProfile({
        id: row.user_id,
        first_name: row.first_name,
        last_name: row.last_name,
        full_name: row.full_name,
        avatar_url: row.avatar_url,
        home_university: row.home_university,
        study_abroad_program: row.study_abroad_program,
        host_city: row.host_city,
        host_country: row.host_country,
        semester: row.semester,
        friends_known_count: row.friends_known_count,
      }),
      score: Number(row.score) || 0,
      homeUniversity: row.home_university || '',
      studyAbroadProgram: row.study_abroad_program || '',
      reason:
        (typeof row.reason === 'string' && row.reason.trim()) ||
        'Suggested for you',
    });

    if ((await useLive()) && supabase) {
      try {
        const { data, error } = await supabase.rpc('match_friend_candidates', {
          p_limit: limit,
        });
        if (!error && Array.isArray(data)) {
          const { isSuggestExcluded } = await import(
            '../social/abroadsterOfficial'
          );
          const exclude = await this.getSuggestionExcludeIds();
          let live = data
            .map(mapRpcRow)
            .filter(
              (c) =>
                !exclude.has(c.profile.id) &&
                !isSuggestExcluded(c.profile.id, c.profile.fullName),
            );
          // Always fill up to `limit` so notifications "See more" has real pages
          // (previously stopped topping up at 8, so users only saw ~3 more).
          if (live.length < limit) {
            try {
              const me = await this.getMe();
              const mySemester = (me.semester || '').trim().toLowerCase();
              const extra = await this.suggestAccounts(
                Math.max(limit, 24),
              );
              const seen = new Set(live.map((x) => x.profile.id));
              const pushExtra = (semesterOnly: boolean) => {
                for (const e of extra) {
                  if (live.length >= limit) break;
                  if (seen.has(e.profile.id) || exclude.has(e.profile.id)) {
                    continue;
                  }
                  if (isSuggestExcluded(e.profile.id, e.profile.fullName)) {
                    continue;
                  }
                  if (
                    semesterOnly &&
                    mySemester &&
                    (e.profile.semester || '').trim().toLowerCase() !==
                      mySemester
                  ) {
                    continue;
                  }
                  live.push({
                    profile: e.profile,
                    score: Math.max(1, Number(e.score) || 1),
                    homeUniversity: e.homeUniversity,
                    studyAbroadProgram: e.studyAbroadProgram,
                    reason: e.reason || 'Suggested for you',
                  });
                  seen.add(e.profile.id);
                }
              };
              // Prefer same-semester, then fill with anyone so pages aren't empty.
              pushExtra(true);
              if (live.length < limit) pushExtra(false);
            } catch {
              // keep RPC rows
            }
          }
          if (live.length >= Math.min(8, limit) || !allowDemoSeedMerge()) {
            const { diversifyMatchTail } = await import(
              '../social/friendMatch'
            );
            return diversifyMatchTail(live, 6).slice(0, limit);
          }
          const demo = await demoChat.matchFriendCandidates(
            limit,
            scoreFriendMatches,
          );
          const seen = new Set(live.map((x) => x.profile.id));
          for (const d of demo) {
            if (seen.has(d.profile.id) || exclude.has(d.profile.id)) continue;
            live.push(d);
            seen.add(d.profile.id);
            if (live.length >= limit) break;
          }
          const { diversifyMatchTail } = await import(
            '../social/friendMatch'
          );
          return diversifyMatchTail(live, 6).slice(0, limit);
        }
      } catch {
        // fall through
      }

      try {
        const me = await this.getMe();
        const friendIds = await this.getFriendIds();
        const blocked = await this.listBlockedEitherIds();
        const { data: recent } = await supabase
          .from('profiles')
          .select('*')
          .neq('id', me.id)
          .order('created_at', { ascending: false })
          .limit(Math.max(limit * 4, 80));
        const profiles = (recent ?? []).map(mapProfile);
        const ids = profiles.map((p) => p.id);
        let myAboutYouTags: string[] = [];
        let myAboutYouCities: string[] = [];
        const candidateAboutYouTags = new Map<string, string[]>();
        const candidateAboutYouCities = new Map<string, string[]>();
        try {
          const { data: ayRows } = await supabase
            .from('about_you_posts')
            .select('user_id, tags, cities')
            .in('user_id', [me.id, ...ids].slice(0, 200));
          for (const row of ayRows ?? []) {
            const uid = String((row as any).user_id || '');
            const tags = Array.isArray((row as any).tags)
              ? (row as any).tags.map(String)
              : [];
            const cities = Array.isArray((row as any).cities)
              ? (row as any).cities
                  .map((c: any) => String(c?.name || '').trim())
                  .filter(Boolean)
              : [];
            if (uid === me.id) {
              myAboutYouTags = tags;
              myAboutYouCities = cities;
            } else if (uid) {
              candidateAboutYouTags.set(uid, tags);
              candidateAboutYouCities.set(uid, cities);
            }
          }
        } catch {
          // About You optional for client fallback
        }
        const { diversifyMatchTail } = await import('../social/friendMatch');
        return diversifyMatchTail(
          scoreFriendMatches({
            me,
            myBucket: me.travelBucket ?? [],
            candidates: profiles,
            friendIds,
            blockedIds: blocked,
            myAboutYouTags,
            myAboutYouCities,
            candidateAboutYouTags,
            candidateAboutYouCities,
            limit,
          }),
          6,
        ).slice(0, limit);
      } catch {
        // fall through
      }
    }

    const { diversifyMatchTail } = await import('../social/friendMatch');
    return diversifyMatchTail(
      await demoChat.matchFriendCandidates(limit, scoreFriendMatches),
      6,
    ).slice(0, limit);
  },
};

function mapTripFeedRow(row: any): ChatTrip {
  const ownerId = (row.owner_id ?? row.ownerId) as string;
  const memberIds = [
    ...new Set([
      ...normalizeMemberIds(row.member_ids ?? row.memberIds),
      ...(ownerId ? [ownerId] : []),
    ]),
  ];
  const feedVisRaw = String(
    row.feed_visibility ?? row.feedVisibility ?? 'friends',
  ).toLowerCase();
  return {
    id: row.id,
    ownerId,
    status: row.status,
    openToJoin: Boolean(row.open_to_join ?? row.openToJoin),
    feedVisibility: feedVisRaw === 'anyone' ? 'anyone' : 'friends',
    destinationCity: row.destination_city ?? row.destinationCity,
    destinationCountry: row.destination_country ?? row.destinationCountry,
    dateLabel: row.date_label ?? row.dateLabel ?? '',
    dateStart: row.date_start ?? row.dateStart ?? null,
    dateEnd: row.date_end ?? row.dateEnd ?? null,
    leavingTime: row.leaving_time ?? row.leavingTime ?? null,
    memberIds,
    myJoinStatus: row.my_join_status ?? row.myJoinStatus ?? null,
    albumId: row.album_id ?? row.albumId ?? null,
    isFollowingAlbum: Boolean(row.is_following_album ?? row.isFollowingAlbum),
    albumPreviewUrls: (row.album_preview_urls ??
      row.albumPreviewUrls ??
      []) as string[],
    photosPrivate: Boolean(row.photos_private ?? row.photosPrivate),
    description: row.description ?? null,
    maxMembers: row.max_members ?? row.maxMembers ?? null,
    inviteToken: row.invite_token ?? row.inviteToken ?? null,
    latitude: row.latitude ?? null,
    longitude: row.longitude ?? null,
    channelId: row.channel_id ?? row.channelId ?? null,
    pendingInviteeIds: normalizeMemberIds(
      row.pending_invitee_ids ?? row.pendingInviteeIds,
    ),
    myPendingInviteId:
      (row.my_pending_invite_id as string) ??
      (row.myPendingInviteId as string) ??
      null,
  };
}

/** One RPC (or batched fallback) instead of N× hydrateTrip round-trips. */
async function fetchTripsFeedBatched(
  meId: string,
  mineOnly: boolean,
): Promise<ChatTrip[]> {
  try {
    const { data, error } = await supabase!.rpc('list_trips_feed', {
      p_mine_only: mineOnly,
    });
    if (!error && data != null) {
      const rows = asRpcRows(data);
      // Empty feed is a valid RPC result — do not fall through to N+1
      if (Array.isArray(data) || rows.length > 0 || data === '[]') {
        return rows.map(mapTripFeedRow);
      }
    }
  } catch {
    // migration 023 not applied — fall through
  }

  let trips: any[] = [];
  if (mineOnly) {
    const { data } = await supabase!
      .from('trip_members')
      .select('trips(*)')
      .eq('user_id', meId);
    trips = (data ?? []).map((r: any) => r.trips).filter(Boolean);
  } else {
    const { data } = await supabase!.from('trips').select('*');
    trips = data ?? [];
  }

  // Batch member ids for all trips in one query
  const ids = trips.map((t) => t.id as string);
  const memberIdsByTrip = new Map<string, string[]>();
  if (ids.length) {
    const { data: members } = await supabase!
      .from('trip_members')
      .select('trip_id, user_id')
      .in('trip_id', ids);
    for (const m of members ?? []) {
      const list = memberIdsByTrip.get(m.trip_id) ?? [];
      list.push(m.user_id);
      memberIdsByTrip.set(m.trip_id, list);
    }
  }

  const out: ChatTrip[] = [];
  for (const t of trips) {
    out.push(await hydrateTrip(t, meId, memberIdsByTrip.get(t.id)));
  }
  return out;
}

async function hydrateTrip(
  t: any,
  meId: string,
  memberIdsPrefetch?: string[],
): Promise<ChatTrip> {
  let memberIds = memberIdsPrefetch
    ? normalizeMemberIds(memberIdsPrefetch)
    : undefined;
  if (!memberIds) {
    const { data: members } = await supabase!
      .from('trip_members')
      .select('user_id')
      .eq('trip_id', t.id);
    memberIds = (members ?? []).map((m: any) => m.user_id as string);
  }
  const ownerId = (t.owner_id ?? t.ownerId) as string;
  // Owner is always a participant — never omit even if trip_members read is empty
  memberIds = [...new Set([...(memberIds ?? []), ...(ownerId ? [ownerId] : [])])];
  const { data: req } = await supabase!
    .from('trip_join_requests')
    .select('status')
    .eq('trip_id', t.id)
    .eq('requester_id', meId)
    .maybeSingle();

  let albumId: string | null = null;
  let isFollowingAlbum = false;
  let albumPreviewUrls: string[] = [];
  let photosPrivate = false;
  const isMember = memberIds.includes(meId);

  const { data: album } = await supabase!
    .from('trip_albums')
    .select('id, photos_private')
    .eq('trip_id', t.id)
    .maybeSingle();
  if (album) {
    albumId = album.id;
    photosPrivate = Boolean((album as any).photos_private);
    const { data: follow } = await supabase!
      .from('album_followers')
      .select('user_id')
      .eq('album_id', album.id)
      .eq('user_id', meId)
      .maybeSingle();
    isFollowingAlbum = Boolean(follow);
    if (!photosPrivate || isMember) {
      const { data: photos } = await supabase!
        .from('album_photos')
        .select('image_url')
        .eq('album_id', album.id)
        .order('created_at', { ascending: false })
        .limit(3);
      albumPreviewUrls = (photos ?? []).map((p: any) => p.image_url as string);
    }
  }

  // Members see all pending invitees; invitees still need their own invite id.
  const { data: pendingInvites } = isMember
    ? await supabase!
        .from('trip_invites')
        .select('id, invitee_id')
        .eq('trip_id', t.id)
        .eq('status', 'pending')
    : await supabase!
        .from('trip_invites')
        .select('id, invitee_id')
        .eq('trip_id', t.id)
        .eq('invitee_id', meId)
        .eq('status', 'pending');

  const { data: channel } = isMember
    ? await supabase!
        .from('channels')
        .select('id')
        .eq('trip_id', t.id)
        .eq('slug', 'trip')
        .maybeSingle()
    : { data: null };

  const pendingInviteeIds = (pendingInvites ?? []).map(
    (i: any) => i.invitee_id as string,
  );
  const myInvite = (pendingInvites ?? []).find(
    (i: any) => i.invitee_id === meId,
  );

  const feedVisRaw = String(t.feed_visibility ?? 'friends').toLowerCase();
  return {
    id: t.id,
    ownerId,
    status: t.status,
    openToJoin: t.open_to_join,
    feedVisibility: feedVisRaw === 'anyone' ? 'anyone' : 'friends',
    destinationCity: t.destination_city,
    destinationCountry: t.destination_country,
    dateLabel: t.date_label ?? '',
    dateStart: t.date_start ?? null,
    dateEnd: t.date_end ?? null,
    leavingTime: isMember ? t.leaving_time : null,
    memberIds,
    myJoinStatus: req?.status ?? null,
    albumId,
    isFollowingAlbum,
    albumPreviewUrls,
    photosPrivate,
    description: isMember ? t.description ?? null : null,
    maxMembers: t.max_members ?? null,
    inviteToken: isMember ? t.invite_token ?? null : null,
    latitude: isMember ? t.latitude ?? null : null,
    longitude: isMember ? t.longitude ?? null : null,
    channelId: channel?.id ?? null,
    pendingInviteeIds: isMember ? pendingInviteeIds : [],
    myPendingInviteId: (myInvite?.id as string) ?? null,
  };
}

/** Map a posts row with embedded post_photos / post_stamps / post_tags → FeedPost. */
function mapEmbeddedAuthorPost(row: any, meId: string): FeedPost {
  const photos = [...(Array.isArray(row.post_photos) ? row.post_photos : [])].sort(
    (a: any, b: any) => Number(a?.sort_order ?? 0) - Number(b?.sort_order ?? 0),
  );
  const stamps = [
    ...(Array.isArray(row.post_stamps) ? row.post_stamps : []),
  ].sort(
    (a: any, b: any) =>
      new Date(b?.created_at ?? 0).getTime() -
      new Date(a?.created_at ?? 0).getTime(),
  );
  const stampIds = stamps.map((s: any) => s.user_id as string).filter(Boolean);
  const tags = Array.isArray(row.post_tags) ? row.post_tags : [];

  return {
    id: row.id,
    authorId: row.author_id,
    caption: row.caption ?? '',
    locationLabel: row.location_label,
    latitude: row.latitude,
    longitude: row.longitude,
    createdAt: row.created_at,
    photoUrls: photos.map((x: any) => x.image_url),
    photoCrops: photos.map((x: any) => {
      const c = x.crop_json;
      if (!c || typeof c !== 'object') return { ...DEFAULT_CROP };
      return {
        scale: Number(c.scale) || 1,
        offsetX: Number(c.offsetX) || 0,
        offsetY: Number(c.offsetY) || 0,
      };
    }),
    stampCount: stampIds.length,
    iStamped: stampIds.includes(meId),
    stamperPreviewIds: stampIds.slice(0, 3),
    displayMode: (row.display_mode as FeedPost['displayMode']) ?? 'carousel',
    collageLayoutId: row.collage_layout_id ?? null,
    audience: (row.audience as FeedPost['audience']) ?? 'all',
    taggedTripId: row.tagged_trip_id ?? null,
    taggedUserIds: tags.map((t: any) => t.user_id as string).filter(Boolean),
  };
}

function mapFeedPostRow(row: any): FeedPost {
  const crops = Array.isArray(row.photo_crops) ? row.photo_crops : [];
  return {
    id: row.id,
    authorId: row.author_id,
    authorFirstName: row.author_first_name ?? null,
    authorLastName: row.author_last_name ?? null,
    authorFullName: row.author_full_name ?? null,
    authorAvatarUrl: row.author_avatar_url ?? null,
    caption: row.caption ?? '',
    locationLabel: row.location_label,
    latitude: row.latitude,
    longitude: row.longitude,
    createdAt: row.created_at,
    photoUrls: row.photo_urls ?? [],
    photoCrops: crops.map((c: any) =>
      c && typeof c === 'object'
        ? {
            scale: Number(c.scale) || 1,
            offsetX: Number(c.offsetX) || 0,
            offsetY: Number(c.offsetY) || 0,
          }
        : { ...DEFAULT_CROP },
    ),
    stampCount: row.stamp_count ?? 0,
    iStamped: Boolean(row.i_stamped),
    stamperPreviewIds: row.stamper_preview_ids ?? [],
    displayMode: row.display_mode ?? 'carousel',
    collageLayoutId: row.collage_layout_id ?? null,
    audience: row.audience ?? 'all',
    audienceCommunityIds: row.audience_community_ids ?? [],
    taggedTripId: row.tagged_trip_id ?? null,
    taggedUserIds: row.tagged_user_ids ?? [],
    commentsDisabled: Boolean(row.comments_disabled),
    commentCount: Number(row.comment_count ?? 0),
    commentPreviewBody: row.comment_preview_body ?? null,
    commentPreviewAuthor: row.comment_preview_author ?? null,
  };
}

function mapPostCommentRow(row: any): PostComment {
  const fullName =
    (row.author_full_name as string)?.trim() ||
    [row.author_first_name, row.author_last_name]
      .filter(Boolean)
      .join(' ')
      .trim() ||
    'Traveler';
  const author: ChatProfile | null = row.author_id
    ? {
        id: row.author_id,
        firstName: row.author_first_name ?? '',
        lastName: row.author_last_name ?? '',
        fullName,
        avatar: row.author_avatar || defaultAvatarUrl(fullName),
        homeUniversity: '',
        studyAbroadProgram: '',
        homeAccent: '#175864',
        abroadAccent: '#E8A838',
      }
    : null;
  return {
    id: row.id,
    postId: row.post_id,
    authorId: row.author_id,
    body: row.body,
    createdAt: row.created_at,
    author,
  };
}

/** Immutable public media — long CDN TTL (seconds). */
const STORAGE_CACHE_CONTROL = '31536000';

async function uploadBufferToBucket(
  bucket: string,
  path: string,
  buf: ArrayBuffer,
  contentType: string,
): Promise<string> {
  const { error } = await supabase!.storage
    .from(bucket)
    .upload(path, buf, {
      contentType,
      upsert: false,
      cacheControl: STORAGE_CACHE_CONTROL,
    });
  if (error) throw error;
  const { data } = supabase!.storage.from(bucket).getPublicUrl(path);
  return data.publicUrl;
}

/** Upload `_t` sibling; returns public thumb URL or null. Never fails the display upload. */
async function uploadThumbSibling(
  bucket: string,
  displayPath: string,
  thumbUri: string,
  jpeg: boolean,
  displayPublicUrl: string,
): Promise<string | null> {
  try {
    const contentType = contentTypeForUpload(thumbUri, jpeg);
    const thumbPath = thumbStoragePath(displayPath);
    const res = await fetch(thumbUri);
    const buf = await res.arrayBuffer();
    const { error } = await supabase!.storage
      .from(bucket)
      .upload(thumbPath, buf, {
        contentType,
        upsert: true,
        cacheControl: STORAGE_CACHE_CONTROL,
      });
    if (error) return null;
    const { data } = supabase!.storage.from(bucket).getPublicUrl(thumbPath);
    const { markThumbExists } = await import('../images/thumbRegistry');
    markThumbExists(displayPublicUrl);
    return data.publicUrl;
  } catch {
    return null;
  }
}

async function uploadPostPhoto(
  userId: string,
  localUri: string,
  index: number,
): Promise<{ imageUrl: string; thumbUrl: string | null }> {
  const pair = await optimizeLocalImagePair(localUri, { preset: 'feed' });
  const ext = extensionForUpload(pair.display.uri, pair.display.jpeg);
  const contentType = contentTypeForUpload(
    pair.display.uri,
    pair.display.jpeg,
  );
  const path = `${userId}/${Date.now()}-${index}.${ext}`;
  const res = await fetch(pair.display.uri);
  const buf = await res.arrayBuffer();
  const publicUrl = await uploadBufferToBucket(
    'post-photos',
    path,
    buf,
    contentType,
  );
  let thumbUrl: string | null = null;
  if (pair.thumb) {
    thumbUrl = await uploadThumbSibling(
      'post-photos',
      path,
      pair.thumb.uri,
      pair.thumb.jpeg,
      publicUrl,
    );
  }
  return { imageUrl: publicUrl, thumbUrl };
}

async function uploadAlbumPhoto(
  userId: string,
  localUri: string,
  index: number,
): Promise<string> {
  // Module / require assets — skip storage and keep as-is for hybrid demo
  if (typeof localUri === 'number' || !String(localUri).startsWith('http') && !String(localUri).startsWith('file') && !String(localUri).startsWith('blob') && !String(localUri).startsWith('data:')) {
    if (typeof localUri !== 'string') return String(localUri);
  }
  const uri = String(localUri);
  if (uri.startsWith('http://') || uri.startsWith('https://')) return uri;
  // Display first, then thumb — never keep two big buffers + concurrent
  // manipulates in flight (that froze small multi-select batches).
  const pair = await optimizeLocalImagePair(uri, { preset: 'album' });
  const ext = extensionForUpload(pair.display.uri, pair.display.jpeg);
  const contentType = contentTypeForUpload(
    pair.display.uri,
    pair.display.jpeg,
  );
  const path = `${userId}/${Date.now()}-${index}.${ext}`;
  const res = await fetch(pair.display.uri);
  const buf = await res.arrayBuffer();
  let publicUrl: string;
  let bucket: 'album-photos' | 'post-photos' = 'album-photos';
  let storagePath = path;
  try {
    publicUrl = await uploadBufferToBucket(
      'album-photos',
      path,
      buf,
      contentType,
    );
  } catch {
    // Fallback to post-photos bucket if album bucket not migrated yet
    bucket = 'post-photos';
    storagePath = `album/${path}`;
    publicUrl = await uploadBufferToBucket(
      'post-photos',
      storagePath,
      buf,
      contentType,
    );
  }
  // Drop display buffer before reading/uploading the thumb.
  if (pair.thumb) {
    await uploadThumbSibling(
      bucket,
      storagePath,
      pair.thumb.uri,
      pair.thumb.jpeg,
      publicUrl,
    );
  }
  return publicUrl;
}

function mapProfile(row: any): ChatProfile {
  const isOfficial =
    row.id === 'fa989cf9-6770-48d3-a715-dd095c6dee38';
  const firstName = isOfficial
    ? 'Abroadster'
    : row.first_name;
  const lastName = isOfficial ? '' : row.last_name;
  const fullName = isOfficial
    ? 'Abroadster'
    : row.full_name ?? 'User';
  return {
    id: row.id,
    firstName,
    lastName,
    fullName,
    avatar: row.avatar_url || defaultAvatarUrl(fullName),
    homeUniversity: isOfficial ? '' : row.home_university,
    studyAbroadProgram: isOfficial ? '' : row.study_abroad_program,
    homeAccent: row.home_accent,
    abroadAccent: row.abroad_accent,
    bio: row.bio ?? null,
    semester: row.semester ?? null,
    friendsKnownCount:
      typeof row.friends_known_count === 'number'
        ? row.friends_known_count
        : null,
    travelBucket: Array.isArray(row.travel_bucket)
      ? row.travel_bucket
          .map((c: any) => ({
            cityName: String(c?.city_name ?? c?.cityName ?? '').trim(),
            countryName: c?.country_name ?? c?.countryName ?? null,
            latitude:
              typeof c?.latitude === 'number' ? c.latitude : null,
            longitude:
              typeof c?.longitude === 'number' ? c.longitude : null,
          }))
          .filter((c: { cityName: string }) => c.cityName.length > 0)
      : null,
    hostCity: isOfficial ? null : row.host_city ?? null,
    hostCountry: isOfficial ? null : row.host_country ?? null,
    hostLatitude:
      typeof row.host_latitude === 'number' ? row.host_latitude : null,
    hostLongitude:
      typeof row.host_longitude === 'number' ? row.host_longitude : null,
    liveLatitude:
      typeof row.live_latitude === 'number' ? row.live_latitude : null,
    liveLongitude:
      typeof row.live_longitude === 'number' ? row.live_longitude : null,
    liveLocationLabel: row.live_location_label ?? null,
    citiesVisited: isOfficial
      ? 197
      : typeof row.cities_visited === 'number'
        ? row.cities_visited
        : null,
    countriesVisited:
      typeof row.countries_visited === 'number' ? row.countries_visited : null,
    explorerScoreMiles: (() => {
      const n = Number(row.explorer_score_miles);
      return Number.isFinite(n) ? n : null;
    })(),
    isVerifiedStudent: isOfficial
      ? false
      : Boolean(row.is_verified_student),
    studentEmail: row.student_email ?? null,
    phoneNumber: row.phone_number ?? null,
    dateOfBirth: row.date_of_birth ?? null,
    locationPrivacy:
      row.location_privacy === 'city' || row.location_privacy === 'hidden'
        ? row.location_privacy
        : 'exact',
    createdAt: row.created_at ?? null,
  };
}

function mapMessage(row: any): ChatMessage {
  const reactionsRaw = row.message_reactions ?? [];
  const byEmoji: Record<string, string[]> = {};
  for (const r of reactionsRaw) {
    (byEmoji[r.emoji] ??= []).push(r.user_id);
  }
  const metadata = row.metadata ?? {};
  const tripId =
    row.trip_id ??
    (typeof metadata.tripId === 'string' ? metadata.tripId : null);
  return {
    id: row.id,
    channelId: row.channel_id ?? undefined,
    dmThreadId: row.dm_thread_id ?? undefined,
    senderId: row.sender_id,
    kind: row.kind,
    body: row.body ?? undefined,
    replyToId: row.reply_to_id,
    tripId,
    pollId: row.poll_id,
    imageUrl: row.image_url,
    postId: row.post_id ?? null,
    createdAt: row.created_at,
    reactions: Object.entries(byEmoji).map(([emoji, userIds]) => ({ emoji, userIds })),
    metadata,
  };
}
