import React, { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  DEFAULT_CENTER,
  getMapStyle,
  hasMapboxToken,
  MAPBOX_TOKEN,
} from '../../lib/mapConfig';
import { clusterMapPins, type ClusterGlowKind } from '../../lib/map/clusterPins';
import { colors } from '../../constants/theme';
import type {
  ImageSource,
  ProgramPin,
  TripPin,
  UserProfile,
} from '../../data/types';
import type { AbroadsterMapProps } from './mapTypes';

export type { AbroadsterMapProps } from './mapTypes';

async function ensureMapCss() {
  const id = hasMapboxToken ? 'mapbox-gl-css' : 'maplibre-gl-css';
  if (!document.getElementById(id)) {
    const link = document.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href = hasMapboxToken
      ? 'https://api.mapbox.com/mapbox-gl-js/v3.15.0/mapbox-gl.css'
      : 'https://unpkg.com/maplibre-gl@5.21.1/dist/maplibre-gl.css';
    document.head.appendChild(link);
    await new Promise<void>((resolve) => {
      link.onload = () => resolve();
      link.onerror = () => resolve();
      setTimeout(() => resolve(), 600);
    });
  }

  // Let liquid-glass pin glows paint past the marker box (default clips)
  if (!document.getElementById('abroadster-marker-overflow')) {
    const style = document.createElement('style');
    style.id = 'abroadster-marker-overflow';
    style.textContent = `
      .mapboxgl-marker, .maplibregl-marker {
        overflow: visible !important;
      }
    `;
    document.head.appendChild(style);
  }
}

/** Soft pin aura — kept subtle so clusters don't form a neon cloud */
function liquidGlassGlow(color: string): string {
  return `0px 0px 12px 2px ${color}99, 0px 2px 6px rgba(0,0,0,0.14)`;
}

function preparePinWrap(wrap: HTMLDivElement) {
  wrap.style.display = 'flex';
  wrap.style.flexDirection = 'column';
  wrap.style.alignItems = 'center';
  wrap.style.width = 'max-content';
  wrap.style.cursor = 'pointer';
  wrap.style.overflow = 'visible';
  // Room for glow so Mapbox/MapLibre don't hard-clip it
  wrap.style.padding = '14px';
  wrap.style.margin = '-14px';
  wrap.style.boxSizing = 'content-box';
}

async function waitForSize(el: HTMLElement): Promise<void> {
  for (let i = 0; i < 50; i++) {
    if (el.clientWidth > 20 && el.clientHeight > 20) return;
    await new Promise((r) => setTimeout(r, 40));
  }
}

function glowForKind(kind: ClusterGlowKind): string {
  if (kind === 'upcoming') return colors.statusOrangeGlow;
  if (kind === 'planning') return colors.statusYellowGlow;
  if (kind === 'past') return colors.filterGray;
  if (kind === 'program') return colors.programBlue;
  return colors.statusGreenGlow;
}

