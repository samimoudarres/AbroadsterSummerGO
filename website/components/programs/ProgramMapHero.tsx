'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import {
  Map,
  Marker,
  NavigationControl,
  setWorkerUrl,
  type GeoJSONSource,
  type Map as MapLibreMap,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { DirectoryProgram } from '@/lib/programs/directory';
import {
  boundsForPrograms,
  cityHeatPoints,
  clusterPrograms,
  programsWithCoords,
  type MapProgramPin,
  type ProgramCluster,
} from '@/lib/programs/mapCluster';
import styles from './programMap.module.css';

const EUROPE_BOUNDS: [[number, number], [number, number]] = [
  [-12.8, 35.4],
  [31.8, 61.6],
];

const MAP_STYLE = 'https://tiles.openfreemap.org/styles/positron';

type Props = {
  programs: DirectoryProgram[];
  region: string | null;
  country: string | null;
  city: string | null;
};

function prefersReducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function cameraPadding(focused: boolean) {
  const width = window.innerWidth;
  if (width < 900) {
    return { top: 28, bottom: 36, left: 20, right: 20 };
  }
  if (!focused) {
    return { top: 36, bottom: 36, left: 36, right: 36 };
  }
  return {
    top: 28,
    bottom: 28,
    left: Math.round(width * 0.38),
    right: 24,
  };
}

function flyToBounds(
  map: MapLibreMap,
  bounds: [[number, number], [number, number]],
  focused: boolean,
  maxZoom: number,
) {
  const duration = prefersReducedMotion() ? 0 : 1500;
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

function buildProgramMarker(program: MapProgramPin) {
  const wrap = document.createElement('button');
  wrap.type = 'button';
  wrap.className = styles.pin;
  wrap.setAttribute('aria-label', `${program.shortName || program.name} in ${program.city}`);

  const ring = document.createElement('span');
  ring.className = styles.pinRing;
  ring.style.background = program.accent || '#175864';

  const letter = document.createElement('span');
  letter.className = styles.pinLetter;
  letter.textContent = (program.shortName || program.name || '?').trim().charAt(0).toUpperCase();
  ring.appendChild(letter);

  if (program.logoUrl) {
    const img = document.createElement('img');
    img.src = program.logoUrl;
    img.alt = '';
    img.className = styles.pinLogo;
    img.onerror = () => img.remove();
    ring.appendChild(img);
  }

  const label = document.createElement('span');
  label.className = styles.pinLabel;
  label.textContent = program.shortName || program.name;

  wrap.appendChild(ring);
  wrap.appendChild(label);
  return wrap;
}

function buildClusterMarker(cluster: ProgramCluster) {
  const wrap = document.createElement('button');
  wrap.type = 'button';
  wrap.className = styles.cluster;
  wrap.setAttribute(
    'aria-label',
    `${cluster.members.length} programs, ${cluster.studentCount} student${cluster.studentCount === 1 ? '' : 's'}`,
  );
  wrap.innerHTML = `<strong>${cluster.members.length}</strong><span>programs</span>`;
  return wrap;
}

export function ProgramMapHero({ programs, region, country, city }: Props) {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Marker[]>([]);
  const programsRef = useRef(programs);
  const focusRef = useRef({ region, country, city });
  const readyRef = useRef(false);
  const renderOverlaysRef = useRef<() => void>(() => {});
  const flyToFocusRef = useRef<() => void>(() => {});

  programsRef.current = programs;
  focusRef.current = { region, country, city };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    setWorkerUrl('/maplibre-gl-worker.mjs');

    const map = new Map({
      container,
      style: MAP_STYLE,
      bounds: EUROPE_BOUNDS,
      fitBoundsOptions: { padding: cameraPadding(false), duration: 0 },
      attributionControl: { compact: true },
      cooperativeGestures: true,
      dragRotate: false,
      pitchWithRotate: false,
      maxPitch: 0,
    });
    map.addControl(new NavigationControl({ showCompass: false }), 'bottom-right');
    mapRef.current = map;

    const clearMarkers = () => {
      for (const marker of markersRef.current) marker.remove();
      markersRef.current = [];
    };

    const renderOverlays = () => {
      if (!readyRef.current) return;
      container.dataset.zoom = map.getZoom() < 8.2 ? 'far' : 'near';
      const focus = focusRef.current;
      const focused = Boolean(focus.region || focus.country || focus.city);
      const pins = focused ? programsWithCoords(programsRef.current) : [];
      const source = map.getSource('student-heat') as GeoJSONSource | undefined;
      if (source) source.setData(heatGeoJson(pins));
      const heatOn = focused && pins.length ? 'visible' : 'none';
      if (map.getLayer('student-heat')) map.setLayoutProperty('student-heat', 'visibility', heatOn);
      if (map.getLayer('student-glow')) map.setLayoutProperty('student-glow', 'visibility', heatOn);

      clearMarkers();
      if (!focused || !pins.length) return;

      const clusters = clusterPrograms(pins, map.getZoom());
      for (const cluster of clusters) {
        if (cluster.members.length === 1) {
          const program = cluster.members[0];
          const el = buildProgramMarker(program);
          el.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            router.push(`/programs/${program.slug}`);
          });
          markersRef.current.push(
            new Marker({ element: el, anchor: 'bottom' })
              .setLngLat([program.longitude, program.latitude])
              .addTo(map),
          );
          continue;
        }

        const el = buildClusterMarker(cluster);
        el.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          map.easeTo({
            center: [cluster.longitude, cluster.latitude],
            zoom: Math.min(Math.max(map.getZoom() + 2.2, 11.6), 13.8),
            duration: prefersReducedMotion() ? 0 : 780,
            essential: true,
          });
        });
        markersRef.current.push(
          new Marker({ element: el, anchor: 'center' })
            .setLngLat([cluster.longitude, cluster.latitude])
            .addTo(map),
        );
      }
    };

    const flyToFocus = () => {
      if (!readyRef.current) return;
      const focus = focusRef.current;
      const focused = Boolean(focus.region || focus.country || focus.city);
      const pins = programsWithCoords(programsRef.current);
      const duration = prefersReducedMotion() ? 0 : 1500;
      const padding = cameraPadding(focused);

      if (!focused) {
        map.fitBounds(EUROPE_BOUNDS, { padding, duration, essential: true, maxZoom: 4.6 });
        renderOverlays();
        return;
      }

      const bounds = boundsForPrograms(pins);
      if (!bounds) {
        renderOverlays();
        return;
      }
      flyToBounds(map, bounds, true, focus.city ? 12.4 : focus.country ? 7.2 : 5.4);
      renderOverlays();
    };

    map.on('load', () => {
      readyRef.current = true;
      map.resize();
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

    map.on('moveend', renderOverlays);
    map.on('zoomend', renderOverlays);

    const resize = () => map.resize();
    window.addEventListener('resize', resize);

    return () => {
      window.removeEventListener('resize', resize);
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
    renderOverlaysRef.current();
  }, [programs, region, country, city]);

  return <div ref={containerRef} className={styles.map} role="application" aria-label="Study abroad program map" />;
}
