import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Image,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts } from '../../constants/theme';
import type { ChatProfile, ChatTrip } from '../../data/chatTypes';
import {
  chatRepo,
  initChat,
  isTripParticipant,
  subscribeChat,
} from '../../lib/chat/repository';
import {
  upcomingWeekends,
  tripOverlapsWeekend,
  tripInDateRange,
} from '../../lib/trips/dates';
import { getTripDisplayStatus } from '../../lib/trips/status';
import { presentLocalNotification } from '../../lib/trips/push';
import { PHONE_SAFE_INSETS } from '../layout/PhoneShell';
import { ProfileModal } from '../profile/ProfileModal';
import { getUserById } from '../../data/mockMapData';
import type { UserProfile } from '../../data/types';
import { CalendarRangeModal } from './CalendarRangeModal';
import { CountryFilterModal } from './CountryFilterModal';
import { EmptyFriendsTripsOverlay } from './EmptyFriendsTripsOverlay';
import { TripCard } from './TripCard';
import { TripDetailSheet } from './TripDetailSheet';
import { TourTarget } from '../onboarding/TourTarget';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

const CREATE_PLANE = require('../../assets/trips/create-plane.png');
const GLOBE = require('../../assets/trips/globe.png');

type FriendFilter = 'all' | 'home' | 'abroad';
type FeedTab = 'friends' | 'mine';

interface TripsScreenProps {
  onOpenProfile?: (user: UserProfile) => void;
  onCreateTrip?: () => void;
  onOpenAlbum?: (trip: ChatTrip) => void;
  onAirMail?: (userId: string) => void;
  /** Open notifications with suggested friends expanded. */
  onOpenSuggestedFriends?: () => void;
  /** Open the Draft trip schedule (My trips + schedule screen). */
  onOpenDraftSchedule?: () => void;
  /** Bump to open Friends tab filtered to this weekend’s friend trips. */
  weekendFriendsFocusToken?: number;
  /** Force My trips tab (e.g. when opening draft schedule). */
  forceMineTabToken?: number;
}