export default function AbroadsterMap({
  styleMode,
  people,
  trips,
  programs,
  onRegionChange,
  onPersonPress,
  onTripPress,
  onProgramPress,
  onClusterPress,
  flyTo,
  userLocation,
  searchPin,
  mapActive = true,
  selectedPersonId = null,
  onMapPress,
  looseClustering = false,
}: AbroadsterMapProps) {
  const mapNodeRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const markersByKeyRef = useRef<Map<string, { marker: any; sig: string }>>(
    new Map(),
  );
  const markerLibRef = useRef<any>(null);
  const onRegionChangeRef = useRef(onRegionChange);
  const onMapPressRef = useRef(onMapPress);
  const callbacksRef = useRef({
    onPersonPress,
    onTripPress,
    onProgramPress,
    onClusterPress,
  });
  const styleModeRef = useRef(styleMode);
  styleModeRef.current = styleMode;
  const pendingFlyToRef = useRef(flyTo ?? null);
  pendingFlyToRef.current = flyTo ?? null;

  useEffect(() => {
    onRegionChangeRef.current = onRegionChange;
    onMapPressRef.current = onMapPress;
    callbacksRef.current = {
      onPersonPress,
      onTripPress,
      onProgramPress,
      onClusterPress,
    };
  });

  useEffect(() => {
    let cancelled = false;
    let ro: ResizeObserver | null = null;

    async function init() {
      try {
        await ensureMapCss();
        const el = mapNodeRef.current;
        if (!el || cancelled) return;

        el.style.position = 'absolute';
        el.style.inset = '0px';
        el.style.width = '100%';
        el.style.height = '100%';

        await waitForSize(el);
        if (cancelled) return;

        let GL: any;
        let MarkerClass: any;

        if (hasMapboxToken) {
          const mapboxgl = await import('mapbox-gl');
          GL = mapboxgl.default;
          GL.accessToken = MAPBOX_TOKEN;
          MarkerClass = mapboxgl.Marker;
        } else {
          const maplibregl = await import('maplibre-gl');
          GL = maplibregl.default;
          MarkerClass = maplibregl.Marker;
        }

        if (cancelled) return;
        markerLibRef.current = MarkerClass;

        // Prefer a pending flyTo (host city) over the Paris default on first paint.
        const boot = pendingFlyToRef.current;
        const map = new GL.Map({
          container: el,
          style: getMapStyle(styleModeRef.current),
          center: boot
            ? [boot.longitude, boot.latitude]
            : [DEFAULT_CENTER.longitude, DEFAULT_CENTER.latitude],
          zoom: boot?.zoom ?? DEFAULT_CENTER.zoom,
          attributionControl: false,
        });

        map.addControl(new GL.AttributionControl({ compact: true }), 'bottom-left');
        mapRef.current = map;

        const emitRegion = () => {
          if (!mapRef.current) return;
          const c = map.getCenter();
          const b = map.getBounds();
          onRegionChangeRef.current(
            { latitude: c.lat, longitude: c.lng },
            {
              west: b.getWest(),
              south: b.getSouth(),
              east: b.getEast(),
              north: b.getNorth(),
            },
            map.getZoom(),
          );
        };

        map.on('load', () => {
          map.resize();
          const pending = pendingFlyToRef.current;
          if (pending) {
            map.jumpTo({
              center: [pending.longitude, pending.latitude],
              zoom: pending.zoom ?? 13.5,
            });
          }
          emitRegion();
        });
        map.on('moveend', emitRegion);
        map.on('click', () => {
          onMapPressRef.current?.();
        });
        map.on('error', (e: any) => {
          console.error('Mapbox/MapLibre error', e?.error || e);
        });

        ro = new ResizeObserver(() => map.resize());
        ro.observe(el);
      } catch (err) {
        console.error('Map init failed', err);
      }
    }

    init();

    return () => {
      cancelled = true;
      ro?.disconnect();
      markersByKeyRef.current.forEach((entry) => entry.marker.remove());
      markersByKeyRef.current.clear();
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const apply = () => {
      map.setStyle(getMapStyle(styleMode));
      map.once('style.load', () => map.resize());
    };
    if (map.isStyleLoaded?.() || map.loaded()) apply();
    else map.once('load', apply);
  }, [styleMode]);

  // Hold flyTo until the map exists — login often centers before Mapbox finishes init.
  useEffect(() => {
    pendingFlyToRef.current = flyTo ?? null;
    if (!flyTo) return;
    const map = mapRef.current;
    if (!map) return;
    const run = () => {
      map.flyTo({
        center: [flyTo.longitude, flyTo.latitude],
        zoom: flyTo.zoom ?? 13.5,
        essential: true,
        duration: 1200,
      });
    };
    if (map.loaded?.() || map.isStyleLoaded?.()) run();
    else map.once('load', run);
  }, [flyTo]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || typeof document === 'undefined') return;
    // Keep existing markers when tab is hidden — skip work, no teardown flicker
    if (!mapActive) return;
    let cancelled = false;

    async function renderMarkers() {
      const MarkerClass = markerLibRef.current;
      if (!MarkerClass || cancelled || !mapRef.current) return;

      const { ensureImageUri } = await import('../../lib/images');
      const next = new Map<string, { marker: any; sig: string }>();

      const upsert = (
        key: string,
        sig: string,
        lng: number,
        lat: number,
        el: HTMLElement,
        anchor?: string,
      ) => {
        const prev = markersByKeyRef.current.get(key);
        if (prev && prev.sig === sig) {
          prev.marker.setLngLat([lng, lat]);
          next.set(key, prev);
          return;
        }
        prev?.marker.remove();
        const marker = new MarkerClass({
          element: el,
          ...(anchor ? { anchor } : {}),
        })
          .setLngLat([lng, lat])
          .addTo(mapRef.current);
        next.set(key, { marker, sig });
      };

      const zoom = mapRef.current.getZoom?.() ?? DEFAULT_CENTER.zoom;
      const clusters = clusterMapPins(people, trips, programs, zoom, {
        loose: looseClustering,
      });

      for (const cluster of clusters) {
        if (cluster.isSingleton && cluster.members.length === 1) {
          const m = cluster.members[0];
          if (m.kind === 'program') {
            const program = m.program;
            const logoUri = (await ensureImageUri(program.logo)) || '';
            if (cancelled) return;
            const key = cluster.id;
            const sig = `${logoUri}|${program.accent || ''}|${program.latitude}|${program.longitude}`;
            const el = buildProgramMarker(program, logoUri);
            el.onclick = (e) => {
              e.stopPropagation();
              callbacksRef.current.onProgramPress(program);
            };
            upsert(key, sig, program.longitude, program.latitude, el, 'center');
          } else if (m.kind === 'trip') {
            const trip = m.trip;
            const glow =
              trip.status === 'past'
                ? colors.filterGray
                : trip.status === 'upcoming'
                  ? colors.statusOrangeGlow
                  : colors.statusYellowGlow;
            const avatarUris = await Promise.all(
              trip.members.map((mem) => ensureImageUri(mem.avatar)),
            );
            if (cancelled) return;
            const key = cluster.id;
            const labels = shortNames(trip);
            const sig = `${trip.status}|${avatarUris.join(',')}|${trip.latitude}|${trip.longitude}|${labels.title}|${labels.subtitle}`;
            const el = buildGroupMarker(avatarUris, glow, labels);
            el.onclick = (e) => {
              e.stopPropagation();
              callbacksRef.current.onTripPress(trip);
            };
            upsert(key, sig, trip.longitude, trip.latitude, el, 'center');
          } else {
            const person = m.person;
            const rawAvatar = await ensureImageUri(person.avatar);
            const { defaultAvatarUrl } = await import('../../lib/images');
            const avatarUri =
              rawAvatar ||
              defaultAvatarUrl(person.fullName || person.firstName);
            if (cancelled) return;
            const key = cluster.id;
            const selected = selectedPersonId === person.id;
            const compact = looseClustering;
            const sig = `${avatarUri}|${person.latitude}|${person.longitude}|${person.isCurrentUser ? 'me' : ''}|${selected ? 'sel' : ''}|${compact ? 'c' : ''}`;
            const el = buildPersonMarker(person, avatarUri, selected, compact);
            el.onclick = (e) => {
              e.stopPropagation();
              callbacksRef.current.onPersonPress(person);
            };
            upsert(key, sig, person.longitude, person.latitude, el, 'center');
          }
          continue;
        }

        const { defaultAvatarUrl } = await import('../../lib/images');
        const { clusterFaceSlots } = await import('../../lib/map/clusterPins');
        const personMembers = cluster.members.filter(
          (mem) => mem.kind === 'person',
        ) as { kind: 'person'; person: UserProfile }[];
        const slots = clusterFaceSlots(
          cluster.members,
          cluster.crowdLayout ? 5 : 4,
        );
        const faceUris = await Promise.all(
          slots.map(async (slot) => {
            const raw = await ensureImageUri(slot.source as ImageSource);
            return raw || defaultAvatarUrl(slot.name || 'A');
          }),
        );
        if (cancelled) return;
        const glow = glowForKind(cluster.glowKind);
        const labels = {
          title: cluster.title,
          subtitle: cluster.subtitle ?? '',
        };
        const peopleCount = personMembers.length;
        const key = cluster.id;
        const sig = `${cluster.glowKind}|${faceUris.join(',')}|${labels.title}|${labels.subtitle}|${cluster.latitude}|${cluster.longitude}|${zoom}|${cluster.crowdLayout ? 'crowd' : 'stack'}|${peopleCount}`;
        const el = cluster.crowdLayout
          ? buildCrowdMarker(faceUris, glow, labels, peopleCount)
          : buildGroupMarker(faceUris, glow, labels);
        el.onclick = (e) => {
          e.stopPropagation();
          const press = callbacksRef.current.onClusterPress;
          if (press) {
            press({
              latitude: cluster.latitude,
              longitude: cluster.longitude,
              people: cluster.members
                .filter((mem) => mem.kind === 'person')
                .map((mem) => (mem as { kind: 'person'; person: UserProfile }).person),
              trips: cluster.members
                .filter((mem) => mem.kind === 'trip')
                .map((mem) => (mem as { kind: 'trip'; trip: TripPin }).trip),
              programs: cluster.members
                .filter((mem) => mem.kind === 'program')
                .map(
                  (mem) =>
                    (mem as { kind: 'program'; program: ProgramPin }).program,
                ),
            });
            return;
          }
          const map = mapRef.current;
          if (!map) return;
          map.flyTo({
            center: [cluster.longitude, cluster.latitude],
            zoom: Math.max(map.getZoom() + 1.8, 12.2),
          });
        };
        upsert(
          key,
          sig,
          cluster.longitude,
          cluster.latitude,
          el,
          'center',
        );
      }

      // GPS blue dot only when "me" isn't already shown as a profile pin
      // (or GPS is far from the host pin — then keep both for honesty).
      const mePin = people.find((p) => p.isCurrentUser);
      const showGpsDot =
        !!userLocation &&
        (!mePin ||
          Math.hypot(
            userLocation.latitude - mePin.latitude,
            userLocation.longitude - mePin.longitude,
          ) > 0.35);
      if (userLocation && showGpsDot) {
        const el = document.createElement('div');
        el.style.width = '16px';
        el.style.height = '16px';
        el.style.borderRadius = '50%';
        el.style.background = '#175864';
        el.style.border = '3px solid white';
        el.style.boxShadow = '0 0 0 6px rgba(26,115,232,0.25)';
        upsert(
          'user-location',
          `${userLocation.latitude}|${userLocation.longitude}`,
          userLocation.longitude,
          userLocation.latitude,
          el,
        );
      }

      if (searchPin) {
        const wrap = document.createElement('div');
        wrap.style.display = 'flex';
        wrap.style.flexDirection = 'column';
        wrap.style.alignItems = 'center';
        wrap.style.pointerEvents = 'none';
        const pin = document.createElement('div');
        pin.style.width = '18px';
        pin.style.height = '18px';
        pin.style.borderRadius = '50% 50% 50% 0';
        pin.style.transform = 'rotate(-45deg)';
        pin.style.background = '#E53935';
        pin.style.border = '2.5px solid white';
        pin.style.boxShadow = '0 2px 8px rgba(0,0,0,0.28)';
        wrap.appendChild(pin);
        if (searchPin.label) {
          const label = document.createElement('div');
          label.textContent = searchPin.label;
          label.style.marginTop = '6px';
          label.style.padding = '2px 8px';
          label.style.borderRadius = '10px';
          label.style.background = 'rgba(255,255,255,0.95)';
          label.style.fontSize = '11px';
          label.style.fontWeight = '600';
          label.style.color = '#222';
          label.style.whiteSpace = 'nowrap';
          label.style.boxShadow = '0 1px 4px rgba(0,0,0,0.15)';
          wrap.appendChild(label);
        }
        upsert(
          'search-pin',
          `${searchPin.latitude}|${searchPin.longitude}|${searchPin.label ?? ''}`,
          searchPin.longitude,
          searchPin.latitude,
          wrap,
          'bottom',
        );
      }

      for (const [key, entry] of markersByKeyRef.current) {
        if (!next.has(key)) entry.marker.remove();
      }
      markersByKeyRef.current = next;
    }

    const ready = () => {
      renderMarkers().catch(console.error);
    };
    if (map.loaded()) ready();
    else map.once('load', ready);
    map.on('style.load', ready);
    // Re-cluster when zoom/pan settles (zoom read inside renderMarkers)
    map.on('moveend', ready);

    // Retry shortly in case map loads after markers effect first runs
    const retry = setTimeout(ready, 800);

    return () => {
      cancelled = true;
      clearTimeout(retry);
      map.off('style.load', ready);
      map.off('moveend', ready);
    };
  }, [people, trips, programs, userLocation, searchPin, mapActive, selectedPersonId, looseClustering]);

  return (
    <View style={styles.container} collapsable={false}>
      {React.createElement('div', {
        ref: (node: HTMLDivElement | null) => {
          mapNodeRef.current = node;
        },
        style: webMapStyle,
      })}
    </View>
  );
}

