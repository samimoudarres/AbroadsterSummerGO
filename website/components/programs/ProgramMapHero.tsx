'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import {
  Map as MapLibreMap,
  Marker,
  setWorkerUrl,
  type GeoJSONSource,
  type Map as MapLibreMapInstance,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { DirectoryProgram } from '@/lib/programs/directory';
import { mapLogoUrl } from '@/lib/programs/directoryFilters';
import {
  boundsForPrograms,
  cityHeatPoints,
  clusterPrograms,
  programsWithCoords,
  spreadCityPins,
  type MapProgramPin,
  type ProgramCluster,
} from '@/lib/programs/mapCluster';
import styles from './programMap.module.css';

const EUROPE_BOUNDS: [[number, number], [number, number]] = [
  [-16.8, 35.8],
  [20.4, 59.6],
];

const MAP_STYLE = 'https://tiles.openfreemap.org/styles/positron';
const CLUSTER_SIZE = 54;
const PIN_SIZE = 36;
const FALLBACK_GLOBE = '/programs-fallback-globe.png';

type LogoStatus = 'loading' | 'ok' | 'fail';

type MarkerRecord = {
  marker: Marker;
  faceKey: string;
};

type Props = {
  programs: DirectoryProgram[];
  region: string | null;
  country: string | null;
  city: string | null;
};

const logoStatus = new Map<string, LogoStatus>();
const logoWaiters = new Map<string, Array<() => void>>();
let logoActive = 0;
const logoQueue: string[] = [];

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function cameraPadding(focused: boolean) {
  const width = window.innerWidth;
  if (width < 900) {
    return { top: 28, bottom: 36, left: 20, right: 20 };
  }
  if (!focused) {
    return {
      top: 32,
      bottom: 32,
      left: Math.round(width * 0.4),
      right: 28,
    };
  }
  return {
    top: 28,
    bottom: 28,
    left: Math.round(width * 0.38),
    right: 24,
  };
}

function flyToBounds(
  map: MapLibreMapInstance,
  bounds: [[number, number], [number, number]],
  focused: boolean,
  maxZoom: number,
) {
  const duration = prefersReducedMotion() ? 0 : 1100;
  const camera = map.cameraForBounds(bounds, {
    padding: window.innerWidth < 900 ? 28 : 42,
    maxZoom,
  });
  if (!camera || camera.center == null || camera.zoom == null) {
    map.fitBounds(bounds, {
      padding: cameraPadding(focused),
      duration,
      essential: true,
      maxZoom,
    });
    return;
  }
  map.easeTo({
    center: camera.center,
    zoom: Math.min((camera.zoom || 3.6) + (focused && maxZoom <= 5.4 ? 0.35 : 0), maxZoom),
    bearing: 0,
    pitch: 0,
    padding: cameraPadding(focused),
    duration,
    essential: true,
  });
}

function heatGeoJson(programs: MapProgramPin[]) {
  return {
    type: 'FeatureCollection' as const,
    features: cityHeatPoints(programs).map((point) => ({
      type: 'Feature' as const,
      properties: { students: point.students, city: point.city },
      geometry: {
        type: 'Point' as const,
        coordinates: [point.longitude, point.latitude],
      },
    })),
  };
}

function stackFacePositions(count: number, size: number) {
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

function pumpLogoQueue() {
  while (logoActive < 8 && logoQueue.length) {
    const url = logoQueue.shift();
    if (!url || logoStatus.get(url) !== 'loading') continue;
    logoActive += 1;
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      const usable = img.naturalWidth >= 24 && img.naturalHeight >= 24;
      logoStatus.set(url, usable ? 'ok' : 'fail');
      logoActive -= 1;
      const waiters = logoWaiters.get(url) || [];
      logoWaiters.delete(url);
      for (const waiter of waiters) waiter();
      pumpLogoQueue();
    };
    img.onerror = () => {
      logoStatus.set(url, 'fail');
      logoActive -= 1;
      const waiters = logoWaiters.get(url) || [];
      logoWaiters.delete(url);
      for (const waiter of waiters) waiter();
      pumpLogoQueue();
    };
    img.src = url;
  }
}

function preloadLogo(url: string, onDone: () => void) {
  const status = logoStatus.get(url);
  if (status === 'ok' || status === 'fail') {
    onDone();
    return;
  }
  const waiters = logoWaiters.get(url) || [];
  waiters.push(onDone);
  logoWaiters.set(url, waiters);
  if (status === 'loading') return;
  logoStatus.set(url, 'loading');
  logoQueue.push(url);
  pumpLogoQueue();
}