export function TripsScreen({
  onOpenProfile,
  onCreateTrip,
  onOpenAlbum,
  onAirMail,
  onOpenSuggestedFriends,
  onOpenDraftSchedule,
  weekendFriendsFocusToken,
  forceMineTabToken,
}: TripsScreenProps) {
  const insets = useSafeAreaInsets();
  const topPad =
    (insets.top > 0 ? insets.top : Platform.OS === 'web' ? PHONE_SAFE_INSETS.top : 12) +
    8;

  const [me, setMe] = useState<ChatProfile | null>(null);
  const [trips, setTrips] = useState<ChatTrip[]>([]);
  const [profiles, setProfiles] = useState<Record<string, ChatProfile>>({});
  const [friendIds, setFriendIds] = useState<string[]>([]);
  const [feedTab, setFeedTab] = useState<FeedTab>('friends');

  const [countries, setCountries] = useState<string[]>([]);
  const [dateStart, setDateStart] = useState<Date | null>(null);
  const [dateEnd, setDateEnd] = useState<Date | null>(null);
  const [friendFilter, setFriendFilter] = useState<FriendFilter>('all');
  /** From Monday notif: only show the upcoming weekend’s friend trips. */
  const [weekendOnlyFocus, setWeekendOnlyFocus] = useState(false);

  const [countryOpen, setCountryOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [friendsOpen, setFriendsOpen] = useState(false);
  const [selectedTrip, setSelectedTrip] = useState<ChatTrip | null>(null);
  const [profileUser, setProfileUser] = useState<UserProfile | null>(null);
  const [showProfile, setShowProfile] = useState(false);
  const [hasDraftTrips, setHasDraftTrips] = useState(false);
  const draftGlow = useSharedValue(0);

  const draftEntryLabel = me?.semester?.trim()
    ? `Draft ${me.semester.trim()} trip schedule`
    : 'Draft trip schedule';

  useEffect(() => {
    draftGlow.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad) }),
        withTiming(0.25, { duration: 900, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      false,
    );
  }, [draftGlow]);

  const draftGlowStyle = useAnimatedStyle(() => ({
    shadowOpacity: 0.25 + draftGlow.value * 0.35,
    transform: [{ scale: 1 + draftGlow.value * 0.015 }],
  }));

  useEffect(() => {
    if (!forceMineTabToken) return;
    setFeedTab('mine');
    setWeekendOnlyFocus(false);
  }, [forceMineTabToken]);

  const refresh = useCallback(async () => {
    await initChat();
    const meProfile = await chatRepo.getMe();
    const feed = await chatRepo.listTripsFeed();
    const friends = await chatRepo.getFriendIds();
    const drafts = await chatRepo.listMyTentativeTrips().catch(() => []);
    const map: Record<string, ChatProfile> = {};
    for (const t of feed) {
      for (const id of t.memberIds) {
        if (!map[id]) {
          const p = await chatRepo.getProfile(id);
          if (p) map[id] = p;
        }
      }
    }
    setMe(meProfile);
    setTrips(feed);
    setFriendIds(friends);
    setProfiles(map);
    setHasDraftTrips(drafts.length > 0);
  }, []);

  useEffect(() => {
    refresh();
    let t: ReturnType<typeof setTimeout> | null = null;
    const unsub = subscribeChat(() => {
      if (t) clearTimeout(t);
      t = setTimeout(() => {
        refresh();
      }, 700);
    });
    return () => {
      if (t) clearTimeout(t);
      unsub();
    };
  }, [refresh]);

  useEffect(() => {
    if (!weekendFriendsFocusToken) return;
    setFeedTab('friends');
    setFriendFilter('all');
    setCountries([]);
    setDateStart(null);
    setDateEnd(null);
    setWeekendOnlyFocus(true);
    void refresh();
  }, [weekendFriendsFocusToken, refresh]);

  const schoolHome = me?.homeUniversity ?? 'Home school';
  const schoolAbroad = me?.studyAbroadProgram ?? 'Abroad program';

  const filtered = useMemo(() => {
    const friendSet = new Set(friendIds);
    return trips.filter((t) => {
      // Draft schedule trips live only in Draft trip schedule UI.
      if (t.status === 'tentative') return false;
      if (countries.length > 0 && !countries.includes(t.destinationCountry)) {
        return false;
      }
      if (dateStart && dateEnd) {
        if (!tripInDateRange(t.dateStart, t.dateEnd, dateStart, dateEnd)) {
          return false;
        }
      }

      const isMine = isTripParticipant(t, me?.id);
      const isPast = getTripDisplayStatus(t) === 'past';
      const hasFriend = t.memberIds.some((id) => friendSet.has(id));
      const isInvited = Boolean(t.myPendingInviteId);
      const isPublicFeed =
        t.feedVisibility === 'anyone' && !isPast;

      // Upcoming/planning: self, friends, invite, or host set “Anyone” visibility
      if (!isMine && !isPast && !hasFriend && !isInvited && !isPublicFeed) {
        return false;
      }

      if (feedTab === 'mine') {
        return isMine;
      }

      const members = t.memberIds.map((id) => profiles[id]).filter(Boolean);
      if (friendFilter === 'all') {
        const myIds = new Set([me?.id, 'user-me'].filter(Boolean) as string[]);
        return (
          isInvited ||
          isPublicFeed ||
          t.memberIds.some((id) => myIds.has(id)) ||
          t.memberIds.some((id) => friendSet.has(id))
        );
      }
      if (friendFilter === 'home') {
        return members.some((p) => p.homeUniversity === schoolHome);
      }
      return members.some((p) => p.studyAbroadProgram === schoolAbroad);
    });
  }, [
    trips,
    countries,
    dateStart,
    dateEnd,
    friendFilter,
    friendIds,
    profiles,
    me,
    schoolHome,
    schoolAbroad,
    feedTab,
  ]);

  /** Pending invites pinned above weekend sections on Friends (current only). */
  const pendingInviteTrips = useMemo(() => {
    if (feedTab !== 'friends') return [] as ChatTrip[];
    return filtered.filter(
      (t) =>
        Boolean(t.myPendingInviteId) && getTripDisplayStatus(t) !== 'past',
    );
  }, [filtered, feedTab]);

  /** Past trips — very bottom of the list (still yours / friends only). */
  const pastTrips = useMemo(() => {
    if (weekendOnlyFocus) return [] as ChatTrip[];
    return filtered
      .filter((t) => getTripDisplayStatus(t) === 'past')
      .sort((a, b) => {
        const ae = a.dateEnd || a.dateStart || '';
        const be = b.dateEnd || b.dateStart || '';
        return be.localeCompare(ae);
      });
  }, [filtered, weekendOnlyFocus]);

  const sections = useMemo(() => {
    const inviteIds = new Set(pendingInviteTrips.map((t) => t.id));
    // Near-term weekends + a catch-all for farther dates (e.g. April next year).
    const weekends = weekendOnlyFocus
      ? upcomingWeekends(1).slice(0, 1)
      : upcomingWeekends(16);
    const mapped = weekends.map((w) => ({
      ...w,
      // Invites already shown in the top pin — don't duplicate under weekends.
      // Past trips live in the bottom "Past trips" section.
      trips: filtered.filter(
        (t) =>
          !inviteIds.has(t.id) &&
          getTripDisplayStatus(t) !== 'past' &&
          tripOverlapsWeekend(t.dateStart, t.dateEnd, w),
      ),
    }));
    // Keep the focused weekend section even when empty so the notif land feels intentional.
    if (weekendOnlyFocus) return mapped;
    return mapped.filter((s) => s.trips.length > 0);
  }, [filtered, weekendOnlyFocus, pendingInviteTrips]);

  /** Upcoming/planning trips whose dates fall after the weekend windows. */
  const laterTrips = useMemo(() => {
    if (weekendOnlyFocus) return [] as ChatTrip[];
    const inviteIds = new Set(pendingInviteTrips.map((t) => t.id));
    const weekendIds = new Set(sections.flatMap((s) => s.trips.map((t) => t.id)));
    return filtered
      .filter(
        (t) =>
          !inviteIds.has(t.id) &&
          !weekendIds.has(t.id) &&
          getTripDisplayStatus(t) !== 'past',
      )
      .sort((a, b) => {
        const as = a.dateStart || a.dateEnd || '';
        const bs = b.dateStart || b.dateEnd || '';
        return as.localeCompare(bs);
      });
  }, [filtered, weekendOnlyFocus, pendingInviteTrips, sections]);

  const openFriendsFilter = () => setFriendsOpen(true);

  const pickFriendFilter = (value: FriendFilter) => {
    setWeekendOnlyFocus(false);
    setFriendFilter(value);
    setFriendsOpen(false);
  };

  const followAlbum = async (trip: ChatTrip) => {
    if (trip.isFollowingAlbum) {
      await chatRepo.unfollowTripAlbum(trip.id);
      await refresh();
      if (selectedTrip?.id === trip.id) {
        const updated = await chatRepo.getTrip(trip.id);
        setSelectedTrip(updated);
      }
      return;
    }
    await chatRepo.followTripAlbum(trip.id);
    await presentLocalNotification({
      title: 'Following album',
      body: `You're now following the ${trip.destinationCity} trip album.`,
      data: { tripId: trip.id },
    });
    for (const memberId of trip.memberIds) {
      if (memberId === me?.id || memberId === 'user-me') continue;
      const member = profiles[memberId];
      await presentLocalNotification({
        title: 'Album follow',
        body: `${me?.fullName ?? 'Someone'} followed your ${trip.destinationCity} album`,
        data: { tripId: trip.id, forUser: member?.id },
      });
      break;
    }
    await refresh();
    if (selectedTrip?.id === trip.id) {
      const updated = await chatRepo.getTrip(trip.id);
      setSelectedTrip(updated);
    }
  };

  const requestJoin = async (trip: ChatTrip) => {
    if (trip.myJoinStatus === 'pending') {
      await chatRepo.cancelTripJoin(trip.id);
      await refresh();
      if (selectedTrip?.id === trip.id) {
        const updated = await chatRepo.getTrip(trip.id);
        setSelectedTrip(updated);
      }
      return;
    }
    await chatRepo.requestTripJoin(trip.id);
    Alert.alert(
      'Request sent',
      `Your join request for ${trip.destinationCity} was sent. Tap again to unrequest.`,
    );
    await refresh();
    if (selectedTrip?.id === trip.id) {
      const updated = await chatRepo.getTrip(trip.id);
      setSelectedTrip(updated);
    }
  };

  const cancelJoin = async (trip: ChatTrip) => {
    await chatRepo.cancelTripJoin(trip.id);
    await refresh();
    if (selectedTrip?.id === trip.id) {
      const updated = await chatRepo.getTrip(trip.id);
      setSelectedTrip(updated);
    }
  };

  const acceptInvite = async (trip: ChatTrip) => {
    const inviteId = trip.myPendingInviteId;
    if (!inviteId) {
      Alert.alert(
        'Invite not found',
        'Open the invite from Notifications to join it.',
      );
      return;
    }
    await chatRepo.respondTripInvite(inviteId, true);
    Alert.alert('You’re in!', `Welcome to the trip to ${trip.destinationCity}.`);
    await refresh();
    if (selectedTrip?.id === trip.id) {
      const updated = await chatRepo.getTrip(trip.id);
      setSelectedTrip(updated);
    }
  };

  const declineInvite = async (trip: ChatTrip) => {
    const inviteId = trip.myPendingInviteId;
    if (!inviteId) {
      Alert.alert(
        'Invite not found',
        'Open the invite from Notifications to respond.',
      );
      return;
    }
    await chatRepo.respondTripInvite(inviteId, false);
    await refresh();
    if (selectedTrip?.id === trip.id) setSelectedTrip(null);
  };

  const countryLabel =
    countries.length === 0
      ? 'Any country'
      : countries.length === 1
        ? countries[0]
        : `${countries.length} countries`;

  const dateLabel =
    dateStart && dateEnd
      ? `${dateStart.toLocaleDateString([], { month: 'short', day: 'numeric' })} – ${dateEnd.toLocaleDateString([], { month: 'short', day: 'numeric' })}`
      : 'Upcoming';

  const friendLabel =
    friendFilter === 'all'
      ? 'All friends'
      : friendFilter === 'home'
        ? schoolHome
        : schoolAbroad;

  const showFriendsEmptyOverlay =
    feedTab === 'friends' &&
    !weekendOnlyFocus &&
    sections.length === 0 &&
    Boolean(onOpenSuggestedFriends);

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={{ paddingTop: topPad, paddingBottom: 24 }}
        stickyHeaderIndices={[]}
      >
        <View style={styles.titleRow}>
          <Text style={styles.title}>Trips</Text>
          <TourTarget id="trips.create" pad={4}>
            <Pressable
              style={styles.createWrap}
              onPress={() => onCreateTrip?.()}
            >
              <Text style={styles.createText}>Create Trip</Text>
              {/* Figma: 55px ring + 66px plane overlay (offset -9,-11) so arc sits on rim */}
              <View style={styles.createIcon}>
                <View style={styles.createCircle}>
                  <Ionicons name="add" size={30} color={colors.openJoin} />
                </View>
                <Image
                  source={CREATE_PLANE}
                  style={styles.createPlane}
                  resizeMode="contain"
                />
              </View>
            </Pressable>
          </TourTarget>
        </View>

        <View style={styles.tabRow}>
          <Pressable
            style={[styles.tab, feedTab === 'friends' && styles.tabActive]}
            onPress={() => {
              setWeekendOnlyFocus(false);
              setFeedTab('friends');
            }}
          >
            <Text
              style={[styles.tabText, feedTab === 'friends' && styles.tabTextActive]}
            >
              Friends
            </Text>
          </Pressable>
          <Pressable
            style={[styles.tab, feedTab === 'mine' && styles.tabActive]}
            onPress={() => {
              setWeekendOnlyFocus(false);
              setFeedTab('mine');
            }}
          >
            <Text
              style={[styles.tabText, feedTab === 'mine' && styles.tabTextActive]}
            >
              My trips
            </Text>
          </Pressable>
        </View>

        <View style={styles.filters}>
          <FilterPill
            icon={
              <Image
                source={GLOBE}
                style={styles.globeIcon}
                resizeMode="contain"
              />
            }
            label={countryLabel}
            wide
            onPress={() => setCountryOpen(true)}
          />
          <View style={styles.filterRow}>
            <FilterPill
              icon={
                <MaterialIcons name="calendar-today" size={18} color="#555" />
              }
              label={dateLabel}
              onPress={() => setCalendarOpen(true)}
            />
            {feedTab === 'friends' ? (
              <FilterPill
                icon={<Ionicons name="people" size={18} color="#555" />}
                label={friendLabel}
                onPress={openFriendsFilter}
              />
            ) : (
              <View style={[styles.pill, styles.pillMuted]}>
                <Ionicons name="person" size={18} color="#555" />
                <Text style={styles.pillLabel} numberOfLines={1}>
                  Just yours
                </Text>
              </View>
            )}
          </View>
          {onOpenDraftSchedule ? (
            <Animated.View style={[styles.draftEntryWrap, draftGlowStyle]}>
              <Pressable
                style={styles.draftEntry}
                onPress={() => {
                  setFeedTab('mine');
                  setWeekendOnlyFocus(false);
                  onOpenDraftSchedule();
                }}
                accessibilityRole="button"
                accessibilityLabel={draftEntryLabel}
              >
                <Ionicons name="add-circle" size={20} color={colors.white} />
                <Text style={styles.draftEntryText} numberOfLines={1}>
                  {draftEntryLabel}
                </Text>
                <View style={styles.draftNewBadge}>
                  <Text style={styles.draftNewText}>NEW</Text>
                </View>
                {hasDraftTrips ? (
                  <Ionicons name="chevron-forward" size={18} color={colors.white} />
                ) : null}
              </Pressable>
            </Animated.View>
          ) : null}
        </View>

        {showFriendsEmptyOverlay ? (
          <View style={styles.emptyFriendsSlot}>
            <EmptyFriendsTripsOverlay
              onFindFriends={() => onOpenSuggestedFriends?.()}
            />
          </View>
        ) : sections.length === 0 &&
          laterTrips.length === 0 &&
          pendingInviteTrips.length === 0 &&
          pastTrips.length === 0 ? (
          <Text style={styles.empty}>
            {feedTab === 'mine'
              ? 'You don’t have any trips yet. Tap Create Trip to plan one.'
              : weekendOnlyFocus
                ? 'None of your friends have trips this weekend yet. Check back soon.'
                : 'No trips match these filters. Add friends or clear filters to see more.'}
          </Text>
        ) : (
          <>
            {pendingInviteTrips.length > 0 ? (
              <View style={styles.section}>
                <View style={styles.sectionHead}>
                  <Text style={[styles.sectionTitle, styles.sectionTitleAccent]}>
                    Your invites
                  </Text>
                  <Text style={styles.sectionCount}>
                    {pendingInviteTrips.length}
                  </Text>
                </View>
                <View style={styles.sectionLine} />
                {pendingInviteTrips.map((trip) => (
                  <TripCard
                    key={`invite-${trip.id}`}
                    trip={trip}
                    members={trip.memberIds
                      .map((id) => profiles[id])
                      .filter(Boolean) as ChatProfile[]}
                    isParticipant={false}
                    onPress={() => {
                      if (onOpenAlbum) onOpenAlbum(trip);
                      else setSelectedTrip(trip);
                    }}
                    onFollowAlbum={() => followAlbum(trip)}
                    onRequestJoin={() => requestJoin(trip)}
                    onCancelRequest={() => void cancelJoin(trip)}
                    onAcceptInvite={() => void acceptInvite(trip)}
                    onDeclineInvite={() => void declineInvite(trip)}
                  />
                ))}
              </View>
            ) : null}
            {sections.map((section, idx) => (
              <View key={section.key} style={styles.section}>
                <View style={styles.sectionHead}>
                  <Text
                    style={[
                      styles.sectionTitle,
                      idx === 0 &&
                        pendingInviteTrips.length === 0 &&
                        styles.sectionTitleAccent,
                    ]}
                  >
                    {weekendOnlyFocus
                      ? `This weekend · ${section.label}`
                      : section.label}
                  </Text>
                  <Text style={styles.sectionCount}>{section.trips.length}</Text>
                </View>
                <View style={styles.sectionLine} />
                {section.trips.length === 0 ? (
                  <Text style={styles.empty}>
                    {feedTab === 'mine'
                      ? 'No trips this weekend.'
                      : 'None of your friends have trips this weekend yet.'}
                  </Text>
                ) : (
                  section.trips.map((trip) => {
                    const isParticipant = isTripParticipant(trip, me?.id);
                    return (
                      <TripCard
                        key={trip.id}
                        trip={trip}
                        members={trip.memberIds
                          .map((id) => profiles[id])
                          .filter(Boolean) as ChatProfile[]}
                        isParticipant={isParticipant}
                        onPress={() => {
                          if (isParticipant && onOpenAlbum) onOpenAlbum(trip);
                          else setSelectedTrip(trip);
                        }}
                        onFollowAlbum={() => followAlbum(trip)}
                        onRequestJoin={() => requestJoin(trip)}
                        onCancelRequest={() => void cancelJoin(trip)}
                        onAcceptInvite={() => void acceptInvite(trip)}
                        onDeclineInvite={() => void declineInvite(trip)}
                      />
                    );
                  })
                )}
              </View>
            ))}
            {laterTrips.length > 0 ? (
              <View style={styles.section}>
                <View style={styles.sectionHead}>
                  <Text
                    style={[
                      styles.sectionTitle,
                      sections.length === 0 &&
                        pendingInviteTrips.length === 0 &&
                        styles.sectionTitleAccent,
                    ]}
                  >
                    Later
                  </Text>
                  <Text style={styles.sectionCount}>{laterTrips.length}</Text>
                </View>
                <View style={styles.sectionLine} />
                {laterTrips.map((trip) => {
                  const isParticipant = isTripParticipant(trip, me?.id);
                  return (
                    <TripCard
                      key={`later-${trip.id}`}
                      trip={trip}
                      members={trip.memberIds
                        .map((id) => profiles[id])
                        .filter(Boolean) as ChatProfile[]}
                      isParticipant={isParticipant}
                      onPress={() => {
                        if (isParticipant && onOpenAlbum) onOpenAlbum(trip);
                        else setSelectedTrip(trip);
                      }}
                      onFollowAlbum={() => followAlbum(trip)}
                      onRequestJoin={() => requestJoin(trip)}
                      onCancelRequest={() => void cancelJoin(trip)}
                      onAcceptInvite={() => void acceptInvite(trip)}
                      onDeclineInvite={() => void declineInvite(trip)}
                    />
                  );
                })}
              </View>
            ) : null}
            {pastTrips.length > 0 ? (
              <View style={styles.section}>
                <View style={styles.sectionHead}>
                  <Text style={styles.sectionTitle}>Past trips</Text>
                  <Text style={styles.sectionCount}>{pastTrips.length}</Text>
                </View>
                <View style={styles.sectionLine} />
                {pastTrips.map((trip) => {
                  const isParticipant = isTripParticipant(trip, me?.id);
                  return (
                    <TripCard
                      key={`past-${trip.id}`}
                      trip={trip}
                      members={trip.memberIds
                        .map((id) => profiles[id])
                        .filter(Boolean) as ChatProfile[]}
                      isParticipant={isParticipant}
                      onPress={() => {
                        if (isParticipant && onOpenAlbum) onOpenAlbum(trip);
                        else setSelectedTrip(trip);
                      }}
                      onFollowAlbum={() => followAlbum(trip)}
                      onRequestJoin={() => requestJoin(trip)}
                      onCancelRequest={() => void cancelJoin(trip)}
                      onAcceptInvite={() => void acceptInvite(trip)}
                      onDeclineInvite={() => void declineInvite(trip)}
                    />
                  );
                })}
              </View>
            ) : null}
          </>
        )}
      </ScrollView>

      <CountryFilterModal
        visible={countryOpen}
        selected={countries}
        onClose={() => setCountryOpen(false)}
        onChange={(next) => {
          setWeekendOnlyFocus(false);
          setCountries(next);
        }}
      />
      <CalendarRangeModal
        visible={calendarOpen}
        start={dateStart}
        end={dateEnd}
        onClose={() => setCalendarOpen(false)}
        onChange={(s, e) => {
          setWeekendOnlyFocus(false);
          setDateStart(s);
          setDateEnd(e);
        }}
      />

      <Modal visible={friendsOpen} transparent animationType="fade">
        <View style={styles.friendsOverlay}>
          <Pressable
            style={styles.friendsBackdrop}
            onPress={() => setFriendsOpen(false)}
          />
          <View style={styles.friendsSheet}>
            <Text style={styles.friendsTitle}>Whose trips?</Text>
            {(
              [
                { id: 'all' as const, label: 'All friends' },
                { id: 'home' as const, label: schoolHome },
                { id: 'abroad' as const, label: schoolAbroad },
              ]
            ).map((opt) => (
              <Pressable
                key={opt.id}
                style={styles.friendsRow}
                onPress={() => pickFriendFilter(opt.id)}
              >
                <Text style={styles.friendsRowText}>{opt.label}</Text>
                {friendFilter === opt.id ? (
                  <Ionicons name="checkmark" size={20} color={colors.openJoin} />
                ) : null}
              </Pressable>
            ))}
            <Pressable
              style={styles.friendsCancel}
              onPress={() => setFriendsOpen(false)}
            >
              <Text style={styles.friendsCancelText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <TripDetailSheet
        visible={Boolean(selectedTrip)}
        trip={selectedTrip}
        onClose={() => setSelectedTrip(null)}
        onFollowAlbum={followAlbum}
        onRequestJoin={requestJoin}
        onCancelRequest={(t) => void cancelJoin(t)}
        onAcceptInvite={(t) => void acceptInvite(t)}
        onDeclineInvite={(t) => void declineInvite(t)}
        onSelectUser={(user) => {
          const mapped =
            getUserById(user.id) ??
            ({
              id: user.id,
              firstName: user.firstName,
              lastName: user.lastName,
              fullName: user.fullName,
              avatar: user.avatar,
              homeUniversity: user.homeUniversity,
              studyAbroadProgram: user.studyAbroadProgram,
              hostCity: '',
              hostCountry: '',
              semester: '',
              countriesVisited: 0,
              isFriend: true,
              locationPrivacy: 'city',
              latitude: 0,
              longitude: 0,
              locationLabel: '',
              passportBadges: [],
              posts: [],
              albums: [],
            } as unknown as UserProfile);
          setSelectedTrip(null);
          if (onOpenProfile) onOpenProfile(mapped);
          else {
            setProfileUser(mapped);
            setShowProfile(true);
          }
        }}
      />

      <ProfileModal
        visible={showProfile}
        user={profileUser}
        onClose={() => setShowProfile(false)}
        onAirMail={(userId) => {
          setShowProfile(false);
          onAirMail?.(userId);
        }}
      />
    </View>
  );
}