const webMapStyle: React.CSSProperties = {
  position: 'absolute',
  top: 0,
  left: 0,
  right: 0,
  bottom: 0,
  width: '100%',
  height: '100%',
};

function shortNames(trip: TripPin): { title: string; subtitle: string } {
  const names = trip.members.map((m) => m.firstName);
  const title =
    names.length > 1 ? `${names[0]}, ${names[1].slice(0, 3)}...` : names[0];
  const subtitle = trip.status === 'upcoming' ? 'Upcoming trip' : 'Planning trip';
  return { title, subtitle };
}

/** Compact pin label — resets RN-web div defaults so the box hugs text. */
function appendPinLabel(
  parent: HTMLElement,
  title: string,
  subtitle: string,
  opts?: { titleSize?: string; subtitleSize?: string },
) {
  const label = document.createElement('div');
  label.style.display = 'block';
  label.style.boxSizing = 'border-box';
  label.style.marginTop = '3px';
  label.style.marginLeft = '0';
  label.style.marginRight = '0';
  label.style.marginBottom = '0';
  label.style.background = 'white';
  label.style.borderRadius = '4px';
  label.style.boxShadow = '0px 1px 3px rgba(0,0,0,0.22)';
  label.style.padding = '1px 4px';
  label.style.width = 'max-content';
  label.style.maxWidth = '78px';
  label.style.minWidth = '0';
  label.style.minHeight = '0';
  label.style.flexShrink = '0';
  label.style.alignSelf = 'center';
  label.style.textAlign = 'center';
  label.style.lineHeight = '1';
  label.style.overflow = 'hidden';

  const name = document.createElement('div');
  name.textContent = title;
  name.style.display = 'block';
  name.style.boxSizing = 'border-box';
  name.style.fontFamily = 'Nunito Sans, sans-serif';
  name.style.fontWeight = '800';
  name.style.fontSize = opts?.titleSize ?? '7px';
  name.style.lineHeight = '1.15';
  name.style.color = '#000';
  name.style.whiteSpace = 'nowrap';
  name.style.overflow = 'hidden';
  name.style.textOverflow = 'ellipsis';
  name.style.maxWidth = '70px';
  name.style.minHeight = '0';
  name.style.padding = '0';
  name.style.margin = '0';

  const sub = document.createElement('div');
  sub.textContent = subtitle;
  sub.style.display = 'block';
  sub.style.boxSizing = 'border-box';
  sub.style.fontFamily = 'Nunito Sans, sans-serif';
  sub.style.fontWeight = '500';
  sub.style.fontSize = opts?.subtitleSize ?? '5px';
  sub.style.lineHeight = '1.15';
  sub.style.color = colors.textMuted;
  sub.style.whiteSpace = 'nowrap';
  sub.style.overflow = 'hidden';
  sub.style.textOverflow = 'ellipsis';
  sub.style.maxWidth = '70px';
  sub.style.minHeight = '0';
  sub.style.padding = '0';
  sub.style.margin = '0';

  label.appendChild(name);
  label.appendChild(sub);
  parent.appendChild(label);
}

