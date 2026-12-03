import React, { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../../constants/theme';
import { shortTripTitle } from '../../lib/geo';
import { defaultAvatarUrl, ensureImageUri, toImageUri } from '../../lib/images';
import type { ProgramPin, TripPin, UserProfile } from '../../data/types';
import { clusterFaceSlots, type MapCluster } from '../../lib/map/clusterPins';

/** Pack N faces inside a circle (matches GroupAvatar proportions). */
function stackFacePositions(
  count: number,
  size: number,
): { left: number; top: number; size: number }[] {
  if (count <= 1) return [{ left: 0, top: 0, size }];
  if (count === 2) {
    return [
      { left: size * 0.08, top: size * 0.18, size: size * 0.52 },
      { left: size * 0.42, top: size * 0.28, size: size * 0.46 },
    ];
  }
  if (count === 3) {
    return [
      { left: size * 0.14, top: size * 0.1, size: size * 0.47 },
      { left: size * 0.49, top: size * 0.4, size: size * 0.38 },
      { left: size * 0.2, top: size * 0.56, size: size * 0.33 },
    ];
  }
  return [
    { left: size * 0.06, top: size * 0.12, size: size * 0.42 },
    { left: size * 0.52, top: size * 0.08, size: size * 0.29 },
    { left: size * 0.52, top: size * 0.42, size: size * 0.38 },
    { left: size * 0.18, top: size * 0.58, size: size * 0.31 },
  ];
}

function PinCaption({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View style={styles.captionChip}>
      <Text style={styles.captionTitle} numberOfLines={1}>
        {title}
      </Text>
      {subtitle ? (
        <Text style={styles.captionSub} numberOfLines={1}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

/** Soft outer halo so Mapbox MarkerViews show colored glow. */
function GlowHalo({
  color,
  size,
  stronger,
}: {
  color: string;
  size: number;
  stronger?: boolean;
}) {
  const halo = size + (stronger ? 26 : 20);
  return (
    <View
      pointerEvents="none"
      style={[
        styles.glowHalo,
        {
          width: halo,
          height: halo,
          borderRadius: halo / 2,
          backgroundColor: color,
          opacity: stronger ? 0.5 : 0.38,
          left: (size - halo) / 2,
          top: (size - halo) / 2,
        },
      ]}
    />
  );
}

/** Figma-style circular person pin with caption chip. */
export function PersonPinView({
  person,
  selected,
  onPress,
  /** Find-friends city expand: avatar only so crowds stay readable. */
  compact = false,
}: {
  person: UserProfile;
  selected: boolean;
  onPress: () => void;
  compact?: boolean;
}) {
  const emphasize = Boolean(person.isCurrentUser) || selected;
  const size = emphasize ? 52 : compact ? 40 : 45;
  const glow = emphasize ? colors.brandTeal : colors.statusGreenGlow;
  const uri = useResolvedUri(
    person.avatar,
    person.fullName || person.firstName,
  );
  const showCaption = !compact || selected || Boolean(person.isCurrentUser);
  return (
    <Pressable onPress={onPress} style={styles.pinWrap} hitSlop={6}>
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <GlowHalo color={glow} size={size} />
        <View
          style={[
            styles.personRing,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              borderWidth: emphasize ? 3 : 2.5,
              borderColor: emphasize ? colors.brandTeal : colors.white,
              shadowColor: glow,
            },
            emphasize ? styles.personRingMe : styles.personRingGlow,
          ]}
        >
          <Image source={{ uri }} style={styles.pinImg} />
        </View>
      </View>
      {showCaption ? (
        <PinCaption
          title={person.isCurrentUser ? 'You' : person.firstName}
          subtitle={
            compact
              ? undefined
              : person.isCurrentUser
                ? person.hostCity || person.homeUniversity
                : person.homeUniversity
          }
        />
      ) : null}
    </Pressable>
  );
}

/** Stacked-avatar trip pin with status glow. */
export function TripPinView({
  trip,
  onPress,
}: {
  trip: TripPin;
  onPress: () => void;
}) {
  const size = 45;
  const glow =
    trip.status === 'past'
      ? colors.filterGray
      : trip.status === 'upcoming'
        ? colors.statusOrangeGlow
        : colors.statusYellowGlow;
  const title =
    shortTripTitle(trip.members.map((m) => m.firstName)) ||
    trip.destinationCity;
  const [uris, setUris] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const next: string[] = [];
      for (const m of trip.members.slice(0, 4)) {
        const uri =
          (await ensureImageUri(m.avatar as any)) ||
          toImageUri(m.avatar) ||
          defaultAvatarUrl(m.firstName);
        next.push(uri);
      }
      if (!cancelled) setUris(next);
    })().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [trip.members]);

  const positions = [
    { left: 3, top: 5, size: 21 },
    { left: 22, top: 14, size: 17 },
    { left: 8, top: 26, size: 15 },
    { left: 24, top: 4, size: 13 },
  ];

  return (
    <Pressable onPress={onPress} style={styles.pinWrap} hitSlop={6}>
      <View style={{ width: size, height: size }}>
        <GlowHalo color={glow} size={size} stronger={trip.status === 'past'} />
        <View
          style={[
            styles.personRing,
            styles.tripRing,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              shadowColor: glow,
            },
          ]}
        >
          {uris.length === 0 ? (
            <View
              style={[styles.pinImg, { backgroundColor: colors.groupAvatarBg }]}
            />
          ) : (
            uris.map((uri, i) => {
              const pos = positions[i] ?? positions[0];
              return (
                <Image
                  key={`${trip.id}-a-${i}`}
                  source={{ uri }}
                  style={{
                    position: 'absolute',
                    left: pos.left,
                    top: pos.top,
                    width: pos.size,
                    height: pos.size,
                    borderRadius: pos.size / 2,
                    borderWidth: 1,
                    borderColor: colors.white,
                  }}
                />
              );
            })
          )}
        </View>
      </View>
      <PinCaption title={title} subtitle={trip.destinationCity} />
    </Pressable>
  );
}

