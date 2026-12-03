import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { colors, fonts } from '../../constants/theme';
import type { PassportCityRank, PassportData } from '../../data/chatTypes';
import { chatRepo, DEMO_ME_ID, isOwnSender } from '../../lib/chat/repository';
import {
  getCachedPassport,
  setCachedPassport,
} from '../../lib/profile/profileCache';
import { PASSPORT_COUNTRIES } from '../../lib/passport/countries';
import { MAPBOX_TOKEN } from '../../lib/mapConfig';
import { searchPlaces, type PlaceSuggestion } from '../../lib/geocode';
import { CountryBadge } from '../passport/CountryBadge';

const ROW_H = 48;
const GAP = 8;
const SLOT = ROW_H + GAP;
const PLACEHOLDER_SLOTS = 4;
const SPRING = { damping: 26, stiffness: 320, mass: 0.65 };

interface PassportPanelProps {
  userId: string;
  width: number;
  onOpenTrip?: (tripId: string) => void;
}

function medalFor(index: number): { name: keyof typeof Ionicons.glyphMap; color: string } | null {
  if (index === 0) return { name: 'medal', color: '#D4AF37' };
  if (index === 1) return { name: 'medal', color: '#A8A9AD' };
  if (index === 2) return { name: 'medal', color: '#CD7F32' };
  return null;
}

function CityRankRow({
  city,
  index,
  count,
  isOwn,
  onMove,
  onPress,
}: {
  city: PassportCityRank;
  index: number;
  count: number;
  isOwn: boolean;
  onMove: (from: number, to: number) => void;
  onPress: () => void;
}) {
  const translateY = useSharedValue(0);
  const z = useSharedValue(0);
  const indexSv = useSharedValue(index);
  const countSv = useSharedValue(count);
  const medal = medalFor(index);

  useEffect(() => {
    indexSv.value = index;
    countSv.value = count;
    translateY.value = 0;
    z.value = 0;
  }, [index, count, indexSv, countSv, translateY, z]);

  const commitMove = useCallback(
    (from: number, to: number) => {
      if (from !== to) onMove(from, to);
    },
    [onMove],
  );

  const pan = Gesture.Pan()
    .enabled(isOwn)
    .activateAfterLongPress(140)
    .activeOffsetY([-3, 3])
    .failOffsetX([-18, 18])
    .onBegin(() => {
      z.value = 40;
    })
    .onUpdate((e) => {
      translateY.value = e.translationY;
    })
    .onEnd((e) => {
      const from = indexSv.value;
      const delta = Math.round(e.translationY / SLOT);
      const to = Math.max(0, Math.min(countSv.value - 1, from + delta));
      translateY.value = withSpring(0, SPRING);
      z.value = 0;
      if (to !== from) runOnJS(commitMove)(from, to);
    })
    .onFinalize(() => {
      translateY.value = withSpring(0, SPRING);
      z.value = 0;
    });

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
    zIndex: z.value,
    elevation: z.value,
  }));

  return (
    <Animated.View style={[styles.cityRow, animStyle]}>
      <View style={styles.cityPill}>
        <Pressable style={styles.cityMain} onPress={onPress}>
          {medal ? (
            <Ionicons name={medal.name} size={16} color={medal.color} />
          ) : (
            <Text style={styles.rankNum}>{index + 1}</Text>
          )}
          <Text style={styles.cityName} numberOfLines={1}>
            {city.cityName}
          </Text>
        </Pressable>
        {isOwn ? (
          <View style={styles.rankActions}>
            <Pressable
              hitSlop={12}
              disabled={index === 0}
              onPress={() => {
                if (index > 0) onMove(index, index - 1);
              }}
              style={[styles.chevBtn, index === 0 && styles.chevBtnOff]}
              accessibilityLabel="Move city up"
            >
              <Ionicons name="chevron-up" size={16} color={colors.programBlue} />
            </Pressable>
            <Pressable
              hitSlop={12}
              disabled={index >= count - 1}
              onPress={() => {
                if (index < count - 1) onMove(index, index + 1);
              }}
              style={[
                styles.chevBtn,
                index >= count - 1 && styles.chevBtnOff,
              ]}
              accessibilityLabel="Move city down"
            >
              <Ionicons name="chevron-down" size={16} color={colors.programBlue} />
            </Pressable>
            <GestureDetector gesture={pan}>
              <View style={styles.dragHandle} accessibilityLabel="Hold and drag to reorder">
                <Ionicons name="menu" size={18} color={colors.textMuted} />
              </View>
            </GestureDetector>
          </View>
        ) : null}
      </View>
    </Animated.View>
  );
}