function buildPersonMarker(
  person: UserProfile,
  avatarUri: string,
  selected = false,
  compact = false,
): HTMLDivElement {
  const wrap = document.createElement('div');
  preparePinWrap(wrap);
  // Person avatars above program logos when they share a spot
  // Keep people above campus logos when pins are nearby.
  wrap.style.zIndex = selected ? '8' : '6';
  const isMe = Boolean(person.isCurrentUser);
  const emphasize = isMe || selected;
  const sizePx = emphasize ? 52 : compact ? 40 : 45;

  const ring = document.createElement('div');
  ring.style.width = `${sizePx}px`;
  ring.style.height = `${sizePx}px`;
  ring.style.flexShrink = '0';
  ring.style.borderRadius = '100px';
  ring.style.border = emphasize ? '3px solid #175864' : '2.5px solid white';
  ring.style.boxShadow = emphasize
    ? '0 0 0 5px rgba(23,88,100,0.3), 0 6px 16px rgba(0,0,0,0.22)'
    : liquidGlassGlow(colors.statusGreenGlow);
  ring.style.overflow = 'hidden';
  ring.style.background = '#eee';

  const img = document.createElement('img');
  img.src = avatarUri;
  img.alt = person.firstName;
  img.style.width = '100%';
  img.style.height = '100%';
  img.style.objectFit = 'cover';
  ring.appendChild(img);

  wrap.appendChild(ring);
  const showCaption = !compact || selected || isMe;
  if (showCaption) {
    appendPinLabel(
      wrap,
      isMe ? 'You' : person.firstName,
      compact
        ? ''
        : isMe
          ? person.hostCity || person.homeUniversity
          : person.homeUniversity,
    );
  }
  return wrap;
}