/** Circular program logo pin. */
export function ProgramPinView({
  program,
  onPress,
}: {
  program: ProgramPin;
  onPress: () => void;
}) {
  const size = 22;
  const letter = (program.shortName || program.name || '?').charAt(0);
  const logoUri = useOptionalImageUri(program.logo);
  const glow = colors.programBlue;
  return (
    <Pressable onPress={onPress} style={styles.pinWrap} hitSlop={6}>
      <View style={{ width: size, height: size }}>
        <GlowHalo color={glow} size={size} />
        <View
          style={[
            styles.personRing,
            styles.programRing,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              backgroundColor: program.accent || colors.programBlue,
              shadowColor: glow,
            },
          ]}
        >
          {logoUri ? (
            <Image source={{ uri: logoUri }} style={styles.pinImg} />
          ) : (
            <Text style={styles.programLetter}>{letter}</Text>
          )}
        </View>
      </View>
      <PinCaption
        title={program.shortName || program.name}
        subtitle={program.city}
      />
    </Pressable>
  );
}

/** Cluster of nearby pins — Bitmoji-style row when `crowdLayout`. */
export function ClusterPinView({
  cluster,
  onPress,
}: {
  cluster: MapCluster;
  onPress: () => void;
}) {
  const glow =
    cluster.glowKind === 'person'
      ? colors.statusGreenGlow
      : cluster.glowKind === 'upcoming'
        ? colors.statusOrangeGlow
        : cluster.glowKind === 'planning'
          ? colors.statusYellowGlow
          : cluster.glowKind === 'past'
            ? colors.filterGray
            : colors.programBlue;
  const maxFaces = cluster.crowdLayout ? 5 : 4;
  const slots = clusterFaceSlots(cluster.members, maxFaces);
  const faceKey = slots
    .map((s) => `${String(s.source ?? '')}:${s.name}`)
    .join('|');
  const [uris, setUris] = useState<string[]>(() =>
    slots.map((s) => defaultAvatarUrl(s.name)),
  );
  const totalPeople = cluster.members.filter((m) => m.kind === 'person').length;
  const overflow =
    cluster.crowdLayout && totalPeople > slots.length
      ? totalPeople - slots.length
      : 0;

  useEffect(() => {
    let cancelled = false;
    setUris(slots.map((s) => defaultAvatarUrl(s.name)));
    (async () => {
      const next: string[] = [];
      for (const slot of slots) {
        const uri =
          (await ensureImageUri(slot.source as any)) ||
          toImageUri(slot.source as any) ||
          defaultAvatarUrl(slot.name);
        next.push(uri || defaultAvatarUrl(slot.name));
      }
      if (!cancelled) setUris(next);
    })().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [cluster.id, faceKey]);

  if (cluster.crowdLayout) {
    const faceSize = 38;
    const overlap = 22;
    const shown = Math.max(uris.length, 1);
    const rowWidth =
      faceSize + (shown - 1) * (faceSize - overlap) + (overflow > 0 ? 28 : 0);
    return (
      <Pressable onPress={onPress} style={styles.pinWrap} hitSlop={6}>
        <View style={styles.crowdBase}>
          <View style={[styles.crowdRow, { width: rowWidth, height: faceSize + 6 }]}>
            {uris.map((uri, i) => (
              <View
                key={`${cluster.id}-crowd-${i}`}
                style={[
                  styles.crowdFace,
                  {
                    width: faceSize,
                    height: faceSize,
                    borderRadius: faceSize / 2,
                    marginLeft: i === 0 ? 0 : -overlap,
                    zIndex: shown - i,
                    borderColor: colors.white,
                    shadowColor: glow,
                  },
                ]}
              >
                <Image
                  source={{ uri }}
                  style={styles.pinImg}
                  onError={() => {
                    setUris((prev) => {
                      const copy = [...prev];
                      copy[i] = defaultAvatarUrl(slots[i]?.name || 'A');
                      return copy;
                    });
                  }}
                />
              </View>
            ))}
            {overflow > 0 ? (
              <View
                style={[
                  styles.crowdMore,
                  {
                    marginLeft: -overlap + 4,
                    zIndex: 0,
                  },
                ]}
              >
                <Text style={styles.crowdMoreText}>+{overflow}</Text>
              </View>
            ) : null}
          </View>
        </View>
        <PinCaption title={cluster.title} subtitle={cluster.subtitle} />
      </Pressable>
    );
  }

  const size = 52;
  const positions = stackFacePositions(Math.max(uris.length, 1), size);

  return (
    <Pressable onPress={onPress} style={styles.pinWrap} hitSlop={6}>
      <View style={{ width: size, height: size }}>
        <GlowHalo
          color={glow}
          size={size}
          stronger={cluster.glowKind === 'past'}
        />
        <View
          style={[
            styles.personRing,
            styles.tripRing,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              shadowColor: glow,
              backgroundColor:
                cluster.glowKind === 'program'
                  ? colors.programBlue
                  : colors.groupAvatarBg,
              overflow: 'hidden',
            },
          ]}
        >
          {uris.length <= 1 ? (
            <Image
              source={{ uri: uris[0] || defaultAvatarUrl(slots[0]?.name || 'A') }}
              style={styles.pinImg}
              onError={() => {
                setUris([defaultAvatarUrl(slots[0]?.name || 'A')]);
              }}
            />
          ) : (
            uris.map((uri, i) => {
              const pos = positions[i] ?? positions[0];
              return (
                <Image
                  key={`${cluster.id}-f-${i}`}
                  source={{ uri }}
                  onError={() => {
                    setUris((prev) => {
                      const copy = [...prev];
                      copy[i] = defaultAvatarUrl(slots[i]?.name || 'A');
                      return copy;
                    });
                  }}
                  style={{
                    position: 'absolute',
                    left: pos.left,
                    top: pos.top,
                    width: pos.size,
                    height: pos.size,
                    borderRadius: pos.size / 2,
                    borderWidth: 1.5,
                    borderColor: colors.white,
                  }}
                />
              );
            })
          )}
        </View>
      </View>
      <PinCaption title={cluster.title} subtitle={cluster.subtitle} />
    </Pressable>
  );
}