export function PassportPanel({
  userId,
  width,
  onOpenTrip,
}: PassportPanelProps) {
  const [data, setData] = useState<PassportData | null>(
    () => getCachedPassport(userId) ?? null,
  );
  const [loading, setLoading] = useState(!getCachedPassport(userId));
  const [meId, setMeId] = useState(DEMO_ME_ID);
  const [adding, setAdding] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<PlaceSuggestion[]>([]);
  const [searching, setSearching] = useState(false);

  const isOwn = isOwnSender(userId, meId);
  const leftW = Math.floor(width * 0.48);
  const rightW = width - leftW - 8;
  const cities = data?.cities ?? [];
  const citiesRef = useRef(cities);
  citiesRef.current = cities;
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingIds = useRef<string[] | null>(null);
  const syncedTripsOnce = useRef(false);

  const persistOrder = useCallback((ids: string[]) => {
    pendingIds.current = ids;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      const toSave = pendingIds.current;
      pendingIds.current = null;
      if (!toSave?.length) return;
      void chatRepo.reorderPassportCities(toSave).catch(() => {
        // Keep optimistic UI; user can retry by moving again.
      });
    }, 280);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const me = await chatRepo.getMe();
        if (cancelled) return;
        setMeId(me.id);

        // Trip sync at most once per mount, and never while ranking — silent.
        if (me.id === userId && !syncedTripsOnce.current) {
          syncedTripsOnce.current = true;
          void chatRepo.syncPassportTripCities().catch(() => {});
        }

        const passport = await chatRepo.getPassport(userId);
        if (cancelled) return;
        // Don't clobber a newer local reorder that landed while fetching.
        if (pendingIds.current) return;
        setCachedPassport(userId, passport);
        setData(passport);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      if (saveTimer.current) clearTimeout(saveTimer.current);
      // Flush pending save on unmount
      if (pendingIds.current?.length) {
        void chatRepo.reorderPassportCities(pendingIds.current).catch(() => {});
        pendingIds.current = null;
      }
    };
  }, [userId]);

  useEffect(() => {
    if (!adding) return;
    const q = query.trim();
    if (q.length < 2) {
      setHits([]);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const t = setTimeout(() => {
      void (async () => {
        try {
          const results = await searchPlaces(q, MAPBOX_TOKEN);
          if (!cancelled) setHits(results.slice(0, 6));
        } finally {
          if (!cancelled) setSearching(false);
        }
      })();
    }, 280);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query, adding]);

  const unlockedKeys = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of data?.unlocks ?? []) {
      map.set(u.countryKey, u.unlockedAt);
    }
    return map;
  }, [data?.unlocks]);

  const sortedBadges = useMemo(() => {
    const unlocked = PASSPORT_COUNTRIES.filter((c) => unlockedKeys.has(c.key)).sort(
      (a, b) => {
        const ta = unlockedKeys.get(a.key) ?? '';
        const tb = unlockedKeys.get(b.key) ?? '';
        return tb.localeCompare(ta);
      },
    );
    const locked = PASSPORT_COUNTRIES.filter((c) => !unlockedKeys.has(c.key));
    return [...unlocked, ...locked];
  }, [unlockedKeys]);

  const onMove = useCallback(
    (from: number, to: number) => {
      if (from === to || !isOwn) return;
      const current = citiesRef.current;
      if (from < 0 || from >= current.length || to < 0 || to >= current.length) {
        return;
      }
      const next = [...current];
      const [item] = next.splice(from, 1);
      if (!item) return;
      next.splice(to, 0, item);
      const reordered = next.map((c, i) => ({ ...c, sortOrder: i }));
      citiesRef.current = reordered;
      setData((d) => {
        const nextData = d ? { ...d, cities: reordered } : d;
        if (nextData) setCachedPassport(userId, nextData);
        return nextData;
      });
      persistOrder(reordered.map((c) => c.id));
    },
    [isOwn, userId, persistOrder],
  );

  const onAddPlace = async (place: PlaceSuggestion) => {
    try {
      await chatRepo.addPassportCity({
        cityName: place.cityName,
        countryName: place.countryName ?? '',
        latitude: place.latitude,
        longitude: place.longitude,
      });
      setAdding(false);
      setQuery('');
      setHits([]);
      const passport = await chatRepo.getPassport(userId);
      setCachedPassport(userId, passport);
      setData(passport);
    } catch {
      // keep sheet open
    }
  };

  if (loading && !data) {
    return (
      <View style={[styles.root, { width, minHeight: 280 }]}>
        <ActivityIndicator color={colors.programBlue} />
      </View>
    );
  }

  const badgeColW = (leftW - 8) / 2;

  // No nested ScrollViews — parent profile FlatList owns scrolling (avoids
  // drag/glitch wars that wiped the UI).
  return (
    <View style={[styles.root, { width }]}>
      <View style={{ width: leftW }}>
        <Text style={styles.colLabel}>Stamps</Text>
        <View style={styles.badgeWrap}>
          {sortedBadges.map((c) => {
            const unlocked = unlockedKeys.has(c.key);
            return (
              <View
                key={c.key}
                style={[styles.badgeCell, { width: badgeColW }]}
              >
                <CountryBadge country={c} unlocked={unlocked} size={48} />
                <Text
                  style={[styles.badgeName, !unlocked && styles.badgeNameOff]}
                  numberOfLines={1}
                >
                  {c.name}
                </Text>
              </View>
            );
          })}
        </View>
      </View>

      <View style={[styles.rightCol, { width: rightW }]}>
        <Text style={styles.colLabel}>Cities ranking</Text>
        {isOwn ? (
          <Text style={styles.rankHint}>
            Tap ↑ ↓, or hold ≡ and drag. Saves automatically.
          </Text>
        ) : null}
        {cities.map((city, i) => (
          <CityRankRow
            key={city.id}
            city={city}
            index={i}
            count={cities.length}
            isOwn={isOwn}
            onMove={onMove}
            onPress={() => {
              if (city.tripId) onOpenTrip?.(city.tripId);
            }}
          />
        ))}
        {Array.from({ length: PLACEHOLDER_SLOTS }).map((_, i) => (
          <View key={`ph-${i}`} style={styles.placeholderPill} />
        ))}

        {isOwn ? (
          adding ? (
            <View style={styles.addBox}>
              <View style={styles.searchRow}>
                <Ionicons name="search" size={16} color={colors.programBlue} />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search a city…"
                  placeholderTextColor={colors.textMuted}
                  value={query}
                  onChangeText={setQuery}
                  autoFocus
                />
                {searching ? (
                  <ActivityIndicator size="small" color={colors.openJoin} />
                ) : (
                  <Pressable onPress={() => setAdding(false)} hitSlop={8}>
                    <Ionicons name="close" size={18} color={colors.textMuted} />
                  </Pressable>
                )}
              </View>
              {hits.map((h) => (
                <Pressable
                  key={h.id}
                  style={styles.hitRow}
                  onPress={() => void onAddPlace(h)}
                >
                  <Ionicons name="location" size={14} color={colors.openJoin} />
                  <Text style={styles.hitText} numberOfLines={1}>
                    {h.cityName}
                    {h.countryName ? `, ${h.countryName}` : ''}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <View style={styles.addRowWrap}>
              {infoOpen ? (
                <View style={styles.infoPop}>
                  <View style={styles.infoPopHeader}>
                    <Text style={styles.infoPopTitle}>Cities ranking</Text>
                    <Pressable
                      onPress={() => setInfoOpen(false)}
                      hitSlop={8}
                      accessibilityLabel="Close"
                    >
                      <Ionicons
                        name="close"
                        size={16}
                        color={colors.textMuted}
                      />
                    </Pressable>
                  </View>
                  <Text style={styles.infoPopBody}>
                    Cities from locked-in trips show up here — your host city is
                    always included. Add more, then rank with ↑ ↓ or hold ≡ and
                    drag.
                  </Text>
                  <View style={styles.infoPopArrow} />
                </View>
              ) : null}
              <View style={styles.addRow}>
                <Pressable
                  style={styles.addBtn}
                  onPress={() => {
                    setInfoOpen(false);
                    setAdding(true);
                  }}
                >
                  <Ionicons name="add" size={18} color={colors.white} />
                  <Text style={styles.addBtnText}>Add city manually</Text>
                </Pressable>
                <Pressable
                  style={[styles.infoBtn, infoOpen && styles.infoBtnActive]}
                  hitSlop={8}
                  onPress={() => setInfoOpen((v) => !v)}
                  accessibilityLabel="How cities ranking works"
                >
                  <Ionicons
                    name={
                      infoOpen
                        ? 'information-circle'
                        : 'information-circle-outline'
                    }
                    size={22}
                    color={colors.programBlue}
                  />
                </Pressable>
              </View>
            </View>
          )
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 8,
    paddingTop: 8,
    paddingBottom: 32,
    minHeight: 360,
    alignItems: 'flex-start',
  },
  colLabel: {
    fontFamily: fonts.extraBold,
    fontSize: 11,
    color: colors.openJoin,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  rankHint: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textMuted,
    lineHeight: 15,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  badgeWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  badgeCell: {
    alignItems: 'center',
    marginBottom: 12,
    paddingHorizontal: 2,
  },
  badgeName: {
    marginTop: 4,
    fontFamily: fonts.bold,
    fontSize: 9,
    color: colors.black,
    textAlign: 'center',
    width: '100%',
  },
  badgeNameOff: { color: colors.textMuted },
  rightCol: { flexShrink: 0 },
  cityRow: {
    height: ROW_H,
    marginBottom: GAP,
    justifyContent: 'center',
  },
  cityPill: {
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: 'rgba(23,88,100,0.12)',
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 10,
    paddingRight: 4,
    gap: 4,
  },
  cityMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
  },
  rankNum: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.textMuted,
    width: 16,
    textAlign: 'center',
  },
  cityName: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.black,
  },
  rankActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  chevBtn: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: colors.brandMint,
  },
  chevBtnOff: { opacity: 0.35 },
  dragHandle: {
    width: 32,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderPill: {
    height: 42,
    borderRadius: 21,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#D5DCE8',
    backgroundColor: 'rgba(247,250,255,0.8)',
    marginBottom: GAP,
  },
  addRowWrap: {
    marginTop: 8,
    position: 'relative',
    zIndex: 5,
  },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  addBtn: {
    flex: 1,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.programBlue,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
  },
  addBtnText: {
    fontFamily: fonts.extraBold,
    color: colors.white,
    fontSize: 12,
  },
  infoBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.brandMint,
  },
  infoBtnActive: {
    backgroundColor: '#D6E4FF',
  },
  infoPop: {
    marginBottom: 10,
    backgroundColor: colors.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(23,88,100,0.14)',
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 12,
  },
  infoPopHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  infoPopTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 13,
    color: colors.programBlue,
  },
  infoPopBody: {
    fontFamily: fonts.regular,
    fontSize: 12,
    lineHeight: 17,
    color: colors.black,
  },
  infoPopArrow: {
    position: 'absolute',
    right: 12,
    bottom: -6,
    width: 12,
    height: 12,
    backgroundColor: colors.white,
    borderRightWidth: 1,
    borderBottomWidth: 1,
    borderColor: 'rgba(23,88,100,0.14)',
    transform: [{ rotate: '45deg' }],
  },
  addBox: {
    marginTop: 8,
    backgroundColor: colors.white,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(23,88,100,0.1)',
    padding: 8,
    gap: 6,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.brandMint,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: Platform.OS === 'web' ? 8 : 6,
  },
  searchInput: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.black,
  },
  hitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  hitText: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.black,
  },
});
