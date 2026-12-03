import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Keyboard,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DEFAULT_MAP_LAYER_FILTERS,
  getSavedMapLayerFilters,
  normalizeMapLayerFilters,
  saveMapLayerFilters,
  toggleMapLayerFilter,
} from '../../lib/map/layerFilterStorage';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import BottomSheet from '@gorhom/bottom-sheet';
import AbroadsterMap from './AbroadsterMap';
import type { MapCamera } from './mapTypes';
import { LocationPill } from './LocationPill';
import {
  FIND_FRIENDS_EUROPE_CAMERA,
  MapControls,
} from './MapControls';
import { MapDrawer } from './MapDrawer';
import { PersonDetailSheet } from './PersonDetailSheet';
import { GroupMembersSheet } from './GroupMembersSheet';
import { BottomNav } from '../navigation/BottomNav';
import { ProfileModal } from '../profile/ProfileModal';
import { CreateAccountGate } from '../common/CreateAccountGate';
import {
  chatRepo,
  initChat,
  hydrateCachedMeFromDisk,
  peekCachedMe,
  subscribeChat,
  allowDemoSeedMerge,
} from '../../lib/chat/repository';

import type { ChatProfile, ChatTrip } from '../../data/chatTypes';
import { computeVisibleMapData } from '../../data/mapQueries';
import { getUserById, allUsers } from '../../data/mockMapData';
import type {
  FilterChip,
  MapLayerFilter,
  MapListItem,
  MapListPersonItem,
  MapListPlaceItem,
  MapListProgramItem,
  MapListTripItem,
  MapStyleMode,
  ProgramPin,
  TripPin,
  UserProfile,
} from '../../data/types';
import type { LatLngBounds } from '../../lib/geo';
import { reverseGeocodeCity, searchPlaces, type PlaceSuggestion } from '../../lib/geocode';
import { DEFAULT_CENTER, hasMapboxToken, MAPBOX_TOKEN } from '../../lib/mapConfig';
import { resolveMapLocation, scatterAround } from '../../lib/userLocation';
import {
  getCurrentDeviceLocation,
  requestLocationPermission,
  watchDeviceLocation,
} from '../../lib/location/deviceLocation';
import {
  chatProfileToMapUser,
  chatProfileToStudyAbroadMapUser,
} from '../../lib/map/chatProfileToMapUser';
import {
  resolveProfileMapCoords,
  resolveStudyAbroadMapCoords,
} from '../../lib/map/resolveProfileCoords';
import { resolveTripCoords } from '../../lib/tripCoords';
import { usePhoneTopPad } from '../../lib/layout/safeArea';
import {
  buildDefaultSchoolChips,
  chipFromSchoolLabel,
  findFilterChipForLabel,
  getInstitutionByName,
  programToPin,
  searchProgramsLocal,
} from '../../lib/schools/catalog';
import {
  matchesHomeUniversity,
  matchesStudyProgram,
} from '../../lib/schools/matchSchool';
import { schoolMapTarget } from '../../lib/schoolMapTarget';
import { getTripDisplayStatus } from '../../lib/trips/status';
import { colors, fonts } from '../../constants/theme';

const MAP_CAMERA_KEY = 'abroadster.mapLastCamera';

/** Host / study-abroad city only — never live GPS — for login camera. */
function hostCityCameraFromProfile(me: ChatProfile): {
  latitude: number;
  longitude: number;
  cityName: string;
  countryName: string;
  zoom: number;
} | null {
  const resolved = resolveProfileMapCoords({
    id: me.id,
    hostCity: me.hostCity,
    hostCountry: me.hostCountry,
    studyAbroadProgram: me.studyAbroadProgram,
    hostLatitude: me.hostLatitude,
    hostLongitude: me.hostLongitude,
    liveLatitude: null,
    liveLongitude: null,
    isCurrentUser: true,
  });
  if (!resolved || resolved.source === 'fallback') return null;
  const city =
    (me.hostCity || '').trim() ||
    resolved.locationLabel.split(',')[0]?.trim() ||
    '';
  const country =
    (me.hostCountry || '').trim() ||
    resolved.locationLabel.split(',')[1]?.trim() ||
    '';
  if (!city) return null;
  return {
    latitude: resolved.latitude,
    longitude: resolved.longitude,
    cityName: city,
    countryName: country || '—',
    zoom: 12.5,
  };
}

function friendMatchesChip(u: UserProfile, chip: FilterChip): boolean {
  if (chip.type === 'city') {
    const city = (u.hostCity || '').trim().toLowerCase();
    const label = chip.label.trim().toLowerCase();
    if (city && (city === label || city.includes(label) || label.includes(city))) {
      return true;
    }
    // Firenze ↔ Florence
    if (label === 'florence' && (city === 'firenze' || city.includes('firenze'))) {
      return true;
    }
    return matchesStudyProgram(u.studyAbroadProgram || '', chip.label);
  }
  if (chip.type === 'program') {
    return matchesStudyProgram(u.studyAbroadProgram || '', chip.label);
  }
  return matchesHomeUniversity(u.homeUniversity || '', chip.label);
}

const GUEST_CITY_CHIPS: FilterChip[] = [
  {
    id: 'guest-city-madrid',
    label: 'Madrid',
    type: 'city',
    accent: '#175864',
    subtitle: 'Study abroad city',
  },
  {
    id: 'guest-city-florence',
    label: 'Florence',
    type: 'city',
    accent: '#C45C26',
    subtitle: 'Study abroad city',
  },
];

const INITIAL_BOUNDS: LatLngBounds = {
  west: 2.25,
  south: 48.8,
  east: 2.45,
  north: 48.91,
};

interface MapScreenProps {
  hideBottomNav?: boolean;
  /** Browse-only map for users who have not created an account yet. */
  guestMode?: boolean;
  onGuestCreateAccount?: () => void;
  onMessageUser?: (userId: string) => void;
  onOpenProfile?: (user: UserProfile) => void;
  onCreateTrip?: () => void;
  /** Open the full trip album / detail screen (pullout trip taps). */
  onOpenTrip?: (tripId: string) => void;
  /** When set, fly the map camera to this point (e.g. from a feed location tap). */
  focusTarget?: MapCamera | null;
  onConsumedFocusTarget?: () => void;
  /** Increment to reorient the map to the user's current location (nav retap). */
  recenterNonce?: number;
  /** Increment to reset drawer filters to friends + recenter (map tab retap). */
  resetNonce?: number;
  /** Profile school pill → apply home/abroad filter (camera handled separately). */
  schoolNav?: { kind: 'home' | 'abroad'; label: string } | null;
  onConsumedSchoolNav?: () => void;
  /** False when map tab is hidden — pause marker sync work. */
  mapActive?: boolean;
  /** First post-signup map: Europe overview (all pins), then zoom to you. */
  firstMapOnboarding?: boolean;
  onConsumedFirstMapOnboarding?: () => void;
  /**
   * After suggested friends closes: clear filters, show Europe, then fly to
   * the user's location. Bump to retrigger.
   */
  mapIntroNonce?: number;
  onMapIntroComplete?: () => void;
  /** Keep Europe-wide camera until post-signup intro finishes. */
  holdWideCamera?: boolean;
  /** Bump after friend quiz so the map search tip can appear. */
  searchTipNonce?: number;
}

function feedFingerprint(feed: ChatTrip[]): string {
  return feed
    .map(
      (t) =>
        `${t.id}:${t.status}:${t.openToJoin ? 1 : 0}:${t.memberIds.join(',')}:${t.latitude ?? ''}:${t.longitude ?? ''}:${t.destinationCity}`,
    )
    .join('|');
}

async function chatTripsToPins(feed: ChatTrip[]): Promise<TripPin[]> {
  const token = hasMapboxToken ? MAPBOX_TOKEN : undefined;
  const memberIds = [
    ...new Set(feed.flatMap((t) => t.memberIds.slice(0, 4))),
  ];
  const profiles = await Promise.all(
    memberIds.map((id) => chatRepo.getProfile(id)),
  );
  const profileById = new Map(
    profiles.filter(Boolean).map((p) => [p!.id, p!]),
  );

  const pins: TripPin[] = [];
  for (const t of feed) {
    const coords = await resolveTripCoords(
      t.destinationCity,
      t.destinationCountry,
      t.latitude,
      t.longitude,
      token,
    );
    if (!coords) continue;
    const members = t.memberIds
      .slice(0, 4)
      .map((id) => profileById.get(id))
      .filter(Boolean)
      .map((p) => ({
        userId: p!.id,
        firstName: p!.firstName,
        avatar: p!.avatar,
      }));
    pins.push({
      id: t.id,
      memberIds: t.memberIds,
      members,
      status: getTripDisplayStatus(t),
      openToJoin: t.openToJoin,
      destinationCity: t.destinationCity,
      destinationCountry: t.destinationCountry,
      latitude: coords.latitude,
      longitude: coords.longitude,
      dateLabel:
        t.dateLabel ||
        `Visiting ${t.destinationCity}${t.dateStart ? ` ${t.dateStart}` : ''}`,
      dateStart: t.dateStart ?? undefined,
      dateEnd: t.dateEnd ?? undefined,
    });
  }
  return pins;
}