/** Teal GPS accuracy dot. */
export function GpsDotView() {
  return <View style={styles.gpsDot} />;
}

/** Red search result pin. */
export function SearchPinView({ label }: { label?: string }) {
  return (
    <View style={styles.searchWrap}>
      <View style={styles.searchPin} />
      {label ? <PinCaption title={label} /> : null}
    </View>
  );
}

function useResolvedUri(source: unknown, nameFallback: string): string {
  const [uri, setUri] = useState(() => {
    if (source == null || source === '') {
      return nameFallback ? defaultAvatarUrl(nameFallback) : '';
    }
    return (
      (typeof source === 'string' && source) ||
      toImageUri(source as any) ||
      (nameFallback ? defaultAvatarUrl(nameFallback) : '')
    );
  });
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (source == null || source === '') {
        if (!cancelled) {
          setUri(nameFallback ? defaultAvatarUrl(nameFallback) : '');
        }
        return;
      }
      const next =
        (await ensureImageUri(source as any)) ||
        toImageUri(source as any) ||
        (nameFallback ? defaultAvatarUrl(nameFallback) : '');
      if (!cancelled) setUri(next);
    })().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [source, nameFallback]);
  return uri;
}

function useOptionalImageUri(source: unknown): string {
  const [uri, setUri] = useState(() => {
    if (source == null || source === '') return '';
    return (
      (typeof source === 'string' && source) ||
      toImageUri(source as any) ||
      ''
    );
  });
  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (source == null || source === '') {
        if (!cancelled) setUri('');
        return;
      }
      const next =
        (await ensureImageUri(source as any)) ||
        toImageUri(source as any) ||
        '';
      if (!cancelled) setUri(next);
    })().catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [source]);
  return uri;
}

