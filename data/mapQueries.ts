import type { LatLngBounds } from '../lib/geo';
import { distanceMiles, isNearby } from '../lib/geo';
import { resolveMapLocation } from '../lib/userLocation';
import { allowDemoSeedMerge } from '../lib/demoFlags';
import {
  matchesHomeUniversity,
  matchesStudyProgram,
} from '../lib/schools/matchSchool';
import { spreadPeopleAroundProgramPins } from '../lib/map/spreadAroundPrograms';
import { spreadCityCrowds } from '../lib/map/spreadCityCrowds';
import { spreadCoincidentPins } from '../lib/map/spreadCoincidentPins';
import { isStudyingAbroadNow } from '../lib/semesters';
import {
  DEFAULT_MAP_LAYER_FILTERS,
  mapShowsPeople,
  mapShowsPlanningTrips,
  mapShowsUpcomingTrips,
  normalizeMapLayerFilters,
} from '../lib/map/layerFilterStorage';
import {
  getProgramByName,
  programToPin,
} from '../lib/schools/catalog';
import {
  getTripDisplayStatus,
  tripStatusLabel,
} from '../lib/trips/status';
import {
  allUsers as seedAllUsers,
  programs as seedPrograms,
  trips as seedTrips,
} from './mockMapData';
import type {
  FilterChip,
  MapLayerFilter,
  MapListItem,
  MapListPersonItem,
  MapListTripItem,
  MapViewportStats,
  ProgramPin,
  TripPin,
  UserProfile,
} from './types';

/** Demo people/trips for local density — disabled in production / store builds.
 *  Program pins always stay (real study-abroad catalog, not fake users). */
const allUsers: UserProfile[] = allowDemoSeedMerge() ? seedAllUsers : [];
const programs: ProgramPin[] = seedPrograms;
const trips: TripPin[] = allowDemoSeedMerge() ? seedTrips : [];

function isSeedUserId(id: string): boolean {
  return id.startsWith('user-') || id.startsWith('trip-');
}

/** Live friend ids must not wipe demo seed friendship flags used for map density. */
function applyFriendFlag(
  u: UserProfile,
  friendSet: Set<string> | null,
  _mutualSet: Set<string> | null,
): UserProfile {
  if (!friendSet) return u;
  if (u.isCurrentUser) {
    return { ...u, isFriend: true };
  }
  // Directed friends (people YOU added) — matches Abroadster one-way model
  const isFriend = friendSet.has(u.id) || u.isFriend;
  if (allowDemoSeedMerge() && isSeedUserId(u.id)) {
    return { ...u, isFriend: u.isFriend || isFriend };
  }
  return { ...u, isFriend };
}

function canPinUser(
  user: UserProfile,
  friendSet: Set<string> | null,
): boolean {
  if (user.isCurrentUser) {
    return user.locationPrivacy !== 'hidden' && hasMapCoords(user);
  }
  // Respect their location privacy — hidden friends stay off map pins
  if (user.locationPrivacy === 'hidden') return false;
  if (!hasMapCoords(user)) return false;
  if (user.isFriend) return true;
  if (!friendSet) return false;
  return friendSet.has(user.id);
}

export interface VisibleMapData {
  peopleHere: UserProfile[];
  tripPins: TripPin[];
  programPins: ProgramPin[];
  stats: MapViewportStats;
  listItems: MapListItem[];
}

/** Apply privacy-aware coordinates before any map / nearby math. */
function locateUser(user: UserProfile): UserProfile | null {
  if (user.locationPrivacy === 'hidden' && !user.isCurrentUser) {
    // Keep friend in the pull-up list without a map pin coordinate.
    return {
      ...user,
      latitude: Number.NaN,
      longitude: Number.NaN,
      locationLabel: 'Location hidden',
    };
  }
  const resolved = resolveMapLocation(user);
  if (!resolved) return null;
  return {
    ...user,
    latitude: resolved.latitude,
    longitude: resolved.longitude,
    locationLabel: resolved.locationLabel,
  };
}