/** Snapchat Bitmoji-style side-by-side city crowd. */
function buildCrowdMarker(
  avatarUris: string[],
  glow: string,
  labels: { title: string; subtitle: string },
  totalCount: number,
): HTMLDivElement {
  const wrap = document.createElement('div');
  preparePinWrap(wrap);
  wrap.style.zIndex = '5';

  const base = document.createElement('div');
  base.style.display = 'flex';
  base.style.flexDirection = 'row';
  base.style.alignItems = 'center';
  base.style.padding = '6px 10px';
  base.style.borderRadius = '999px';
  base.style.background = 'rgba(255,255,255,0.55)';
  base.style.boxShadow = `0 4px 14px rgba(0,0,0,0.18), 0 0 0 4px ${glow}33`;

  const faceSize = 38;
  const overlap = 22;
  const shown = avatarUris.slice(0, 5);
  const overflow = Math.max(0, totalCount - shown.length);

  shown.forEach((uri, i) => {
    const face = document.createElement('div');
    face.style.width = `${faceSize}px`;
    face.style.height = `${faceSize}px`;
    face.style.borderRadius = '100px';
    face.style.overflow = 'hidden';
    face.style.border = '2px solid white';
    face.style.marginLeft = i === 0 ? '0' : `-${overlap}px`;
    face.style.zIndex = String(shown.length - i);
    face.style.position = 'relative';
    face.style.background = '#eee';
    face.style.boxShadow = '0 2px 6px rgba(0,0,0,0.2)';
    const img = document.createElement('img');
    img.src = uri;
    img.alt = '';
    img.style.width = '100%';
    img.style.height = '100%';
    img.style.objectFit = 'cover';
    img.onerror = () => {
      // Keep a visible face even if the remote avatar URL fails.
      void import('../../lib/images').then(({ defaultAvatarUrl }) => {
        img.onerror = null;
        img.src = defaultAvatarUrl('A');
      });
    };
    face.appendChild(img);
    base.appendChild(face);
  });

  if (overflow > 0) {
    const more = document.createElement('div');
    more.textContent = `+${overflow}`;
    more.style.minWidth = '30px';
    more.style.height = '30px';
    more.style.borderRadius = '15px';
    more.style.marginLeft = `-${overlap - 4}px`;
    more.style.background = '#175864';
    more.style.border = '2px solid white';
    more.style.color = 'white';
    more.style.fontSize = '11px';
    more.style.fontWeight = '800';
    more.style.display = 'flex';
    more.style.alignItems = 'center';
    more.style.justifyContent = 'center';
    more.style.padding = '0 6px';
    more.style.zIndex = '0';
    more.style.position = 'relative';
    base.appendChild(more);
  }

  wrap.appendChild(base);
  appendPinLabel(wrap, labels.title, labels.subtitle);
  return wrap;
}

