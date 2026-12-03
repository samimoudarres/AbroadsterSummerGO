import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-reanimated';
import { colors, fonts } from '../../constants/theme';
import type {
  ChatProfile,
  FeedAlbumCard,
  FeedPost,
} from '../../data/chatTypes';
import {
  chatRepo,
  DEMO_ME_ID,
  hydrateCachedMeFromDisk,
  initChat,
  isOwnSender,
  peekCachedMe,
  subscribeChat,
} from '../../lib/chat/repository';
import {
  ABROADSTER_HEADER_ICON,
  AbroadsterTopBar,
} from '../common/AbroadsterTopBar';
import { FeedAlbumRail } from './FeedAlbumRail';
import { FeedPostCard } from './FeedPostCard';
import { StampersSheet } from './StampersSheet';
import { CommentsSheet } from './CommentsSheet';
import { BellIcon, CameraIcon } from './HomeIcons';
import { SharePostSheet } from './SharePostSheet';
import { FriendFinderFeedCard } from '../friendFinder/FriendFinderFeedCard';
import type { AboutYouPost } from '../../lib/friendFinder/types';
import { friendFinderRepo } from '../../lib/friendFinder/repository';
import { buildHomeFeedWithAboutYou } from '../../lib/friendFinder/homeFeedInterleave';
import { TourTarget } from '../onboarding/TourTarget';

type FeedRow =
  | { type: 'post'; post: FeedPost; key: string }
  | { type: 'albums'; albums: FeedAlbumCard[]; key: string }
  | { type: 'aboutYou'; post: AboutYouPost; key: string };

interface HomeFeedScreenProps {
  onOpenProfile: (user: ChatProfile) => void;
  onOpenAlbum: (tripId: string) => void;
  onOpenNotifications: () => void;
  onOpenCreatePost: () => void;
  onOpenLocation: (post: FeedPost) => void;
  onSharedToTrip?: (channelId: string) => void;
  focusPostId?: string | null;
  onConsumedFocusPost?: () => void;
  /** Bump to scroll Home feed to the first Friend Finder (About You) card. */
  focusFriendFinderToken?: number;
  onConsumedFocusFriendFinder?: () => void;
  /** Bump to force feed reload after creating a post */
  feedNonce?: number;
  onOpenTaggedTrip?: (tripId: string) => void;
  onEditPost?: (postId: string) => void;
  onOpenFriendFinderFeed?: (posts?: AboutYouPost[], startId?: string) => void;
  /** When false, defer network refresh so map friends win the cold-open race. */
  active?: boolean;
}

