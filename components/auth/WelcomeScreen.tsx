import React, { useEffect, useState } from 'react';
import {
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { BRAND_TEAL, colors, fonts } from '../../constants/theme';
import { usePhoneTopPad } from '../../lib/layout/safeArea';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/** Transparent-friendly wordmark (store builds). Avoid full-bleed teal logo plates. */
const LOGO = require('../../assets/auth/welcome-logo.png');
/** Map preview collage — must stay visible behind the pills. */
const MAP_SHOT = require('../../assets/auth/welcome-map-figma.png');
/** Figma 203:178 arrow — tinted white at render */
const ARROW = require('../../assets/auth/welcome-arrow-fresh.png');

/** Figma frame 202:124 */
const FIGMA_W = 375;
const FIGMA_H = 812;

interface WelcomeScreenProps {
  onCreateAccount: () => void;
  onContinueAsGuest?: () => void;
  onLogin: () => void;
}

type PillSpec = {
  key: string;
  label: string;
  rotate: string;
  /** Figma Y of pill top */
  top: number;
  left: number;
  width: number;
  delay: number;
  icon?: 'people' | 'camera' | 'plane';
  everChip?: boolean;
};

/**
 * Exact Figma 202:124 pill tops (metadata). Slight +16px lower than raw
 * so more map/bubbles show above, without burying the semester pill.
 */
const PILL_NUDGE = 16;
/** Extra drop for people / photos / trips (semester is placed vs footer). */
const FEATURE_PILL_DROP = 20;
const PILLS: PillSpec[] = [
  {
    key: 'people',
    label: 'find your people abroad',
    rotate: '-5.4deg',
    top: 444 + PILL_NUDGE + FEATURE_PILL_DROP,
    left: 12,
    width: 295,
    delay: 80,
    icon: 'people',
  },
  {
    key: 'photos',
    label: 'post photos',
    rotate: '-3.95deg',
    top: 498 + PILL_NUDGE + FEATURE_PILL_DROP,
    left: 17,
    width: 175,
    delay: 160,
    icon: 'camera',
  },
  {
    key: 'trips',
    label: 'plan trips',
    rotate: '2.42deg',
    top: 486 + PILL_NUDGE + FEATURE_PILL_DROP,
    left: 206,
    width: 160,
    delay: 220,
    icon: 'plane',
  },
  {
    key: 'semester',
    label: 'make this your best semester',
    rotate: '0deg',
    // Base top; runtime places it just above the join-community tagline.
    top: 552 + PILL_NUDGE,
    left: 12,
    // Longer than photos/trips so the full line + “ever” chip fits.
    width: 350,
    delay: 300,
    everChip: true,
  },
];

function PeopleIcon({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 33 33" fill="none">
      <Path
        d="M16.262 3.252C18.056 3.252 19.514 4.711 19.514 6.505C19.514 8.299 18.056 9.757 16.262 9.757C14.468 9.757 13.01 8.299 13.01 6.505C13.01 4.711 14.468 3.252 16.262 3.252ZM21.141 19.108C21.141 20.378 20.495 21.496 19.514 22.152V26.832C19.514 28.179 18.422 29.272 17.075 29.272H15.449C14.102 29.272 13.01 28.179 13.01 26.832V22.152C12.029 21.496 11.383 20.378 11.383 19.108V17.075C11.383 14.382 13.569 12.197 16.262 12.197C18.955 12.197 21.141 14.382 21.141 17.075V19.108ZM8.131 4.879C9.701 4.879 10.977 6.154 10.977 7.724C10.977 9.295 9.701 10.57 8.131 10.57C6.561 10.57 5.285 9.295 5.285 7.724C5.285 6.154 6.561 4.879 8.131 4.879ZM8.944 17.075V18.701C8.944 20.353 9.559 21.857 10.57 23.006V26.832C10.57 26.893 10.57 26.959 10.575 27.02C10.143 27.407 9.574 27.646 8.944 27.646H7.318C5.971 27.646 4.879 26.553 4.879 25.206V22.33C3.908 21.771 3.252 20.719 3.252 19.514V17.888C3.252 15.195 5.438 13.01 8.131 13.01C8.776 13.01 9.391 13.137 9.955 13.36C9.315 14.448 8.944 15.718 8.944 17.075ZM21.954 26.832V23.006C22.965 21.862 23.58 20.353 23.58 18.701V17.075C23.58 15.718 23.209 14.453 22.569 13.36C23.133 13.132 23.748 13.01 24.393 13.01C27.086 13.01 29.272 15.195 29.272 17.888V19.514C29.272 20.719 28.616 21.771 27.646 22.33V25.206C27.646 26.553 26.553 27.646 25.206 27.646H23.58C22.955 27.646 22.381 27.412 21.949 27.02C21.949 26.959 21.954 26.893 21.954 26.832ZM24.393 4.879C25.963 4.879 27.239 6.154 27.239 7.724C27.239 9.295 25.963 10.57 24.393 10.57C22.823 10.57 21.547 9.295 21.547 7.724C21.547 6.154 22.823 4.879 24.393 4.879Z"
        fill={BRAND_TEAL}
      />
    </Svg>
  );
}

function CameraIcon({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M9.4 4.5L8.2 6.2H5.5C4.12 6.2 3 7.32 3 8.7V17.3C3 18.68 4.12 19.8 5.5 19.8H18.5C19.88 19.8 21 18.68 21 17.3V8.7C21 7.32 19.88 6.2 18.5 6.2H15.8L14.6 4.5H9.4ZM12 17.1C9.68 17.1 7.8 15.22 7.8 12.9C7.8 10.58 9.68 8.7 12 8.7C14.32 8.7 16.2 10.58 16.2 12.9C16.2 15.22 14.32 17.1 12 17.1Z"
        fill={BRAND_TEAL}
      />
    </Svg>
  );
}

function FallingPill({
  spec,
  sx,
  sy,
  st,
}: {
  spec: PillSpec;
  sx: number;
  sy: number;
  st: number;
}) {
  const ty = useSharedValue(-Math.max(220, 360 * sy));
  const opacity = useSharedValue(0);
  const scale = useSharedValue(0.92);

  useEffect(() => {
    ty.value = withDelay(
      spec.delay,
      withSpring(0, { damping: 16, stiffness: 140, mass: 0.9 }),
    );
    opacity.value = withDelay(
      spec.delay,
      withTiming(1, { duration: 320, easing: Easing.out(Easing.cubic) }),
    );
    scale.value = withDelay(
      spec.delay,
      withSpring(1, { damping: 14, stiffness: 160 }),
    );
  }, [opacity, scale, spec.delay, sy, ty]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: ty.value },
      { scale: scale.value },
      { rotate: spec.rotate },
    ],
    opacity: opacity.value,
  }));

  const fontSize = 18 * st;
  const iconSize =
    spec.icon === 'people' ? 22 * st : spec.icon === 'plane' ? 20 * st : 24 * st;

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.pillWrap,
        {
          top: spec.top * sy,
          left: spec.left * sx,
          width: spec.width * sx,
          height: 44 * sy,
          // Semester sits above map fades / footer shadow so it isn’t muted.
          zIndex: spec.everChip ? 6 : spec.key === 'photos' ? 5 : 3,
        },
        animStyle,
      ]}
    >
      <View style={styles.pill}>
        {spec.icon === 'people' ? <PeopleIcon size={iconSize} /> : null}
        {spec.icon === 'camera' ? <CameraIcon size={iconSize} /> : null}
        {spec.icon === 'plane' ? (
          <Ionicons name="airplane" size={iconSize} color={BRAND_TEAL} />
        ) : null}
        {spec.everChip ? (
          <View style={styles.semesterRow}>
            <Text
              style={[
                styles.pillText,
                { fontSize, lineHeight: fontSize, textShadowRadius: 3 },
              ]}
              numberOfLines={1}
            >
              make this your best semester{' '}
            </Text>
            <View style={styles.everChip}>
              <Text
                style={[styles.everText, { fontSize, lineHeight: fontSize }]}
              >
                ever
              </Text>
            </View>
          </View>
        ) : (
          <Text
            style={[
              styles.pillText,
              { fontSize, lineHeight: fontSize, textShadowRadius: 3 },
            ]}
            numberOfLines={1}
          >
            {spec.label}
          </Text>
        )}
      </View>
    </Animated.View>
  );
}