function buildGroupMarker(
  avatarUris: string[],
  glow: string,
  labels: { title: string; subtitle: string },
): HTMLDivElement {
  const wrap = document.createElement('div');
  preparePinWrap(wrap);

  const size = 52;
  const ring = document.createElement('div');
  ring.style.width = `${size}px`;
  ring.style.height = `${size}px`;
  ring.style.flexShrink = '0';
  ring.style.borderRadius = '100px';
  ring.style.border = '2.5px solid white';
  ring.style.boxShadow = liquidGlassGlow(glow);
  ring.style.background = colors.groupAvatarBg;
  ring.style.position = 'relative';
  ring.style.overflow = 'hidden';

  const uris = avatarUris.slice(0, 4);
  const count = Math.max(uris.length, 1);
  const positions =
    count <= 1
      ? [{ left: 0, top: 0, size }]
      : count === 2
        ? [
            { left: size * 0.08, top: size * 0.18, size: size * 0.52 },
            { left: size * 0.42, top: size * 0.28, size: size * 0.46 },
          ]
        : count === 3
          ? [
              { left: size * 0.14, top: size * 0.1, size: size * 0.47 },
              { left: size * 0.49, top: size * 0.4, size: size * 0.38 },
              { left: size * 0.2, top: size * 0.56, size: size * 0.33 },
            ]
          : [
              { left: size * 0.06, top: size * 0.12, size: size * 0.42 },
              { left: size * 0.52, top: size * 0.08, size: size * 0.29 },
              { left: size * 0.52, top: size * 0.42, size: size * 0.38 },
              { left: size * 0.18, top: size * 0.58, size: size * 0.31 },
            ];

  uris.forEach((uri, i) => {
    const img = document.createElement('img');
    img.src = uri;
    const pos = positions[i] ?? positions[0];
    if (count <= 1) {
      img.style.width = '100%';
      img.style.height = '100%';
      img.style.objectFit = 'cover';
      img.style.display = 'block';
    } else {
      img.style.position = 'absolute';
      img.style.left = `${pos.left}px`;
      img.style.top = `${pos.top}px`;
      img.style.width = `${pos.size}px`;
      img.style.height = `${pos.size}px`;
      img.style.borderRadius = '100px';
      img.style.objectFit = 'cover';
      img.style.border = '1.5px solid white';
      img.style.boxSizing = 'border-box';
    }
    img.onerror = () => {
      void import('../../lib/images').then(({ defaultAvatarUrl }) => {
        img.onerror = null;
        img.src = defaultAvatarUrl('A');
      });
    };
    ring.appendChild(img);
  });

  wrap.appendChild(ring);
  appendPinLabel(wrap, labels.title, labels.subtitle);
  return wrap;
}