function validGps(
  lat: number | null | undefined,
  lng: number | null | undefined,
): lat is number {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    !(lat === 0 && lng === 0)
  );
}

/** Keep the signed-in user on device GPS — never a study-program city. */
function pinMeAtDeviceGps(
  me: UserProfile,
  gps: { latitude: number; longitude: number } | null,
  gpsLabel?: string | null,
): UserProfile {
  if (!gps || !validGps(gps.latitude, gps.longitude)) {
    return { ...me, isCurrentUser: true, isFriend: true };
  }
  return {
    ...me,
    isCurrentUser: true,
    isFriend: true,
    locationPrivacy: 'exact',
    liveLatitude: gps.latitude,
    liveLongitude: gps.longitude,
    latitude: gps.latitude,
    longitude: gps.longitude,
    locationLabel: gpsLabel
      ? gpsLabel
      : gps
        ? me.locationPrivacy === 'exact' && me.liveLatitude != null
          ? me.locationLabel
          : 'Current location'
        : me.locationLabel,
  };
}

function mergeLiveMeIntoPeople(
  people: UserProfile[],
  me: UserProfile | undefined,
  gps: { latitude: number; longitude: number } | null,
  gpsLabel?: string | null,
): UserProfile[] {
  const others = people.filter((u) => !u.isCurrentUser && u.id !== me?.id);
  if (!me) return others;
  return [pinMeAtDeviceGps(me, gps, gpsLabel), ...others];
}

