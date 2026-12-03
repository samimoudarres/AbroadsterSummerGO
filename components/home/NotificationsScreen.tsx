import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { GestureDetector } from 'react-native-gesture-handler';
import { colors, fonts } from '../../constants/theme';
import type { ChatNotification, ChatProfile } from '../../data/chatTypes';
import { chatRepo, initChat, subscribeChat } from '../../lib/chat/repository';
import { useEdgeSwipeBack } from '../../lib/gestures/useEdgeSwipeBack';
import { timeAgo } from '../../lib/feed/timeAgo';
import { toImageSource } from '../../lib/images';
import { usePhoneTopPad } from '../../lib/layout/safeArea';
import type { FriendMatchCandidate } from '../../lib/social/friendMatch';
import { diversifyMatchTail } from '../../lib/social/friendMatch';
import {
  INVITE_FRIENDS_KIND,
  promptInviteShare,
  presentInviteShare,
  resolveInviteShareMessage,
} from '../../lib/social/inviteFriends';
import { Avatar } from '../common/Avatar';

export type NotificationNav =
  | { type: 'profile'; userId: string }
  | { type: 'album'; tripId: string }
  | { type: 'trip'; tripId: string }
  | { type: 'map' }
  | { type: 'post'; postId: string }
  | { type: 'dm'; userId: string; threadId?: string | null }
  | {
      type: 'channel';
      channelId: string;
      communityId: string;
      slug?: string;
      notificationId?: string;
      campaign?: string;
    }
  /** Open the Chat / Messages tab (city promo fallback when channel ids missing) */
  | {
      type: 'messages';
      communityId?: string;
      slug?: string;
      notificationId?: string;
      campaign?: string;
    }
  /** Monday weekly reminder → Trips, friends, this weekend only */
  | { type: 'trips_weekend' }
  /** Open notifications → suggested accounts, optionally highlight a user */
  | { type: 'suggested_accounts'; highlightUserId?: string }
  /** Open friend-match questionnaire from push / inbox */
  | { type: 'friend_quiz'; wave?: string; notificationId?: string }
  /** Open Notifications and highlight a Core Four / invite row */
  | {
      type: 'invite_friends';
      notificationId?: string;
      city?: string;
      shareMessage?: string;
      headline?: string;
      body?: string;
    }
  /** Open Home → Friend Finder feed (or App Store prompt if outdated) */
  | { type: 'friend_finder'; notificationId?: string };

interface NotificationsScreenProps {
  onClose: () => void;
  onNavigate: (nav: NotificationNav) => void;
  /** Highlight a suggested-account row (from push tap). */
  highlightUserId?: string | null;
  /** Highlight + scroll to a notification row (Core Four invite). */
  highlightNotificationId?: string | null;
  /** Open with the full suggested-friends list expanded. */
  expandSuggested?: boolean;
}

/** Collapsed preview size per group (Instagram-style). Show a generous
 *  history window so friend adds / trips aren't buried behind "see more". */
const PREVIEW_COUNT = 25;
const SUGGESTED_PREVIEW = 5;
/** Each “See more” reveals this many additional suggested profiles. */
const SUGGESTED_PAGE = 10;
/** Enough candidates for several See-more pages without another round-trip. */
const SUGGESTED_FETCH = 55;
/** Strong match reasons stay pinned; below this, avatars rank ahead of blanks. */
const SUGGESTED_KEEP_TOP = 6;

type GroupDef = {
  id: string;
  title: string;
  kinds: string[];
};

const GROUPS: GroupDef[] = [
  {
    id: 'friends',
    title: 'Friends',
    kinds: ['friend_added', 'friend_nearby', 'suggested_match'],
  },
  {
    id: 'messages',
    title: 'Messages',
    kinds: ['dm_message', 'channel_message', 'city_chat_promo'],
  },
  { id: 'stamps', title: 'Stamps', kinds: ['post_stamped', 'about_you_stamp'] },
  { id: 'comments', title: 'Comments', kinds: ['post_commented'] },
  { id: 'tagged', title: 'Tagged', kinds: ['post_tagged'] },
  {
    id: 'welcome',
    title: 'Getting started',
    kinds: [
      'invite_friends',
      'friend_quiz_nudge',
      'core_four_invite',
      'friend_finder_update',
    ],
  },
  {
    id: 'invites',
    title: 'Trip invites',
    kinds: [
      'trip_invite',
      'trip_invite_reminder',
      'trip_join_request',
      'trip_invite_accepted',
      'trip_invite_declined',
      'trip_invite_cancelled',
      'trip_join_accepted',
      'trip_join_declined',
    ],
  },
  {
    id: 'trips',
    title: 'Trips',
    kinds: ['trip_created', 'trip_confirmed', 'trip_countdown'],
  },
  { id: 'albums', title: 'Albums', kinds: ['album_followed', 'album_photos_uploaded'] },
];

type ListRow =
  | { type: 'header'; key: string; title: string; count: number }
  | { type: 'item'; key: string; notif: ChatNotification }
  | {
      type: 'more';
      key: string;
      groupId: string;
      remaining: number;
      expanded: boolean;
    };