function FilterPill({
  icon,
  label,
  onPress,
  wide,
}: {
  icon: React.ReactNode;
  label: string;
  onPress: () => void;
  wide?: boolean;
}) {
  return (
    <Pressable style={[styles.pill, wide && styles.pillWide]} onPress={onPress}>
      {icon}
      <Text style={styles.pillLabel} numberOfLines={1}>
        {label}
      </Text>
      <Ionicons name="caret-down" size={12} color="#666" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.brandCream },
  draftEntryWrap: {
    marginTop: 10,
    borderRadius: 14,
    shadowColor: colors.brandTeal,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
    elevation: 4,
  },
  draftEntry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.brandTeal,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  draftEntryText: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.white,
  },
  draftNewBadge: {
    backgroundColor: '#E11D48',
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  draftNewText: {
    fontFamily: fonts.extraBold,
    fontSize: 10,
    color: colors.white,
    letterSpacing: 0.4,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    marginBottom: 10,
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 35,
    color: colors.openJoin,
    textShadowColor: 'rgba(0,0,0,0.2)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 8,
  },
  tabRow: {
    flexDirection: 'row',
    marginHorizontal: 14,
    marginBottom: 12,
    backgroundColor: colors.brandMint,
    borderRadius: 14,
    padding: 3,
    gap: 2,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 9,
    borderRadius: 12,
  },
  tabActive: {
    backgroundColor: colors.white,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  tabText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.textMuted,
  },
  tabTextActive: {
    color: colors.openJoin,
  },
  createWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    position: 'relative',
  },
  createText: {
    fontFamily: fonts.extraBold,
    fontSize: 16,
    color: colors.brandTealDeep,
    marginRight: 4,
  },
  createIcon: {
    width: 66,
    height: 66,
    position: 'relative',
  },
  createCircle: {
    position: 'absolute',
    // Figma: circle at (324,69), plane at (315,58) → circle inset (9,11) in 66 box
    left: 9,
    top: 11,
    width: 55,
    height: 55,
    borderRadius: 27.5,
    borderWidth: 2,
    borderColor: colors.black,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
    elevation: 4,
  },
  createPlane: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: 66,
    height: 66,
  },
  globeIcon: {
    width: 22,
    height: 22,
  },
  filters: { paddingHorizontal: 14, gap: 10, marginBottom: 18 },
  filterRow: { flexDirection: 'row', gap: 8 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 37,
    paddingHorizontal: 12,
    borderRadius: 40,
    borderWidth: 1,
    borderColor: colors.filterGray,
    backgroundColor: colors.white,
    shadowColor: colors.filterGray,
    shadowOpacity: 1,
    shadowRadius: 4,
    flexShrink: 1,
    maxWidth: '48%',
  },
  pillMuted: {
    shadowOpacity: 0,
    backgroundColor: colors.brandCream,
  },
  pillWide: { maxWidth: 220, alignSelf: 'flex-start' },
  pillLabel: {
    fontFamily: fonts.extraBold,
    fontSize: 15,
    color: colors.black,
    flexShrink: 1,
  },
  friendsOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  friendsBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  friendsSheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: 28,
    paddingTop: 12,
  },
  friendsTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 16,
    paddingHorizontal: 18,
    paddingBottom: 8,
    color: colors.textMuted,
  },
  friendsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E8E8E8',
  },
  friendsRowText: {
    fontFamily: fonts.extraBold,
    fontSize: 17,
    color: colors.black,
    flex: 1,
    paddingRight: 12,
  },
  friendsCancel: {
    alignItems: 'center',
    paddingVertical: 16,
  },
  friendsCancelText: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.textMuted,
  },
  section: { marginBottom: 8 },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    marginBottom: 4,
  },
  sectionTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 28,
    color: colors.black,
    flex: 1,
  },
  sectionTitleAccent: {
    color: colors.openJoin,
  },
  sectionCount: {
    fontFamily: fonts.extraBold,
    fontSize: 18,
    color: 'rgba(0,0,0,0.5)',
  },
  sectionLine: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#CFCFCF',
    marginHorizontal: 18,
    marginBottom: 2,
  },
  empty: {
    padding: 24,
    textAlign: 'center',
    color: colors.textMuted,
    fontFamily: fonts.regular,
  },
  emptyFriendsSlot: {
    minHeight: 520,
    marginTop: 8,
    overflow: 'hidden',
  },
});
