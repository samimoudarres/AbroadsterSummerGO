import React, { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { colors, fonts } from '../../constants/theme';
import { SEMESTER_OPTIONS } from '../../constants/semesters';
import type { MapLayerFilter, MapStyleMode } from '../../data/types';
import { mapLayerFiltersHas } from '../../lib/map/layerFilterStorage';

const CONTROL_TEAL = colors.openJoin;

/** Europe overview camera used after picking a Find friends semester. */
export const FIND_FRIENDS_EUROPE_CAMERA = {
  latitude: 48.2,
  longitude: 10.2,
  zoom: 3.55,
};

interface MapControlsProps {
  topInset?: number;
  styleMode: MapStyleMode;
  layerFilters: MapLayerFilter[];
  showLayerMenu: boolean;
  showFindFriendsMenu: boolean;
  findFriendsSemester: string | null;
  showFindFriendsTip?: boolean;
  onToggleStyle: () => void;
  onToggleLayerMenu: () => void;
  onToggleFindFriendsMenu: () => void;
  onToggleLayer: (layer: MapLayerFilter) => void;
  onSelectFindFriendsSemester: (semester: string | null) => void;
  onDismissFindFriendsTip?: () => void;
  /** Close open menus (map tap / outside tap). */
  onDismissMenus?: () => void;
  onRecenter: () => void;
  onCreateTrip: () => void;
}

const LAYERS: { id: MapLayerFilter; label: string }[] = [
  { id: 'here', label: 'Friends currently here' },
  { id: 'trips', label: 'Trips' },
];

export function MapControls({
  topInset = 56,
  styleMode,
  layerFilters,
  showLayerMenu,
  showFindFriendsMenu,
  findFriendsSemester,
  showFindFriendsTip = false,
  onToggleStyle,
  onToggleLayerMenu,
  onToggleFindFriendsMenu,
  onToggleLayer,
  onSelectFindFriendsSemester,
  onDismissFindFriendsTip,
  onDismissMenus,
  onRecenter,
  onCreateTrip,
}: MapControlsProps) {
  const findFriendsActive = Boolean(findFriendsSemester);
  const tipBounce = useSharedValue(0);
  const menuOpen = showFindFriendsMenu || showLayerMenu;

  useEffect(() => {
    if (!showFindFriendsTip || showFindFriendsMenu) return;
    tipBounce.value = withRepeat(
      withSequence(
        withTiming(-7, { duration: 520, easing: Easing.inOut(Easing.quad) }),
        withTiming(0, { duration: 520, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      false,
    );
  }, [showFindFriendsTip, showFindFriendsMenu, tipBounce]);

  const tipAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: tipBounce.value }],
  }));

  return (
    <>
      {menuOpen ? (
        <Pressable
          style={styles.menuDismiss}
          onPress={() => onDismissMenus?.()}
          accessibilityLabel="Dismiss map menu"
        />
      ) : null}
      <View style={[styles.topRight, { top: topInset }]} pointerEvents="box-none">
        <View style={styles.findFriendsSlot} pointerEvents="box-none">
          {showFindFriendsTip && !showFindFriendsMenu ? (
            <Animated.View style={[styles.tipWrap, tipAnimStyle]}>
              <Pressable
                onPress={() => {
                  onDismissFindFriendsTip?.();
                  onToggleFindFriendsMenu();
                }}
                style={styles.tipBubble}
              >
                <View style={styles.tipGlow} />
                <Text style={styles.tipText} numberOfLines={2}>
                  Find friends by semester
                </Text>
                <View style={styles.tipArrow} />
              </Pressable>
            </Animated.View>
          ) : null}
          <Pressable
            style={[
              styles.roundBtn,
              styles.findFriendsBtn,
              findFriendsActive && styles.findFriendsBtnActive,
            ]}
            onPress={() => {
              onDismissFindFriendsTip?.();
              onToggleFindFriendsMenu();
            }}
            hitSlop={8}
            accessibilityLabel="Find friends"
          >
            <MaterialIcons name="person-search" size={22} color={colors.white} />
          </Pressable>
        </View>

        <Pressable
          style={styles.roundBtn}
          onPress={onToggleLayerMenu}
          hitSlop={8}
          accessibilityLabel="Map filters"
        >
          <MaterialIcons name="tune" size={22} color={CONTROL_TEAL} />
        </Pressable>
        <Pressable style={styles.roundBtn} onPress={onRecenter} hitSlop={8}>
          <MaterialIcons name="my-location" size={20} color={CONTROL_TEAL} />
        </Pressable>
        <Pressable style={styles.roundBtn} onPress={onToggleStyle} hitSlop={8}>
          <MaterialIcons
            name={styleMode === 'regular' ? 'satellite' : 'map'}
            size={20}
            color={CONTROL_TEAL}
          />
        </Pressable>
        <Pressable
          style={[styles.roundBtn, styles.createBtn]}
          onPress={onCreateTrip}
          hitSlop={8}
        >
          <MaterialIcons name="add" size={26} color={colors.white} />
        </Pressable>
      </View>

      {showFindFriendsMenu ? (
        <View style={[styles.menu, styles.semesterMenu, { top: topInset }]}>
          <Text style={styles.menuTitle}>Find friends</Text>
          <Text style={styles.menuHint}>
            Everyone studying abroad that semester, pinned at their program city
          </Text>
          {findFriendsSemester ? (
            <Pressable
              style={styles.clearRow}
              onPress={() => onSelectFindFriendsSemester(null)}
            >
              <Text style={styles.clearText}>Clear filter</Text>
            </Pressable>
          ) : null}
          <ScrollView style={styles.semesterList} nestedScrollEnabled>
            {SEMESTER_OPTIONS.map((sem) => {
              const active = findFriendsSemester === sem;
              return (
                <Pressable
                  key={sem}
                  style={styles.menuRow}
                  onPress={() => onSelectFindFriendsSemester(sem)}
                >
                  <Text style={styles.menuCheck}>{active ? '✓' : ''}</Text>
                  <Text style={[styles.menuLabel, active && styles.menuLabelOn]}>
                    {sem}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {showLayerMenu ? (
        <View style={[styles.menu, { top: topInset + 52 }]}>
          <Text style={styles.menuTitle}>Map filters</Text>
          {LAYERS.map((layer) => {
            const active =
              !findFriendsActive && mapLayerFiltersHas(layerFilters, layer.id);
            return (
              <Pressable
                key={layer.id}
                style={styles.menuRow}
                onPress={() => onToggleLayer(layer.id)}
              >
                <Text style={styles.menuCheck}>{active ? '✓' : ''}</Text>
                <Text style={[styles.menuLabel, active && styles.menuLabelOn]}>
                  {layer.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  menuDismiss: {
    ...StyleSheet.absoluteFill,
    zIndex: 18,
  },
  topRight: {
    position: 'absolute',
    right: 12,
    gap: 10,
    zIndex: 20,
    alignItems: 'flex-end',
  },
  findFriendsSlot: {
    position: 'relative',
    alignItems: 'flex-end',
    zIndex: 22,
  },
  roundBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  roundBtnOn: {
    backgroundColor: CONTROL_TEAL,
  },
  findFriendsBtn: {
    backgroundColor: colors.brandTeal,
    shadowColor: colors.brandTeal,
    shadowOpacity: 0.35,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  findFriendsBtnActive: {
    backgroundColor: '#0F3F48',
  },
  createBtn: {
    backgroundColor: colors.brandCoral,
    shadowOpacity: 0.25,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 6,
  },
  tipWrap: {
    position: 'absolute',
    right: 48,
    // Sit beside the teal Find friends button (not the filter below).
    top: 0,
    zIndex: 30,
    width: 168,
  },
  tipBubble: {
    backgroundColor: CONTROL_TEAL,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    width: 168,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 5,
  },
  tipGlow: {
    ...StyleSheet.absoluteFill,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  tipText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    lineHeight: 15,
    color: colors.white,
    textAlign: 'center',
    flexShrink: 1,
  },
  tipArrow: {
    position: 'absolute',
    right: -6,
    top: 14,
    width: 12,
    height: 12,
    backgroundColor: CONTROL_TEAL,
    transform: [{ rotate: '45deg' }],
  },
  menu: {
    position: 'absolute',
    right: 12,
    width: 220,
    backgroundColor: colors.white,
    borderRadius: 16,
    padding: 12,
    zIndex: 25,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  semesterMenu: {
    maxHeight: 380,
  },
  menuTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 14,
    marginBottom: 6,
    color: colors.black,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    gap: 6,
  },
  menuCheck: {
    width: 18,
    fontFamily: fonts.bold,
    color: colors.programBlue,
  },
  menuLabel: {
    fontFamily: fonts.regular,
    fontSize: 13,
    color: colors.black,
    flexShrink: 1,
  },
  menuLabelOn: {
    fontFamily: fonts.bold,
  },
  menuHint: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textMuted,
    marginBottom: 6,
    lineHeight: 15,
  },
  clearRow: {
    paddingVertical: 6,
    marginBottom: 2,
  },
  clearText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.brandCoral,
  },
  semesterList: {
    maxHeight: 280,
  },
});