function actorId(n: ChatNotification): string {
  const d = n.data ?? {};
  return (
    (d.actorId as string) ||
    (d.actor_id as string) ||
    (d.fromUserId as string) ||
    (d.from_user_id as string) ||
    (d.userId as string) ||
    (d.user_id as string) ||
    (d.ownerId as string) ||
    (d.owner_id as string) ||
    (d.inviterId as string) ||
    (d.inviter_id as string) ||
    (d.requesterId as string) ||
    (d.requester_id as string) ||
    ''
  );
}

function dataStr(d: Record<string, unknown>, ...keys: string[]): string {
  for (const k of keys) {
    const v = d[k];
    if (typeof v === 'string' && v) return v;
  }
  return '';
}

function groupForKind(kind: string): GroupDef {
  return (
    GROUPS.find((g) => g.kinds.includes(kind)) ?? {
      id: 'other',
      title: 'Other',
      kinds: [],
    }
  );
}

/** Kinds that should show a small media thumbnail (Instagram-style). */
function wantsMediaPreview(kind: string): boolean {
  return [
    'post_tagged',
    'post_stamped',
    'about_you_stamp',
    'album_followed',
    'album_photos_uploaded',
    'trip_invite',
    'trip_invite_reminder',
    'trip_join_request',
    'trip_join_accepted',
    'trip_created',
    'trip_confirmed',
    'trip_countdown',
  ].includes(kind);
}

async function resolveNotifPreview(
  n: ChatNotification,
): Promise<string | null> {
  const d = n.data ?? {};
  const postId = dataStr(d, 'postId', 'post_id');
  const tripId = dataStr(d, 'tripId', 'trip_id');
  try {
    if (postId) {
      const post = await chatRepo.getPost(postId);
      const url = post?.photoUrls?.[0];
      return typeof url === 'string' ? url : null;
    }
    if (tripId) {
      const trip = await chatRepo.getTrip(tripId);
      const url = trip?.albumPreviewUrls?.[0];
      if (typeof url === 'string' && url) return url;
      const photos = await chatRepo.getTripAlbumPhotos(tripId);
      const first = photos[0]?.imageUrl;
      return typeof first === 'string' ? first : null;
    }
  } catch {
    return null;
  }
  return null;
}