export function MapScreen({
  hideBottomNav = false,
  onMessageUser,
  guestMode = false,
  onGuestCreateAccount,
  onOpenProfile,
  onCreateTrip,
  onOpenTrip,
  focusTarget = null,
  onConsumedFocusTarget,
  recenterNonce = 0,
  resetNonce = 0,
  schoolNav = null,
  onConsumedSchoolNav,
  mapActive = true,
  firstMapOnboarding = false,
  onConsumedFirstMapOnboarding,
  mapIntroNonce = 0,
  onMapIntroComplete,
  holdWideCamera = false,
  searchTipNonce = 0,
}: MapScreenProps) {
  const sheetRef = useRef<BottomSheet>(null);
  const topInset = usePhoneTopPad(10);

  const [styleMode, setStyleMode] = useState<MapStyleMode>('regular');
  const [layerFilters, setLayerFilters] = useState<MapLayerFilter[]>([
    ...DEFAULT_MAP_LAYER_FILTERS,
  ]);
  const [showLayerMenu, setShowLayerMenu] = useState(false);
  const [showFindFriendsMenu, setShowFindFriendsMenu] = useState(false);
  const [findFriendsSemester, setFindFriendsSemester] = useState<string | null>(
    null,
  );
  const [findFriendsCohort, setFindFriendsCohort] = useState<UserProfile[] | null>(
    null,
  );
  const [showFindFriendsTip, setShowFindFriendsTip] = useState(false);
  const wasMapActiveForTip = useRef(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const saved = await AsyncStorage.getItem('abroadster.mapStyleMode');
        if (
          !cancelled &&
          (saved === 'regular' || saved === 'satellite')
        ) {
          setStyleMode(saved);
        }
      } catch {
        // ignore
      }
      try {
        const layers = await getSavedMapLayerFilters();
        if (!cancelled) {
          setLayerFilters(layers);
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const toggleStyleMode = useCallback(() => {
    setStyleMode((m) => {
      const next = m === 'regular' ? 'satellite' : 'regular';
      void AsyncStorage.setItem('abroadster.mapStyleMode', next).catch(() => {});
      return next;
    });
  }, []);

  const applyToggleLayer = useCallback((layer: MapLayerFilter) => {
    setLayerFilters((prev) => {
      const next = toggleMapLayerFilter(prev, layer);
      void saveMapLayerFilters(next);
      return next;
    });
  }, []);

  const [center, setCenter] = useState(() => {
    const boot = !guestMode
      ? (() => {
          const me = peekCachedMe();
          return me ? hostCityCameraFromProfile(me) : null;
        })()
      : null;
    return {
      latitude: boot?.latitude ?? DEFAULT_CENTER.latitude,
      longitude: boot?.longitude ?? DEFAULT_CENTER.longitude,
    };
  });
  const [bounds, setBounds] = useState<LatLngBounds>(INITIAL_BOUNDS);
  const [cityName, setCityName] = useState(() => {
    if (guestMode) return 'Europe';
    const me = peekCachedMe();
    const boot = me ? hostCityCameraFromProfile(me) : null;
    return boot?.cityName ?? '—';
  });
  const [countryName, setCountryName] = useState(() => {
    if (guestMode) return '';
    const me = peekCachedMe();
    const boot = me ? hostCityCameraFromProfile(me) : null;
    return boot?.countryName ?? '';
  });

  const [selectedFilterIds, setSelectedFilterIds] = useState<string[]>([]);
  /** Default: user's abroad program + home uni; search can add more. */
  const [barChips, setBarChips] = useState<FilterChip[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [placeHits, setPlaceHits] = useState<PlaceSuggestion[]>([]);
  const [remotePeople, setRemotePeople] = useState<UserProfile[]>([]);
  const [searchPin, setSearchPin] = useState<{
    latitude: number;
    longitude: number;
    label?: string;
  } | null>(null);

  const [flyTo, setFlyTo] = useState<MapCamera | null>(() => {
    if (guestMode) return null;
    const me = peekCachedMe();
    const boot = me ? hostCityCameraFromProfile(me) : null;
    return boot
      ? {
          latitude: boot.latitude,
          longitude: boot.longitude,
          zoom: boot.zoom,
        }
      : null;
  });
  /** Live GPS when Exact privacy / permission granted; else host city. */
  const [userLocation, setUserLocation] = useState<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const userLocationRef = useRef<{
    latitude: number;
    longitude: number;
  } | null>(null);
  /** Only written by the device GPS APIs — never host/program coordinates. */
  const deviceGpsRef = useRef<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const gpsLabelRef = useRef<string | null>(null);
  const hostPinRef = useRef<{
    latitude: number;
    longitude: number;
  } | null>(null);
  const locationPrivacyRef = useRef<'exact' | 'city' | 'hidden'>('city');
  const didCenterOnMeRef = useRef(false);
  const holdWideCameraRef = useRef(holdWideCamera);
  holdWideCameraRef.current = holdWideCamera || firstMapOnboarding;

  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);
  const [showPersonSheet, setShowPersonSheet] = useState(false);
  const [guestProfileGateOpen, setGuestProfileGateOpen] = useState(false);
  const [selectedTrip, setSelectedTrip] = useState<TripPin | null>(null);
  const [showGroupSheet, setShowGroupSheet] = useState(false);
  const [profileUser, setProfileUser] = useState<UserProfile | null>(null);
  const [showProfile, setShowProfile] = useState(false);
  const [activeTab, setActiveTab] = useState<'home' | 'messages' | 'trips' | 'map' | 'profile'>('map');
  const [extraTrips, setExtraTrips] = useState<TripPin[]>([]);
  const [extraPrograms, setExtraPrograms] = useState<ProgramPin[]>([]);
  const [friendIds, setFriendIds] = useState<string[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        // Remote customs only (bundled catalog is looked up by name, not loaded as pins).
        const remote = await chatRepo.listStudyPrograms();
        if (!cancelled) setExtraPrograms(remote);
      } catch {
        if (!cancelled) setExtraPrograms([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  const [mutualFriendIds, setMutualFriendIds] = useState<string[] | null>(null);
  const [meId, setMeId] = useState<string | null>(null);
  const [friendPeople, setFriendPeople] = useState<UserProfile[]>([]);
  /** All located Abroadster profiles (for nearby student counts). */
  const [rosterPeople, setRosterPeople] = useState<UserProfile[]>([]);
  /** Backend-accurate total for the active school/program chip. */
  const [schoolFilterTotal, setSchoolFilterTotal] = useState<number | null>(
    null,
  );
  /** Authoritative student roster for the active school chip (from Supabase). */
  const [schoolFilterCohort, setSchoolFilterCohort] = useState<
    UserProfile[] | null
  >(null);
  const [searchFocusNonce, setSearchFocusNonce] = useState(0);
  const defaultChipIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!focusTarget) return;
    setFlyTo(focusTarget);
    setCenter({
      latitude: focusTarget.latitude,
      longitude: focusTarget.longitude,
    });
    // Clear after applying so the same place can be re-tapped later
    const id = setTimeout(() => onConsumedFocusTarget?.(), 0);
    return () => clearTimeout(id);
    // intentionally omit onConsumedFocusTarget (unstable inline from AppShell)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusTarget]);

  // Recenter only (e.g. opening Map tab / home-school nav) — does not clear school filters
  useEffect(() => {
    if (!recenterNonce) return;
    if (holdWideCameraRef.current) return;
    const target =
      userLocationRef.current ??
      deviceGpsRef.current ??
      hostPinRef.current ??
      userLocation;
    if (!target) return;
    didCenterOnMeRef.current = true;
    setFlyTo({ ...target, zoom: 12.5 });
    setCenter(target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recenterNonce]);

  // Map tab retap → clear school chips + recenter; keep remembered layer filter
  useEffect(() => {
    if (!resetNonce) return;
    setSelectedFilterIds([]);
    setShowLayerMenu(false);
    setSchoolFilterTotal(null);
    setSchoolFilterCohort(null);
    void getSavedMapLayerFilters().then((saved) => {
      setLayerFilters(normalizeMapLayerFilters(saved));
    });
    const target = userLocationRef.current ?? userLocation;
    if (!target) return;
    setFlyTo({ ...target, zoom: 12.5 });
    setCenter(target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetNonce]);

  // Profile school pills: home = filter by US school; abroad = that program (everyone in it)
  useEffect(() => {
    if (!schoolNav) return;
    const type = schoolNav.kind === 'home' ? 'university' : 'program';
    const chip = findFilterChipForLabel(schoolNav.label, type);
    if (chip) {
      setBarChips((prev) => {
        if (prev.some((c) => c.id === chip.id)) return prev;
        return [chip, ...prev];
      });
      setSelectedFilterIds([chip.id]);
      sheetRef.current?.snapToIndex(2);
    } else if (schoolNav.kind === 'abroad') {
      // Drop US-school filters so the program pin isn't gated by home uni
      setSelectedFilterIds((prev) =>
        prev.filter((id) => {
          const c = barChips.find((x) => x.id === id);
          return c?.type === 'program';
        }),
      );
    }

    // Abroad program taps must move the camera — filter alone isn't enough.
    // (Don't rely on a separate focusTarget race from AppShell.)
    let flyTimer: ReturnType<typeof setTimeout> | null = null;
    if (schoolNav.kind === 'abroad') {
      const target =
        schoolMapTarget(schoolNav.label) ||
        (chip ? schoolMapTarget(chip.label) : null);
      if (target) {
        const applyFly = () => {
          setFlyTo({
            latitude: target.latitude,
            longitude: target.longitude,
            zoom: target.zoom ?? 13.2,
          });
          setCenter({
            latitude: target.latitude,
            longitude: target.longitude,
          });
        };
        // Let the profile close / map tab show before Mapbox animates.
        flyTimer = setTimeout(applyFly, mapActive ? 40 : 120);
      }
    }

    const id = setTimeout(() => onConsumedSchoolNav?.(), 0);
    return () => {
      clearTimeout(id);
      if (flyTimer) clearTimeout(flyTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schoolNav]);

  // Post-signup: do NOT auto-filter to school. Mark first_map_done; camera
  // intro (Europe → you) runs via mapIntroNonce after suggested friends closes.
  useEffect(() => {
    if (!firstMapOnboarding) return;
    let cancelled = false;
    (async () => {
      try {
        await initChat();
        setSelectedFilterIds([]);
        setLayerFilters([...DEFAULT_MAP_LAYER_FILTERS]);
        try {
          await chatRepo.updateMySettings({
            onboarding: { first_map_done: true },
          });
        } catch {
          // ignore
        }
      } finally {
        if (!cancelled) onConsumedFirstMapOnboarding?.();
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstMapOnboarding]);

  // Suggested friends dismissed → wide Europe view (all pins), then zoom to you
  useEffect(() => {
    if (!mapIntroNonce) return;
    let cancelled = false;
    let zoomTimer: ReturnType<typeof setTimeout> | null = null;
    (async () => {
      setSelectedFilterIds([]);
      setLayerFilters([...DEFAULT_MAP_LAYER_FILTERS]);
      sheetRef.current?.snapToIndex(2);
      // Continental Europe so every pin reads at once
      const europe = {
        latitude: 48.2,
        longitude: 10.5,
        zoom: 3.35,
      };
      setCenter({ latitude: europe.latitude, longitude: europe.longitude });
      setFlyTo(europe);

      const target =
        userLocationRef.current ||
        deviceGpsRef.current ||
        hostPinRef.current;
      zoomTimer = setTimeout(() => {
        if (cancelled) return;
        if (target) {
          setCenter(target);
          setFlyTo({ ...target, zoom: 12.2 });
        }
        onMapIntroComplete?.();
      }, 1600);
    })();
    return () => {
      cancelled = true;
      if (zoomTimer) clearTimeout(zoomTimer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapIntroNonce]);

  // Instant camera: restore last known location only when host city isn't known yet.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        if (guestMode) return;
        const cached = peekCachedMe();
        if (cached && hostCityCameraFromProfile(cached)) {
          // Profile city already seeded flyTo/center — don't overlay a stale Paris cam.
          return;
        }
        const raw = await AsyncStorage.getItem(MAP_CAMERA_KEY);
        if (!raw || cancelled || didCenterOnMeRef.current) return;
        const saved = JSON.parse(raw) as {
          latitude?: number;
          longitude?: number;
          zoom?: number;
        };
        if (
          typeof saved.latitude !== 'number' ||
          typeof saved.longitude !== 'number'
        ) {
          return;
        }
        const next = {
          latitude: saved.latitude,
          longitude: saved.longitude,
        };
        setCenter(next);
        if (!holdWideCameraRef.current) {
          setFlyTo({ ...next, zoom: saved.zoom ?? 12.5 });
        }
      } catch {
        // keep default until profile loads
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [guestMode]);

  useEffect(() => {
    let unsub = () => {};
    let lastFp = '';
    let debounceT: ReturnType<typeof setTimeout> | null = null;

    const centerOnMe = (mePin: UserProfile, profile?: ChatProfile | null) => {
      // Camera opens on host / study-abroad city — not live GPS or Paris default.
      const fromProfile = profile ? hostCityCameraFromProfile(profile) : null;
      const home = fromProfile
        ? { latitude: fromProfile.latitude, longitude: fromProfile.longitude }
        : { latitude: mePin.latitude, longitude: mePin.longitude };
      hostPinRef.current = home;
      const gps = deviceGpsRef.current;
      if (gps) {
        userLocationRef.current = gps;
        setUserLocation(gps);
      } else if (!userLocationRef.current) {
        userLocationRef.current = home;
        setUserLocation(home);
      }
      if (fromProfile?.cityName) {
        setCityName(fromProfile.cityName);
        setCountryName(fromProfile.countryName);
      } else if (mePin.hostCity) {
        setCityName(mePin.hostCity);
        if (mePin.hostCountry) setCountryName(mePin.hostCountry);
      }
      if (!didCenterOnMeRef.current) {
        didCenterOnMeRef.current = true;
        setCenter(home);
        if (holdWideCameraRef.current) {
          setFlyTo({ latitude: 48.2, longitude: 10.5, zoom: 3.35 });
        } else {
          setFlyTo({ ...home, zoom: 12.5 });
        }
        void AsyncStorage.setItem(
          MAP_CAMERA_KEY,
          JSON.stringify({ ...home, zoom: 12.5 }),
        ).catch(() => {});
      }
    };

    const loadGuestBrowse = async () => {
      try {
        setBarChips(GUEST_CITY_CHIPS);
        defaultChipIdsRef.current = new Set(GUEST_CITY_CHIPS.map((c) => c.id));
        setSelectedFilterIds([]);
        setFindFriendsSemester(null);
        setCenter({
          latitude: FIND_FRIENDS_EUROPE_CAMERA.latitude,
          longitude: FIND_FRIENDS_EUROPE_CAMERA.longitude,
        });
        setFlyTo({ ...FIND_FRIENDS_EUROPE_CAMERA });
        setShowFindFriendsTip(true);
        setShowFindFriendsMenu(false);
        sheetRef.current?.snapToIndex(0);
        const profiles = await chatRepo.listGuestMapProfiles();
        const pins = profiles
          .map((p) => chatProfileToStudyAbroadMapUser(p, { isFriend: false }))
          .filter((u): u is UserProfile => Boolean(u));
        setFriendIds([]);
        setFriendPeople([]);
        setRosterPeople(pins);
        setFindFriendsCohort(pins);
        // Re-assert Europe overview after pins load (sheet + camera settle).
        setFlyTo({ ...FIND_FRIENDS_EUROPE_CAMERA });
        sheetRef.current?.snapToIndex(0);
      } catch {
        // guest map still opens; empty roster is ok
      }
    };

    const paintMeAndFriends = (
      me: ChatProfile,
      friendProfiles: ChatProfile[],
    ) => {
      setMeId(me.id);
      const mePin0 = chatProfileToMapUser(me, {
        isFriend: true,
        isCurrentUser: true,
      });
      if (mePin0) {
        const liveMe = pinMeAtDeviceGps(
          mePin0,
          deviceGpsRef.current,
          gpsLabelRef.current,
        );
        const byId = new Map<string, UserProfile>();
        byId.set(me.id, liveMe);
        for (const p of friendProfiles) {
          const pin = chatProfileToMapUser(p, {
            isFriend: true,
            isCurrentUser: p.id === me.id,
          });
          if (pin) byId.set(p.id, pin);
        }
        const friends = [...byId.values()].filter(
          (u) => u.isFriend || u.isCurrentUser,
        );
        setFriendIds(friendProfiles.map((p) => p.id));
        setFriendPeople(friends);
        setRosterPeople((prev) => {
          const map = new Map(prev.map((u) => [u.id, u]));
          for (const u of friends) map.set(u.id, u);
          return [...map.values()];
        });
        centerOnMe(liveMe, me);
        setBarChips((prev) => {
          const defaults = buildDefaultSchoolChips({
            homeUniversity: me.homeUniversity,
            studyAbroadProgram: me.studyAbroadProgram,
          });
          const defaultIds = new Set(defaults.map((c) => c.id));
          const prevDefaultIds = defaultChipIdsRef.current;
          const extras = prev.filter(
            (c) => !prevDefaultIds.has(c.id) && !defaultIds.has(c.id),
          );
          defaultChipIdsRef.current = defaultIds;
          return [...defaults, ...extras];
        });
      }
    };

    const loadMeAndFriends = async () => {
      if (guestMode) {
        await loadGuestBrowse();
        return;
      }
      try {
        // Don't await initChat — getMe handles ensure; initChat can run parallel.
        void initChat();
        // Instant paint from disk/memory before any network.
        const diskMe =
          peekCachedMe() ?? (await hydrateCachedMeFromDisk().catch(() => null));
        if (diskMe) {
          const { loadCachedFriends } = await import('../../lib/startupCache');
          const cachedFriends =
            (await loadCachedFriends(diskMe.id).catch(() => null)) ?? [];
          paintMeAndFriends(diskMe, cachedFriends);
        }

        const me = peekCachedMe() ?? (await chatRepo.getMe());
        // One batched friends fetch — skip mutual ids on critical path.
        const friendProfiles = await chatRepo.listFriendsForUser(me.id);
        paintMeAndFriends(me, friendProfiles);

        // Mutual + trips later — never block friends drawer.
        void chatRepo
          .getMutualFriendIds()
          .then((m) => setMutualFriendIds(m))
          .catch(() => {});
      } catch {
        // map still works
      }
    };

    const loadTrips = async () => {
      try {
        const feed = await chatRepo.listTripsFeed();
        const fp = feedFingerprint(feed);
        if (fp === lastFp) return;
        lastFp = fp;
        setExtraTrips(await chatTripsToPins(feed));
      } catch {
        // ignore
      }
    };

    void loadMeAndFriends();
    if (!guestMode) void loadTrips();
    unsub = subscribeChat(() => {
      if (guestMode) return;
      if (debounceT) clearTimeout(debounceT);
      debounceT = setTimeout(() => {
        void loadMeAndFriends();
        void loadTrips();
      }, 900);
    });
    return () => {
      if (debounceT) clearTimeout(debounceT);
      unsub?.();
    };
  }, [guestMode]);

  // Unified search: local people instantly, then places + remote users
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setPlaceHits([]);
      setRemotePeople([]);
      return;
    }
    const qLower = q.toLowerCase();

    // Instant local matches (no network wait)
    const localHits: UserProfile[] = [];
    const seenLocal = new Set<string>();
    const pushLocal = (u: UserProfile | null | undefined) => {
      if (!u || seenLocal.has(u.id) || u.id === 'user-me' || u.isCurrentUser) return;
      const nameHit =
        u.fullName.toLowerCase().includes(qLower) ||
        u.firstName.toLowerCase().includes(qLower) ||
        u.lastName.toLowerCase().includes(qLower) ||
        u.fullName.toLowerCase().replace(/[\s.'-]/g, '').includes(
          qLower.replace(/[\s.'-]/g, ''),
        );
      if (!nameHit) return;
      const located = resolveMapLocation(u);
      if (!located) return;
      seenLocal.add(u.id);
      localHits.push({
        ...u,
        latitude: located.latitude,
        longitude: located.longitude,
        locationLabel: located.locationLabel,
      });
    };
    for (const u of friendPeople) pushLocal(u);
    for (const u of rosterPeople) pushLocal(u);
    setRemotePeople(localHits);

    let cancelled = false;
    const t = setTimeout(async () => {
      try {
        const [places, users] = await Promise.all([
          searchPlaces(q, hasMapboxToken ? MAPBOX_TOKEN : undefined),
          chatRepo.searchUsers(q),
        ]);
        if (cancelled) return;
        setPlaceHits(places);

        const mapVisible: UserProfile[] = [...localHits];
        const seen = new Set(localHits.map((u) => u.id));
        for (const hit of users) {
          if (seen.has(hit.id) || hit.id === 'user-me') continue;
          const isFriend = (mutualFriendIds ?? friendIds ?? []).includes(hit.id);
          const fromRoster = rosterPeople.find((u) => u.id === hit.id);
          const fromFriends = friendPeople.find((u) => u.id === hit.id);
          // Friends: exact / live pin. Non-friends: study-abroad city only (privacy).
          let pin =
            (isFriend
              ? fromFriends ??
                fromRoster ??
                getUserById(hit.id) ??
                allUsers.find(
                  (u) =>
                    u.fullName.toLowerCase() === hit.fullName.toLowerCase() ||
                    (u.firstName.toLowerCase() ===
                      hit.firstName.toLowerCase() &&
                      u.lastName.toLowerCase() === hit.lastName.toLowerCase()),
                ) ??
                chatProfileToMapUser(hit, { isFriend: true })
              : chatProfileToStudyAbroadMapUser(hit, { isFriend: false })) ??
            null;
          if (!pin && !isFriend) {
            // City pin failed (no host city) — still list them at city privacy, never GPS.
            pin = chatProfileToMapUser(
              { ...hit, locationPrivacy: 'city', liveLatitude: null, liveLongitude: null },
              { isFriend: false },
            );
          }
          if (!pin) continue;
          const located = isFriend ? resolveMapLocation(pin) : null;
          seen.add(pin.id);
          mapVisible.push({
            ...pin,
            latitude: located?.latitude ?? pin.latitude,
            longitude: located?.longitude ?? pin.longitude,
            locationLabel:
              located?.locationLabel ||
              pin.locationLabel ||
              pin.hostCity ||
              'Study abroad',
            locationPrivacy: isFriend
              ? pin.locationPrivacy
              : ('city' as const),
          });
        }
        setRemotePeople(mapVisible);
      } catch {
        if (!cancelled) {
          setPlaceHits([]);
          // keep localHits already shown
        }
      }
    }, 100);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [searchQuery, rosterPeople, friendPeople, friendIds, mutualFriendIds]);

  // Clear place pin when search is cleared
  useEffect(() => {
    if (!searchQuery.trim()) setSearchPin(null);
  }, [searchQuery]);

  // When embedded in AppShell, profile is owned by the shell
  const openProfile = (user: UserProfile | null) => {
    if (!user) return;
    if (guestMode) {
      setGuestProfileGateOpen(true);
      return;
    }
    if (onOpenProfile) {
      onOpenProfile(user);
      return;
    }
    setProfileUser(user);
    setShowProfile(true);
  };

  const selectedFilters = useMemo(
    () => barChips.filter((c) => selectedFilterIds.includes(c.id)),
    [barChips, selectedFilterIds],
  );

  /** Chips with live Abroadster student counts for pill subtitles */
  const chipsWithFriends = useMemo(() => {
    const people =
      rosterPeople.length > 0
        ? rosterPeople
        : allowDemoSeedMerge()
          ? allUsers
          : friendPeople;
    return barChips.map((chip) => {
      const selected =
        selectedFilterIds.includes(chip.id) && schoolFilterTotal != null;
      const count = selected
        ? schoolFilterTotal!
        : people.filter((u) => friendMatchesChip(u, chip)).length;
      return {
        ...chip,
        subtitle:
          count > 0
            ? `${count} student${count === 1 ? '' : 's'} on Abroadster`
            : 'No students on Abroadster yet',
      };
    });
  }, [barChips, rosterPeople, friendPeople, selectedFilterIds, schoolFilterTotal]);

  const promoteSchoolChip = useCallback(
    (chip: FilterChip) => {
      setBarChips((prev) => {
        if (prev.some((c) => c.id === chip.id)) {
          return [chip, ...prev.filter((c) => c.id !== chip.id)];
        }
        return [chip, ...prev];
      });
      setSelectedFilterIds([chip.id]);
      if (chip.type === 'program' || chip.type === 'city') {
        const target = schoolMapTarget(chip.label);
        if (target) {
          setFlyTo(target);
          setCenter({ latitude: target.latitude, longitude: target.longitude });
        }
      }
    },
    [],
  );

  // When a school/program chip is selected: load ALL students at that school
  // from the backend (not friends-only) and show the accurate total up top.
  useEffect(() => {
    if (guestMode || selectedFilters.length === 0) {
      if (!guestMode) {
        setSchoolFilterTotal(null);
        setSchoolFilterCohort(null);
      }
      return;
    }
    const chip = selectedFilters[0];
    // City pills (guest Madrid/Florence) filter client-side in find-friends mode.
    if (chip.type === 'city') {
      setSchoolFilterTotal(null);
      setSchoolFilterCohort(null);
      return;
    }
    const schoolKind = chip.type;
    let cancelled = false;
    (async () => {
      try {
        const me = await chatRepo.getMe();
        const ids = friendIds ?? (await chatRepo.getFriendIds());
        const friendSet = new Set(ids);
        const { profiles, total } = await chatRepo.listStudentsAtSchool({
          kind: schoolKind,
          label: chip.label,
        });
        if (cancelled) return;
        setSchoolFilterTotal(total);

        const { chatProfileToMapUser } = await import(
          '../../lib/map/chatProfileToMapUser'
        );
        const cam = schoolMapTarget(chip.label);
        const gps = deviceGpsRef.current;
        const mapped: UserProfile[] = [];
        let backendMe: UserProfile | null = null;
        for (const p of profiles) {
          // Double-check client-side so a loose backend match can't leak through
          const belongs =
            chip.type === 'program'
              ? matchesStudyProgram(p.studyAbroadProgram || '', chip.label)
              : matchesHomeUniversity(p.homeUniversity || '', chip.label);
          if (!belongs) continue;

          const isMe = p.id === me.id;
          let pin = chatProfileToMapUser(p, {
            isFriend: friendSet.has(p.id) || isMe,
            isCurrentUser: isMe,
            ...(isMe && gps
              ? { liveLat: gps.latitude, liveLng: gps.longitude }
              : {}),
          });
          if (!pin && cam) {
            // Never invent a school-centered pin for the signed-in user.
            if (isMe) continue;
            const jittered = scatterAround(
              cam.latitude,
              cam.longitude,
              p.id,
              1.0,
            );
            pin = chatProfileToMapUser(
              {
                ...p,
                hostLatitude: jittered.latitude,
                hostLongitude: jittered.longitude,
                hostCity: p.hostCity || chip.label,
              },
              {
                isFriend: friendSet.has(p.id),
                isCurrentUser: false,
              },
            );
          }
          if (!pin) continue;
          if (isMe) {
            backendMe = pin;
            continue;
          }
          mapped.push(pin);
        }

        const liveMe =
          backendMe ||
          rosterPeople.find((u) => u.isCurrentUser || u.id === me.id) ||
          friendPeople.find((u) => u.isCurrentUser || u.id === me.id) ||
          chatProfileToMapUser(me, { isFriend: true, isCurrentUser: true });
        const cohort = mergeLiveMeIntoPeople(
          mapped,
          liveMe ?? undefined,
          gps,
          gpsLabelRef.current,
        );

        setSchoolFilterCohort(cohort);
        setSchoolFilterTotal(mapped.length + (backendMe ? 1 : 0));
        setRosterPeople((prev) => {
          const byId = new Map(prev.map((u) => [u.id, u]));
          for (const u of mapped) byId.set(u.id, u);
          const prevMe = prev.find((u) => u.isCurrentUser);
          const nextMe = prevMe || liveMe;
          if (nextMe) {
            byId.set(
              nextMe.id,
              pinMeAtDeviceGps(nextMe, gps, gpsLabelRef.current),
            );
          }
          return [...byId.values()];
        });
        sheetRef.current?.snapToIndex(2);
      } catch {
        if (!cancelled) {
          const people = rosterPeople.length > 0 ? rosterPeople : friendPeople;
          const matched = people.filter((u) => friendMatchesChip(u, chip));
          setSchoolFilterCohort(matched);
          setSchoolFilterTotal(matched.length);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFilters, friendIds, guestMode]);

  // Find friends tip: first 2 times the map tab is opened/reopened
  useEffect(() => {
    let cancelled = false;
    if (!mapActive) {
      wasMapActiveForTip.current = false;
      if (!guestMode) setShowFindFriendsTip(false);
      return;
    }
    if (guestMode) {
      setShowFindFriendsTip(true);
      wasMapActiveForTip.current = true;
      return;
    }
    const entered = !wasMapActiveForTip.current;
    wasMapActiveForTip.current = true;
    if (!entered) return;
    void (async () => {
      try {
        const {
          getMapFindFriendsTipViews,
          bumpMapFindFriendsTipViews,
        } = await import('../../lib/map/findFriendsTipStorage');
        const views = await getMapFindFriendsTipViews();
        if (views >= 2) {
          if (!cancelled) setShowFindFriendsTip(false);
          return;
        }
        const next = await bumpMapFindFriendsTipViews();
        if (!cancelled) setShowFindFriendsTip(next <= 2);
      } catch {
        if (!cancelled) setShowFindFriendsTip(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mapActive, guestMode]);

  // Guest browse: keep everyone pinned at study-abroad cities (no semester required).
  useEffect(() => {
    if (!guestMode) return;
    let cancelled = false;
    void (async () => {
      const { semesterMatchesFilter } = await import('../../lib/semesters');
      if (cancelled) return;
      if (!findFriendsSemester) {
        setFindFriendsCohort(rosterPeople);
        return;
      }
      setFindFriendsCohort(
        rosterPeople.filter((u) =>
          semesterMatchesFilter(u.semester, findFriendsSemester),
        ),
      );
    })();
    return () => {
      cancelled = true;
    };
  }, [guestMode, findFriendsSemester, rosterPeople]);

  // Load Find friends semester cohort (study-abroad city pins, everyone)
  useEffect(() => {
    let cancelled = false;
    if (guestMode) return;
    if (!findFriendsSemester) {
      setFindFriendsCohort(null);
      return;
    }
    void (async () => {
      try {
        await initChat();
        const profiles = await chatRepo.listFindFriendsBySemester(
          findFriendsSemester,
        );
        if (cancelled) return;
        const friendSet = new Set(friendIds ?? []);
        const pins = profiles
          .map((p) => {
            const isFriend = friendSet.has(p.id);
            // Friends may see live/exact location; everyone else is city-only.
            if (isFriend) {
              const existing =
                friendPeople.find((u) => u.id === p.id) ||
                rosterPeople.find((u) => u.id === p.id);
              if (existing) return { ...existing, isFriend: true };
              return chatProfileToMapUser(p, { isFriend: true });
            }
            return chatProfileToStudyAbroadMapUser(p, { isFriend: false });
          })
          .filter(Boolean) as UserProfile[];
        setFindFriendsCohort(pins);
        setFlyTo({ ...FIND_FRIENDS_EUROPE_CAMERA });
        // Keep the sheet collapsed so the Europe overview stays fully visible.
        sheetRef.current?.snapToIndex(0);
      } catch {
        if (!cancelled) setFindFriendsCohort([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [findFriendsSemester, friendIds, friendPeople, rosterPeople]);

  const visible = useMemo(
    () =>
      computeVisibleMapData({
        centerLat: center.latitude,
        centerLng: center.longitude,
        bounds,
        cityName,
        countryName,
        layerFilters,
        selectedFilters:
          findFriendsSemester && !guestMode ? [] : selectedFilters,
        searchQuery: guestMode ? '' : searchQuery,
        extraTrips: findFriendsSemester || guestMode ? [] : extraTrips,
        extraPrograms,
        // School filter: ONLY the verified cohort for that school (not the full roster)
        // Find friends / guest: study-abroad city pins
        extraPeople:
          guestMode || findFriendsSemester
            ? findFriendsCohort ?? []
            : selectedFilters.length > 0
              ? mergeLiveMeIntoPeople(
                  schoolFilterCohort ?? [],
                  rosterPeople.find((u) => u.isCurrentUser) ||
                    friendPeople.find((u) => u.isCurrentUser),
                  deviceGpsRef.current,
                  gpsLabelRef.current,
                )
              : rosterPeople.length > 0
                ? rosterPeople
                : friendPeople,
        friendIds: friendIds ?? undefined,
        mutualFriendIds: mutualFriendIds ?? undefined,
        currentUserId: meId ?? undefined,
        findFriendsMode: guestMode || Boolean(findFriendsSemester),
      }),
    [
      center.latitude,
      center.longitude,
      bounds,
      cityName,
      countryName,
      layerFilters,
      selectedFilters,
      searchQuery,
      extraTrips,
      extraPrograms,
      rosterPeople,
      friendPeople,
      friendIds,
      mutualFriendIds,
      meId,
      schoolFilterCohort,
      findFriendsSemester,
      findFriendsCohort,
      guestMode,
    ],
  );

  // Reverse geocode as map moves
  useEffect(() => {
    let cancelled = false;
    const t = setTimeout(async () => {
      const result = await reverseGeocodeCity(
        center.latitude,
        center.longitude,
        hasMapboxToken ? MAPBOX_TOKEN : undefined,
      );
      if (!cancelled) {
        setCityName(result.cityName);
        setCountryName(result.countryName);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [center.latitude, center.longitude]);

  // GPS watch only — camera/me pin are already handled by the fast boot effect.
  useEffect(() => {
    let cancelled = false;
    let sub: { remove: () => void } | null = null;
    (async () => {
      try {
        const me = peekCachedMe() ?? (await chatRepo.getMe());
        if (cancelled) return;
        const mePin = chatProfileToMapUser(me, {
          isFriend: true,
          isCurrentUser: true,
        });
        if (!mePin || cancelled) return;

        const hostCam = hostCityCameraFromProfile(me);
        const home = hostCam
          ? { latitude: hostCam.latitude, longitude: hostCam.longitude }
          : {
              latitude: mePin.latitude,
              longitude: mePin.longitude,
            };
        hostPinRef.current = home;
        if (!deviceGpsRef.current && !userLocationRef.current) {
          userLocationRef.current = home;
          setUserLocation(home);
        }
        locationPrivacyRef.current = mePin.locationPrivacy ?? 'city';

        // Only recenter here if boot hasn't already (e.g. cache miss race).
        if (!didCenterOnMeRef.current && !deviceGpsRef.current) {
          didCenterOnMeRef.current = true;
          setCenter(home);
          if (hostCam?.cityName) {
            setCityName(hostCam.cityName);
            setCountryName(hostCam.countryName);
          }
          if (holdWideCameraRef.current) {
            setFlyTo({ latitude: 48.2, longitude: 10.5, zoom: 3.35 });
          } else {
            setFlyTo({ ...home, zoom: 12.5 });
          }
          void AsyncStorage.setItem(
            MAP_CAMERA_KEY,
            JSON.stringify({ ...home, zoom: 12.5 }),
          ).catch(() => {});
        }

        const granted = await requestLocationPermission();
        if (cancelled || !granted) return;

        // Respect Settings → location privacy (do not force exact just because OS allowed GPS)
        if (locationPrivacyRef.current !== 'exact') return;
        const firstFix = await getCurrentDeviceLocation();
        if (cancelled) return;

        const applyGps = (
          next: { latitude: number; longitude: number },
          label?: string,
        ) => {
          deviceGpsRef.current = next;
          userLocationRef.current = next;
          setUserLocation(next);
          if (label) gpsLabelRef.current = label;
          const patch = (u: UserProfile) =>
            u.isCurrentUser
              ? pinMeAtDeviceGps(u, next, label || gpsLabelRef.current)
              : u;
          setRosterPeople((prev) => prev.map(patch));
          setFriendPeople((prev) => prev.map(patch));
          setSchoolFilterCohort((prev) =>
            prev && prev.length > 0 ? prev.map(patch) : prev,
          );
        };

        if (firstFix) {
          applyGps({
            latitude: firstFix.latitude,
            longitude: firstFix.longitude,
          });
          // Keep login camera on host city; GPS updates the pin / recenter control only.
          if (!holdWideCameraRef.current && !didCenterOnMeRef.current) {
            didCenterOnMeRef.current = true;
            setCenter(firstFix);
            setFlyTo({ ...firstFix, zoom: 12.5 });
            void AsyncStorage.setItem(
              MAP_CAMERA_KEY,
              JSON.stringify({
                latitude: firstFix.latitude,
                longitude: firstFix.longitude,
                zoom: 12.5,
              }),
            ).catch(() => {});
          }
        }

        let lastPublishAt = 0;
        let lastPublishLabel = '';
        sub = await watchDeviceLocation((coords) => {
          if (cancelled) return;
          if (locationPrivacyRef.current !== 'exact') return;
          const next = {
            latitude: coords.latitude,
            longitude: coords.longitude,
          };
          applyGps(next);

          void (async () => {
            try {
              const geo = await reverseGeocodeCity(
                next.latitude,
                next.longitude,
                hasMapboxToken ? MAPBOX_TOKEN : undefined,
              );
              if (cancelled) return;
              const label = geo.countryName
                ? `${geo.cityName}, ${geo.countryName}`
                : geo.cityName;
              applyGps(next, label);
              const now = Date.now();
              if (
                label !== lastPublishLabel ||
                now - lastPublishAt > 90_000
              ) {
                lastPublishAt = now;
                lastPublishLabel = label;
                await chatRepo.publishLiveLocation({
                  latitude: next.latitude,
                  longitude: next.longitude,
                  locationLabel: label,
                });
              }
            } catch {
              // keep pin on GPS even if geocode/publish fails
            }
          })();
        });
      } catch {
        // Friends load / demo seed still places a pin when available
      }
    })();
    return () => {
      cancelled = true;
      sub?.remove();
    };
  }, []);

  const flyToMyAccountPin = useCallback(() => {
    const target =
      locationPrivacyRef.current === 'exact'
        ? userLocationRef.current ?? hostPinRef.current ?? userLocation
        : hostPinRef.current ?? userLocation;
    if (!target) return;
    setFlyTo({ ...target, zoom: 12.5 });
    setCenter(target);
  }, [userLocation]);

  const onRegionChange = useCallback(
    (
      nextCenter: { latitude: number; longitude: number },
      nextBounds: LatLngBounds,
    ) => {
      setCenter(nextCenter);
      setBounds(nextBounds);
    },
    [],
  );

  const toggleFilter = useCallback((chip: FilterChip) => {
    setSelectedFilterIds((prev) => {
      // Single-school mode: tap again to clear → friends default
      if (prev.includes(chip.id)) {
        setSchoolFilterTotal(null);
        setSchoolFilterCohort(null);
        return [];
      }
      if (chip.type === 'program' || chip.type === 'city') {
        const target = schoolMapTarget(chip.label);
        if (target) {
          setFlyTo(target);
          setCenter({ latitude: target.latitude, longitude: target.longitude });
        }
      }
      return [chip.id];
    });
  }, []);

  const openUser = useCallback(
    (user: UserProfile) => {
      if (guestMode) {
        setGuestProfileGateOpen(true);
        return;
      }
      const isFriend =
        user.isFriend === true ||
        (mutualFriendIds ?? friendIds ?? []).includes(user.id);
      // Non-friends: city-level pin only — never fly to exact GPS / street coords.
      let flyUser = user;
      if (!isFriend) {
        const cityPin = resolveStudyAbroadMapCoords(
          {
            id: user.id,
            hostCity: user.hostCity,
            hostCountry: user.hostCountry,
            studyAbroadProgram: user.studyAbroadProgram,
            hostLatitude: null,
            hostLongitude: null,
            isCurrentUser: false,
          },
          { scatterKm: 1.6 },
        );
        if (cityPin) {
          flyUser = {
            ...user,
            latitude: cityPin.latitude,
            longitude: cityPin.longitude,
            locationLabel: cityPin.locationLabel,
            liveLatitude: null,
            liveLongitude: null,
            isFriend: false,
            locationPrivacy: 'city',
          };
        } else {
          flyUser = {
            ...user,
            liveLatitude: null,
            liveLongitude: null,
            isFriend: false,
            locationPrivacy: 'city',
          };
        }
      }
      setSearchPin(null);
      setSelectedUser(flyUser);
      setShowPersonSheet(true);
      // Keep this person on the map even if friends-only / viewport filters
      // would otherwise hide their pin after we fly to them.
      setRosterPeople((prev) => {
        if (prev.some((u) => u.id === flyUser.id)) return prev;
        return [flyUser, ...prev];
      });
      setCenter({
        latitude: flyUser.latitude,
        longitude: flyUser.longitude,
      });
      setFlyTo({
        latitude: flyUser.latitude,
        longitude: flyUser.longitude,
        zoom: isFriend ? 13.8 : 11.2,
      });
    },
    [guestMode, friendIds, mutualFriendIds],
  );

  const openTrip = useCallback(
    async (trip: TripPin) => {
      setSearchPin(null);
      setFlyTo({
        latitude: trip.latitude,
        longitude: trip.longitude,
        zoom: 13.5,
      });
      if (onOpenTrip) {
        try {
          const live = await chatRepo.getTrip(trip.id);
          if (live) {
            onOpenTrip(live.id);
            return;
          }
        } catch {
          // fall through to member sheet for seed-only pins
        }
      }
      setSelectedTrip(trip);
      setShowGroupSheet(true);
    },
    [onOpenTrip],
  );

  /** Pullout list → full trip page when the trip exists in chat/Supabase. */
  const openTripFromList = useCallback(
    (trip: TripPin) => openTrip(trip),
    [openTrip],
  );

  const openProgram = useCallback(
    (program: ProgramPin) => {
      setSearchPin(null);
      setSearchQuery('');
      setPlaceHits([]);
      setRemotePeople([]);
      const chip =
        findFilterChipForLabel(program.name, 'program') ||
        findFilterChipForLabel(program.shortName, 'program') ||
        chipFromSchoolLabel(program.name, 'program') ||
        chipFromSchoolLabel(program.shortName || program.name, 'program');
      if (chip) {
        promoteSchoolChip(chip);
      }
      // Always navigate to the program city on the map
      setFlyTo({
        latitude: program.latitude,
        longitude: program.longitude,
        zoom: 13.2,
      });
      setCenter({
        latitude: program.latitude,
        longitude: program.longitude,
      });
      // Mid snap so the student list is visible
      sheetRef.current?.snapToIndex(2);
    },
    [promoteSchoolChip],
  );

  const openPlace = useCallback((place: MapListPlaceItem) => {
    setShowPersonSheet(false);
    setShowGroupSheet(false);
    setSearchPin({
      latitude: place.latitude,
      longitude: place.longitude,
      label: place.cityName,
    });
    setCityName(place.cityName);
    if (place.countryName) setCountryName(place.countryName);
    setCenter({ latitude: place.latitude, longitude: place.longitude });
    // Countries / wide regions get a wider zoom; cities stay closer
    const isCountryScale =
      !place.countryName ||
      place.cityName.toLowerCase() === place.countryName.toLowerCase();
    setFlyTo({
      latitude: place.latitude,
      longitude: place.longitude,
      zoom: isCountryScale ? 5.5 : 11.5,
    });
    setSearchQuery(place.cityName);
    setPlaceHits([]);
  }, []);

  const listItems = useMemo((): MapListItem[] => {
    const base = visible.listItems;
    // School filter: trust the cohort list only — don't append unrelated search hits
    if (selectedFilters.length > 0) {
      const schoolPlaces: MapListPlaceItem[] = placeHits.map((p) => ({
        kind: 'place',
        id: `place-${p.id}`,
        placeName: p.placeName,
        cityName: p.cityName,
        countryName: p.countryName,
        latitude: p.latitude,
        longitude: p.longitude,
      }));
      return [...base.filter((i) => i.kind === 'person'), ...schoolPlaces];
    }

    const seenPeople = new Set(
      base.filter((i) => i.kind === 'person').map((i) => i.id),
    );
    const extraPeople: MapListPersonItem[] = [];
    for (const user of remotePeople) {
      if (seenPeople.has(user.id)) continue;
      seenPeople.add(user.id);
      extraPeople.push({
        kind: 'person',
        id: user.id,
        user,
        status: 'here',
        statusLabel: `In ${user.locationLabel || user.hostCity}`,
        detailLabel: user.homeUniversity,
        newPosts: user.newPosts,
      });
    }

    // Prefer people matches; trim place noise when people are found
    const placeSource =
      remotePeople.length > 0 ? placeHits.slice(0, 3) : placeHits;
    const placeItems: MapListPlaceItem[] = placeSource.map((p) => ({
      kind: 'place',
      id: `place-${p.id}`,
      placeName: p.placeName,
      cityName: p.cityName,
      countryName: p.countryName,
      latitude: p.latitude,
      longitude: p.longitude,
    }));

    const q = searchQuery.trim().toLowerCase();
    const programHits: MapListProgramItem[] = [];
    if (q.length >= 2 && selectedFilters.length === 0) {
      const seen = new Set(
        base.filter((i) => i.kind === 'program').map((i) => i.id),
      );
      for (const cat of searchProgramsLocal(q, 12)) {
        const p = programToPin(cat);
        if (seen.has(p.id)) continue;
        seen.add(p.id);
        programHits.push({ kind: 'program', id: p.id, program: p });
      }
      for (const p of extraPrograms) {
        if (programHits.length >= 12) break;
        if (seen.has(p.id)) continue;
        const hay =
          `${p.name} ${p.shortName || ''} ${p.city || ''}`.toLowerCase();
        if (!hay.includes(q)) continue;
        seen.add(p.id);
        programHits.push({ kind: 'program', id: p.id, program: p });
      }
    }

    // People → Programs → Places → (schools/trips already in base after people)
    const peopleFirst = [
      ...extraPeople,
      ...base.filter((i) => i.kind === 'person' || i.kind === 'trip'),
    ];
    const rest = base.filter(
      (i) => i.kind !== 'person' && i.kind !== 'trip',
    );
    return [...peopleFirst, ...programHits, ...placeItems, ...rest];
  }, [
    placeHits,
    remotePeople,
    visible.listItems,
    selectedFilters.length,
    searchQuery,
    extraPrograms,
  ]);

  return (
    <GestureHandlerRootView style={styles.root}>
      <StatusBar barStyle="dark-content" />
      <View style={styles.mapArea}>
        <AbroadsterMap
          styleMode={styleMode}
          people={(() => {
            const base = visible.peopleHere;
            if (
              selectedUser &&
              !base.some((u) => u.id === selectedUser.id)
            ) {
              return [selectedUser, ...base];
            }
            return base;
          })()}
          trips={visible.tripPins}
          programs={visible.programPins}
          onRegionChange={onRegionChange}
          onPersonPress={openUser}
          onTripPress={openTrip}
          onProgramPress={openProgram}
          onClusterPress={(payload) => {
            setFlyTo({
              latitude: payload.latitude,
              longitude: payload.longitude,
              zoom: 14.2,
            });
            sheetRef.current?.snapToIndex(2);
            if (!guestMode && payload.people[0]) {
              setSelectedUser(payload.people[0]);
            }
          }}
          flyTo={flyTo}
          userLocation={guestMode ? null : userLocation}
          searchPin={searchPin}
          mapActive={mapActive}
          selectedPersonId={guestMode ? null : selectedUser?.id ?? null}
          onMapPress={() => {
            Keyboard.dismiss();
            setShowLayerMenu(false);
            setShowFindFriendsMenu(false);
            setShowFindFriendsTip(false);
          }}
          looseClustering={guestMode || Boolean(findFriendsSemester)}
        />

        <View style={[styles.topOverlay, { top: topInset }]} pointerEvents="box-none">
          <LocationPill
            cityName={cityName}
            countryName={countryName}
            studentsNearby={
              guestMode || findFriendsSemester
                ? visible.listItems.filter((i) => i.kind === 'person').length
                : visible.stats.studentsNearby
            }
            friendsStudyingHere={guestMode ? 0 : visible.stats.friendsStudyingHere}
            schoolFilter={
              guestMode
                ? {
                    label: selectedFilters[0]?.label || 'Abroadster',
                    // Guest-only social proof; live counts resume after signup.
                    totalStudents: 732,
                    scope: 'program',
                  }
                : findFriendsSemester
                  ? {
                      label: findFriendsSemester,
                      totalStudents: findFriendsCohort?.length ?? 0,
                      scope: 'program',
                    }
                  : selectedFilters.length > 0
                    ? {
                        label: selectedFilters[0].label,
                        totalStudents:
                          schoolFilterTotal ?? visible.stats.studentsNearby,
                        scope: 'program',
                      }
                    : null
            }
            onPress={() => {
              setSearchFocusNonce((n) => n + 1);
              sheetRef.current?.snapToIndex(3);
            }}
          />
        </View>

        {!hasMapboxToken && Platform.OS === 'web' && (
          <View
            style={[styles.tokenBanner, { top: topInset + 48 }]}
            pointerEvents="none"
          >
            <Text style={styles.tokenText}>
              Mapbox token missing — check your .env file and restart the app.
            </Text>
          </View>
        )}

        <MapControls
          topInset={topInset}
          styleMode={styleMode}
          layerFilters={layerFilters}
          showLayerMenu={showLayerMenu}
          showFindFriendsMenu={showFindFriendsMenu}
          findFriendsSemester={findFriendsSemester}
          showFindFriendsTip={showFindFriendsTip}
          onToggleStyle={toggleStyleMode}
          onToggleLayerMenu={() => {
            setShowFindFriendsMenu(false);
            setShowLayerMenu((v) => !v);
          }}
          onToggleFindFriendsMenu={() => {
            setShowLayerMenu(false);
            setShowFindFriendsMenu((v) => !v);
          }}
          onToggleLayer={(layer) => {
            applyToggleLayer(layer);
            setFindFriendsSemester(null);
            setFindFriendsCohort(null);
            // Keep the menu open so multiple filters can be toggled.
            setShowFindFriendsMenu(false);
          }}
          onSelectFindFriendsSemester={(semester) => {
            setFindFriendsSemester(semester);
            setShowFindFriendsMenu(false);
            setShowFindFriendsTip(false);
            if (semester) {
              setSelectedFilterIds([]);
              setSchoolFilterTotal(null);
              setSchoolFilterCohort(null);
              // Temporary while Find friends is on — don't overwrite saved layers.
              setLayerFilters([...DEFAULT_MAP_LAYER_FILTERS]);
              setShowLayerMenu(false);
            } else {
              // Leaving Find friends → restore the user's remembered map filters.
              void getSavedMapLayerFilters().then((saved) => {
                setLayerFilters(normalizeMapLayerFilters(saved));
              });
            }
          }}
          onDismissFindFriendsTip={() => setShowFindFriendsTip(false)}
          onDismissMenus={() => {
            Keyboard.dismiss();
            setShowLayerMenu(false);
            setShowFindFriendsMenu(false);
            setShowFindFriendsTip(false);
          }}
          onRecenter={flyToMyAccountPin}
          onCreateTrip={() => {
            if (guestMode) {
              onGuestCreateAccount?.();
              return;
            }
            if (onCreateTrip) onCreateTrip();
            else
              Alert.alert(
                'Create Trip',
                'Open Create Trip from the Trips tab.',
              );
          }}
        />

        <MapDrawer
          sheetRef={sheetRef}
          items={listItems}
          filterChips={chipsWithFriends}
          selectedFilterIds={selectedFilterIds}
          searchQuery={searchQuery}
          searchFocusNonce={searchFocusNonce}
          mapActive={mapActive}
          searchTipNonce={searchTipNonce}
          guestMode={guestMode}
          initialSnapIndex={guestMode ? 0 : 1}
          onGuestCreateAccount={onGuestCreateAccount}
          onSearchChange={(q) => {
            setSearchQuery(q);
            if (!q.trim()) setSearchPin(null);
          }}
          onSearchSubmit={(q) => {
            // Guests may type; drawer shows create-account lock instead of results.
            if (guestMode) return;
            const needle = q.trim();
            if (needle.length < 2) return;
            // Prefer home-university when the text is a known US school
            // (so "Duke" never becomes a program chip that flies to NC).
            const knownUni = getInstitutionByName(needle);
            const asUni =
              findFilterChipForLabel(needle, 'university') ||
              (knownUni ? chipFromSchoolLabel(needle, 'university') : null);
            const asProg =
              findFilterChipForLabel(needle, 'program') ||
              chipFromSchoolLabel(needle, 'program');
            const chip = knownUni ? asUni || asProg : asProg || asUni;
            if (chip) {
              promoteSchoolChip(chip);
              setSearchQuery('');
              setPlaceHits([]);
              setRemotePeople([]);
              sheetRef.current?.snapToIndex(2);
            }
          }}
          onToggleFilter={(chip) => {
            toggleFilter(chip);
            if (!selectedFilterIds.includes(chip.id)) {
              sheetRef.current?.snapToIndex(2);
            }
          }}
          filterActive={
            selectedFilterIds.length > 0 || Boolean(findFriendsSemester)
          }
          filterEmptyLabel={
            findFriendsSemester
              ? `No students for ${findFriendsSemester} in this map area`
              : selectedFilters[0]
                ? `No Abroadster students at ${selectedFilters[0].label} yet`
                : undefined
          }
          onPersonPress={(item) => openUser(item.user)}
          onTripPress={(item) => {
            void openTripFromList(item.trip);
          }}
          onProgramPress={(item) => openProgram(item.program)}
          onPlacePress={openPlace}
          onRequestJoin={async (item) => {
            try {
              await chatRepo.requestTripJoin(item.trip.id);
              Alert.alert(
                'Request sent',
                `You requested to join the trip to ${item.trip.destinationCity}.`,
              );
            } catch {
              Alert.alert(
                'Request sent',
                `You requested to join the trip to ${item.trip.destinationCity}.`,
              );
            }
          }}
        />
      </View>

      {!hideBottomNav ? (
        <BottomNav
          active={activeTab}
          onChange={(tab) => {
            if (tab === 'map' && activeTab === 'map') {
              flyToMyAccountPin();
              return;
            }
            setActiveTab(tab);
            if (tab === 'profile') {
              openProfile(getUserById('user-me') ?? null);
            }
          }}
        />
      ) : null}

      <PersonDetailSheet
        visible={showPersonSheet}
        user={selectedUser}
        cityName={`${cityName}${countryName ? `, ${countryName}` : ''}`}
        upcomingLabel={undefined}
        onClose={() => setShowPersonSheet(false)}
        onViewProfile={() => {
          setShowPersonSheet(false);
          if (selectedUser) openProfile(selectedUser);
        }}
        onMessage={() => {
          setShowPersonSheet(false);
          if (selectedUser && onMessageUser) onMessageUser(selectedUser.id);
        }}
      />

      <GroupMembersSheet
        visible={showGroupSheet}
        trip={selectedTrip}
        onClose={() => setShowGroupSheet(false)}
        onSelectUser={(user) => {
          setShowGroupSheet(false);
          openUser(user);
        }}
      />

      {!hideBottomNav ? (
        <ProfileModal
          visible={showProfile}
          user={profileUser}
          onClose={() => {
            setShowProfile(false);
            setActiveTab('map');
          }}
          onAirMail={(userId) => {
            setShowProfile(false);
            onMessageUser?.(userId);
          }}
        />
      ) : null}

      <CreateAccountGate
        visible={guestMode && guestProfileGateOpen}
        title="Create an account to see profiles"
        body="Join Abroadster to open full profiles, message classmates, and add friends."
        onCreateAccount={() => {
          setGuestProfileGateOpen(false);
          onGuestCreateAccount?.();
        }}
        onDismiss={() => setGuestProfileGateOpen(false)}
      />
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.white,
    width: '100%',
    height: '100%',
    position: 'relative',
    overflow: 'hidden',
  },
  mapArea: {
    flex: 1,
    position: 'relative',
  },
  topOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 15,
  },
  tokenBanner: {
    position: 'absolute',
    alignSelf: 'center',
    backgroundColor: 'rgba(255,255,255,0.92)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    zIndex: 14,
    maxWidth: 320,
  },
  tokenText: {
    fontFamily: fonts.regular,
    fontSize: 10,
    color: colors.textMuted,
    textAlign: 'center',
  },
});