function hasMapCoords(user: UserProfile): boolean {
  return (
    Number.isFinite(user.latitude) &&
    Number.isFinite(user.longitude) &&
    !(user.latitude === 0 && user.longitude === 0)
  );
}

function matchesProgramLabel(programName: string, label: string): boolean {
  return matchesStudyProgram(programName, label);
}

function matchesUniversityLabel(homeUniversity: string, label: string): boolean {
  return matchesHomeUniversity(homeUniversity, label);
}

function matchesDrawerFilters(
  user: UserProfile,
  selectedFilters: FilterChip[],
): boolean {
  // Default map: friends (+ you). Active school chip → match school fields only
  // (you only appear in the school list if you actually attend that school).
  if (selectedFilters.length === 0) {
    return Boolean(user.isFriend || user.isCurrentUser);
  }
  const programFilters = selectedFilters.filter((f) => f.type === 'program');
  const uniFilters = selectedFilters.filter((f) => f.type === 'university');
  const cityFilters = selectedFilters.filter((f) => f.type === 'city');

  const programOk =
    programFilters.length === 0 ||
    programFilters.some((f) =>
      matchesProgramLabel(user.studyAbroadProgram || '', f.label),
    );

  const uniOk =
    uniFilters.length === 0 ||
    uniFilters.some((f) =>
      matchesUniversityLabel(user.homeUniversity || '', f.label),
    );

  const cityOk =
    cityFilters.length === 0 ||
    cityFilters.some((f) => {
      const label = f.label.trim().toLowerCase();
      const city = (user.hostCity || '').trim().toLowerCase();
      if (city && (city === label || city.includes(label) || label.includes(city))) {
        return true;
      }
      if (
        label === 'florence' &&
        (city === 'firenze' || city.includes('firenze'))
      ) {
        return true;
      }
      return matchesProgramLabel(user.studyAbroadProgram || '', f.label);
    });

  return programOk && uniOk && cityOk;
}

