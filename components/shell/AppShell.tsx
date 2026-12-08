import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  InteractionManager,
  StyleSheet,
  View,
} from 'react-native';
import * as Linking from 'expo-linking';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { CommunityScreen } from '../community/CommunityScreen';
import { TripsScreen } from '../trips/TripsScreen';
import { CreateTripScreen } from '../trips/CreateTripScreen';
import { TripAlbumScreen } from '../trips/TripAlbumScreen';
import { TaggedTripSheet } from '../trips/TaggedTripSheet';
import { DraftTripScheduleScreen } from '../trips/DraftTripScheduleScreen';
import { DraftTripEditorScreen } from '../trips/DraftTripEditorScreen';
import { PublishTentativeTripSheet } from '../trips/PublishTentativeTripSheet';
import { parseISODateLocal } from '../../lib/trips/draftSchedule';
import { HomeFeedScreen } from '../home/HomeFeedScreen';
import {
  NotificationsScreen,
  type NotificationNav,
} from '../home/NotificationsScreen';
import { CreatePostScreen } from '../home/CreatePostScreen';
import { BottomNav } from '../navigation/BottomNav';
import { ProfileModal } from '../profile/ProfileModal';
import { AboutYouStudio } from '../friendFinder/AboutYouStudio';
import { FriendFinderFeedScreen } from '../friendFinder/FriendFinderFeedScreen';
import type { AboutYouPost } from '../../lib/friendFinder/types';
import { SuggestedAccountsOverlay } from '../profile/SuggestedAccountsOverlay';
import { AppStoreReviewPrompt } from '../reviews/AppStoreReviewPrompt';
import { bootstrapReviewOpenCount } from '../../lib/reviews/appStoreReview';
import { FriendMatchFlow } from '../match/FriendMatchFlow';
import { ForceUpdateGate } from '../common/ForceUpdateGate';
import {
  CreateAccountGate,
  GuestLockedTab,
} from '../common/CreateAccountGate';
import { GuestHomePreview } from '../common/GuestHomePreview';
import { GuestTripsPreview } from '../common/GuestTripsPreview';
import {
  OnboardingTourOverlay,
  ONBOARDING_TOUR_STEPS,
} from '../onboarding/OnboardingTourOverlay';
import {
  fetchAppUpdatePolicy,
  needsAppStoreUpdate,
  promptAppStoreUpdate,
} from '../../lib/app/updatePolicy';
import { getUserById } from '../../data/mockMapData';
import {
  allowDemoSeedMerge,
  chatRepo,
  initChat,
} from '../../lib/chat/repository';
import { warmOwnProfileCache } from '../../lib/profile/profileCache';
import { schoolMapTarget } from '../../lib/schoolMapTarget';
import { useAuth } from '../../lib/auth/AuthContext';
import { useBottomNavClearance } from '../../lib/layout/safeArea';
import { startNotificationResponseRouting } from '../../lib/push/notificationRouting';
import {
  cancelWeeklyFriendsTripsReminder,
  ensureWeeklyFriendsTripsReminder,
} from '../../lib/trips/weeklyFriendsTripsReminder';
import { parseTripInviteTokenFromUrl } from '../../lib/trips/inviteLinks';
import {
  subscribeTripInviteToken,
  takePendingTripInviteToken,
} from '../../lib/trips/pendingTripInvite';
import type { UserProfile } from '../../data/types';
import type { ChatProfile, ChatTrip, FeedPost } from '../../data/chatTypes';
import type { MapCamera } from '../map/mapTypes';
import { BRAND_TEAL, colors } from '../../constants/theme';

const MapScreen = lazy(() =>
  import('../map/MapScreen').then((m) => ({ default: m.MapScreen })),
);

type TabKey = 'home' | 'messages' | 'trips' | 'map' | 'profile';

/** Rough city centers for demo posts without coords. */
const LOCATION_COORDS: Record<string, { latitude: number; longitude: number; zoom: number }> = {
  'Santorini, Greece': { latitude: 36.3932, longitude: 25.4615, zoom: 11.5 },
  'Paris, France': { latitude: 48.8566, longitude: 2.3522, zoom: 12.2 },
  'Rome, Italy': { latitude: 41.9028, longitude: 12.4964, zoom: 12 },
  'Barcelona, Spain': { latitude: 41.3874, longitude: 2.1686, zoom: 12 },
  'Lisbon, Portugal': { latitude: 38.7223, longitude: -9.1393, zoom: 12 },
  'London, UK': { latitude: 51.5074, longitude: -0.1278, zoom: 11.8 },
  'Amsterdam, Netherlands': { latitude: 52.3676, longitude: 4.9041, zoom: 12 },
  'Athens, Greece': { latitude: 37.9838, longitude: 23.7275, zoom: 12 },
  'Sicily, Italy': { latitude: 37.5994, longitude: 14.0154, zoom: 8.8 },
  'Nice, France': { latitude: 43.7102, longitude: 7.262, zoom: 12 },
};

function chatToUserProfile(
  user: ChatProfile,
  friend = false,
): UserProfile {
  const mock = allowDemoSeedMerge() ? getUserById(user.id) : undefined;
  return {
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    fullName: user.fullName,
    avatar: user.avatar,
    homeUniversity: user.homeUniversity,
    studyAbroadProgram: user.studyAbroadProgram,
    hostCity: user.hostCity || mock?.hostCity || '',
    hostCountry: user.hostCountry || mock?.hostCountry || '',
    semester: user.semester || mock?.semester || '',
    bio: user.bio || mock?.bio || undefined,
    countriesVisited: user.countriesVisited ?? mock?.countriesVisited ?? 0,
    isFriend: friend || mock?.isFriend || false,
    locationPrivacy: mock?.locationPrivacy ?? 'city',
    latitude: mock?.latitude ?? 48.8566,
    longitude: mock?.longitude ?? 2.3522,
    locationLabel: mock?.locationLabel ?? '',
    passportBadges: mock?.passportBadges ?? [],
    albums: [],
    posts: [],
    isVerifiedStudent: user.isVerifiedStudent,
  };
}

/** Map pins already have profile fields — open instantly without awaiting getProfile. */
function userToChatProfile(user: UserProfile): ChatProfile {
  return {
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    fullName: user.fullName,
    avatar: user.avatar,
    homeUniversity: user.homeUniversity || '',
    studyAbroadProgram: user.studyAbroadProgram || '',
    homeAccent: '#9D9D9D',
    abroadAccent: '#9B51E0',
    hostCity: user.hostCity || '',
    hostCountry: user.hostCountry || '',
    semester: user.semester || '',
    bio: user.bio || '',
    countriesVisited: user.countriesVisited ?? 0,
    isVerifiedStudent: user.isVerifiedStudent,
    locationPrivacy: user.locationPrivacy ?? null,
    // Client will recompute; seed from any cached miles if present on profile.
    explorerScoreMiles:
      typeof (user as any).explorerScoreMiles === 'number'
        ? (user as any).explorerScoreMiles
        : null,
  };
}

function GuestBusySkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, i) => (
        <View
          key={`guest-skel-${i}`}
          style={{
            height: 72,
            borderRadius: 16,
            backgroundColor: i % 2 === 0 ? '#E4ECEE' : '#D7E3E6',
            marginBottom: 10,
          }}
        />
      ))}
    </>
  );
}

export function AppShell() {
  const {
    openMapOnboardingAfterAuth,
    clearOpenMapOnboardingAfterAuth,
    isGuest,
    requestGuestSignup,
  } = useAuth();
  const navClearance = useBottomNavClearance();

  useEffect(() => {
    bootstrapReviewOpenCount();
  }, []);

  const [activeTab, setActiveTab] = useState<TabKey>('map');
  /** Defer mounting heavy tabs so map friends win the cold-open network race. */
  const [homeEnabled, setHomeEnabled] = useState(false);
  const [messagesMounted, setMessagesMounted] = useState(false);
  const [tripsMounted, setTripsMounted] = useState(false);
  const [guestGateOpen, setGuestGateOpen] = useState(false);
  const [dmUserId, setDmUserId] = useState<string | null>(null);
  const [dmThreadIdIntent, setDmThreadIdIntent] = useState<string | null>(null);
  const [profileUser, setProfileUser] = useState<UserProfile | null>(null);
  const [meProfile, setMeProfile] = useState<UserProfile | null>(null);
  const [showProfile, setShowProfile] = useState(false);
  const [showCreateTrip, setShowCreateTrip] = useState(false);
  const [showDraftSchedule, setShowDraftSchedule] = useState(false);
  const [draftScheduleRefresh, setDraftScheduleRefresh] = useState(0);
  const [forceMineTabToken, setForceMineTabToken] = useState(0);
  const [draftEditor, setDraftEditor] = useState<{
    startISO: string;
    endISO: string;
    trip: ChatTrip | null;
  } | null>(null);
  const [publishDraftTrip, setPublishDraftTrip] = useState<ChatTrip | null>(
    null,
  );
  const [draftSemester, setDraftSemester] = useState<string | null>(null);
  const [albumTripId, setAlbumTripId] = useState<string | null>(null);
  /** Invite token from deep link — album can offer Join via link. */
  const [albumInviteToken, setAlbumInviteToken] = useState<string | null>(null);
  /** Trip tagged on a post — bottom sheet preview */
  const [taggedTripId, setTaggedTripId] = useState<string | null>(null);
  /** After creating a trip, jump to messages so the new trip channel is findable */
  const [focusTripChannelId, setFocusTripChannelId] = useState<string | null>(null);
  const [focusSchoolChannel, setFocusSchoolChannel] = useState<{
    channelId: string;
    communityId: string;
    slug?: string;
  } | null>(null);
  const [weekendFriendsFocusToken, setWeekendFriendsFocusToken] = useState(0);
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifHighlightUserId, setNotifHighlightUserId] = useState<
    string | null
  >(null);
  const [notifHighlightNotificationId, setNotifHighlightNotificationId] =
    useState<string | null>(null);
  const [notifExpandSuggested, setNotifExpandSuggested] = useState(false);
  const [showCreatePost, setShowCreatePost] = useState(false);
  const [editPostId, setEditPostId] = useState<string | null>(null);
  const [showAboutYouStudio, setShowAboutYouStudio] = useState(false);
  const [aboutYouEditPost, setAboutYouEditPost] =
    useState<AboutYouPost | null>(null);
  const [showFriendFinderFeed, setShowFriendFinderFeed] = useState(false);
  const [friendFinderSeedPosts, setFriendFinderSeedPosts] = useState<
    AboutYouPost[]
  >([]);
  const [friendFinderStartId, setFriendFinderStartId] = useState<
    string | null
  >(null);
  /** Bump to scroll Home feed to Friend Finder cards (push / inbox). */
  const [focusFriendFinderToken, setFocusFriendFinderToken] = useState(0);
  const [aboutYouFocusPost, setAboutYouFocusPost] =
    useState<AboutYouPost | null>(null);
  const [mapFocus, setMapFocus] = useState<MapCamera | null>(null);
  const [mapRecenterNonce, setMapRecenterNonce] = useState(0);
  const [mapResetNonce, setMapResetNonce] = useState(0);
  const [mapSchoolNav, setMapSchoolNav] = useState<{
    kind: 'home' | 'abroad';
    label: string;
  } | null>(null);
  const [focusPostId, setFocusPostId] = useState<string | null>(null);
  const [feedNonce, setFeedNonce] = useState(0);
  const [firstMapOnboarding, setFirstMapOnboarding] = useState(false);
  const [showSuggestedOverlay, setShowSuggestedOverlay] = useState(false);
  const [showFriendQuiz, setShowFriendQuiz] = useState(false);
  const [friendQuizMode, setFriendQuizMode] = useState<'new' | 'returning'>(
    'returning',
  );
  const [mapIntroNonce, setMapIntroNonce] = useState(0);
  const [searchTipNonce, setSearchTipNonce] = useState(0);
  const [pendingMapIntro, setPendingMapIntro] = useState(false);
  const [tourVisible, setTourVisible] = useState(false);
  const [tourStep, setTourStep] = useState(0);
  const [forceChatSidebar, setForceChatSidebar] = useState(false);
  const [forcePassportTab, setForcePassportTab] = useState(false);
  const [forcePostsTab, setForcePostsTab] = useState(false);
  const [pendingProductTour, setPendingProductTour] = useState(false);

  const createX = useSharedValue(0);
  const createPostOpen = showCreatePost || Boolean(editPostId);
  useEffect(() => {
    if (createPostOpen) {
      createX.value = -420;
      createX.value = withTiming(0, { duration: 280 });
    }
  }, [createPostOpen]);
  const createSlideStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: createX.value }],
  }));

  const openCreatePost = () => {
    setEditPostId(null);
    setShowCreatePost(true);
  };
  const openEditPost = (postId: string) => {
    setShowCreatePost(false);
    setEditPostId(postId);
  };
  const closeCreatePost = () => {
    setShowCreatePost(false);
    setEditPostId(null);
  };

  const showMap = activeTab === 'map' || activeTab === 'profile';
  const showMessages = activeTab === 'messages';
  const showTrips = activeTab === 'trips';
  const showHome = activeTab === 'home';
  /** Hide tab bar on create / album / friend-quiz flows; keep it for notifications. */
  const hideBottomNav =
    showCreateTrip ||
    showDraftSchedule ||
    Boolean(draftEditor) ||
    createPostOpen ||
    Boolean(albumTripId) ||
    showFriendQuiz ||
    showAboutYouStudio ||
    showFriendFinderFeed ||
    Boolean(aboutYouFocusPost);
  const overlayBottom = hideBottomNav ? 0 : navClearance;

  const openProfileFromChat = async (user: ChatProfile) => {
    // Kick profile JSON + thumb prefetch immediately; show UI without waiting.
    void import('../../lib/profile/profileCache').then((m) =>
      m.fetchProfileBundle(user.id),
    );
    setProfileUser(chatToUserProfile(user, false));
    setShowProfile(true);
    void (async () => {
      if (await chatRepo.isBlockedEither(user.id).catch(() => false)) {
        setShowProfile(false);
        Alert.alert(
          'Unavailable',
          'This profile isn’t available because of a block.',
        );
        return;
      }
      const friend = await chatRepo.isFriend(user.id).catch(() => false);
      if (friend) setProfileUser(chatToUserProfile(user, true));
    })();
  };

  const openOwnProfileInstant = () => {
    setActiveTab('profile');
    if (meProfile) {
      void import('../../lib/profile/profileCache').then((m) =>
        m.fetchProfileBundle(meProfile.id),
      );
      setProfileUser(meProfile);
      setShowProfile(true);
    }
    void (async () => {
      try {
        const me = await chatRepo.getMe();
        void import('../../lib/profile/profileCache').then((m) =>
          m.fetchProfileBundle(me.id),
        );
        const next = chatToUserProfile(me, false);
        setMeProfile(next);
        setProfileUser(next);
        setShowProfile(true);
      } catch {
        // keep whatever we already showed
      }
    })();
  };

  const openProfileById = async (userId: string) => {
    if (await chatRepo.isBlockedEither(userId)) {
      Alert.alert(
        'Unavailable',
        'This profile isn’t available because of a block.',
      );
      return;
    }
    // Prefer warm cache so profile opens instantly without wrong-person paint.
    try {
      const { getCachedProfile, fetchProfileBundle } = await import(
        '../../lib/profile/profileCache'
      );
      const cached = getCachedProfile(userId)?.chatProfile;
      if (cached) {
        void openProfileFromChat(cached);
        return;
      }
      void fetchProfileBundle(userId);
    } catch {
      // continue to network fetch
    }
    const p = await chatRepo.getProfile(userId);
    if (p) {
      await openProfileFromChat(p);
      return;
    }
    if (allowDemoSeedMerge()) {
      const mock = getUserById(userId);
      if (mock) {
        setProfileUser(mock);
        setShowProfile(true);
      }
    }
  };

  const handleNotificationNav = useCallback(
    (nav: NotificationNav) => {
      if (nav.type === 'suggested_accounts') {
        setNotifHighlightUserId(nav.highlightUserId ?? null);
        setShowNotifications(true);
        return;
      }
      if (nav.type === 'friend_quiz') {
        setShowNotifications(false);
        setNotifHighlightUserId(null);
        void (async () => {
          try {
            const me = await chatRepo.getMe();
            const { isFriendQuizDoneCached } = await import(
              '../../lib/social/friendQuizDoneCache'
            );
            if (await isFriendQuizDoneCached(me.id)) return;
            const settings = await chatRepo.getMySettings();
            if (settings.onboarding.friend_quiz_done) return;
          } catch {
            // fall through to policy check
          }
          const policy = await fetchAppUpdatePolicy();
          if (needsAppStoreUpdate(policy)) {
            promptAppStoreUpdate(policy);
            return;
          }
          setFriendQuizMode('returning');
          setShowFriendQuiz(true);
          void chatRepo.recordNotificationOpen(nav.notificationId, {
            source: 'push_or_deep_link',
            wave: nav.wave ?? null,
          });
          void import('../../lib/social/friendQuizCampaign')
            .then((m) =>
              m.trackFriendQuizCampaignEvent('notification_tapped', nav.wave, {
                source: 'push_or_deep_link',
              }),
            )
            .catch(() => {});
        })();
        return;
      }
      if (nav.type === 'friend_finder') {
        setShowNotifications(false);
        setNotifHighlightUserId(null);
        setShowFriendFinderFeed(false);
        setFriendFinderStartId(null);
        const openHomeToFriendFinder = () => {
          // Never leave the user on Map after this campaign tap.
          setActiveTab('home');
          setFocusFriendFinderToken((n) => n + 1);
        };
        openHomeToFriendFinder();
        // Re-assert after mount races (cold start often resumes on Map first).
        InteractionManager.runAfterInteractions(() => {
          openHomeToFriendFinder();
          setTimeout(openHomeToFriendFinder, 300);
          setTimeout(openHomeToFriendFinder, 1000);
        });
        void (async () => {
          const policy = await fetchAppUpdatePolicy();
          if (needsAppStoreUpdate(policy)) {
            setActiveTab('home');
            promptAppStoreUpdate(policy);
            void chatRepo.recordNotificationOpen(nav.notificationId, {
              source: 'push_or_deep_link',
              campaign: 'friend_finder_update',
              outdated: true,
            });
            return;
          }
          openHomeToFriendFinder();
          void chatRepo.recordNotificationOpen(nav.notificationId, {
            source: 'push_or_deep_link',
            campaign: 'friend_finder_update',
          });
        })();
        return;
      }
      if (nav.type === 'invite_friends') {
        const highlightId =
          nav.notificationId?.trim() || '__latest_core_four__';
        const openInviteInbox = () => {
          setNotifHighlightUserId(null);
          setNotifHighlightNotificationId(highlightId);
          setShowNotifications(true);
        };
        openInviteInbox();
        // Re-assert after mount races (lazy shell / StrictMode / boot overlays).
        InteractionManager.runAfterInteractions(() => {
          openInviteInbox();
          setTimeout(openInviteInbox, 300);
          setTimeout(openInviteInbox, 1000);
        });
        // Mark read + attribute open (push previously navigated without recording).
        void chatRepo.recordNotificationOpen(nav.notificationId, {
          source: 'push_or_deep_link',
          city: nav.city ?? null,
        });
        return;
      }
      if (nav.type === 'draft_trip_schedule') {
        setShowNotifications(false);
        setNotifHighlightUserId(null);
        setShowDraftSchedule(false);
        const openTripsDraftEntry = () => {
          setTripsMounted(true);
          setActiveTab('trips');
          setForceMineTabToken((n) => n + 1);
        };
        openTripsDraftEntry();
        InteractionManager.runAfterInteractions(() => {
          openTripsDraftEntry();
          setTimeout(openTripsDraftEntry, 300);
          setTimeout(openTripsDraftEntry, 1000);
        });
        void chatRepo.recordNotificationOpen(nav.notificationId, {
          source: 'push_or_deep_link',
          campaign: 'draft_trip_schedule',
        });
        return;
      }
      setShowNotifications(false);
      setNotifHighlightUserId(null);
      if (nav.type === 'profile') {
        void openProfileById(nav.userId);
      } else if (nav.type === 'album') {
        setAlbumTripId(nav.tripId);
      } else if (nav.type === 'trip') {
        setAlbumTripId(nav.tripId);
      } else if (nav.type === 'map') {
        setActiveTab('map');
      } else if (nav.type === 'post') {
        setFocusPostId(nav.postId);
        setActiveTab('home');
      } else if (nav.type === 'dm') {
        setDmUserId(nav.userId);
        setDmThreadIdIntent(nav.threadId ?? null);
        setActiveTab('messages');
      } else if (nav.type === 'channel') {
        setFocusSchoolChannel({
          channelId: nav.channelId,
          communityId: nav.communityId,
          slug: nav.slug,
        });
        setActiveTab('messages');
        if (nav.campaign === 'outlook_city_chat') {
          void chatRepo.recordNotificationOpen(nav.notificationId, {
            source: 'push_or_deep_link',
            campaign: 'outlook_city_chat',
          });
        }
      } else if (nav.type === 'messages') {
        if (nav.communityId) {
          setFocusSchoolChannel({
            channelId: '',
            communityId: nav.communityId,
            slug: nav.slug || 'general',
          });
        }
        setActiveTab('messages');
        if (nav.campaign === 'outlook_city_chat') {
          void chatRepo.recordNotificationOpen(nav.notificationId, {
            source: 'push_or_deep_link',
            campaign: 'outlook_city_chat',
          });
        }
      } else if (nav.type === 'trips_weekend') {
        setActiveTab('trips');
        setWeekendFriendsFocusToken((n) => n + 1);
      }
    },
    // openProfileById is stable enough for this shell lifetime
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    return startNotificationResponseRouting(handleNotificationNav);
  }, [handleNotificationNav]);

  // Monday noon local reminder → friends' weekend trips (device-local schedule).
  // Re-runs when auth mode changes so future-semester / guest users get cancelled.
  useEffect(() => {
    if (isGuest) {
      void cancelWeeklyFriendsTripsReminder();
      return;
    }
    void ensureWeeklyFriendsTripsReminder();
  }, [isGuest]);

  // Mount Messages/Trips only on first visit — never while sitting on Map.
  // That alone was driving dual list_dm_inbox + 4s message polls in background.
  useEffect(() => {
    if (activeTab === 'home') setHomeEnabled(true);
    if (activeTab === 'messages') setMessagesMounted(true);
    if (activeTab === 'trips') setTripsMounted(true);
  }, [activeTab]);
  useEffect(() => {
    // Soft-warm Home after map has a short head start. Cache paints instantly
    // with seeded authors; keep delay low so rapid reopen doesn't feel stuck.
    const homeT = setTimeout(() => setHomeEnabled(true), 450);
    return () => clearTimeout(homeT);
  }, []);

  // Trip invite deep links: abroadster://trip/TOKEN, /trip/TOKEN route, or HTTPS /invite?t=
  useEffect(() => {
    let alive = true;
    let lastOpened: { token: string; at: number } | null = null;
    const openInviteToken = async (token: string | null | undefined) => {
      const trimmed = (token || '').trim();
      if (!trimmed || trimmed === 'preview' || !alive) return;
      // Linking + route handoff can both fire for the same open.
      if (
        lastOpened &&
        lastOpened.token === trimmed &&
        Date.now() - lastOpened.at < 4000
      ) {
        return;
      }
      lastOpened = { token: trimmed, at: Date.now() };
      try {
        await initChat();
        let trip = await chatRepo.resolveTripInviteToken(trimmed);
        if (!trip) {
          Alert.alert(
            'Invite not found',
            'This trip invite link is invalid or expired.',
          );
          return;
        }
        // Auto-join via token when possible; still open album either way
        try {
          const joined = await chatRepo.joinTripViaInviteToken(trimmed);
          if (joined) trip = joined;
        } catch {
          // May need host approval / full — still show album
        }
        if (!alive) return;
        setAlbumInviteToken(trimmed);
        setAlbumTripId(trip.id);
        setActiveTab('trips');
      } catch (e: any) {
        Alert.alert(
          'Couldn’t open invite',
          e?.message ?? 'Try again after signing in.',
        );
      }
    };
    const openInviteUrl = async (url: string | null) => {
      if (!url || !alive) return;
      await openInviteToken(parseTripInviteTokenFromUrl(url));
    };

    // Expo Router trip route queues the token before AppShell mounts.
    const queued = takePendingTripInviteToken();
    if (queued) void openInviteToken(queued);
    const unsubQueued = subscribeTripInviteToken((token) => {
      void openInviteToken(token);
    });

    void Linking.getInitialURL().then((url) => void openInviteUrl(url));
    const sub = Linking.addEventListener('url', ({ url }) => {
      void openInviteUrl(url);
    });
    return () => {
      alive = false;
      unsubQueued();
      sub.remove();
    };
  }, []);

  // Light startup: resolve "me" for nav/profile tab, but defer the heavy
  // posts/albums warm until after first interactions/paint (default tab is map).
  useEffect(() => {
    if (isGuest) return;
    let cancelled = false;
    let warmTimer: ReturnType<typeof setTimeout> | null = null;
    let interactionHandle: { cancel: () => void } | null = null;

    void (async () => {
      try {
        await initChat();
        const me = await chatRepo.getMe();
        if (cancelled) return;
        setMeProfile(chatToUserProfile(me, false));
        // Instant Profile paint after force-quit (disk → memory before network).
        void import('../../lib/profile/profileCache')
          .then((m) => m.hydrateOwnProfileFromDisk(me.id))
          .catch(() => {});

        interactionHandle = InteractionManager.runAfterInteractions(() => {
          if (cancelled) return;
          // Extra beat so Map's first frame isn't competing with profile warm.
          warmTimer = setTimeout(() => {
            if (cancelled) return;
            void warmOwnProfileCache();
          }, 400);
        });
      } catch {
        // offline / signed out — profile tab will fetch on demand
      }
    })();

    return () => {
      cancelled = true;
      interactionHandle?.cancel();
      if (warmTimer) clearTimeout(warmTimer);
    };
  }, [isGuest]);

  /**
   * Friend-match quiz gate: new signups + existing users who haven't
   * completed it yet. Runs on shell mount and whenever the app returns
   * to foreground so incomplete users always land in the questionnaire.
   * Outdated builds (below quiz-capable binary) get the App Store gate
   * instead of a broken / missing quiz experience.
   */
  useEffect(() => {
    if (isGuest) {
      setShowFriendQuiz(false);
      return;
    }
    let cancelled = false;
    const openIfNeeded = async () => {
      try {
        await initChat();
        const me = await chatRepo.getMe();
        const { isFriendQuizDoneCached } = await import(
          '../../lib/social/friendQuizDoneCache'
        );
        // Local durable mark wins — never re-prompt after completion.
        if (await isFriendQuizDoneCached(me.id)) {
          if (!cancelled) setShowFriendQuiz(false);
          return;
        }
        const settings = await chatRepo.getMySettings();
        if (cancelled) return;
        if (settings.onboarding.friend_quiz_done) {
          setShowFriendQuiz(false);
          return;
        }
        // Campaign/table backup — covers users who finished before settings synced.
        try {
          const { hasSupabase, supabase } = await import('../../lib/supabase');
          if (hasSupabase && supabase) {
            const { data: done } = await supabase.rpc('friend_quiz_is_complete', {
              p_user_id: me.id,
            });
            if (done) {
              const { cacheFriendQuizDone } = await import(
                '../../lib/social/friendQuizDoneCache'
              );
              await cacheFriendQuizDone(me.id);
              if (!cancelled) setShowFriendQuiz(false);
              return;
            }
          }
        } catch {
          // ignore — fall through to quiz gate
        }
        const policy = await fetchAppUpdatePolicy();
        if (cancelled) return;
        // Outdated binary: ForceUpdateGate / App Store prompt — don't open quiz.
        if (needsAppStoreUpdate(policy)) {
          setShowFriendQuiz(false);
          return;
        }
        setFriendQuizMode(
          openMapOnboardingAfterAuth ? 'new' : 'returning',
        );
        setShowFriendQuiz(true);
      } catch {
        // stay in app without quiz if settings fail
      }
    };
    void openIfNeeded();
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') void openIfNeeded();
    });
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [openMapOnboardingAfterAuth, isGuest]);

  /** After signup: map + suggested overlay (not own profile). */
  useEffect(() => {
    if (!openMapOnboardingAfterAuth) return;
    let cancelled = false;
    (async () => {
      try {
        setActiveTab('map');
        setShowProfile(false);
        const settings = await chatRepo.getMySettings();
        if (cancelled) return;
        if (!settings.onboarding.first_map_done) {
          setFirstMapOnboarding(true);
          setPendingMapIntro(true);
        }
        // Friend quiz results replace the old suggested overlay for users
        // who still need the quiz. Otherwise keep the legacy sheet.
        if (
          settings.onboarding.friend_quiz_done &&
          !settings.onboarding.suggested_overlay_done
        ) {
          setShowSuggestedOverlay(true);
        } else if (
          settings.onboarding.friend_quiz_done &&
          !settings.onboarding.first_map_done
        ) {
          setMapIntroNonce((n) => n + 1);
        }
        if (!settings.onboarding.product_tour_done) {
          setPendingProductTour(true);
        }
        // Seed welcome invite so the bell shows a red dot for new accounts
        void chatRepo.ensureInviteFriendsNotification().catch(() => {});
      } finally {
        if (!cancelled) clearOpenMapOnboardingAfterAuth();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [openMapOnboardingAfterAuth, clearOpenMapOnboardingAfterAuth]);

  const finishProductTour = useCallback(async () => {
    setTourVisible(false);
    setTourStep(0);
    setForceChatSidebar(false);
    setForcePassportTab(false);
    setForcePostsTab(false);
    setPendingProductTour(false);
    try {
      await chatRepo.updateMySettings({
        onboarding: { product_tour_done: true },
      });
    } catch {
      // local dismiss still stands
    }
  }, []);

  const advanceProductTour = useCallback(() => {
    const next = tourStep + 1;
    if (next >= ONBOARDING_TOUR_STEPS.length) {
      void finishProductTour();
      return;
    }
    const step = ONBOARDING_TOUR_STEPS[next];
    setTourStep(next);
    setForceChatSidebar(false);
    setForcePassportTab(false);
    setForcePostsTab(false);
    if (step.id === 'welcome') {
      setActiveTab('map');
      setShowProfile(false);
    } else if (step.id === 'home') {
      setShowProfile(false);
      setActiveTab('home');
    } else if (step.id === 'chat') {
      setShowProfile(false);
      setActiveTab('messages');
      setForceChatSidebar(true);
    } else if (step.id === 'trips') {
      setShowProfile(false);
      setActiveTab('trips');
    } else if (step.id === 'map') {
      setShowProfile(false);
      setActiveTab('map');
      setMapFocus({ latitude: 48.2, longitude: 10.5, zoom: 3.5 });
    } else if (step.id === 'profile') {
      // Stay on posts so the globe tab is visible as the stamps entry point.
      setForcePostsTab(true);
      openOwnProfileInstant();
    } else if (step.id === 'aboutYou') {
      setForcePostsTab(true);
      openOwnProfileInstant();
    }
  }, [tourStep, finishProductTour]);

  const startProductTour = useCallback(() => {
    setTourStep(0);
    setTourVisible(true);
    setActiveTab('map');
    setShowProfile(false);
  }, []);

  const finishFriendQuiz = useCallback(() => {
    setShowFriendQuiz(false);
    setSearchTipNonce((n) => n + 1);
    if (pendingMapIntro) {
      setMapIntroNonce((n) => n + 1);
    } else if (pendingProductTour) {
      setTimeout(() => startProductTour(), 400);
    }
  }, [pendingMapIntro, pendingProductTour, startProductTour]);

  /** Profile school pill → map filter; abroad programs also fly the camera. */
  const openSchoolOnMap = useCallback(
    (label: string, kind: 'home' | 'abroad') => {
      setShowProfile(false);
      setActiveTab('map');
      if (kind === 'abroad') {
        const cam = schoolMapTarget(label);
        if (cam) {
          setMapFocus({
            latitude: cam.latitude,
            longitude: cam.longitude,
            zoom: cam.zoom ?? 13.2,
          });
        }
      }
      setMapSchoolNav({
        kind: kind === 'home' ? 'home' : 'abroad',
        label,
      });
    },
    [],
  );

  const openPostLocation = (post: FeedPost) => {
    const fromPost =
      post.latitude != null && post.longitude != null
        ? {
            latitude: post.latitude,
            longitude: post.longitude,
            zoom: 11.5,
          }
        : LOCATION_COORDS[post.locationLabel];
    if (fromPost) {
      setMapFocus(fromPost);
      setShowProfile(false);
      setActiveTab('map');
    }
  };

  return (
    <GestureHandlerRootView style={styles.root}>
      <View style={styles.body}>
        <View
          style={[styles.page, !showMap && styles.pageHidden]}
          pointerEvents={showMap ? 'auto' : 'none'}
        >
          <Suspense
            fallback={
              <View style={styles.mapBoot}>
                <ActivityIndicator color={BRAND_TEAL} size="large" />
              </View>
            }
          >
            <MapScreen
              hideBottomNav
              guestMode={isGuest}
              onGuestCreateAccount={() => requestGuestSignup()}
              mapActive={showMap}
              focusTarget={isGuest ? null : mapFocus}
              onConsumedFocusTarget={() => setMapFocus(null)}
              recenterNonce={mapRecenterNonce}
              resetNonce={mapResetNonce}
              schoolNav={isGuest ? null : mapSchoolNav}
              onConsumedSchoolNav={() => setMapSchoolNav(null)}
              firstMapOnboarding={isGuest ? false : firstMapOnboarding}
              onConsumedFirstMapOnboarding={() => setFirstMapOnboarding(false)}
              mapIntroNonce={isGuest ? 0 : mapIntroNonce}
              searchTipNonce={isGuest ? 0 : searchTipNonce}
              holdWideCamera={
                isGuest ? true : showSuggestedOverlay || pendingMapIntro
              }
              onMapIntroComplete={() => {
                setPendingMapIntro(false);
                if (pendingProductTour) {
                  // Beat after zoom settles
                  setTimeout(() => startProductTour(), 500);
                }
              }}
              onMessageUser={(userId) => {
                if (isGuest) {
                  requestGuestSignup();
                  return;
                }
                setDmUserId(userId);
                setActiveTab('messages');
              }}
              onOpenProfile={(user) => {
                if (isGuest) {
                  requestGuestSignup();
                  return;
                }
                void openProfileFromChat(userToChatProfile(user));
              }}
              onCreateTrip={() => {
                if (isGuest) {
                  requestGuestSignup();
                  return;
                }
                setShowCreateTrip(true);
              }}
              onOpenTrip={(tripId) => {
                if (isGuest) {
                  requestGuestSignup();
                  return;
                }
                setTaggedTripId(tripId);
              }}
            />
          </Suspense>
        </View>
        <View
          style={[styles.page, styles.frontPage, !showHome && styles.pageHidden]}
          pointerEvents={showHome ? 'auto' : 'none'}
        >
          {isGuest ? (
            <GuestHomePreview onCreateAccount={() => requestGuestSignup()} />
          ) : (
            <HomeFeedScreen
              active={homeEnabled || showHome}
              onOpenProfile={openProfileFromChat}
              onOpenAlbum={(tripId) => setAlbumTripId(tripId)}
              onOpenNotifications={() => setShowNotifications(true)}
              onOpenCreatePost={openCreatePost}
              focusPostId={focusPostId}
              onConsumedFocusPost={() => setFocusPostId(null)}
              focusFriendFinderToken={focusFriendFinderToken}
              onConsumedFocusFriendFinder={() => {}}
              feedNonce={feedNonce}
              onOpenLocation={openPostLocation}
              onOpenTaggedTrip={(tripId) => setTaggedTripId(tripId)}
              onEditPost={openEditPost}
              onOpenFriendFinderFeed={(posts, startId) => {
                setFriendFinderSeedPosts(
                  Array.isArray(posts) && posts.length ? posts : [],
                );
                setFriendFinderStartId(startId ?? null);
                setShowFriendFinderFeed(true);
              }}
              onSharedToTrip={(channelId) => {
                setFocusTripChannelId(channelId);
                setActiveTab('messages');
              }}
            />
          )}
        </View>
        <View
          style={[styles.page, styles.frontPage, !showMessages && styles.pageHidden]}
          pointerEvents={showMessages ? 'auto' : 'none'}
        >
          {isGuest ? (
            <GuestLockedTab
              title="Create an account to open chats"
              body="City channels, DMs, and school chats are waiting once you join."
              onCreateAccount={() => requestGuestSignup()}
            >
              <GuestBusySkeleton rows={7} />
            </GuestLockedTab>
          ) : messagesMounted ? (
            <CommunityScreen
              initialDmUserId={dmUserId}
              initialDmThreadId={dmThreadIdIntent}
              onConsumedDmIntent={() => {
                setDmUserId(null);
                setDmThreadIdIntent(null);
              }}
              initialTripChannelId={focusTripChannelId}
              onConsumedTripChannel={() => setFocusTripChannelId(null)}
              initialSchoolChannel={focusSchoolChannel}
              onConsumedSchoolChannel={() => setFocusSchoolChannel(null)}
              forceSidebarOpen={forceChatSidebar}
              onConsumedForceSidebar={() => setForceChatSidebar(false)}
              onViewSharedPost={(postId) => {
                setFocusPostId(postId);
                setActiveTab('home');
              }}
              onViewAboutYou={(meta) => {
                void (async () => {
                  try {
                    const { friendFinderRepo } = await import(
                      '../../lib/friendFinder/repository'
                    );
                    const post = await friendFinderRepo.getPostForUser(
                      meta.authorId,
                    );
                    if (post) {
                      setAboutYouFocusPost(post);
                      setActiveTab('messages');
                    }
                  } catch {
                    // ignore
                  }
                })();
              }}
              onOpenTaggedTrip={(tripId) => setTaggedTripId(tripId)}
              onOpenTripAlbum={(tripId) => setAlbumTripId(tripId)}
              onOpenSchool={openSchoolOnMap}
            />
          ) : null}
        </View>
        <View
          style={[styles.page, styles.frontPage, !showTrips && styles.pageHidden]}
          pointerEvents={showTrips ? 'auto' : 'none'}
        >
          {isGuest ? (
            <GuestTripsPreview onCreateAccount={() => requestGuestSignup()} />
          ) : tripsMounted ? (
            <TripsScreen
              weekendFriendsFocusToken={weekendFriendsFocusToken}
              forceMineTabToken={forceMineTabToken}
              onOpenProfile={(user) => {
                setProfileUser(user);
                setShowProfile(true);
              }}
              onCreateTrip={() => setShowCreateTrip(true)}
              onOpenDraftSchedule={() => {
                setActiveTab('trips');
                setForceMineTabToken((n) => n + 1);
                void chatRepo.getMe().then((me) => {
                  setDraftSemester(me.semester ?? null);
                });
                setShowDraftSchedule(true);
              }}
              onOpenAlbum={(trip: ChatTrip) => setAlbumTripId(trip.id)}
              onAirMail={(userId) => {
                setDmUserId(userId);
                setActiveTab('messages');
              }}
              onOpenSuggestedFriends={() => {
                setNotifHighlightUserId(null);
                setNotifHighlightNotificationId(null);
                setNotifExpandSuggested(true);
                setShowNotifications(true);
              }}
            />
          ) : null}
        </View>
      </View>

      <ProfileModal
        key={profileUser?.id ?? 'profile-closed'}
        visible={showProfile}
        user={profileUser}
        forcePassportTab={forcePassportTab}
        forcePostsTab={forcePostsTab}
        overlayBottom={albumTripId ? 0 : navClearance}
        onClose={() => {
          setShowProfile(false);
          setForcePassportTab(false);
          setForcePostsTab(false);
          if (activeTab === 'profile') setActiveTab('map');
        }}
        onOpenAlbum={(tripId) => {
          setShowProfile(false);
          // Start album photo fetch before the screen mounts.
          void chatRepo.getTripAlbumPhotos(tripId).catch(() => {});
          setAlbumTripId(tripId);
        }}
        onOpenSchool={openSchoolOnMap}
        onOpenLocation={openPostLocation}
        onOpenTaggedTrip={(tripId) => setTaggedTripId(tripId)}
        onOpenProfile={(u) => {
          void openProfileFromChat(u);
        }}
        onProfileUpdated={(u) => {
          const next = chatToUserProfile(u, false);
          setMeProfile(next);
          setProfileUser(next);
          void warmOwnProfileCache();
        }}
        onAirMail={(userId) => {
          setShowProfile(false);
          setDmUserId(userId);
          setActiveTab('messages');
        }}
        onEditPost={(postId) => {
          setShowProfile(false);
          openEditPost(postId);
        }}
        onOpenAboutYouStudio={() => {
          setShowProfile(false);
          setAboutYouEditPost(null);
          setShowAboutYouStudio(true);
        }}
        onOpenAboutYouPost={(post) => {
          setShowProfile(false);
          setAboutYouFocusPost(post);
        }}
      />

      <ForceUpdateGate active={!isGuest} />

      {showFriendQuiz ? (
        <View style={styles.friendQuizOverlay}>
          <FriendMatchFlow
            mode={friendQuizMode}
            onComplete={finishFriendQuiz}
            onOpenProfile={(userId) => {
              void (async () => {
                try {
                  const p = await chatRepo.getProfile(userId);
                  if (p) void openProfileFromChat(p);
                } catch {
                  // ignore
                }
              })();
            }}
          />
        </View>
      ) : null}

      <AppStoreReviewPrompt />

      <SuggestedAccountsOverlay
        visible={showSuggestedOverlay && !showFriendQuiz}
        onDismissed={() => {
          setShowSuggestedOverlay(false);
          if (pendingMapIntro) {
            setMapIntroNonce((n) => n + 1);
          } else if (pendingProductTour) {
            setTimeout(() => startProductTour(), 400);
          }
        }}
        onOpenProfile={(u) => {
          setShowSuggestedOverlay(false);
          void openProfileFromChat(u);
        }}
      />

      <OnboardingTourOverlay
        visible={tourVisible}
        stepIndex={tourStep}
        onSkip={() => {
          void finishProductTour();
        }}
        onPrimary={() => {
          advanceProductTour();
        }}
      />

      {showCreateTrip ? (
        <View style={[styles.overlay, { bottom: overlayBottom }]}>
          <CreateTripScreen
            onClose={() => setShowCreateTrip(false)}
            onCreated={(trip) => {
              setShowCreateTrip(false);
              setAlbumTripId(trip.id);
              if (trip.channelId) setFocusTripChannelId(trip.channelId);
            }}
          />
        </View>
      ) : null}

      {showDraftSchedule ? (
        <View style={[styles.overlay, { bottom: overlayBottom }]}>
          <DraftTripScheduleScreen
            semester={draftSemester}
            refreshToken={draftScheduleRefresh}
            onClose={() => setShowDraftSchedule(false)}
            onOpenEditor={({ slotStartISO, slotEndISO, trip }) => {
              setDraftEditor({
                startISO: slotStartISO,
                endISO: slotEndISO,
                trip: trip ?? null,
              });
            }}
            onPublish={(trip) => setPublishDraftTrip(trip)}
          />
        </View>
      ) : null}

      {draftEditor ? (
        <View style={[styles.overlay, { bottom: overlayBottom }]}>
          <DraftTripEditorScreen
            initialDateStart={parseISODateLocal(draftEditor.startISO)}
            initialDateEnd={parseISODateLocal(draftEditor.endISO)}
            existingTrip={draftEditor.trip}
            onClose={() => setDraftEditor(null)}
            onSaved={() => {
              setDraftEditor(null);
              setDraftScheduleRefresh((n) => n + 1);
              setShowDraftSchedule(true);
            }}
          />
        </View>
      ) : null}

      <PublishTentativeTripSheet
        visible={Boolean(publishDraftTrip)}
        trip={publishDraftTrip}
        onClose={() => setPublishDraftTrip(null)}
        onPublished={(trip) => {
          setPublishDraftTrip(null);
          setDraftScheduleRefresh((n) => n + 1);
          setShowDraftSchedule(false);
          setAlbumTripId(trip.id);
        }}
      />

      {albumTripId ? (
        <View style={[styles.overlay, { bottom: overlayBottom }]}>
          <TripAlbumScreen
            tripId={albumTripId}
            inviteToken={albumInviteToken}
            onClose={() => {
              setAlbumTripId(null);
              setAlbumInviteToken(null);
            }}
            onOpenProfile={openProfileFromChat}
            onOpenTripChat={(channelId) => {
              setAlbumTripId(null);
              setAlbumInviteToken(null);
              setFocusTripChannelId(channelId);
              setActiveTab('messages');
            }}
          />
        </View>
      ) : null}

      <TaggedTripSheet
        visible={Boolean(taggedTripId)}
        tripId={taggedTripId}
        onClose={() => setTaggedTripId(null)}
        onSelectUser={(u) => {
          setTaggedTripId(null);
          void openProfileFromChat(u);
        }}
        onOpenFullAlbum={(tripId) => {
          setTaggedTripId(null);
          setAlbumTripId(tripId);
        }}
        onRequestJoin={async (trip) => {
          try {
            await chatRepo.requestTripJoin(trip.id);
            const updated = await chatRepo.getTrip(trip.id);
            if (updated) {
              setTaggedTripId(null);
              requestAnimationFrame(() => setTaggedTripId(updated.id));
            }
          } catch {
            // ignore — sheet stays open
          }
        }}
        onCancelRequest={async (trip) => {
          try {
            await chatRepo.cancelTripJoin(trip.id);
            const updated = await chatRepo.getTrip(trip.id);
            if (updated) {
              setTaggedTripId(null);
              requestAnimationFrame(() => setTaggedTripId(updated.id));
            }
          } catch {
            // ignore
          }
        }}
      />

      {showNotifications ? (
        <View style={[styles.overlay, { bottom: navClearance }]}>
          <NotificationsScreen
            onClose={() => {
              setShowNotifications(false);
              setNotifHighlightUserId(null);
              setNotifHighlightNotificationId(null);
              setNotifExpandSuggested(false);
            }}
            onNavigate={handleNotificationNav}
            highlightUserId={notifHighlightUserId}
            highlightNotificationId={notifHighlightNotificationId}
            expandSuggested={notifExpandSuggested}
          />
        </View>
      ) : null}

      {createPostOpen ? (
        <Animated.View
          style={[styles.overlay, { bottom: overlayBottom }, createSlideStyle]}
        >
          <CreatePostScreen
            key={editPostId ? `edit-${editPostId}` : 'create'}
            editPostId={editPostId}
            onClose={closeCreatePost}
            onPosted={(postId) => {
              setFeedNonce((n) => n + 1);
              setFocusPostId(postId);
              setActiveTab('home');
              closeCreatePost();
              void warmOwnProfileCache();
            }}
          />
        </Animated.View>
      ) : null}

      {showAboutYouStudio ? (
        <View style={[styles.overlay, { bottom: 0, zIndex: 80 }]}>
          <AboutYouStudio
            key={aboutYouEditPost?.id ?? 'create-about-you'}
            existingPost={aboutYouEditPost}
            onClose={() => {
              setShowAboutYouStudio(false);
              setAboutYouEditPost(null);
            }}
            onPublished={() => {
              setFeedNonce((n) => n + 1);
              setAboutYouEditPost(null);
              setAboutYouFocusPost(null);
              setShowFriendFinderFeed(true);
              void warmOwnProfileCache();
            }}
          />
        </View>
      ) : null}

      {showFriendFinderFeed ? (
        <View style={[styles.overlay, { bottom: 0, zIndex: 80 }]}>
          <FriendFinderFeedScreen
            initialPosts={
              friendFinderSeedPosts.length ? friendFinderSeedPosts : undefined
            }
            startPostId={friendFinderStartId}
            onClose={() => {
              setShowFriendFinderFeed(false);
              setFriendFinderStartId(null);
              setFriendFinderSeedPosts([]);
            }}
            onOpenProfile={(u) => {
              setShowFriendFinderFeed(false);
              setFriendFinderStartId(null);
              setFriendFinderSeedPosts([]);
              void openProfileFromChat(u);
            }}
            onEditPost={(post) => {
              setShowFriendFinderFeed(false);
              setFriendFinderStartId(null);
              setFriendFinderSeedPosts([]);
              setAboutYouEditPost(post);
              setShowAboutYouStudio(true);
            }}
            onOpenDm={({ userId, threadId }) => {
              setShowFriendFinderFeed(false);
              setFriendFinderStartId(null);
              setFriendFinderSeedPosts([]);
              setAboutYouFocusPost(null);
              setDmUserId(userId);
              setDmThreadIdIntent(threadId);
              setActiveTab('messages');
            }}
          />
        </View>
      ) : null}

      {aboutYouFocusPost ? (
        <View
          style={[
            styles.overlay,
            { bottom: 0, zIndex: 80, backgroundColor: '#fff' },
          ]}
        >
          <FriendFinderFeedScreen
            initialPosts={[aboutYouFocusPost]}
            onClose={() => setAboutYouFocusPost(null)}
            onOpenProfile={(u) => {
              setAboutYouFocusPost(null);
              void openProfileFromChat(u);
            }}
            onEditPost={(post) => {
              setAboutYouFocusPost(null);
              setAboutYouEditPost(post);
              setShowAboutYouStudio(true);
            }}
            onOpenDm={({ userId, threadId }) => {
              setAboutYouFocusPost(null);
              setShowFriendFinderFeed(false);
              setDmUserId(userId);
              setDmThreadIdIntent(threadId);
              setActiveTab('messages');
            }}
          />
        </View>
      ) : null}

      {/* Keep nav for notifications; hide on create/album so overlays are full-screen */}
      {!hideBottomNav ? (
        <BottomNav
          active={activeTab === 'profile' ? 'profile' : activeTab}
          onChange={(tab) => {
            setShowNotifications(false);
            setNotifExpandSuggested(false);
            if (tab === 'profile') {
              if (isGuest) {
                setGuestGateOpen(true);
                return;
              }
              openOwnProfileInstant();
              return;
            }
            if (showProfile) setShowProfile(false);
            if (tab === 'map' && activeTab === 'map') {
              setMapResetNonce((n) => n + 1);
              return;
            }
            if (
              tab === 'map' &&
              activeTab !== 'map' &&
              !showSuggestedOverlay &&
              !pendingMapIntro &&
              !firstMapOnboarding
            ) {
              setMapRecenterNonce((n) => n + 1);
            }
            setActiveTab(tab);
          }}
        />
      ) : null}

      <CreateAccountGate
        visible={isGuest && guestGateOpen}
        title="Create an account to open your profile"
        body="Save your schools, photos, and friends once you join Abroadster."
        onCreateAccount={() => {
          setGuestGateOpen(false);
          requestGuestSignup();
        }}
        onDismiss={() => setGuestGateOpen(false)}
      />
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#fff' },
  body: { flex: 1 },
  page: { ...StyleSheet.absoluteFill },
  pageHidden: { opacity: 0 },
  frontPage: { zIndex: 2, backgroundColor: '#fff' },
  mapBoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#DDE5EA',
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 50,
    backgroundColor: '#fff',
  },
  friendQuizOverlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 80,
    elevation: 80,
    backgroundColor: colors.brandCream,
  },
});