const styles = StyleSheet.create({
  pinWrap: {
    alignItems: 'center',
    maxWidth: 200,
  },
  crowdBase: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.55)',
  },
  crowdRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  crowdFace: {
    overflow: 'hidden',
    borderWidth: 2,
    backgroundColor: '#eee',
    shadowOpacity: 0.35,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  crowdMore: {
    minWidth: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.brandTeal,
    borderWidth: 2,
    borderColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  crowdMoreText: {
    color: colors.white,
    fontSize: 11,
    fontWeight: '800',
  },
  glowHalo: {
    position: 'absolute',
    zIndex: 0,
  },
  personRing: {
    overflow: 'hidden',
    backgroundColor: '#eee',
    borderWidth: 2.5,
    borderColor: colors.white,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.85,
    shadowRadius: 14,
    elevation: 8,
    zIndex: 1,
  },
  personRingGlow: {
    shadowOpacity: 0.9,
    shadowRadius: 16,
  },
  personRingMe: {
    shadowOpacity: 0.85,
    shadowRadius: 18,
  },
  tripRing: {
    overflow: 'hidden',
    backgroundColor: colors.groupAvatarBg,
    shadowOpacity: 0.9,
    shadowRadius: 16,
  },
  programRing: {
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    borderColor: colors.white,
    shadowOpacity: 0.85,
    shadowRadius: 16,
  },
  pinImg: {
    width: '100%',
    height: '100%',
  },
  programLetter: {
    color: colors.white,
    fontWeight: '800',
    fontSize: 13,
  },
  captionChip: {
    marginTop: 4,
    backgroundColor: colors.white,
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 2,
    maxWidth: 92,
    alignSelf: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.22,
    shadowRadius: 2,
    elevation: 3,
  },
  captionTitle: {
    fontSize: 10,
    fontWeight: '800',
    color: '#000',
    textAlign: 'center',
  },
  captionSub: {
    fontSize: 8,
    fontWeight: '600',
    color: '#555',
    textAlign: 'center',
    marginTop: 1,
  },
  gpsDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: colors.brandTeal,
    borderWidth: 3,
    borderColor: colors.white,
    shadowColor: colors.brandTeal,
    shadowOpacity: 0.5,
    shadowRadius: 6,
    elevation: 4,
  },
  searchWrap: { alignItems: 'center' },
  searchPin: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#E53935',
    borderWidth: 2.5,
    borderColor: colors.white,
  },
});