function pinDisplayUrl(program: DirectoryProgram) {
  const url = mapLogoUrl(program.logoUrl);
  if (!url) return FALLBACK_GLOBE;
  return logoStatus.get(url) === 'ok' ? url : FALLBACK_GLOBE;
}

function clusterFaces(cluster: ProgramCluster) {
  const ranked = [...cluster.members].sort(
    (a, b) => b.studentCount - a.studentCount || a.name.localeCompare(b.name),
  );
  const faces: { url: string; name: string }[] = [];
  const seen = new Set<string>();
  for (const member of ranked) {
    const url = pinDisplayUrl(member);
    const key = url === FALLBACK_GLOBE ? `${FALLBACK_GLOBE}:${member.id}` : url;
    if (seen.has(key)) continue;
    seen.add(key);
    faces.push({ url, name: member.shortName || member.name });
    if (faces.length >= 4) break;
  }
  return faces;
}

function buildLogoPin(program: MapProgramPin, logoUrl: string) {
  const wrap = document.createElement('button');
  wrap.type = 'button';
  wrap.className = styles.pin;
  wrap.setAttribute('aria-label', `${program.shortName || program.name} in ${program.city}`);

  const ring = document.createElement('span');
  ring.className = styles.pinRing;
  ring.style.width = `${PIN_SIZE}px`;
  ring.style.height = `${PIN_SIZE}px`;

  const img = document.createElement('img');
  img.src = logoUrl;
  img.alt = '';
  img.className = logoUrl === FALLBACK_GLOBE ? `${styles.pinLogo} ${styles.pinFallback}` : styles.pinLogo;
  img.decoding = 'async';
  ring.appendChild(img);

  const label = document.createElement('span');
  label.className = styles.pinLabel;
  label.textContent = program.shortName || program.name;

  wrap.appendChild(ring);
  wrap.appendChild(label);
  return wrap;
}

function buildLogoCluster(cluster: ProgramCluster, faces: { url: string; name: string }[]) {
  const wrap = document.createElement('button');
  wrap.type = 'button';
  wrap.className = styles.cluster;
  wrap.setAttribute(
    'aria-label',
    `${cluster.members.length} programs, ${cluster.studentCount} student${cluster.studentCount === 1 ? '' : 's'}`,
  );

  if (faces.length <= 1) {
    wrap.classList.add(styles.clusterSolo);
    const img = document.createElement('img');
    img.src = faces[0].url;
    img.alt = '';
    img.className = faces[0].url === FALLBACK_GLOBE ? `${styles.pinLogo} ${styles.pinFallback}` : styles.pinLogo;
    img.decoding = 'async';
    wrap.appendChild(img);
    return wrap;
  }

  wrap.style.width = `${CLUSTER_SIZE}px`;
  wrap.style.height = `${CLUSTER_SIZE}px`;
  const positions = stackFacePositions(faces.length, CLUSTER_SIZE);
  faces.forEach((face, index) => {
    const pos = positions[index] || positions[0];
    const chip = document.createElement('span');
    chip.className = styles.clusterFace;
    chip.style.left = `${pos.left}px`;
    chip.style.top = `${pos.top}px`;
    chip.style.width = `${pos.size}px`;
    chip.style.height = `${pos.size}px`;
    chip.style.zIndex = String(faces.length - index);
    const img = document.createElement('img');
    img.src = face.url;
    img.alt = '';
    img.decoding = 'async';
    if (face.url === FALLBACK_GLOBE) img.className = styles.pinFallback;
    chip.appendChild(img);
    wrap.appendChild(chip);
  });
  return wrap;
}

