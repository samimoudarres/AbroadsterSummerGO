import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import BottomSheet, { BottomSheetFlatList } from '@gorhom/bottom-sheet';
import { Ionicons, MaterialIcons } from '@expo/vector-icons';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { BRAND_TEAL, colors, fonts } from '../../constants/theme';
import type {
  FilterChip,
  MapListItem,
  MapListPersonItem,
  MapListPlaceItem,
  MapListProgramItem,
  MapListTripItem,
} from '../../data/types';
import { GroupAvatar } from './GroupAvatar';
import { Avatar } from '../common/Avatar';
import { toImageSource } from '../../lib/images';
import {
  chatRepo,
  isOwnSender,
  isTripParticipant,
} from '../../lib/chat/repository';

type RowItem =
  | MapListItem
  | { kind: 'section'; id: string; title: string }
  | { kind: 'empty'; id: string; title: string }
  | {
      kind: 'guest-lock';
      id: string;
      lockedPeople: MapListPersonItem[];
    };

interface MapDrawerProps {
  items: MapListItem[];
  filterChips: FilterChip[];
  selectedFilterIds: string[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSearchSubmit?: (q: string) => void;
  onToggleFilter: (chip: FilterChip) => void;
  onPersonPress: (item: MapListPersonItem) => void;
  onTripPress: (item: MapListTripItem) => void;
  onProgramPress: (item: MapListProgramItem) => void;
  onPlacePress: (item: MapListPlaceItem) => void;
  onRequestJoin: (item: MapListTripItem) => void;
  sheetRef?: React.RefObject<BottomSheet | null>;
  /** Bump to open the search field (e.g. from the location pill). */
  searchFocusNonce?: number;
  /** False when map tab is hidden — used to count tip visits. */
  mapActive?: boolean;
  /** Bump after friend quiz finishes so the tip can appear on the map. */
  searchTipNonce?: number;
  /** School/program chip is active — show people list (or empty state). */
  filterActive?: boolean;
  filterEmptyLabel?: string;
  /** Guest browse: blur everyone after the first two people. */
  guestMode?: boolean;
  /** Initial bottom-sheet snap (guest Europe overview uses collapsed). */
  initialSnapIndex?: number;
  onGuestCreateAccount?: () => void;
}

export function MapDrawer({
  items,
  filterChips,
  selectedFilterIds,
  searchQuery,
  onSearchChange,
  onSearchSubmit,
  onToggleFilter,
  onPersonPress,
  onTripPress,
  onProgramPress,
  onPlacePress,
  onRequestJoin,
  sheetRef,
  searchFocusNonce = 0,
  mapActive = true,
  searchTipNonce = 0,
  filterActive = false,
  filterEmptyLabel,
  guestMode = false,
  onGuestCreateAccount,
  initialSnapIndex = 1,
}: MapDrawerProps) {
  const internalRef = useRef<BottomSheet>(null);
  const ref = sheetRef ?? internalRef;
  const inputRef = useRef<TextInput>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [showSearchTip, setShowSearchTip] = useState(false);
  const tipBounce = useSharedValue(0);
  const wasMapActive = useRef(false);
  const lastTipNonce = useRef(0);

  useEffect(() => {
    let cancelled = false;

    const considerTipVisit = async () => {
      try {
        const settings = await chatRepo.getMySettings();
        if (!settings.onboarding.friend_quiz_done) {
          if (!cancelled) setShowSearchTip(false);
          return;
        }
        const {
          getMapSearchTipViews,
          bumpMapSearchTipViews,
        } = await import('../../lib/map/searchTipStorage');
        const views = await getMapSearchTipViews();
        if (views >= 2) {
          if (!cancelled) setShowSearchTip(false);
          return;
        }
        const next = await bumpMapSearchTipViews();
        if (!cancelled) setShowSearchTip(next <= 2);
      } catch {
        if (!cancelled) setShowSearchTip(false);
      }
    };

    if (!mapActive) {
      wasMapActive.current = false;
      setShowSearchTip(false);
      return () => {
        cancelled = true;
      };
    }

    const enteredMap = !wasMapActive.current;
    wasMapActive.current = true;
    const quizJustFinished =
      searchTipNonce > 0 && searchTipNonce !== lastTipNonce.current;
    if (quizJustFinished) lastTipNonce.current = searchTipNonce;

    if (enteredMap || quizJustFinished) {
      void considerTipVisit();
    }

    return () => {
      cancelled = true;
    };
  }, [mapActive, searchTipNonce]);

  useEffect(() => {
    if (!showSearchTip || searchOpen) return;
    tipBounce.value = withRepeat(
      withSequence(
        withTiming(-7, { duration: 520, easing: Easing.inOut(Easing.quad) }),
        withTiming(0, { duration: 520, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      false,
    );
  }, [showSearchTip, searchOpen, tipBounce]);

  const tipAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: tipBounce.value }],
  }));
  const snapPoints = useMemo(() => [72, 320, '62%', '76%'], []);
  // Peek (72) → mid list → tall → search; start mid so list is usable

  useEffect(() => {
    if (searchOpen) {
      ref.current?.snapToIndex(3);
      setTimeout(() => inputRef.current?.focus(), 180);
    }
  }, [searchOpen, ref]);

  useEffect(() => {
    if (!searchFocusNonce) return;
    setShowSearchTip(false);
    setSearchOpen(true);
  }, [searchFocusNonce]);

  const rows: RowItem[] = useMemo(() => {
    const places = items.filter((i) => i.kind === 'place');
    const people = items.filter((i) => i.kind === 'person');
    const trips = items.filter((i) => i.kind === 'trip');
    const schools = items.filter((i) => i.kind === 'program');
    const out: RowItem[] = [];
    const searching = searchQuery.trim().length > 0;

    if (guestMode) {
      if (searching) {
        out.push({
          kind: 'empty',
          id: 'guest-search-lock',
          title: 'Create an account to see everyone',
        });
        return out;
      }
      out.push({
        kind: 'section',
        id: 'section-people',
        title: 'Students abroad',
      });
      if (people.length === 0) {
        out.push({
          kind: 'empty',
          id: 'empty-guest',
          title: filterEmptyLabel || 'Zoom into a city to preview students',
        });
        return out;
      }
      out.push(...people.slice(0, 2));
      if (people.length > 2) {
        out.push({
          kind: 'guest-lock',
          id: 'guest-lock',
          lockedPeople: people.slice(2, 8) as MapListPersonItem[],
        });
      }
      return out;
    }

    if (filterActive) {
      out.push({
        kind: 'section',
        id: 'section-people',
        title: 'Students',
      });
      if (people.length === 0) {
        out.push({
          kind: 'empty',
          id: 'empty-school',
          title:
            filterEmptyLabel ||
            'No Abroadster students here yet',
        });
      } else {
        out.push(...people);
      }
      if (places.length > 0) {
        out.push({ kind: 'section', id: 'section-places', title: 'Places' });
        out.push(...places);
      }
      return out;
    }

    // Default map pull-up: friends (location/status) then their trips
    if (!searching) {
      if (people.length > 0) {
        out.push({ kind: 'section', id: 'section-friends', title: 'Friends' });
        out.push(...people);
      }
      if (trips.length > 0) {
        out.push({
          kind: 'section',
          id: 'section-trips',
          title: 'Upcoming & planning trips',
        });
        out.push(...trips);
      }
      if (places.length > 0) {
        out.push({ kind: 'section', id: 'section-places', title: 'Places' });
        out.push(...places);
      }
      if (schools.length > 0) {
        out.push({ kind: 'section', id: 'section-schools', title: 'Schools' });
        out.push(...schools);
      }
      if (out.length === 0) {
        out.push({
          kind: 'empty',
          id: 'empty-friends',
          title: 'Add friends to see where they are and what trips they have planned',
        });
      }
      return out;
    }

    // Search: People → Trips → Places → Schools
    if (people.length > 0 || trips.length > 0) {
      out.push({
        kind: 'section',
        id: 'section-people',
        title: 'People & trips',
      });
      out.push(...people, ...trips);
    }
    if (places.length > 0) {
      out.push({ kind: 'section', id: 'section-places', title: 'Places' });
      out.push(...places);
    }
    if (schools.length > 0) {
      out.push({ kind: 'section', id: 'section-schools', title: 'Schools' });
      out.push(...schools);
    }
    return out;
  }, [items, searchQuery, filterActive, filterEmptyLabel, guestMode]);

  const dismissKeyboard = () => {
    Keyboard.dismiss();
    inputRef.current?.blur();
  };

  const closeSearch = () => {
    setSearchOpen(false);
    onSearchChange('');
    dismissKeyboard();
  };

  const openSearch = () => {
    setShowSearchTip(false);
    setSearchOpen(true);
  };

  return (
    <BottomSheet
      ref={ref}
      index={initialSnapIndex}
      snapPoints={snapPoints}
      enablePanDownToClose={false}
      handleIndicatorStyle={styles.handle}
      backgroundStyle={styles.sheetBg}
      style={styles.sheet}
      keyboardBehavior="extend"
      android_keyboardInputMode="adjustResize"
      onChange={(index) => {
        if (index <= 1) dismissKeyboard();
      }}
    >
      <View
        style={[
          styles.searchRow,
          showSearchTip && !searchOpen && styles.searchRowWithTip,
        ]}
      >
        {showSearchTip && !searchOpen ? (
          <Animated.View
            style={[styles.searchTipWrap, tipAnimStyle]}
            pointerEvents="box-none"
          >
            <Pressable onPress={openSearch} style={styles.searchTipBubble}>
              <View style={styles.searchTipGlow} />
              <Text style={styles.searchTipText}>Search for people here</Text>
              <View style={styles.searchTipArrow} />
            </Pressable>
          </Animated.View>
        ) : null}
        <View style={styles.searchTrack}>
          <Pressable
            onPress={openSearch}
            hitSlop={8}
            style={styles.searchIconBtn}
          >
            <MaterialIcons name="search" size={22} color="#555" />
          </Pressable>

          {searchOpen ? (
            <View style={styles.expandedSearch}>
              <TextInput
                ref={inputRef}
                value={searchQuery}
                onChangeText={onSearchChange}
                onSubmitEditing={() => {
                  dismissKeyboard();
                  onSearchSubmit?.(searchQuery);
                }}
                placeholder="Search people, schools, places"
                placeholderTextColor={colors.textMuted}
                style={styles.expandedInput}
                returnKeyType="search"
                autoCorrect={false}
                autoCapitalize="none"
              />
              <Pressable onPress={closeSearch} hitSlop={8}>
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
            </View>
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.chipsScroll}
              contentContainerStyle={styles.chipsContent}
              keyboardShouldPersistTaps="handled"
            >
              {[...filterChips]
                .sort((a, b) => {
                  const aOn = selectedFilterIds.includes(a.id) ? 0 : 1;
                  const bOn = selectedFilterIds.includes(b.id) ? 0 : 1;
                  return aOn - bOn;
                })
                .map((chip) => {
                const selected = selectedFilterIds.includes(chip.id);
                return (
                  <Pressable
                    key={chip.id}
                    onPress={() => onToggleFilter(chip)}
                    style={[
                      styles.chip,
                      selected
                        ? {
                            borderColor: chip.accent,
                            shadowColor: chip.accent,
                            backgroundColor: `${chip.accent}18`,
                          }
                        : styles.chipIdle,
                    ]}
                  >
                    {chip.logo ? (
                      <Image
                        source={toImageSource(chip.logo)}
                        style={styles.chipLogo}
                      />
                    ) : (
                      <View
                        style={[styles.chipDot, { backgroundColor: chip.accent }]}
                      />
                    )}
                    <View style={styles.chipText}>
                      <Text
                        style={styles.chipLabel}
                        numberOfLines={1}
                        ellipsizeMode="tail"
                      >
                        {chip.label}
                      </Text>
                      {chip.subtitle ? (
                        <Text
                          style={styles.chipSub}
                          numberOfLines={1}
                          ellipsizeMode="tail"
                        >
                          {chip.subtitle}
                        </Text>
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}
        </View>
      </View>

      <BottomSheetFlatList
        data={rows}
        keyExtractor={(item) => `${item.kind}-${item.id}`}
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          searchOpen && searchQuery.trim().length >= 2 ? (
            <View style={styles.emptyWrap}>
              <Text style={styles.emptyText}>
                No people, schools, or places match “{searchQuery.trim()}”
              </Text>
            </View>
          ) : null
        }
        renderItem={({ item }) => {
          if (item.kind === 'section') {
            return (
              <View style={styles.sectionHeader}>
                <Text style={styles.sectionTitle}>{item.title}</Text>
              </View>
            );
          }
          if (item.kind === 'empty') {
            return (
              <View style={styles.emptyWrap}>
                <Text style={styles.emptyText}>{item.title}</Text>
                {guestMode && item.id === 'guest-search-lock' ? (
                  <Pressable
                    style={styles.guestCta}
                    onPress={() => onGuestCreateAccount?.()}
                  >
                    <Text style={styles.guestCtaText}>Create account</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          }
          if (item.kind === 'guest-lock') {
            return (
              <GuestLockedPeople
                people={item.lockedPeople}
                onCreateAccount={() => onGuestCreateAccount?.()}
              />
            );
          }
          if (item.kind === 'person') {
            return (
              <PersonRow
                item={item}
                onPress={() => {
                  dismissKeyboard();
                  // Guest: MapScreen shows create-account overlay (not signup immediately).
                  onPersonPress(item);
                }}
              />
            );
          }
          if (item.kind === 'trip') {
            return (
              <TripRow
                item={item}
                onPress={() => {
                  dismissKeyboard();
                  onTripPress(item);
                }}
                onRequestJoin={() => {
                  dismissKeyboard();
                  onRequestJoin(item);
                }}
              />
            );
          }
          if (item.kind === 'place') {
            return (
              <PlaceRow
                item={item}
                onPress={() => {
                  dismissKeyboard();
                  onPlacePress(item);
                }}
              />
            );
          }
          return (
            <ProgramRow
              item={item}
              onPress={() => {
                dismissKeyboard();
                onProgramPress(item);
              }}
            />
          );
        }}
      />
    </BottomSheet>
  );
}

function GuestLockedPeople({
  people,
  onCreateAccount,
}: {
  people: MapListPersonItem[];
  onCreateAccount: () => void;
}) {
  return (
    <View style={styles.guestLockWrap}>
      <View style={styles.guestLockList} pointerEvents="none">
        {people.map((item) => (
          <View key={item.id} style={styles.row}>
            <Avatar source={item.user.avatar} size={44} style={styles.avatar} />
            <View style={styles.rowBody}>
              <Text style={styles.name} numberOfLines={1}>
                {item.user.fullName}
              </Text>
              <Text style={styles.detailText} numberOfLines={1}>
                {item.detailLabel}
              </Text>
            </View>
          </View>
        ))}
      </View>
      {Platform.OS === 'web' ? (
        <View style={[styles.guestLockBlur, styles.guestLockBlurWeb]} />
      ) : (
        <BlurView intensity={48} tint="light" style={styles.guestLockBlur} />
      )}
      <View style={styles.guestLockCard}>
        <Text style={styles.guestLockTitle}>
          Create an account to see everyone
        </Text>
        <Text style={styles.guestLockBody}>
          Unlock full profiles, chats, and trips from students abroad.
        </Text>
        <Pressable style={styles.guestCta} onPress={onCreateAccount}>
          <Text style={styles.guestCtaText}>Create account</Text>
        </Pressable>
      </View>
    </View>
  );
}

function PersonRow({
  item,
  onPress,
}: {
  item: MapListPersonItem;
  onPress: () => void;
}) {
  return (
    <Pressable style={styles.row} onPress={onPress}>
      <Avatar source={item.user.avatar} size={44} style={styles.avatar} />
      <View style={styles.rowBody}>
        <View style={styles.nameRow}>
          <Text style={styles.name} numberOfLines={1} ellipsizeMode="tail">
            {item.user.fullName}
          </Text>
          {item.newPosts ? (
            <View style={styles.metaRow}>
              <Text style={styles.metaMuted}>{item.newPosts} new post</Text>
              <View style={styles.newPostDot} />
            </View>
          ) : null}
        </View>
        <View style={styles.statusRow}>
          <View
            style={[
              styles.statusDot,
              {
                backgroundColor:
                  item.user.locationPrivacy === 'hidden'
                    ? colors.filterGray
                    : colors.statusGreen,
              },
            ]}
          />
          <Text
            style={[
              styles.statusText,
              {
                color:
                  item.user.locationPrivacy === 'hidden'
                    ? colors.filterGray
                    : colors.statusGreen,
              },
            ]}
          >
            {item.statusLabel}
          </Text>
          <View style={styles.tinyDot} />
          <Text style={styles.detailText} numberOfLines={1}>
            {item.detailLabel}
          </Text>
        </View>
      </View>
    </Pressable>
  );
}

function TripRow({
  item,
  onPress,
  onRequestJoin,
}: {
  item: MapListTripItem;
  onPress: () => void;
  onRequestJoin: () => void;
}) {
  const statusColor =
    item.status === 'past'
      ? colors.filterGray
      : item.status === 'upcoming'
        ? colors.statusOrange
        : colors.statusYellow;
  // Never offer join on a trip you're already on (owner or member)
  const isParticipant =
    isTripParticipant(
      {
        ownerId: undefined,
        memberIds: item.trip.memberIds,
        myJoinStatus: null,
      },
      null,
    ) ||
    item.trip.members.some((m) => isOwnSender(m.userId, null));
  const showJoin =
    !isParticipant &&
    item.trip.openToJoin &&
    (item.status === 'planning' || item.status === 'upcoming');
  const destination = [item.trip.destinationCity, item.trip.destinationCountry]
    .filter(Boolean)
    .join(', ');

  return (
    <Pressable style={styles.row} onPress={onPress}>
      <GroupAvatar avatars={item.trip.members.map((m) => m.avatar)} />
      <View style={styles.rowBody}>
        <Text style={styles.name} numberOfLines={1} ellipsizeMode="tail">
          {item.title}
        </Text>
        <View style={styles.statusRow}>
          <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
          <Text style={[styles.statusText, { color: statusColor }]}>
            {item.statusLabel}
          </Text>
          {item.trip.openToJoin ? (
            <>
              <View
                style={[
                  styles.statusDot,
                  { backgroundColor: colors.openJoin, marginLeft: 8 },
                ]}
              />
              <Text style={[styles.statusText, { color: colors.openJoin }]}>
                Open to Join!
              </Text>
            </>
          ) : null}
        </View>
        <Text style={styles.detailText} numberOfLines={2}>
          {destination
            ? `${destination}${item.trip.dateLabel ? ` · ${item.trip.dateLabel}` : ''}`
            : item.detailLabel}
        </Text>
      </View>
      {showJoin ? (
        <Pressable style={styles.joinBtn} onPress={onRequestJoin}>
          <View style={styles.joinCircle}>
            <Ionicons name="paper-plane" size={14} color={colors.white} />
          </View>
          <Text style={styles.joinText}>Request to Join</Text>
        </Pressable>
      ) : null}
    </Pressable>
  );
}

function PlaceRow({
  item,
  onPress,
}: {
  item: MapListPlaceItem;
  onPress: () => void;
}) {
  const subtitle = [item.cityName, item.countryName]
    .filter(Boolean)
    .filter((part, i, arr) => arr.indexOf(part) === i)
    .join(', ');

  return (
    <Pressable style={styles.row} onPress={onPress}>
      <View style={[styles.avatar, styles.placeAvatar]}>
        <Ionicons name="location" size={22} color={colors.programBlue} />
      </View>
      <View style={styles.rowBody}>
        <Text style={styles.name} numberOfLines={1} ellipsizeMode="tail">
          {item.cityName}
        </Text>
        <View style={styles.statusRow}>
          <View
            style={[styles.statusDot, { backgroundColor: colors.programBlue }]}
          />
          <Text
            style={[styles.statusText, { color: colors.programBlue }]}
            numberOfLines={1}
          >
            {subtitle || item.placeName}
          </Text>
        </View>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

function ProgramRow({
  item,
  onPress,
}: {
  item: MapListProgramItem;
  onPress: () => void;
}) {
  return (
    <Pressable style={styles.row} onPress={onPress}>
      <Image
        source={toImageSource(item.program.logo)}
        style={[styles.avatar, styles.programAvatar]}
      />
      <View style={styles.rowBody}>
        <Text style={styles.name} numberOfLines={1} ellipsizeMode="tail">
          {item.program.name}
        </Text>
        <View style={styles.statusRow}>
          <View style={[styles.statusDot, { backgroundColor: colors.programBlue }]} />
          <Text style={[styles.statusText, { color: colors.programBlue }]}>
            Study abroad program
          </Text>
          <View style={styles.tinyDot} />
          <Text style={styles.detailText}>
            {item.program.studentCount === 0
              ? 'No students on Abroadster yet'
              : `${item.program.studentCount} student${
                  item.program.studentCount === 1 ? '' : 's'
                } on Abroadster`}
          </Text>
        </View>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  sheet: {
    zIndex: 30,
    elevation: 30,
  },
  sheetBg: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: -1 },
  },
  handle: {
    width: 47,
    height: 3,
    backgroundColor: '#C8C8C8',
    borderRadius: 2,
  },
  searchRow: {
    paddingHorizontal: 13,
    paddingTop: 4,
    paddingBottom: 8,
    position: 'relative',
    zIndex: 5,
    overflow: 'visible',
  },
  searchRowWithTip: {
    paddingTop: 38,
  },
  searchTipWrap: {
    position: 'absolute',
    left: 10,
    top: 0,
    zIndex: 20,
  },
  searchTipBubble: {
    backgroundColor: BRAND_TEAL,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    shadowColor: BRAND_TEAL,
    shadowOpacity: 0.45,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
    overflow: 'visible',
  },
  searchTipGlow: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#2A8A98',
    borderRadius: 14,
    opacity: 0.35,
  },
  searchTipText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.white,
  },
  searchTipArrow: {
    position: 'absolute',
    left: 18,
    bottom: -6,
    width: 12,
    height: 12,
    backgroundColor: BRAND_TEAL,
    transform: [{ rotate: '45deg' }],
  },
  searchTrack: {
    backgroundColor: colors.searchTrack,
    height: 41,
    borderRadius: 40,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 6,
    paddingRight: 8,
    overflow: 'hidden',
  },
  searchIconBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 2,
  },
  expandedSearch: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  expandedInput: {
    flex: 1,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.black,
    paddingVertical: 6,
  },
  cancelText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.programBlue,
    paddingRight: 4,
  },
  chipsScroll: {
    flex: 1,
    minWidth: 0,
  },
  chipsContent: {
    alignItems: 'center',
    paddingRight: 12,
    gap: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.white,
    borderRadius: 40,
    borderWidth: 1,
    height: 30,
    maxHeight: 30,
    paddingHorizontal: 10,
    marginRight: 8,
    shadowOpacity: 0.35,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 0 },
    elevation: 2,
    maxWidth: 200,
    overflow: 'hidden',
    flexShrink: 0,
  },
  chipIdle: {
    borderColor: colors.filterGray,
    shadowColor: colors.filterGray,
  },
  chipDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    marginRight: 6,
    flexShrink: 0,
  },
  chipLogo: {
    width: 20,
    height: 20,
    borderRadius: 10,
    marginRight: 6,
    backgroundColor: '#F2F2F2',
    flexShrink: 0,
  },
  chipText: {
    flexShrink: 1,
    minWidth: 0,
    maxWidth: 152,
    overflow: 'hidden',
  },
  chipLabel: {
    fontFamily: fonts.extraBold,
    fontSize: 13,
    color: colors.black,
    overflow: 'hidden',
  },
  chipSub: {
    fontFamily: fonts.regular,
    fontSize: 8,
    color: colors.textMuted,
    marginTop: -2,
    overflow: 'hidden',
  },
  listContent: {
    paddingBottom: 100,
  },
  emptyWrap: {
    paddingHorizontal: 24,
    paddingTop: 28,
    paddingBottom: 12,
  },
  emptyText: {
    fontFamily: fonts.regular,
    fontSize: 14,
    color: colors.textMuted,
    textAlign: 'center',
  },
  sectionHeader: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 6,
    backgroundColor: colors.white,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E5E5E5',
  },
  sectionTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 13,
    color: colors.textMuted,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E5E5E5',
    gap: 10,
  },
  avatar: {
    width: 45,
    height: 45,
    borderRadius: 100,
    backgroundColor: colors.groupAvatarBg,
  },
  programAvatar: {
    borderWidth: 2,
    borderColor: colors.white,
  },
  placeAvatar: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.brandMint,
  },
  rowBody: {
    flex: 1,
    minWidth: 0,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  name: {
    fontFamily: fonts.extraBold,
    fontSize: 17,
    color: colors.black,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metaMuted: {
    fontFamily: fonts.regular,
    fontSize: 10,
    color: colors.textMuted,
  },
  newPostDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.newPost,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 2,
    flexWrap: 'wrap',
  },
  statusDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    marginRight: 4,
  },
  statusText: {
    fontFamily: fonts.regular,
    fontSize: 10,
  },
  tinyDot: {
    width: 2,
    height: 2,
    borderRadius: 1,
    backgroundColor: colors.textMuted,
    marginHorizontal: 5,
  },
  detailText: {
    fontFamily: fonts.regular,
    fontSize: 10,
    color: colors.textMuted,
    flexShrink: 1,
  },
  joinBtn: {
    width: 54,
    alignItems: 'center',
    justifyContent: 'center',
  },
  joinCircle: {
    width: 27,
    height: 27,
    borderRadius: 14,
    backgroundColor: colors.openJoin,
    alignItems: 'center',
    justifyContent: 'center',
  },
  joinText: {
    fontFamily: fonts.regular,
    fontSize: 8,
    color: colors.openJoin,
    textAlign: 'center',
    marginTop: 2,
    lineHeight: 9,
  },
  guestLockWrap: {
    marginHorizontal: 4,
    marginBottom: 16,
    borderRadius: 16,
    overflow: 'hidden',
    minHeight: 220,
  },
  guestLockList: {
    paddingTop: 4,
    opacity: 0.85,
  },
  guestLockBlur: {
    ...StyleSheet.absoluteFill,
  },
  guestLockBlurWeb: {
    backgroundColor: 'rgba(255,255,255,0.7)',
  },
  guestLockCard: {
    position: 'absolute',
    left: 16,
    right: 16,
    top: '28%',
    backgroundColor: colors.white,
    borderRadius: 16,
    padding: 16,
    gap: 8,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  guestLockTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 16,
    color: colors.black,
    textAlign: 'center',
  },
  guestLockBody: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 18,
    color: colors.textMuted,
    textAlign: 'center',
  },
  guestCta: {
    marginTop: 6,
    backgroundColor: BRAND_TEAL,
    borderRadius: 100,
    paddingVertical: 12,
    alignItems: 'center',
  },
  guestCtaText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.white,
  },
});