export function HomeFeedScreen({
  onOpenProfile,
  onOpenAlbum,
  onOpenNotifications,
  onOpenCreatePost,
  onOpenLocation,
  onSharedToTrip,
  focusPostId = null,
  onConsumedFocusPost,
  focusFriendFinderToken = 0,
  onConsumedFocusFriendFinder,
  feedNonce = 0,
  onOpenTaggedTrip,
  onEditPost,
  onOpenFriendFinderFeed,
  active = true,
}: HomeFeedScreenProps) {
  const listRef = useRef<FlatList<FeedRow>>(null);
  const impressedAboutYou = useRef<Set<string>>(new Set());
  const [meId, setMeId] = useState(DEMO_ME_ID);
  const [friendIds, setFriendIds] = useState<Set<string>>(new Set());
  const [pendingFriendIds, setPendingFriendIds] = useState<Set<string>>(
    new Set(),
  );
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [aboutYouPosts, setAboutYouPosts] = useState<AboutYouPost[]>([]);
  const [albums, setAlbums] = useState<FeedAlbumCard[]>([]);
  const [profiles, setProfiles] = useState<Record<string, ChatProfile>>({});
  const [unread, setUnread] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  /** False until first feed load finishes — avoids empty-state flash on tab switch. */
  const [feedReady, setFeedReady] = useState(false);
  const [sharePost, setSharePost] = useState<FeedPost | null>(null);
  const [stampersPostId, setStampersPostId] = useState<string | null>(null);
  const [commentsPost, setCommentsPost] = useState<FeedPost | null>(null);
  const [highlightPostId, setHighlightPostId] = useState<string | null>(null);

  const loadProfiles = useCallback(async (ids: string[]) => {
    const unique = [...new Set(ids.filter(Boolean))];
    const map: Record<string, ChatProfile> = {};
    await Promise.all(
      unique.map(async (id) => {
        const p = await chatRepo.getProfile(id);
        if (p) map[id] = p;
      }),
    );
    setProfiles((prev) => ({ ...prev, ...map }));
  }, []);

  const refresh = useCallback(async () => {
    // Entire body in try/finally so a hung initChat/getMe can never leave
    // the home tab stuck on a permanent blank ListEmptyComponent.
    try {
      // Kick identity off-path — do not block feed RPCs on initChat/getMe.
      void initChat().catch(() => {});
      void (async () => {
        try {
          const warm =
            peekCachedMe() ??
            (await hydrateCachedMeFromDisk().catch(() => null));
          if (warm?.id) setMeId(warm.id);
          else {
            const me = await chatRepo.getMe();
            setMeId(me.id);
          }
        } catch {
          // keep prior meId
        }
      })();

      void import('../../lib/analytics/recordActivity')
        .then((m) => m.recordUserActivity('home_feed'))
        .catch(() => {});

      const [feed, albumCards, count, friends, aboutYou] = await Promise.all([
        chatRepo.listHomeFeed(40, 0).catch(() => [] as FeedPost[]),
        chatRepo.listFeedAlbums(24).catch(() => [] as FeedAlbumCard[]),
        chatRepo.getUnreadNotificationCount().catch(() => 0),
        chatRepo.getFriendIds().catch(() => [] as string[]),
        friendFinderRepo.listFeed(40, 0).catch(() => [] as AboutYouPost[]),
      ]);
      // Don't blank a healthy feed on a transient empty/failed refresh.
      setPosts((prev) => (feed.length > 0 || prev.length === 0 ? feed : prev));
      setAboutYouPosts(aboutYou);
      setAlbums((prev) =>
        albumCards.length > 0 || prev.length === 0 ? albumCards : prev,
      );
      setUnread(count);
      setFriendIds(new Set(friends));
      impressedAboutYou.current = new Set();
      // Paint feed/About You immediately — profiles fill avatars in background.
      setFeedReady(true);
      // Prefetch first-screen photos into expo-image disk cache (thumbs when known).
      void import('../../lib/images/displayUrl')
        .then(({ collectPrefetchUrls }) => {
          const covers = feed
            .slice(0, 8)
            .flatMap((p) => (p.photoUrls ?? []).slice(0, 1));
          const aboutCovers = aboutYou
            .slice(0, 4)
            .map((p) => p.slides?.[0]?.uri)
            .filter(Boolean) as string[];
          const albumCovers = albumCards
            .slice(0, 6)
            .flatMap((a) => (a.coverUrls ?? []).slice(0, 1));
          const urls = [
            ...collectPrefetchUrls(covers, 'feed', 8),
            ...collectPrefetchUrls(aboutCovers, 'feed', 4),
            ...collectPrefetchUrls(albumCovers, 'cover', 6),
          ];
          if (!urls.length) return;
          return import('expo-image').then(({ Image }) =>
            Image.prefetch(urls),
          );
        })
        .catch(() => {});
      const ids = [
        ...feed.flatMap((p) => [p.authorId, ...(p.stamperPreviewIds ?? [])]),
        ...albumCards.flatMap((a) => [a.ownerId, ...a.memberIds]),
        ...aboutYou.map((p) => p.userId),
      ];
      void loadProfiles(ids).catch(() => {});
      const meForCache = peekCachedMe();
      if (meForCache?.id) {
        void import('../../lib/startupCache')
          .then((m) =>
            m.saveCachedHomeFeed(meForCache.id, {
              posts: feed,
              aboutYou,
              albums: albumCards,
              friendIds: friends,
            }),
          )
          .catch(() => {});
      }
    } finally {
      setFeedReady(true);
    }
  }, [loadProfiles]);

  // Instant paint from last session while network refresh runs.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const me =
          peekCachedMe() ??
          (await hydrateCachedMeFromDisk().catch(() => null));
        if (!me?.id || cancelled) return;
        setMeId(me.id);
        const { loadCachedHomeFeed } = await import('../../lib/startupCache');
        const cached = await loadCachedHomeFeed(me.id);
        if (!cached || cancelled) return;
        if (cached.posts.length) setPosts(cached.posts);
        if (cached.aboutYou.length) setAboutYouPosts(cached.aboutYou);
        if (cached.albums.length) setAlbums(cached.albums);
        if (cached.friendIds.length) setFriendIds(new Set(cached.friendIds));
        setFeedReady(true);
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!active) return;
    void refresh();
    let t: ReturnType<typeof setTimeout> | null = null;
    const unsub = subscribeChat(() => {
      // Debounce chat-driven refreshes so tab switches stay snappy.
      if (t) clearTimeout(t);
      t = setTimeout(() => {
        void refresh();
      }, 700);
    });
    return () => {
      if (t) clearTimeout(t);
      unsub();
    };
  }, [refresh, active]);

  useEffect(() => {
    if (feedNonce <= 0) return;
    let cancelled = false;
    (async () => {
      await refresh();
      if (cancelled || !focusPostId) return;
      // Ensure the post we just shared is visible at the top even if ranking lags
      try {
        const fresh = await chatRepo.getPost(focusPostId);
        if (cancelled || !fresh) return;
        setPosts((prev) => {
          const rest = prev.filter((p) => p.id !== fresh.id);
          return [fresh, ...rest];
        });
        await loadProfiles([fresh.authorId, ...(fresh.stamperPreviewIds ?? [])]);
      } catch {
        // refresh already ran
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [feedNonce, refresh, focusPostId, loadProfiles]);

  const rows = useMemo(() => {
    const built = buildHomeFeedWithAboutYou({
      posts,
      aboutYou: aboutYouPosts,
      albums,
    });
    let ayN = 0;
    let albumN = 0;
    return built.map((item): FeedRow => {
      if (item.type === 'post') {
        return { type: 'post', post: item.post, key: `post-${item.post.id}` };
      }
      if (item.type === 'albums') {
        const key = `albums-${albumN++}`;
        return { type: 'albums', albums: item.albums, key };
      }
      const key = `about-you-${item.post.id}-${ayN++}`;
      return { type: 'aboutYou', post: item.post, key };
    });
  }, [posts, albums, aboutYouPosts]);

  useEffect(() => {
    if (!focusPostId || !rows.length) return;
    const index = rows.findIndex(
      (r) => r.type === 'post' && r.post.id === focusPostId,
    );
    if (index < 0) {
      // Wait for refresh / prepend — don't clear focus yet
      return;
    }
    setHighlightPostId(focusPostId);
    const t = setTimeout(() => {
      try {
        listRef.current?.scrollToIndex({
          index,
          animated: true,
          viewPosition: 0.08,
        });
      } catch {
        listRef.current?.scrollToOffset({ offset: 0, animated: true });
      }
      onConsumedFocusPost?.();
    }, 120);
    const clearHl = setTimeout(() => setHighlightPostId(null), 2200);
    return () => {
      clearTimeout(t);
      clearTimeout(clearHl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusPostId, rows]);

  useEffect(() => {
    if (!focusFriendFinderToken || !rows.length) return;
    const index = rows.findIndex((r) => r.type === 'aboutYou');
    if (index < 0) {
      // Feed may still be loading About You cards — keep token until they appear.
      return;
    }
    const t = setTimeout(() => {
      try {
        listRef.current?.scrollToIndex({
          index,
          animated: true,
          viewPosition: 0.06,
        });
      } catch {
        listRef.current?.scrollToOffset({ offset: 0, animated: true });
      }
      onConsumedFocusFriendFinder?.();
    }, 160);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusFriendFinderToken, rows]);

  const onDeletePost = async (post: FeedPost) => {
    try {
      await chatRepo.deletePost(post.id);
      setPosts((prev) => prev.filter((p) => p.id !== post.id));
    } catch (e: any) {
      Alert.alert('Couldn’t delete', e?.message ?? 'Please try again.');
    }
  };

  const onToggleStamp = async (post: FeedPost) => {
    const wasStamped = post.iStamped;
    const optimisticIds = wasStamped
      ? (post.stamperPreviewIds ?? []).filter((id) => !isOwnSender(id, meId))
      : [
          meId,
          ...(post.stamperPreviewIds ?? []).filter((id) => !isOwnSender(id, meId)),
        ].slice(0, 6);
    const optimistic: FeedPost = {
      ...post,
      iStamped: !wasStamped,
      stampCount: wasStamped
        ? Math.max(0, post.stampCount - 1)
        : post.stampCount + 1,
      stamperPreviewIds: optimisticIds,
    };
    setPosts((prev) => prev.map((p) => (p.id === post.id ? optimistic : p)));
    try {
      const updated = await chatRepo.togglePostStamp(post.id);
      if (updated) {
        setPosts((prev) =>
          prev.map((p) => {
            if (p.id !== post.id) return p;
            const stamperPreviewIds = updated.iStamped
              ? [
                  meId,
                  ...(p.stamperPreviewIds ?? []).filter(
                    (id) => !isOwnSender(id, meId),
                  ),
                ].slice(0, 6)
              : (p.stamperPreviewIds ?? []).filter(
                  (id) => !isOwnSender(id, meId),
                );
            return {
              ...p,
              iStamped: updated.iStamped,
              stampCount: updated.stampCount,
              stamperPreviewIds,
            };
          }),
        );
        if (updated.iStamped) {
          await loadProfiles([meId]);
        }
      }
    } catch {
      setPosts((prev) => prev.map((p) => (p.id === post.id ? post : p)));
    }
  };

  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 55,
    minimumViewTime: 600,
  }).current;

  const onViewableItemsChanged = useRef(
    ({
      viewableItems,
    }: {
      viewableItems: Array<{ item: FeedRow; isViewable: boolean }>;
    }) => {
      for (const v of viewableItems) {
        if (!v.isViewable || v.item.type !== 'aboutYou') continue;
        const id = v.item.post.id;
        if (impressedAboutYou.current.has(id)) continue;
        impressedAboutYou.current.add(id);
        void friendFinderRepo.recordFeedEvent(id, 'home_view');
      }
    },
  ).current;

  /** Left-edge swipe right opens create post (Instagram camera drawer). */
  const edgeOpen = Gesture.Pan()
    .activeOffsetX(24)
    .failOffsetY([-20, 20])
    .onEnd((e) => {
      'worklet';
      if (e.translationX > 60 && e.x < 48) {
        runOnJS(onOpenCreatePost)();
      }
    });

  return (
    <GestureDetector gesture={edgeOpen}>
    <View style={styles.root}>
      <StatusBar style="light" />
      <AbroadsterTopBar
        left={
          <TourTarget id="home.createPost" pad={6}>
            <Pressable
              onPress={onOpenCreatePost}
              hitSlop={12}
              style={styles.iconBtn}
              accessibilityLabel="Create post"
            >
              <CameraIcon size={24} color={ABROADSTER_HEADER_ICON} />
            </Pressable>
          </TourTarget>
        }
        right={
          <Pressable
            onPress={onOpenNotifications}
            hitSlop={12}
            style={styles.iconBtn}
            accessibilityLabel="Notifications"
          >
            <BellIcon size={28} color={ABROADSTER_HEADER_ICON} />
            {unread > 0 ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>
                  {unread > 9 ? '9+' : String(unread)}
                </Text>
              </View>
            ) : null}
          </Pressable>
        }
      />

      <FlatList
        ref={listRef}
        data={rows}
        keyExtractor={(item) => item.key}
        initialNumToRender={4}
        maxToRenderPerBatch={4}
        windowSize={7}
        updateCellsBatchingPeriod={50}
        onScrollToIndexFailed={(info) => {
          setTimeout(() => {
            listRef.current?.scrollToIndex({
              index: info.index,
              animated: true,
              viewPosition: 0.08,
            });
          }, 250);
        }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              await refresh();
              setRefreshing(false);
            }}
            tintColor={colors.openJoin}
          />
        }
        contentContainerStyle={{ paddingBottom: 120 }}
        viewabilityConfig={viewabilityConfig}
        onViewableItemsChanged={onViewableItemsChanged}
        renderItem={({ item }) => {
          if (item.type === 'albums') {
            return (
              <FeedAlbumRail
                albums={item.albums}
                profiles={profiles}
                onOpenAlbum={onOpenAlbum}
              />
            );
          }
          if (item.type === 'aboutYou') {
            return (
              <FriendFinderFeedCard
                post={item.post}
                meId={meId}
                friendIds={friendIds}
                onOpenFeed={(_list, startId) => {
                  const id = startId || item.post.id;
                  void friendFinderRepo.recordFeedEvent(id, 'open');
                  onOpenFriendFinderFeed?.(aboutYouPosts, id);
                }}
                onOpenProfile={onOpenProfile}
                onAddFriend={(userId) => {
                  setFriendIds((prev) => new Set(prev).add(userId));
                  void chatRepo.addFriend(userId).catch(() => {});
                }}
              />
            );
          }
          const post = item.post;
          const stampers = (post.stamperPreviewIds ?? [])
            .filter((id) => !isOwnSender(id, meId))
            .map((id) => profiles[id])
            .filter(Boolean) as ChatProfile[];
          return (
            <View
              style={
                highlightPostId === post.id ? styles.highlightWrap : undefined
              }
            >
              <FeedPostCard
                post={post}
                author={profiles[post.authorId] ?? null}
                stampers={stampers}
                onOpenProfile={onOpenProfile}
                onOpenStampers={(p) => setStampersPostId(p.id)}
                onToggleStamp={onToggleStamp}
                onShare={setSharePost}
                onOpenComments={setCommentsPost}
                onOpenLocation={onOpenLocation}
                onOpenTaggedTrip={onOpenTaggedTrip}
                isOwnPost={isOwnSender(post.authorId, meId)}
                showAddFriend={
                  !isOwnSender(post.authorId, meId) &&
                  !friendIds.has(post.authorId) &&
                  !pendingFriendIds.has(post.authorId)
                }
                onAddFriend={(userId) => {
                  setPendingFriendIds((prev) => new Set(prev).add(userId));
                  setFriendIds((prev) => new Set(prev).add(userId));
                  void (async () => {
                    try {
                      await chatRepo.addFriend(userId);
                    } catch {
                      setFriendIds((prev) => {
                        const next = new Set(prev);
                        next.delete(userId);
                        return next;
                      });
                      setPendingFriendIds((prev) => {
                        const next = new Set(prev);
                        next.delete(userId);
                        return next;
                      });
                      Alert.alert(
                        'Couldn’t add friend',
                        'Try again in a moment.',
                      );
                    }
                  })();
                }}
                onEditPost={(p) => onEditPost?.(p.id)}
                onDeletePost={onDeletePost}
                onToggleCommentsDisabled={(p, disabled) => {
                  void (async () => {
                    try {
                      await chatRepo.setPostCommentsDisabled(p.id, disabled);
                      setPosts((prev) =>
                        prev.map((x) =>
                          x.id === p.id
                            ? { ...x, commentsDisabled: disabled }
                            : x,
                        ),
                      );
                    } catch (e: any) {
                      Alert.alert(
                        'Couldn’t update comments',
                        e?.message ?? 'Try again.',
                      );
                    }
                  })();
                }}
              />
            </View>
          );
        }}
        ListEmptyComponent={
          !feedReady ? (
            <View style={styles.empty} />
          ) : (
            <View style={styles.empty}>
              <Text style={styles.emptyText}>
                No posts yet — pull to refresh.
              </Text>
            </View>
          )
        }
      />

      <SharePostSheet
        post={sharePost}
        visible={!!sharePost}
        onClose={() => setSharePost(null)}
        onShared={(target) => {
          setSharePost(null);
          if (target?.type === 'trip_channel' && onSharedToTrip) {
            onSharedToTrip(target.channelId);
          }
        }}
      />

      <StampersSheet
        visible={Boolean(stampersPostId)}
        postId={stampersPostId}
        onClose={() => setStampersPostId(null)}
        onOpenProfile={onOpenProfile}
      />

      <CommentsSheet
        visible={Boolean(commentsPost)}
        postId={commentsPost?.id ?? null}
        commentsDisabled={Boolean(commentsPost?.commentsDisabled)}
        isOwnPost={
          commentsPost
            ? isOwnSender(commentsPost.authorId, meId)
            : false
        }
        onClose={() => setCommentsPost(null)}
        onOpenProfile={onOpenProfile}
        onCommentsChanged={(postId, count, preview) => {
          setPosts((prev) =>
            prev.map((p) =>
              p.id === postId
                ? {
                    ...p,
                    commentCount: count,
                    commentPreviewBody: preview?.body ?? null,
                    commentPreviewAuthor:
                      preview?.author?.fullName ?? p.commentPreviewAuthor ?? null,
                  }
                : p,
            ),
          );
          setCommentsPost((cur) =>
            cur && cur.id === postId
              ? {
                  ...cur,
                  commentCount: count,
                  commentPreviewBody: preview?.body ?? null,
                  commentPreviewAuthor:
                    preview?.author?.fullName ??
                    cur.commentPreviewAuthor ??
                    null,
                }
              : cur,
          );
        }}
      />
    </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.brandCream },
  iconBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: 4,
    right: 4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.brandCoral,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  badgeText: {
    color: colors.white,
    fontSize: 10,
    fontFamily: fonts.bold,
  },
  empty: { padding: 40, alignItems: 'center' },
  emptyText: { color: colors.textMuted, fontFamily: fonts.regular },
  highlightWrap: {
    borderWidth: 2,
    borderColor: colors.openJoin,
    backgroundColor: 'rgba(23,88,100,0.08)',
  },
});