function textMatches(hay: string, q: string): boolean {
  const h = hay.toLowerCase().trim();
  if (!h || !q) return false;
  if (h.includes(q)) return true;
  const compactH = h.replace(/[\s.'-]/g, '');
  const compactQ = q.replace(/[\s.'-]/g, '');
  if (compactQ && compactH.includes(compactQ)) return true;
  return h.split(/[\s.'-]+/).some((t) => t.startsWith(q) || (q.length >= 3 && t.startsWith(q.slice(0, 3))));
}

function matchesSearch(user: UserProfile, q: string): boolean {
  if (!q) return true;
  return (
    textMatches(user.fullName, q) ||
    textMatches(user.firstName, q) ||
    textMatches(user.lastName, q) ||
    textMatches(user.homeUniversity, q) ||
    textMatches(user.studyAbroadProgram, q) ||
    textMatches(user.hostCity, q)
  );
}

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function parseTripDay(iso?: string): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return startOfDay(d);
}

function weekdayName(d: Date): string {
  return d.toLocaleDateString('en-US', { weekday: 'long' });
}

function programCityOf(user: UserProfile): string {
  const city = (user.hostCity || '').trim();
  if (city && city.toLowerCase() !== 'abroad') return city;
  const fromLabel = (user.locationLabel || '').split(',')[0]?.trim() || '';
  if (
    fromLabel &&
    fromLabel.toLowerCase() !== 'abroad' &&
    fromLabel.toLowerCase() !== 'study abroad'
  ) {
    return fromLabel;
  }
  const program = (user.studyAbroadProgram || '').trim();
  return program || 'their city';
}

/** Grey status under a person in the map drawer — driven by real trip dates. */
function personDetailLabel(user: UserProfile, trips: TripPin[]): string {
  const programCity = programCityOf(user);
  const today = startOfDay(new Date());
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  const mine = trips.filter(
    (t) =>
      t.memberIds.includes(user.id) ||
      t.members.some((m) => m.userId === user.id),
  );

  for (const trip of mine) {
    const start = parseTripDay(trip.dateStart);
    const end = parseTripDay(trip.dateEnd);
    if (start && end && today >= start && today <= end) {
      return `Returning to ${programCity} on ${weekdayName(end)}`;
    }
  }

  for (const trip of mine) {
    const start = parseTripDay(trip.dateStart);
    if (start && start.getTime() === tomorrow.getTime()) {
      const dest = trip.destinationCity || 'trip';
      return `Leaving for ${dest} Tomorrow`;
    }
  }

  return `Studying in ${programCity}`;
}

function personStatusLabel(user: UserProfile): string {
  // Reflect what their privacy setting actually shares
  if (user.locationPrivacy === 'hidden') {
    return 'Location hidden';
  }
  if (
    user.locationPrivacy === 'exact' &&
    user.liveLatitude != null &&
    user.liveLongitude != null
  ) {
    const live = (user.locationLabel || '').trim();
    if (live) {
      return live.toLowerCase().startsWith('in ') ? live : `In ${live}`;
    }
    return 'Sharing live location';
  }
  const label = (user.locationLabel || '').trim();
  if (label && label !== 'Abroad' && label !== 'Current location') {
    return label.toLowerCase().startsWith('in ') ? label : `In ${label}`;
  }
  const city = (user.hostCity || '').trim();
  const country = (user.hostCountry || '').trim();
  if (city) {
    return country ? `In ${city}, ${country}` : `In ${city}`;
  }
  if (user.locationPrivacy === 'city') {
    return 'City only';
  }
  return 'Abroad';
}

function tripTitle(trip: TripPin): string {
  const names = trip.members.map((m) => m.firstName);
  if (names.length <= 3) {
    if (names.length === 3) return `${names[0]}, ${names[1]} & ${names[2]}`;
    if (names.length === 2) return `${names[0]} & ${names[1]}`;
    return names[0] ?? 'Trip';
  }
  return `${names[0]}, ${names[1]}, ${names[2]}, ${names[3].slice(0, 2)}...`;
}

function tripMatchesFilters(
  trip: TripPin,
  selectedFilters: FilterChip[],
  friendIds?: string[],
  currentUserId?: string,
): boolean {
  const members = trip.members
    .map((m) => {
      const raw = allUsers.find((u) => u.id === m.userId);
      return raw ? locateUser(raw) : null;
    })
    .filter(Boolean) as UserProfile[];

  const isPast = trip.status === 'past';
  const isParticipant =
    currentUserId != null && trip.memberIds.includes(currentUserId);

  // Upcoming/planning: show if you're on the trip or a friend/mutual is on it
  if (!isPast && !isParticipant) {
    if (friendIds && friendIds.length > 0) {
      if (!trip.memberIds.some((id) => friendIds.includes(id))) {
        if (!(allowDemoSeedMerge() && members.some((m) => m.isFriend))) {
          return false;
        }
      }
    } else if (members.length > 0 && !members.some((m) => m.isFriend)) {
      return false;
    }
  }

  if (selectedFilters.length === 0) {
    if (isParticipant) return true;
    if (friendIds && friendIds.length > 0) {
      if (trip.memberIds.some((id) => friendIds.includes(id))) return true;
      if (allowDemoSeedMerge() && members.some((m) => m.isFriend)) return true;
      return isPast;
    }
    if (members.length === 0) return true;
    return members.some((m) => m.isFriend) || isPast;
  }
  return members.some((m) => matchesDrawerFilters(m, selectedFilters));
}

export function computeVisibleMapData(options: {
  centerLat: number;
  centerLng: number;
  bounds: LatLngBounds;
  cityName: string;
  countryName: string;
  /** Active map layer filters (multi-select). Prefer over legacy `layerFilter`. */
  layerFilters?: MapLayerFilter[];
  /** @deprecated Use layerFilters — still accepted as a single selection. */
  layerFilter?: MapLayerFilter;
  selectedFilters: FilterChip[];
  searchQuery: string;
  /** Live/demo trips created in-app (merged with mock pins). */
  extraTrips?: TripPin[];
  /** Live friends (and other real users) to show as people pins. */
  extraPeople?: UserProfile[];
  /** Custom / remote study programs not in the bundled catalog. */
  extraPrograms?: ProgramPin[];
  /** Directed friend ids (legacy) — prefer mutualFriendIds for pins. */
  friendIds?: string[];
  /** Mutual friend ids — only these users get map pins (plus you). */
  mutualFriendIds?: string[];
  /** Current viewer — own trips always show on All pins. */
  currentUserId?: string;
  /**
   * Find friends semester mode: show everyone in extraPeople at study-abroad
   * pins (not friends-only), list filtered to the current viewport.
   */
  findFriendsMode?: boolean;
}): VisibleMapData {
  const {
    centerLat,
    centerLng,
    bounds,
    cityName,
    countryName,
    selectedFilters,
    searchQuery,
    extraTrips = [],
    extraPeople = [],
    extraPrograms = [],
    friendIds,
    mutualFriendIds,
    currentUserId,
    findFriendsMode = false,
  } = options;
  const layerFilters = normalizeMapLayerFilters(
    options.layerFilters?.length
      ? options.layerFilters
      : options.layerFilter
        ? [options.layerFilter]
        : [...DEFAULT_MAP_LAYER_FILTERS],
  );
  const showPeopleLayer = mapShowsPeople(layerFilters);
  const showUpcomingLayer = mapShowsUpcomingTrips(layerFilters);
  const showPlanningLayer = mapShowsPlanningTrips(layerFilters);
  const showAnyTrips = showUpcomingLayer || showPlanningLayer;

  const q = searchQuery.trim().toLowerCase();
  const searching = q.length > 0;
  const friendSet =
    friendIds != null ? new Set(friendIds) : null;
  const mutualSet =
    mutualFriendIds != null
      ? new Set(mutualFriendIds)
      : friendSet;

  // Privacy-aware positions for every visible user
  const seedUsers = findFriendsMode
    ? ([] as UserProfile[])
    : (allUsers
        .map((u) => locateUser(applyFriendFlag(u, friendSet, mutualSet)))
        .filter(Boolean) as UserProfile[]);

  const liveUsers = extraPeople
    .map((u) => {
      const flagged = applyFriendFlag(u, friendSet, mutualSet);
      if (!findFriendsMode) return locateUser(flagged);
      // Find friends / guest: non-friends stay on city pins (never live GPS).
      if (flagged.isCurrentUser || flagged.isFriend) return flagged;
      if (
        flagged.liveLatitude != null ||
        flagged.locationPrivacy === 'exact'
      ) {
        return {
          ...flagged,
          liveLatitude: null,
          liveLongitude: null,
          locationPrivacy: 'city' as const,
        };
      }
      return flagged;
    })
    .filter(Boolean) as UserProfile[];

  const byId = new Map<string, UserProfile>();
  for (const u of seedUsers) byId.set(u.id, u);
  for (const u of liveUsers) byId.set(u.id, u); // live overrides seed
  const locatedUsers = [...byId.values()];

  // Stats always from current map viewport
  const nearbyUsers = locatedUsers.filter(
    (u) =>
      hasMapCoords(u) &&
      isNearby(u.latitude, u.longitude, centerLat, centerLng, bounds),
  );

  const schoolFilterOn = selectedFilters.length > 0;
  const programFiltersActive = selectedFilters.filter((f) => f.type === 'program');
  const uniFiltersActive = selectedFilters.filter((f) => f.type === 'university');

  const inView = (lat: number, lng: number) =>
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    isNearby(lat, lng, centerLat, centerLng, bounds);

  // School-matched people (friends OR not) — always the full Abroadster roster
  // for that school/program. Pullout lists everyone; pins use the same set.
  // (Tapping a US-uni chip does not fly to campus — only person taps do.)
  // Find friends: extraPeople is already the semester cohort.
  const filteredPeople = findFriendsMode
    ? locatedUsers
        .filter((u) => u.id !== 'user-me' && !u.isCurrentUser)
        .filter((u) =>
          selectedFilters.length === 0
            ? true
            : matchesDrawerFilters(u, selectedFilters),
        )
        .filter((u) => matchesSearch(u, q))
        .sort((a, b) => a.fullName.localeCompare(b.fullName))
    : locatedUsers
        .filter((u) => u.id !== 'user-me')
        .filter((u) => matchesDrawerFilters(u, selectedFilters))
        .filter((u) => matchesSearch(u, q))
        .sort((a, b) => a.fullName.localeCompare(b.fullName));

  const allTrips = (() => {
    const tripById = new Map<string, TripPin>();
    const normalize = (t: TripPin): TripPin => ({
      ...t,
      status: getTripDisplayStatus(t),
    });
    for (const t of trips) tripById.set(t.id, normalize(t));
    for (const t of extraTrips) tripById.set(t.id, normalize(t));
    return [...tripById.values()];
  })();

  const tripPool = allTrips;

  const tripPinsForMap = spreadCoincidentPins(
    findFriendsMode
      ? ([] as TripPin[])
      : !showAnyTrips
        ? ([] as TripPin[])
        : allTrips.filter((t) => {
            // Trip pins are global (not viewport-clipped) so destinations still appear
            // when the camera is elsewhere — zoom out / search to find them.
            if (t.status === 'upcoming' && !showUpcomingLayer) return false;
            if (t.status === 'planning' && !showPlanningLayer) return false;
            if (t.status === 'past') return false;
            return tripMatchesFilters(
              t,
              selectedFilters,
              friendIds,
              currentUserId,
            );
          }),
    0.2,
  );

  /** Default map only: current-term students (Find friends keeps its own cohort). */
  const studyingNow = (u: UserProfile) =>
    findFriendsMode || u.isCurrentUser || isStudyingAbroadNow(u.semester);

  const withLiveProgramCounts = (pins: ProgramPin[]): ProgramPin[] =>
    pins.map((p) => {
      const n = locatedUsers.filter(
        (u) =>
          u.id !== 'user-me' &&
          studyingNow(u) &&
          matchesProgramLabel(u.studyAbroadProgram || '', p.name),
      ).length;
      return { ...p, studentCount: n };
    });

  /** Only your program + friends' programs — never the full 1k+ catalog. */
  const relevantProgramPins = (() => {
    const byId = new Map<string, ProgramPin>();
    const addFromName = (name: string | null | undefined) => {
      const label = (name || '').trim();
      if (!label) return;
      const cat = getProgramByName(label);
      if (cat) {
        const pin = programToPin(cat);
        byId.set(pin.id, pin);
        return;
      }
      const fromExtra = extraPrograms.find(
        (p) =>
          matchesProgramLabel(label, p.name) ||
          matchesProgramLabel(label, p.shortName || ''),
      );
      if (fromExtra) byId.set(fromExtra.id, fromExtra);
    };

    for (const u of locatedUsers) {
      if (u.isCurrentUser || u.isFriend) addFromName(u.studyAbroadProgram);
    }
    for (const f of programFiltersActive) addFromName(f.label);
    return [...byId.values()];
  })();

  const programPinsForMap = spreadCoincidentPins(
    findFriendsMode
      ? []
      : uniFiltersActive.length > 0 && programFiltersActive.length === 0
        ? // Home-uni filter: don't clutter with unrelated program pins
          []
        : withLiveProgramCounts(
            relevantProgramPins.filter((p) => {
              if (programFiltersActive.length > 0) {
                return programFiltersActive.some(
                  (f) =>
                    matchesProgramLabel(p.name, f.label) ||
                    matchesProgramLabel(p.shortName || '', f.label),
                );
              }
              // Always keep relevant program logos on the map (not viewport-clipped).
              return true;
            }),
          ),
    0.18,
  );

  // Pins:
  // - Find friends: full semester cohort
  // - School chip: everyone in that school/program with coords (not friends-only)
  // - Default: friends you added, PLUS classmates of campus logos currently on
  //   screen (NYU Florence students appear around Florence even if not friends)
  const mapPeopleBase = findFriendsMode
    ? filteredPeople.filter((u) => hasMapCoords(u))
    : !showPeopleLayer
      ? ([] as UserProfile[])
      : schoolFilterOn
        ? filteredPeople.filter(
            (u) =>
              studyingNow(u) &&
              u.locationPrivacy !== 'hidden' &&
              hasMapCoords(u),
          )
        : (() => {
            const byId = new Map<string, UserProfile>();
            for (const u of nearbyUsers) {
              if (u.id === 'user-me') continue;
              if (!studyingNow(u)) continue;
              if (!matchesDrawerFilters(u, selectedFilters)) continue;
              if (canPinUser(u, friendSet)) byId.set(u.id, u);
            }
            for (const u of locatedUsers) {
              if (byId.has(u.id)) continue;
              if (u.id === 'user-me' || u.isCurrentUser) continue;
              if (!studyingNow(u)) continue;
              if (u.locationPrivacy === 'hidden' || !hasMapCoords(u)) continue;
              const prog = programPinsForMap.find(
                (p) =>
                  matchesProgramLabel(u.studyAbroadProgram || '', p.name) ||
                  matchesProgramLabel(
                    u.studyAbroadProgram || '',
                    p.shortName || '',
                  ),
              );
              if (!prog) continue;
              const personNear = isNearby(
                u.latitude,
                u.longitude,
                centerLat,
                centerLng,
                bounds,
              );
              const progNear = isNearby(
                prog.latitude,
                prog.longitude,
                centerLat,
                centerLng,
                bounds,
              );
              if (personNear || progNear) byId.set(u.id, u);
            }
            return [...byId.values()].slice(0, 80);
          })();

  // Ensure "me" is always pinned even when outside the current viewport filter.
  const mePin = locatedUsers.find(
    (u) =>
      u.isCurrentUser &&
      u.locationPrivacy !== 'hidden' &&
      hasMapCoords(u),
  );
  const mapPeopleRaw =
    mePin && !mapPeopleBase.some((u) => u.id === mePin.id)
      ? [mePin, ...mapPeopleBase]
      : mapPeopleBase;

  // Fan out students sitting on a program logo so avatars stay visible
  const aroundPrograms = spreadPeopleAroundProgramPins(
    mapPeopleRaw,
    programPinsForMap,
  );
  // Find friends: side-by-side city crowds once zoom expands the cluster
  const mapPeople = findFriendsMode
    ? spreadCityCrowds(aroundPrograms, { groupKm: 5 })
    : aroundPrograms;

  const personItems: MapListPersonItem[] = [];
  const tripItems: MapListTripItem[] = [];

  // People: everyone matching filters; sorted in-view first below.
  // Find friends: only people currently inside the map viewport (live list).
  if (findFriendsMode) {
    for (const u of filteredPeople) {
      if (!hasMapCoords(u) || !inView(u.latitude, u.longitude)) continue;
      personItems.push({
        kind: 'person',
        id: u.id,
        user: u,
        status: 'here',
        statusLabel: u.semester
          ? u.semester
          : personStatusLabel(u),
        detailLabel:
          [u.studyAbroadProgram, u.hostCity].filter(Boolean).join(' · ') ||
          personDetailLabel(u, tripPool),
        newPosts: u.newPosts,
      });
    }
  } else if (showPeopleLayer) {
    for (const u of filteredPeople) {
      if (!studyingNow(u)) continue;
      personItems.push({
        kind: 'person',
        id: u.id,
        user: u,
        status: 'here',
        statusLabel: personStatusLabel(u),
        detailLabel: personDetailLabel(u, tripPool),
        newPosts: u.newPosts,
      });
    }
  }

  // Trips: friend trips matching filters
  if (!findFriendsMode && showAnyTrips) {
    for (const trip of tripPool) {
      if (trip.status === 'upcoming' && !showUpcomingLayer) continue;
      if (trip.status === 'planning' && !showPlanningLayer) continue;
      if (trip.status === 'past') continue;
      if (!tripMatchesFilters(trip, selectedFilters, friendIds, currentUserId)) continue;

      if (q) {
        const title = tripTitle(trip).toLowerCase();
        const memberHit = trip.members.some((m) =>
          m.firstName.toLowerCase().includes(q),
        );
        if (
          !title.includes(q) &&
          !trip.dateLabel.toLowerCase().includes(q) &&
          !trip.destinationCity.toLowerCase().includes(q) &&
          !memberHit
        ) {
          continue;
        }
      }

      const displayStatus = getTripDisplayStatus({
        status: trip.status,
        dateStart: trip.dateStart,
        dateEnd: trip.dateEnd,
      });
      tripItems.push({
        kind: 'trip',
        id: trip.id,
        trip,
        status: displayStatus,
        statusLabel: tripStatusLabel(displayStatus),
        detailLabel: [
          [trip.destinationCity, trip.destinationCountry].filter(Boolean).join(', '),
          trip.dateLabel,
        ]
          .filter(Boolean)
          .join(' · '),
        title: tripTitle(trip),
      });
    }
  }

  // Friends with a real shared location first (nearest), then everyone whose
  // location is hidden / soft "Abroad" fallback — those are not nearby.
  const hasSharedLocation = (u: UserProfile): boolean => {
    if (u.locationPrivacy === 'hidden') return false;
    if (!hasMapCoords(u)) return false;
    const label = (u.locationLabel || '').trim();
    if (label === 'Abroad' || label === 'Location hidden') return false;
    return true;
  };

  const byDistance = (
    a: (typeof personItems)[number],
    b: (typeof personItems)[number],
  ) =>
    distanceMiles(centerLat, centerLng, a.user.latitude, a.user.longitude) -
    distanceMiles(centerLat, centerLng, b.user.latitude, b.user.longitude);

  const personShared = personItems
    .filter((i) => hasSharedLocation(i.user))
    .sort(byDistance);
  const personUnlocated = personItems
    .filter((i) => !hasSharedLocation(i.user))
    .sort((a, b) => a.user.fullName.localeCompare(b.user.fullName));

  const tripInView = tripItems.filter(
    (i) => i.kind === 'trip' && inView(i.trip.latitude, i.trip.longitude),
  );
  const tripOut = tripItems.filter(
    (i) => i.kind === 'trip' && !inView(i.trip.latitude, i.trip.longitude),
  );

  const ordered: MapListItem[] = [
    ...personShared,
    ...tripInView,
    ...tripOut,
    ...personUnlocated,
  ];

  // Relevant program pins in the pull-up while searching (never the full catalog).
  if (searching && !schoolFilterOn) {
    for (const program of withLiveProgramCounts(relevantProgramPins)) {
      const hay =
        `${program.name} ${program.shortName} ${program.city}`.toLowerCase();
      if (!hay.includes(q)) continue;
      ordered.push({
        kind: 'program',
        id: program.id,
        program,
      });
    }
  }

  return {
    peopleHere: mapPeople,
    tripPins: tripPinsForMap,
    programPins: programPinsForMap,
    stats: {
      cityName,
      countryName,
      studentsNearby: schoolFilterOn
        ? filteredPeople.length
        : locatedUsers.filter(
            (u) =>
              u.id !== 'user-me' &&
              u.locationPrivacy !== 'hidden' &&
              hasMapCoords(u) &&
              isNearby(u.latitude, u.longitude, centerLat, centerLng, bounds),
          ).length,
      friendsStudyingHere: schoolFilterOn
        ? filteredPeople.filter((u) => u.isFriend).length
        : (() => {
            const nearbyPrograms = relevantProgramPins.filter((p) =>
              isNearby(p.latitude, p.longitude, centerLat, centerLng, bounds),
            );
            if (nearbyPrograms.length === 0) return 0;
            return locatedUsers.filter((u) => {
              if (!u.isFriend || u.id === 'user-me') return false;
              return nearbyPrograms.some(
                (p) =>
                  matchesProgramLabel(u.studyAbroadProgram || '', p.name) ||
                  matchesProgramLabel(
                    u.studyAbroadProgram || '',
                    p.shortName || '',
                  ),
              );
            }).length;
          })(),
    },
    listItems: ordered,
  };
}