export function ProgramMapHero({ programs, region, country, city }: Props) {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMapInstance | null>(null);
  const markersRef = useRef(new Map<string, MarkerRecord>());
  const programsRef = useRef(programs);
  const focusRef = useRef({ region, country, city });
  const readyRef = useRef(false);
  const renderQueuedRef = useRef(false);
  const renderOverlaysRef = useRef<() => void>(() => {});
  const flyToFocusRef = useRef<() => void>(() => {});
  const scheduleRenderRef = useRef<() => void>(() => {});

  programsRef.current = programs;
  focusRef.current = { region, country, city };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    setWorkerUrl('/maplibre-gl-worker.mjs');

    const map = new MapLibreMap({
      container,
      style: MAP_STYLE,
      bounds: EUROPE_BOUNDS,
      fitBoundsOptions: { padding: cameraPadding(false), duration: 0 },
      attributionControl: { compact: true },
      dragPan: false,
      scrollZoom: false,
      boxZoom: false,
      doubleClickZoom: false,
      keyboard: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchZoomRotate: false,
      touchPitch: false,
      maxPitch: 0,
      cooperativeGestures: false,
    });
    map.scrollZoom.disable();
    map.boxZoom.disable();
    map.doubleClickZoom.disable();
    map.keyboard.disable();
    map.dragPan.disable();
    map.dragRotate.disable();
    map.touchZoomRotate.disable();
    mapRef.current = map;

    let userOpenedAttrib = false;
    const attribRoot = () => container.querySelector('.maplibregl-ctrl-attrib');
    const collapseAttribution = () => {
      const attrib = attribRoot();
      if (!(attrib instanceof HTMLElement) || userOpenedAttrib) return;
      attrib.classList.add('maplibregl-compact');
      attrib.classList.remove('maplibregl-compact-show');
      attrib.removeAttribute('open');
    };
    const onAttribClick = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (!target.closest('.maplibregl-ctrl-attrib-button')) return;
      window.setTimeout(() => {
        const attrib = attribRoot();
        userOpenedAttrib = Boolean(attrib?.classList.contains('maplibregl-compact-show'));
      }, 0);
    };
    container.addEventListener('click', onAttribClick);
    collapseAttribution();
    window.setTimeout(collapseAttribution, 120);
    window.setTimeout(collapseAttribution, 480);

    const clearMarkers = () => {
      for (const record of markersRef.current.values()) record.marker.remove();
      markersRef.current.clear();
    };

    const upsertMarker = (
      id: string,
      faceKey: string,
      lng: number,
      lat: number,
      anchor: 'center' | 'bottom',
      build: () => HTMLElement,
    ) => {
      const existing = markersRef.current.get(id);
      if (existing && existing.faceKey === faceKey) {
        existing.marker.setLngLat([lng, lat]);
        return;
      }
      existing?.marker.remove();
      const marker = new Marker({ element: build(), anchor }).setLngLat([lng, lat]).addTo(map);
      markersRef.current.set(id, { marker, faceKey });
    };

    const renderOverlays = () => {
      if (!readyRef.current) return;
      container.dataset.zoom = map.getZoom() < 8.2 ? 'far' : 'near';
      const focus = focusRef.current;
      const focused = Boolean(focus.region || focus.country || focus.city);
      const coordPins = focused ? programsWithCoords(programsRef.current) : [];
      const pins = coordPins;
      const source = map.getSource('student-heat') as GeoJSONSource | undefined;
      if (source) source.setData(heatGeoJson(coordPins));
      const heatOn = focused && coordPins.length ? 'visible' : 'none';
      if (map.getLayer('student-heat')) map.setLayoutProperty('student-heat', 'visibility', heatOn);
      if (map.getLayer('student-glow')) map.setLayoutProperty('student-glow', 'visibility', heatOn);

      if (!focused || !pins.length) {
        clearMarkers();
        return;
      }

      const keep = new Set<string>();
      const clusters =
        focus.city || map.getZoom() >= 11.4
          ? spreadCityPins(pins, map.getZoom()).map((program) => ({
              id: `program:${program.id}`,
              latitude: program.latitude,
              longitude: program.longitude,
              members: [program],
              studentCount: program.studentCount,
            }))
          : clusterPrograms(pins, map.getZoom());
      for (const cluster of clusters) {
        const faces = clusterFaces(cluster);
        if (!faces.length) continue;

        if (cluster.members.length === 1) {
          const program = cluster.members[0];
          const logoUrl = faces[0].url;
          const id = `program:${program.id}`;
          keep.add(id);
          upsertMarker(id, logoUrl, program.longitude, program.latitude, 'bottom', () => {
            const el = buildLogoPin(program, logoUrl);
            el.addEventListener('click', (event) => {
              event.preventDefault();
              event.stopPropagation();
              router.push(`/programs/${program.slug}`);
            });
            return el;
          });
          continue;
        }

        const id = `cluster:${cluster.members
          .map((member) => member.id)
          .sort()
          .join('+')}`;
        const faceKey = faces.map((face) => face.url).join('|');
        keep.add(id);
        upsertMarker(id, faceKey, cluster.longitude, cluster.latitude, 'center', () => {
          const el = buildLogoCluster(cluster, faces);
          el.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            map.easeTo({
              center: [cluster.longitude, cluster.latitude],
              zoom: Math.min(Math.max(map.getZoom() + 2.2, 11.6), 13.8),
              duration: prefersReducedMotion() ? 0 : 720,
              essential: true,
            });
          });
          return el;
        });
      }

      for (const [id, record] of markersRef.current) {
        if (keep.has(id)) continue;
        record.marker.remove();
        markersRef.current.delete(id);
      }
    };

    const scheduleRender = () => {
      if (renderQueuedRef.current) return;
      renderQueuedRef.current = true;
      window.requestAnimationFrame(() => {
        renderQueuedRef.current = false;
        renderOverlays();
      });
    };

    const flyToFocus = () => {
      if (!readyRef.current) return;
      const focus = focusRef.current;
      const focused = Boolean(focus.region || focus.country || focus.city);
      const pins = programsWithCoords(programsRef.current);
      const duration = prefersReducedMotion() ? 0 : 1100;
      const padding = cameraPadding(focused);

      if (!focused) {
        map.fitBounds(EUROPE_BOUNDS, { padding, duration, essential: true, maxZoom: 4.55 });
        scheduleRender();
        return;
      }

      const framed = focus.city ? spreadCityPins(pins, 12.1) : pins;
      const bounds = boundsForPrograms(framed);
      if (!bounds) {
        scheduleRender();
        return;
      }
      flyToBounds(map, bounds, true, focus.city ? 13.1 : focus.country ? 7.2 : 5.4);
      scheduleRender();
    };

    map.on('load', () => {
      readyRef.current = true;
      map.resize();
      collapseAttribution();
      map.addSource('student-heat', {
        type: 'geojson',
        data: heatGeoJson([]),
      });
      map.addLayer({
        id: 'student-glow',
        type: 'circle',
        source: 'student-heat',
        layout: { visibility: 'none' },
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['get', 'students'], 1, 18, 20, 34, 80, 58],
          'circle-color': '#175864',
          'circle-opacity': 0.46,
          'circle-blur': 0.55,
        },
      });
      map.addLayer({
        id: 'student-heat',
        type: 'heatmap',
        source: 'student-heat',
        layout: { visibility: 'none' },
        paint: {
          'heatmap-weight': ['interpolate', ['linear'], ['get', 'students'], 0, 0, 4, 0.28, 20, 0.7, 60, 1],
          'heatmap-intensity': ['interpolate', ['linear'], ['zoom'], 3, 1.15, 8, 1.8, 12, 2.2],
          'heatmap-radius': ['interpolate', ['linear'], ['zoom'], 3, 34, 7, 52, 11, 68],
          'heatmap-opacity': 0.86,
          'heatmap-color': [
            'interpolate',
            ['linear'],
            ['heatmap-density'],
            0,
            'rgba(23,88,100,0)',
            0.12,
            'rgba(42,122,136,0.34)',
            0.38,
            'rgba(23,88,100,0.55)',
            0.68,
            'rgba(180,83,58,0.62)',
            1,
            'rgba(180,83,58,0.82)',
          ],
        },
      });
      flyToFocus();
    });

    renderOverlaysRef.current = renderOverlays;
    flyToFocusRef.current = flyToFocus;
    scheduleRenderRef.current = scheduleRender;

    map.on('moveend', scheduleRender);

    const resize = () => {
      map.resize();
      collapseAttribution();
    };
    window.addEventListener('resize', resize);

    return () => {
      window.removeEventListener('resize', resize);
      container.removeEventListener('click', onAttribClick);
      clearMarkers();
      readyRef.current = false;
      map.remove();
      mapRef.current = null;
    };
  }, [router]);

  const pinsReady = Boolean((region || country || city) && programs.length);

  useEffect(() => {
    flyToFocusRef.current();
  }, [region, country, city, pinsReady]);

  useEffect(() => {
    const focused = Boolean(region || country || city);
    if (!focused) {
      scheduleRenderRef.current();
      return;
    }
    const urls = [
      ...new Set(
        programsWithCoords(programs)
          .map((program) => mapLogoUrl(program.logoUrl))
          .filter((url): url is string => Boolean(url)),
      ),
    ];
    const done = () => {
      scheduleRenderRef.current();
    };
    if (!urls.length) {
      scheduleRenderRef.current();
      return;
    }
    for (const url of urls) preloadLogo(url, done);
    scheduleRenderRef.current();
  }, [programs, region, country, city]);

  return <div ref={containerRef} className={styles.map} aria-label="Study abroad program map" />;
}