function buildProgramMarker(program: ProgramPin, logoUri: string): HTMLDivElement {
  const wrap = document.createElement('div');
  preparePinWrap(wrap);
  wrap.style.zIndex = '2';

  const ring = document.createElement('div');
  ring.style.width = '22px';
  ring.style.height = '22px';
  ring.style.flexShrink = '0';
  ring.style.borderRadius = '100px';
  ring.style.border = '2px solid white';
  ring.style.boxShadow = liquidGlassGlow(colors.programBlue);
  ring.style.overflow = 'hidden';
  ring.style.background = program.accent || colors.programBlue;
  ring.style.display = 'flex';
  ring.style.alignItems = 'center';
  ring.style.justifyContent = 'center';

  const letter = document.createElement('div');
  letter.textContent = (program.shortName || program.name || '?')
    .trim()
    .charAt(0)
    .toUpperCase();
  letter.style.fontFamily = 'system-ui, sans-serif';
  letter.style.fontWeight = '800';
  letter.style.fontSize = '10px';
  letter.style.color = 'white';
  ring.appendChild(letter);

  if (logoUri) {
    const img = document.createElement('img');
    img.src = logoUri;
    img.alt = program.shortName || program.name;
    img.style.width = '100%';
    img.style.height = '100%';
    img.style.objectFit = 'cover';
    img.style.position = 'absolute';
    img.style.inset = '0';
    img.onerror = () => {
      img.remove();
    };
    ring.style.position = 'relative';
    ring.appendChild(img);
  }

  wrap.appendChild(ring);
  appendPinLabel(wrap, program.shortName, `${program.studentCount} students here`, {
    titleSize: '7px',
    subtitleSize: '5px',
  });
  return wrap;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#E8EEF2',
    position: 'relative',
    width: '100%',
    height: '100%',
    minHeight: 400,
  },
});