export function NotificationsScreen({
  onClose,
  onNavigate,
  highlightUserId = null,
  highlightNotificationId = null,
  expandSuggested = false,
}: NotificationsScreenProps) {
  const topPad = usePhoneTopPad(0);
  const edgeBack = useEdgeSwipeBack(onClose);
  const listRef = React.useRef<FlatList>(null);
  const [items, setItems] = useState<ChatNotification[]>([]);
  const [profiles, setProfiles] = useState<Record<string, ChatProfile>>({});
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const previewsRef = React.useRef(previews);
  previewsRef.current = previews;
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    friends: true,
    welcome: true,
  });
  const [busyId, setBusyId] = useState<string | null>(null);
  /** Locally resolved invite/join actions so buttons disappear after respond */
  const [resolved, setResolved] = useState<Record<string, 'accepted' | 'declined'>>(
    {},
  );
  const [suggested, setSuggested] = useState<FriendMatchCandidate[]>([]);
  const [suggestedLoading, setSuggestedLoading] = useState(true);
  const [suggestedVisibleCount, setSuggestedVisibleCount] = useState(() =>
    expandSuggested || highlightUserId
      ? SUGGESTED_PREVIEW + SUGGESTED_PAGE
      : SUGGESTED_PREVIEW,
  );
  const [suggestedBusy, setSuggestedBusy] = useState<string | null>(null);
  const [suggestedAdded, setSuggestedAdded] = useState<Record<string, boolean>>(
    {},
  );
  const [activeHighlight, setActiveHighlight] = useState<string | null>(
    highlightUserId,
  );
  const [activeNotifHighlight, setActiveNotifHighlight] = useState<string | null>(
    highlightNotificationId,
  );

  useEffect(() => {
    if (expandSuggested) {
      setSuggestedVisibleCount((c) =>
        Math.max(c, SUGGESTED_PREVIEW + SUGGESTED_PAGE),
      );
      requestAnimationFrame(() => {
        listRef.current?.scrollToOffset({ offset: 0, animated: false });
      });
    }
  }, [expandSuggested]);

  useEffect(() => {
    setActiveHighlight(highlightUserId ?? null);
    if (highlightUserId) {
      setSuggestedVisibleCount((c) =>
        Math.max(c, SUGGESTED_PREVIEW + SUGGESTED_PAGE),
      );
      const t = setTimeout(() => setActiveHighlight(null), 4500);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [highlightUserId]);

  useEffect(() => {
    setActiveNotifHighlight(highlightNotificationId ?? null);
    if (highlightNotificationId) {
      setExpanded((prev) => ({ ...prev, welcome: true }));
      const notifId =
        highlightNotificationId === '__latest_core_four__'
          ? null
          : highlightNotificationId;
      void chatRepo.recordNotificationOpen(notifId, {
        source: 'notifications_open_highlight',
      });
      const t = setTimeout(() => setActiveNotifHighlight(null), 8000);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [highlightNotificationId]);

  const loadSuggested = useCallback(async () => {
    setSuggestedLoading(true);
    try {
      // Match ranking + general suggestions so "See more" always has pages.
      let list = await chatRepo.matchFriendCandidates(SUGGESTED_FETCH);
      list = diversifyMatchTail(list, SUGGESTED_KEEP_TOP);

      // Hard guarantee: enough rows for preview + several See-more pages.
      const minWanted = SUGGESTED_PREVIEW + SUGGESTED_PAGE * 3;
      if (list.length < minWanted) {
        try {
          const extra = await chatRepo.suggestAccounts(SUGGESTED_FETCH);
          const seen = new Set(list.map((x) => x.profile.id));
          for (const e of extra) {
            if (seen.has(e.profile.id)) continue;
            list.push({
              profile: e.profile,
              score: Math.max(1, Number(e.score) || 1),
              homeUniversity: e.homeUniversity || '',
              studyAbroadProgram: e.studyAbroadProgram || '',
              reason: e.reason || 'Suggested for you',
            });
            seen.add(e.profile.id);
            if (list.length >= SUGGESTED_FETCH) break;
          }
          list = diversifyMatchTail(list, SUGGESTED_KEEP_TOP);
        } catch {
          // keep match list
        }
      }

      // If we opened from a match push, pin that person to the top and expand.
      if (highlightUserId) {
        const idx = list.findIndex((s) => s.profile.id === highlightUserId);
        if (idx > 0) {
          const [hit] = list.splice(idx, 1);
          list = [hit!, ...list];
        } else if (idx < 0) {
          const p = await chatRepo.getProfile(highlightUserId);
          if (p) {
            list = [
              {
                profile: p,
                score: 9999,
                homeUniversity: p.homeUniversity || '',
                studyAbroadProgram: p.studyAbroadProgram || '',
                reason: 'Just joined Abroadster',
              },
              ...list,
            ];
          }
        }
        setSuggestedVisibleCount((c) =>
          Math.max(c, SUGGESTED_PREVIEW + SUGGESTED_PAGE),
        );
      }
      setSuggested(list);
      // Keep visible window valid if the pool shrank (e.g. after add-friend).
      setSuggestedVisibleCount((c) =>
        Math.min(Math.max(c, SUGGESTED_PREVIEW), Math.max(list.length, SUGGESTED_PREVIEW)),
      );
    } catch {
      setSuggested([]);
    } finally {
      setSuggestedLoading(false);
    }
  }, [highlightUserId]);

  const hydratePreviews = useCallback(async (list: ChatNotification[]) => {
    const need = list.filter(
      (n) => wantsMediaPreview(n.kind) && !previewsRef.current[n.id],
    );
    if (!need.length) return;
    const entries = await Promise.all(
      need.map(async (n) => {
        const url = await resolveNotifPreview(n);
        return url ? ([n.id, url] as const) : null;
      }),
    );
    const next: Record<string, string> = {};
    for (const e of entries) {
      if (e) next[e[0]] = e[1];
    }
    if (Object.keys(next).length) {
      setPreviews((prev) => ({ ...prev, ...next }));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      // Kick suggested off immediately so the header isn't blank while chat inits.
      void loadSuggested();
      void import('../../lib/analytics/recordActivity')
        .then((m) => m.recordUserActivity('notifications_open'))
        .catch(() => {});
      await initChat();
      if (cancelled) return;
      const list = await chatRepo.getNotifications();
      if (cancelled) return;
      setItems(list);
      void hydratePreviews(list);
      const ids = [...new Set(list.map(actorId).filter(Boolean))];
      const map: Record<string, ChatProfile> = {};
      await Promise.all(
        ids.map(async (id) => {
          const p = await chatRepo.getProfile(id);
          if (p) map[id] = p;
        }),
      );
      if (!cancelled) setProfiles((prev) => ({ ...prev, ...map }));
    };
    void load();
    let t: ReturnType<typeof setTimeout> | null = null;
    const unsub = subscribeChat(() => {
      if (t) clearTimeout(t);
      t = setTimeout(() => {
        void load();
      }, 700);
    });
    return () => {
      cancelled = true;
      if (t) clearTimeout(t);
      unsub();
    };
  }, [loadSuggested, hydratePreviews]);

  const markOneRead = useCallback(async (n: ChatNotification) => {
    if (n.readAt) return;
    setItems((prev) =>
      prev.map((x) =>
        x.id === n.id ? { ...x, readAt: new Date().toISOString() } : x,
      ),
    );
    try {
      await chatRepo.markNotificationsRead([n.id]);
    } catch {
      // keep optimistic local read
    }
  }, []);

  const rows = useMemo(() => {
    const byGroup = new Map<string, ChatNotification[]>();
    for (const n of items) {
      const g = groupForKind(n.kind);
      const list = byGroup.get(g.id) ?? [];
      list.push(n);
      byGroup.set(g.id, list);
    }

    const order = [...GROUPS.map((g) => g.id), 'other'];
    const out: ListRow[] = [];

    for (const id of order) {
      const all = byGroup.get(id);
      if (!all?.length) continue;
      all.sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );
      const title = GROUPS.find((g) => g.id === id)?.title ?? 'Other';
      const isExpanded = Boolean(expanded[id]);
      const visible = isExpanded ? all : all.slice(0, PREVIEW_COUNT);
      const remaining = all.length - visible.length;

      out.push({
        type: 'header',
        key: `h-${id}`,
        title,
        count: all.length,
      });
      for (const n of visible) {
        out.push({ type: 'item', key: n.id, notif: n });
      }
      if (all.length > PREVIEW_COUNT) {
        out.push({
          type: 'more',
          key: `m-${id}`,
          groupId: id,
          remaining: isExpanded ? 0 : remaining,
          expanded: isExpanded,
        });
      }
    }
    return out;
  }, [items, expanded]);

  // Resolve highlight target: exact id, else newest Core Four / invite_friends row.
  const resolvedNotifHighlight = useMemo(() => {
    const wantLatest =
      activeNotifHighlight === '__latest_core_four__' ||
      highlightNotificationId === '__latest_core_four__';
    if (activeNotifHighlight && !wantLatest) {
      if (items.some((n) => n.id === activeNotifHighlight)) {
        return activeNotifHighlight;
      }
    }
    if (!wantLatest && !activeNotifHighlight && !highlightNotificationId) {
      return null;
    }
    const core = items.find(
      (n) =>
        n.kind === 'core_four_invite' ||
        ((n.data as any)?.campaign === 'core_four_invite'),
    );
    if (core) return core.id;
    if (wantLatest || activeNotifHighlight) {
      const invite = items.find((n) => n.kind === 'invite_friends');
      return invite?.id ?? null;
    }
    return null;
  }, [activeNotifHighlight, highlightNotificationId, items]);

  useEffect(() => {
    if (!resolvedNotifHighlight || rows.length === 0) return;
    const idx = rows.findIndex(
      (r) => r.type === 'item' && r.key === resolvedNotifHighlight,
    );
    if (idx < 0) return;
    const t = setTimeout(() => {
      try {
        listRef.current?.scrollToIndex({
          index: idx,
          animated: true,
          viewPosition: 0.25,
        });
      } catch {
        // ignore measurement races
      }
    }, 350);
    return () => clearTimeout(t);
  }, [resolvedNotifHighlight, rows]);

  const openInviteShareFor = (n: ChatNotification) => {
    const d = (n.data ?? {}) as Record<string, unknown>;
    const city = dataStr(d, 'city') || undefined;
    const isCoreFour =
      n.kind === 'core_four_invite' || dataStr(d, 'campaign') === 'core_four_invite';
    const message = resolveInviteShareMessage(d);
    if (isCoreFour) {
      promptInviteShare({
        city,
        message,
        headline: n.title || (city ? `Share Abroadster in ${city}` : null),
        body: n.body,
        data: d,
        source: 'notifications_inbox',
      });
      return;
    }
    void presentInviteShare({ message, data: d, source: 'notifications_inbox' });
  };

  const onTap = (n: ChatNotification) => {
    void markOneRead(n);
    const d = (n.data ?? {}) as Record<string, unknown>;
    if (n.kind === 'friend_quiz_nudge' || dataStr(d, 'action') === 'friend_quiz') {
      const wave = dataStr(d, 'wave') || undefined;
      void import('../../lib/social/friendQuizCampaign')
        .then((m) =>
          m.trackFriendQuizCampaignEvent('notification_tapped', wave, {
            source: 'notifications_inbox',
            notificationId: n.id,
          }),
        )
        .catch(() => {});
      onNavigate({ type: 'friend_quiz', wave, notificationId: n.id });
      return;
    }
    if (
      n.kind === 'friend_finder_update' ||
      dataStr(d, 'action') === 'open_friend_finder' ||
      dataStr(d, 'campaign') === 'friend_finder_update' ||
      dataStr(d, 'openFriendFinder') === 'true'
    ) {
      void chatRepo.recordNotificationOpen(n.id, {
        source: 'notifications_inbox',
        campaign: 'friend_finder_update',
      });
      onNavigate({ type: 'friend_finder', notificationId: n.id });
      return;
    }
    if (
      n.kind === 'core_four_invite' ||
      n.kind === INVITE_FRIENDS_KIND ||
      n.kind === 'invite_friends'
    ) {
      void import('../../lib/social/coreFourInvite')
        .then((m) =>
          m.trackCoreFourInviteEvent('notification_tapped', {
            source: 'notifications_inbox',
            notificationId: n.id,
          }),
        )
        .catch(() => {});
      openInviteShareFor(n);
      return;
    }
    if (n.kind === 'dm_message') {
      const uid = actorId(n);
      const threadId = dataStr(d, 'threadId', 'thread_id');
      if (uid) onNavigate({ type: 'dm', userId: uid, threadId });
      return;
    }
    if (
      n.kind === 'channel_message' ||
      n.kind === 'city_chat_promo' ||
      dataStr(d, 'action') === 'open_city_chat' ||
      dataStr(d, 'campaign') === 'outlook_city_chat'
    ) {
      const channelId = dataStr(d, 'channelId', 'channel_id');
      const communityId = dataStr(d, 'communityId', 'community_id');
      const slug = dataStr(d, 'channelSlug', 'channel_slug') || undefined;
      const campaign = dataStr(d, 'campaign') || undefined;
      // markOneRead already ran above; also record campaign open for push-parity metrics.
      if (campaign === 'outlook_city_chat') {
        void chatRepo.recordNotificationOpen(n.id, {
          source: 'notifications_inbox',
          campaign: 'outlook_city_chat',
        });
      }
      if (channelId && communityId) {
        onNavigate({
          type: 'channel',
          channelId,
          communityId,
          slug,
          notificationId: n.id,
          campaign,
        });
      } else if (communityId) {
        onNavigate({
          type: 'messages',
          communityId,
          slug,
          notificationId: n.id,
          campaign,
        });
      } else {
        onNavigate({ type: 'messages', notificationId: n.id, campaign });
      }
      return;
    }
    if (n.kind === 'post_tagged' || n.kind === 'post_stamped' || n.kind === 'post_commented') {
      const postId = dataStr(d, 'postId', 'post_id');
      if (postId) onNavigate({ type: 'post', postId });
      return;
    }
    if (n.kind === 'about_you_stamp') {
      const uid = actorId(n);
      if (uid) onNavigate({ type: 'profile', userId: uid });
      return;
    }
    if (
      n.kind === 'friend_added' ||
      n.kind === 'friend_nearby' ||
      n.kind === 'suggested_match'
    ) {
      const uid = actorId(n);
      if (uid) onNavigate({ type: 'profile', userId: uid });
      return;
    }
    if (
      n.kind === 'album_followed' ||
      n.kind === 'album_photos_uploaded' ||
      n.kind === 'trip_invite' ||
      n.kind === 'trip_invite_reminder' ||
      n.kind === 'trip_created' ||
      n.kind === 'trip_confirmed' ||
      n.kind === 'trip_countdown' ||
      n.kind === 'trip_invite_accepted' ||
      n.kind === 'trip_invite_declined' ||
      n.kind === 'trip_join_accepted' ||
      n.kind === 'trip_join_declined' ||
      n.kind === 'trip_join_request'
    ) {
      const tripId = dataStr(d, 'tripId', 'trip_id');
      if (!tripId) return;
      if (n.kind === 'album_followed' || n.kind === 'album_photos_uploaded') {
        onNavigate({ type: 'album', tripId });
      } else {
        onNavigate({ type: 'trip', tripId });
      }
    }
  };

  const respondInvite = async (n: ChatNotification, accept: boolean) => {
    const d = (n.data ?? {}) as Record<string, unknown>;
    const inviteId = dataStr(d, 'inviteId', 'invite_id');
    if (!inviteId) {
      Alert.alert(
        'Invite unavailable',
        'Open the trip to view details, or ask the host to send a new invite.',
      );
      return;
    }
    setBusyId(n.id);
    try {
      await chatRepo.respondTripInvite(inviteId, accept);
      setResolved((r) => ({
        ...r,
        [n.id]: accept ? 'accepted' : 'declined',
      }));
      if (accept) {
        const tripId = dataStr(d, 'tripId', 'trip_id');
        if (tripId) onNavigate({ type: 'trip', tripId });
      }
    } catch (e: any) {
      Alert.alert(
        accept ? 'Couldn’t accept' : 'Couldn’t decline',
        e?.message ?? 'Try again',
      );
    } finally {
      setBusyId(null);
    }
  };

  const respondJoin = async (n: ChatNotification, accept: boolean) => {
    const d = (n.data ?? {}) as Record<string, unknown>;
    const requestId = dataStr(d, 'requestId', 'request_id');
    if (!requestId) {
      Alert.alert(
        'Request unavailable',
        'Open the trip album to manage join requests.',
      );
      return;
    }
    setBusyId(n.id);
    try {
      await chatRepo.respondTripJoinRequest(requestId, accept);
      setResolved((r) => ({
        ...r,
        [n.id]: accept ? 'accepted' : 'declined',
      }));
    } catch (e: any) {
      Alert.alert(
        accept ? 'Couldn’t accept' : 'Couldn’t decline',
        e?.message ?? 'Try again',
      );
    } finally {
      setBusyId(null);
    }
  };

  const visibleSuggested = suggested.slice(
    0,
    Math.min(suggestedVisibleCount, suggested.length),
  );
  const canSeeMoreSuggested = suggestedVisibleCount < suggested.length;
  const canSeeLessSuggested = suggestedVisibleCount > SUGGESTED_PREVIEW;

  const onAddSuggested = async (userId: string) => {
    if (suggestedBusy) return;
    setSuggestedBusy(userId);
    setSuggestedAdded((prev) => ({ ...prev, [userId]: true }));
    // Remove right away so already-friends never sit in Suggested accounts.
    setSuggested((prev) => prev.filter((s) => s.profile.id !== userId));
    try {
      await chatRepo.addFriend(userId);
      await loadSuggested();
    } catch (e: any) {
      setSuggestedAdded((prev) => {
        const next = { ...prev };
        delete next[userId];
        return next;
      });
      Alert.alert('Couldn’t add friend', e?.message ?? 'Try again.');
      await loadSuggested();
    } finally {
      setSuggestedBusy(null);
    }
  };

  return (
    <GestureDetector gesture={edgeBack}>
    <View style={[styles.root, { paddingTop: topPad }]}>
      <View style={styles.header}>
        <Pressable onPress={onClose} hitSlop={12} style={styles.back}>
          <Ionicons name="chevron-back" size={28} color={colors.black} />
        </Pressable>
        <Text style={styles.title}>Notifications</Text>
        <View style={{ width: 40 }} />
      </View>
      <FlatList
        ref={listRef}
        data={rows}
        keyExtractor={(row) => row.key}
        contentContainerStyle={{ paddingBottom: 40 }}
        onScrollToIndexFailed={(info) => {
          setTimeout(() => {
            listRef.current?.scrollToIndex({
              index: info.index,
              animated: true,
              viewPosition: 0.25,
            });
          }, 400);
        }}
        ListHeaderComponent={
          suggestedLoading || suggested.length > 0 ? (
            <View style={styles.suggestedBlock}>
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>Suggested accounts</Text>
              </View>
              {suggestedLoading && suggested.length === 0
                ? [0, 1, 2].map((i) => (
                    <View key={`sug-skel-${i}`} style={styles.suggestRow}>
                      <View style={styles.suggestSkelAvatar} />
                      <View style={styles.suggestSkelMeta}>
                        <View style={styles.suggestSkelLineWide} />
                        <View style={styles.suggestSkelLineNarrow} />
                      </View>
                    </View>
                  ))
                : null}
              {visibleSuggested.map((s) => {
                const p = s.profile;
                const added = Boolean(suggestedAdded[p.id]);
                const highlighted = activeHighlight === p.id;
                return (
                  <View
                    key={p.id}
                    style={[
                      styles.suggestRow,
                      highlighted && styles.suggestRowHighlight,
                    ]}
                  >
                    <Pressable
                      style={styles.suggestMain}
                      onPress={() =>
                        onNavigate({ type: 'profile', userId: p.id })
                      }
                    >
                      <Avatar
                        source={p.avatar}
                        name={p.fullName}
                        size={38}
                      />
                      <View style={styles.suggestMeta}>
                        <Text style={styles.suggestName} numberOfLines={1}>
                          {p.fullName}
                        </Text>
                        {(s.homeUniversity ||
                          s.studyAbroadProgram ||
                          p.homeUniversity ||
                          p.studyAbroadProgram) ? (
                          <View style={styles.schoolPills}>
                            {s.homeUniversity || p.homeUniversity ? (
                              <View style={styles.schoolPill}>
                                <Text
                                  style={styles.schoolPillText}
                                  numberOfLines={1}
                                >
                                  {s.homeUniversity || p.homeUniversity}
                                </Text>
                              </View>
                            ) : null}
                            {s.studyAbroadProgram || p.studyAbroadProgram ? (
                              <View
                                style={[
                                  styles.schoolPill,
                                  styles.schoolPillAbroad,
                                ]}
                              >
                                <Text
                                  style={styles.schoolPillText}
                                  numberOfLines={1}
                                >
                                  {s.studyAbroadProgram ||
                                    p.studyAbroadProgram}
                                </Text>
                              </View>
                            ) : null}
                          </View>
                        ) : null}
                        {s.reason ? (
                          <Text style={styles.commonText} numberOfLines={1}>
                            {s.reason}
                          </Text>
                        ) : null}
                      </View>
                    </Pressable>
                    <Pressable
                      style={[
                        styles.suggestAdd,
                        added && styles.suggestAddOn,
                      ]}
                      disabled={added || suggestedBusy === p.id}
                      onPress={() => void onAddSuggested(p.id)}
                    >
                      <Text
                        style={[
                          styles.suggestAddText,
                          added && styles.suggestAddTextOn,
                        ]}
                      >
                        {added ? 'Added' : 'Add friend'}
                      </Text>
                    </Pressable>
                  </View>
                );
              })}
              {canSeeMoreSuggested || canSeeLessSuggested ? (
                <Pressable
                  style={styles.moreRow}
                  onPress={() => {
                    if (canSeeMoreSuggested) {
                      setSuggestedVisibleCount((c) =>
                        Math.min(c + SUGGESTED_PAGE, suggested.length),
                      );
                    } else {
                      setSuggestedVisibleCount(SUGGESTED_PREVIEW);
                    }
                  }}
                >
                  <Text style={styles.moreText}>
                    {canSeeMoreSuggested ? 'See more' : 'See less'}
                  </Text>
                  <Ionicons
                    name={canSeeMoreSuggested ? 'chevron-down' : 'chevron-up'}
                    size={16}
                    color={colors.openJoin}
                  />
                </Pressable>
              ) : null}
            </View>
          ) : null
        }
        ListEmptyComponent={
          suggested.length > 0 ? null : (
            <Text style={styles.empty}>
              You’re all caught up. Friend activity will show up here.
            </Text>
          )
        }
        renderItem={({ item: row }) => {
          if (row.type === 'header') {
            return (
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>{row.title}</Text>
                <Text style={styles.sectionCount}>{row.count}</Text>
              </View>
            );
          }
          if (row.type === 'more') {
            return (
              <Pressable
                style={styles.moreRow}
                onPress={() =>
                  setExpanded((e) => ({
                    ...e,
                    [row.groupId]: !row.expanded,
                  }))
                }
              >
                <Text style={styles.moreText}>
                  {row.expanded
                    ? 'Show less'
                    : `See ${row.remaining} more`}
                </Text>
                <Ionicons
                  name={row.expanded ? 'chevron-up' : 'chevron-down'}
                  size={16}
                  color={colors.openJoin}
                />
              </Pressable>
            );
          }

          const item = row.notif;
          const fromId = actorId(item);
          const profile = fromId ? profiles[fromId] : null;
          const unread = !item.readAt;
          const status = resolved[item.id];
          const previewUrl = previews[item.id];
          const showInviteActions =
            (item.kind === 'trip_invite' ||
              item.kind === 'trip_invite_reminder') &&
            !status;
          const showJoinActions =
            item.kind === 'trip_join_request' && !status;
          const showInviteFriends =
            item.kind === INVITE_FRIENDS_KIND ||
            item.kind === 'invite_friends' ||
            item.kind === 'core_four_invite' ||
            dataStr((item.data ?? {}) as Record<string, unknown>, 'campaign') ===
              'core_four_invite';          const showSuggestedAdd =
            item.kind === 'suggested_match' && Boolean(fromId);
          const suggestedAlreadyAdded = fromId
            ? Boolean(suggestedAdded[fromId])
            : false;
          const busy = busyId === item.id;

          const notifHighlighted =
            resolvedNotifHighlight != null && item.id === resolvedNotifHighlight;
          return (
            <Pressable
              style={[
                styles.row,
                unread && styles.rowUnread,
                notifHighlighted && styles.notifRowHighlight,
              ]}
              onPress={() => onTap(item)}
            >
              {showInviteFriends ? (
                <View style={styles.inviteIconWrap}>
                  <Ionicons name="people" size={22} color={colors.white} />
                </View>
              ) : (
                <Avatar
                  source={profile?.avatar}
                  name={profile?.fullName || item.title}
                  size={44}
                />
              )}
              <View style={styles.body}>
                <Text
                  style={[styles.rowTitle, unread && styles.rowTitleUnread]}
                >
                  {item.title}
                </Text>
                {item.body ? (
                  <Text
                    style={[styles.rowBody, unread && styles.rowBodyUnread]}
                    numberOfLines={2}
                  >
                    {item.body}
                  </Text>
                ) : null}
                <Text style={styles.ago}>{timeAgo(item.createdAt)}</Text>
                {showSuggestedAdd ? (
                  <View style={styles.actions}>
                    <Pressable
                      style={[
                        styles.suggestAdd,
                        suggestedAlreadyAdded && styles.suggestAddOn,
                      ]}
                      disabled={
                        suggestedAlreadyAdded || suggestedBusy === fromId
                      }
                      onPress={(e) => {
                        e.stopPropagation?.();
                        void markOneRead(item);
                        if (fromId) void onAddSuggested(fromId);
                      }}
                    >
                      <Text
                        style={[
                          styles.suggestAddText,
                          suggestedAlreadyAdded && styles.suggestAddTextOn,
                        ]}
                      >
                        {suggestedAlreadyAdded ? 'Added' : 'Add friend'}
                      </Text>
                    </Pressable>
                  </View>
                ) : null}
                {showInviteFriends ? (
                  <View style={styles.actions}>
                    <Pressable
                      style={[styles.actionBtn, styles.acceptBtn]}
                      onPress={(e) => {
                        e.stopPropagation?.();
                        void markOneRead(item);
                        openInviteShareFor(item);
                      }}
                    >
                      <Ionicons
                        name="share-outline"
                        size={16}
                        color={colors.white}
                      />
                      <Text style={styles.acceptText}>Share invite</Text>
                    </Pressable>
                  </View>
                ) : null}
                {status ? (
                  <Text style={styles.statusNote}>
                    {status === 'accepted' ? 'Accepted' : 'Declined'}
                  </Text>
                ) : null}
                {showInviteActions || showJoinActions ? (
                  <View style={styles.actions}>
                    <Pressable
                      style={[styles.actionBtn, styles.declineBtn]}
                      disabled={busy}
                      onPress={(e) => {
                        e.stopPropagation?.();
                        void markOneRead(item);
                        void (showInviteActions
                          ? respondInvite(item, false)
                          : respondJoin(item, false));
                      }}
                    >
                      {busy ? (
                        <ActivityIndicator size="small" color={colors.textMuted} />
                      ) : (
                        <Text style={styles.declineText}>Decline</Text>
                      )}
                    </Pressable>
                    <Pressable
                      style={[styles.actionBtn, styles.acceptBtn]}
                      disabled={busy}
                      onPress={(e) => {
                        e.stopPropagation?.();
                        void markOneRead(item);
                        void (showInviteActions
                          ? respondInvite(item, true)
                          : respondJoin(item, true));
                      }}
                    >
                      {busy ? (
                        <ActivityIndicator size="small" color="#fff" />
                      ) : (
                        <Text style={styles.acceptText}>Accept</Text>
                      )}
                    </Pressable>
                  </View>
                ) : null}
              </View>
              {previewUrl ? (
                <Image
                  source={toImageSource(previewUrl)}
                  style={styles.previewThumb}
                />
              ) : showInviteFriends ? (
                <Pressable
                  style={styles.inviteShareIcon}
                  hitSlop={10}
                  onPress={(e) => {
                    e.stopPropagation?.();
                    void markOneRead(item);
                    openInviteShareFor(item);
                  }}
                  accessibilityLabel="Share invite"
                >
                  <Ionicons
                    name="share-outline"
                    size={22}
                    color={colors.openJoin}
                  />
                </Pressable>
              ) : unread && !status ? (
                <View style={styles.dot} />
              ) : null}
            </Pressable>
          );
        }}
      />
    </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.white },
  header: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  back: { width: 40, alignItems: 'center' },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 20,
    color: colors.black,
  },
  empty: {
    textAlign: 'center',
    marginTop: 48,
    color: colors.textMuted,
    fontFamily: fonts.regular,
  },
  suggestedBlock: {
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  suggestSkelAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#E4EBED',
  },
  suggestSkelMeta: {
    flex: 1,
    gap: 6,
  },
  suggestSkelLineWide: {
    height: 10,
    width: '62%',
    borderRadius: 5,
    backgroundColor: '#E4EBED',
  },
  suggestSkelLineNarrow: {
    height: 8,
    width: '40%',
    borderRadius: 5,
    backgroundColor: '#Eef2F3',
  },
  suggestRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  notifRowHighlight: {
    backgroundColor: 'rgba(23, 88, 100, 0.12)',
    borderColor: colors.openJoin,
    borderWidth: 1.5,
    borderRadius: 14,
  },
  suggestRowHighlight: {
    backgroundColor: 'rgba(23, 88, 100, 0.12)',
    borderRadius: 12,
    marginHorizontal: 8,
    paddingHorizontal: 8,
    borderWidth: 1.5,
    borderColor: colors.brandTeal,
  },
  suggestMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  suggestMeta: { flex: 1, minWidth: 0 },
  suggestName: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.black,
  },
  schoolPills: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    gap: 4,
    marginTop: 2,
  },
  schoolPill: {
    backgroundColor: colors.brandMint,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 2,
    maxWidth: '48%',
    flexShrink: 1,
  },
  schoolPillAbroad: {
    backgroundColor: '#F0EAF8',
  },
  schoolPillText: {
    fontFamily: fonts.bold,
    fontSize: 10,
    color: colors.brandTeal,
  },
  commonText: {
    marginTop: 2,
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textMuted,
  },
  suggestAdd: {
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: colors.brandTeal,
  },
  suggestAddOn: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.divider,
  },
  suggestAddText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.white,
  },
  suggestAddTextOn: {
    color: colors.black,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 8,
    backgroundColor: colors.white,
  },
  sectionTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 16,
    color: colors.black,
  },
  sectionCount: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.textMuted,
  },
  moreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  moreText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.openJoin,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.divider,
  },
  rowUnread: { backgroundColor: 'rgba(23,88,100,0.06)' },
  body: { flex: 1, minWidth: 0 },
  rowTitle: {
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.black,
  },
  rowTitleUnread: {
    fontFamily: fonts.extraBold,
  },
  rowBody: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: '#444',
    marginTop: 2,
  },
  rowBodyUnread: {
    fontFamily: fonts.bold,
    color: colors.black,
  },
  ago: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 4,
  },
  previewThumb: {
    width: 44,
    height: 44,
    borderRadius: 6,
    backgroundColor: colors.divider,
  },
  inviteIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.brandTeal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inviteShareIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E8F4F3',
  },
  statusNote: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.openJoin,
    marginTop: 6,
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  actionBtn: {
    minWidth: 88,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  declineBtn: {
    backgroundColor: '#F2F2F2',
  },
  acceptBtn: {
    backgroundColor: colors.brandTeal,
    flexDirection: 'row',
    alignItems: 'center',
  },
  acceptText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: '#fff',
  },
  declineText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.black,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.openJoin,
    marginTop: 6,
  },
});