/**
 * Welcome matched to Figma 202:124 — teal seam gradients, falling pills, CTAs.
 */
export function WelcomeScreen({
  onCreateAccount,
  onContinueAsGuest,
  onLogin,
}: WelcomeScreenProps) {
  const topPad = usePhoneTopPad(0);
  const insets = useSafeAreaInsets();
  const [size, setSize] = useState({ w: FIGMA_W, h: FIGMA_H });

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setSize({ w: width, h: height });
    }
  };

  const sx = size.w / FIGMA_W;
  const sy = size.h / FIGMA_H;
  const st = Math.min(sx, sy);

  // Guest adds a third CTA — pin footer to the bottom so nothing gets clipped.
  const hasGuestCta = Boolean(onContinueAsGuest);
  const pillLift = hasGuestCta ? -48 : -8;
  const btnW = 295 * sx;
  const btnH = Math.max(40, 42 * sy);
  const sideInset = 40 * sx;
  const footerPadBottom = Math.max(insets.bottom, 8) + 8 * sy;
  // Approximate 3-button footer height so map/fade clear the CTAs.
  const guestFooterH =
    16 * sy + // tagline
    btnH * 3 +
    10 * sy * 3 +
    footerPadBottom +
    28 * sy;
  const footerStartY = hasGuestCta
    ? Math.max(430, (size.h - guestFooterH) / sy)
    : 548;

  // Figma: header 84, map under header → footer, footer from footerStartY
  const topBarH = Math.max(84 * sy, topPad + 51 * sy + 4);
  const footerTop = footerStartY * sy;
  const footerH = Math.max(0, size.h - footerTop);
  // Keep a large map band so the Paris preview is always visible (not covered by teal).
  const mapTop = Math.max(64 * sy, topBarH * 0.55);
  const mapBottom = hasGuestCta
    ? Math.max(footerTop, size.h - guestFooterH * sy + 24 * sy)
    : footerTop;
  const mapH = Math.max(220, mapBottom - mapTop + 8);
  const fadeH = 48 * sy;

  return (
    <View style={styles.root} onLayout={onLayout}>
      <StatusBar style="light" />

      <Image
        source={MAP_SHOT}
        style={[
          styles.map,
          {
            top: mapTop,
            left: -4,
            width: size.w + 8,
            height: mapH,
          },
        ]}
        resizeMode="cover"
        accessibilityLabel="Abroadster map preview"
      />

      {/* Soft teal fade from header into map — keep map readable */}
      <LinearGradient
        pointerEvents="none"
        colors={[
          BRAND_TEAL,
          'rgba(23,88,100,0.55)',
          'rgba(23,88,100,0)',
        ]}
        locations={[0, 0.45, 1]}
        style={[
          styles.fade,
          {
            top: topBarH - 2,
            height: fadeH,
            zIndex: 2,
          },
        ]}
      />

      {/* Soft teal fade from map into footer */}
      <LinearGradient
        pointerEvents="none"
        colors={[
          'rgba(23,88,100,0)',
          'rgba(23,88,100,0.55)',
          BRAND_TEAL,
        ]}
        locations={[0, 0.55, 1]}
        style={[
          styles.fade,
          {
            top: mapTop + mapH - fadeH,
            height: fadeH,
            zIndex: 2,
          },
        ]}
      />

      <View
        style={[
          styles.topBar,
          { height: topBarH, paddingTop: topPad },
          Platform.OS === 'web'
            ? styles.topBarShadowWeb
            : styles.topBarShadowNative,
        ]}
      >
        <View style={styles.logoSlot}>
          <Image
            source={LOGO}
            style={{
              width: 162 * sx,
              height: 51 * sy,
              backgroundColor: 'transparent',
            }}
            resizeMode="contain"
          />
        </View>
      </View>

      {/* Feature pills — semester sits straight, just above join-community */}
      {PILLS.map((pill) => {
        const extra = !hasGuestCta
          ? 0
          : pill.key === 'people'
            ? -10
            : pill.key === 'photos'
              ? 8
              : pill.key === 'trips'
                ? 6
                : 0;
        // Straight pill parked just above the “join our community” tagline.
        const top =
          pill.key === 'semester'
            ? footerStartY - 32
            : pill.top + pillLift + extra;
        return (
          <FallingPill
            key={pill.key}
            spec={{ ...pill, top }}
            sx={sx}
            sy={sy}
            st={st}
          />
        );
      })}

      <View
        style={[
          styles.footer,
          hasGuestCta
            ? {
                top: undefined,
                bottom: 0,
                height: undefined,
                paddingTop: 12 * sy,
                paddingBottom: footerPadBottom,
                paddingHorizontal: sideInset,
              }
            : {
                top: footerTop,
                height: footerH,
                paddingHorizontal: sideInset,
                paddingBottom: footerPadBottom,
                paddingTop: 40 * sy,
              },
          Platform.OS === 'web'
            ? styles.footerShadowWeb
            : styles.footerShadowNative,
        ]}
      >
        <View style={styles.taglineRow}>
          <Text
            style={[
              styles.tagline,
              {
                fontSize: hasGuestCta ? 16 * st : 18 * st,
                lineHeight: hasGuestCta ? 16 * st : 18 * st,
                width: 320 * sx,
              },
            ]}
          >
            join our community for free
          </Text>
          <Image
            source={ARROW}
            style={{
              position: 'absolute',
              right: -8 * sx,
              top: -2 * sy,
              width: 44 * sx,
              height: 44 * sy,
              tintColor: '#FFFFFF',
              transform: [{ rotate: '86.65deg' }, { scaleY: -1 }],
            }}
            resizeMode="contain"
          />
        </View>

        <Pressable
          onPress={onCreateAccount}
          accessibilityRole="button"
          accessibilityLabel="Create account"
          style={({ pressed }) => [
            styles.btnCreate,
            {
              width: btnW,
              height: btnH,
              marginTop: hasGuestCta ? 12 * sy : 22 * sy,
              borderRadius: 100,
            },
            pressed && styles.btnPressed,
          ]}
        >
          <Text
            style={[
              styles.btnCreateText,
              { fontSize: 13 * st, lineHeight: 18 * st },
            ]}
          >
            Create account
          </Text>
        </Pressable>

        <Pressable
          onPress={onLogin}
          accessibilityRole="button"
          accessibilityLabel="Log in"
          style={({ pressed }) => [
            styles.btnLoginOuter,
            {
              width: btnW,
              height: btnH,
              marginTop: hasGuestCta ? 10 * sy : 18 * sy,
              borderRadius: 100,
            },
            pressed && styles.btnPressed,
          ]}
        >
          {Platform.OS === 'web' ? (
            <View style={[styles.btnLoginGlass, styles.btnLoginGlassWeb]}>
              <Text
                style={[
                  styles.btnLoginText,
                  { fontSize: 13 * st, lineHeight: 18 * st },
                ]}
              >
                Log in
              </Text>
            </View>
          ) : (
            <BlurView intensity={36} tint="light" style={styles.btnLoginGlass}>
              <View style={styles.btnLoginTint}>
                <Text
                  style={[
                    styles.btnLoginText,
                    { fontSize: 13 * st, lineHeight: 18 * st },
                  ]}
                >
                  Log in
                </Text>
              </View>
            </BlurView>
          )}
        </Pressable>

        {onContinueAsGuest ? (
          <Pressable
            onPress={onContinueAsGuest}
            accessibilityRole="button"
            accessibilityLabel="Continue as guest"
            style={({ pressed }) => [
              styles.btnGuestOuter,
              {
                width: btnW,
                height: btnH,
                marginTop: 10 * sy,
                borderRadius: 100,
              },
              pressed && styles.btnPressed,
            ]}
          >
            <Text
              style={[
                styles.btnGuestText,
                { fontSize: 13 * st, lineHeight: 18 * st },
              ]}
            >
              Continue as guest
            </Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: BRAND_TEAL,
    overflow: 'hidden',
  },
  map: {
    position: 'absolute',
    zIndex: 0,
  },
  fade: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  topBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    backgroundColor: BRAND_TEAL,
    zIndex: 4,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  topBarShadowWeb: {
    boxShadow: '0px 20px 20px 0px #175864',
  } as object,
  topBarShadowNative: {
    shadowColor: BRAND_TEAL,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.55,
    shadowRadius: 14,
    elevation: 10,
  },
  logoSlot: {
    alignItems: 'center',
    justifyContent: 'center',
    flex: 1,
  },
  pillWrap: {
    position: 'absolute',
  },
  pill: {
    flex: 1,
    backgroundColor: colors.white,
    borderColor: BRAND_TEAL,
    borderWidth: 2,
    borderRadius: 100,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    gap: 6,
    shadowColor: BRAND_TEAL,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 10,
    elevation: 6,
  },
  pillText: {
    fontFamily: fonts.bold,
    color: BRAND_TEAL,
    textAlign: 'center',
    textShadowColor: 'rgba(23,88,100,0.6)',
    textShadowOffset: { width: 0, height: 0 },
  },
  semesterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'nowrap',
  },
  everChip: {
    backgroundColor: BRAND_TEAL,
    borderRadius: 100,
    paddingHorizontal: 10,
    paddingVertical: 2,
    marginLeft: 2,
  },
  everText: {
    fontFamily: fonts.bold,
    color: colors.white,
    textShadowColor: BRAND_TEAL,
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 4,
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    backgroundColor: BRAND_TEAL,
    zIndex: 4,
    alignItems: 'center',
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
  },
  footerShadowWeb: {
    boxShadow: '0px -20px 20px 0px #175864',
  } as object,
  footerShadowNative: {
    shadowColor: BRAND_TEAL,
    shadowOffset: { width: 0, height: -12 },
    shadowOpacity: 0.55,
    shadowRadius: 14,
    elevation: 10,
  },
  taglineRow: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  tagline: {
    fontFamily: fonts.regular,
    color: colors.white,
    textAlign: 'center',
  },
  btnCreate: {
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  btnCreateText: {
    fontFamily: fonts.bold,
    color: BRAND_TEAL,
    textAlign: 'center',
  },
  btnLoginOuter: {
    overflow: 'hidden',
  },
  btnLoginGlass: {
    flex: 1,
    borderRadius: 100,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: 'rgba(217,217,217,0.1)',
    borderWidth: 1.25,
    borderColor: 'rgba(255,255,255,0.55)',
  },
  btnLoginGlassWeb: {
    backdropFilter: 'blur(24px) saturate(180%)',
    WebkitBackdropFilter: 'blur(24px) saturate(180%)',
    backgroundColor: 'rgba(217,217,217,0.14)',
  } as object,
  btnLoginTint: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(217,217,217,0.08)',
    borderRadius: 100,
  },
  btnLoginText: {
    fontFamily: fonts.bold,
    color: colors.white,
    textAlign: 'center',
  },
  btnGuestOuter: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.25,
    borderColor: 'rgba(255,255,255,0.55)',
    backgroundColor: 'transparent',
  },
  btnGuestText: {
    fontFamily: fonts.bold,
    color: colors.white,
    textAlign: 'center',
  },
  btnPressed: {
    opacity: 0.92,
    transform: [{ scale: 0.985 }],
  },
});
