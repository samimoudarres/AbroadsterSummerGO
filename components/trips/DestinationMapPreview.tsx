import React, { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Mapbox, { Camera, MapView, PointAnnotation } from '@rnmapbox/maps';
import { colors, fonts } from '../../constants/theme';
import {
  getMapStyle,
  hasMapboxToken,
  MAPBOX_TOKEN,
} from '../../lib/mapConfig';

if (MAPBOX_TOKEN) {
  void Mapbox.setAccessToken(MAPBOX_TOKEN);
}

export interface DestinationMapPreviewProps {
  latitude: number | null;
  longitude: number | null;
  pinLabel?: string;
}

/**
 * Native Mapbox destination preview (Create Trip + Draft schedule editor).
 */
export default function DestinationMapPreview({
  latitude,
  longitude,
  pinLabel,
}: DestinationMapPreviewProps) {
  const cameraRef = useRef<React.ComponentRef<typeof Camera>>(null);
  const hasPin =
    typeof latitude === 'number' &&
    typeof longitude === 'number' &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude);

  const center = useMemo(
    () =>
      hasPin
        ? ([longitude!, latitude!] as [number, number])
        : ([2.3522, 48.8566] as [number, number]),
    [hasPin, latitude, longitude],
  );

  useEffect(() => {
    if (!hasPin || !cameraRef.current) return;
    try {
      cameraRef.current.setCamera({
        centerCoordinate: center,
        zoomLevel: 11.5,
        animationDuration: 450,
        animationMode: 'easeTo',
      });
    } catch {
      // camera may not be ready yet
    }
  }, [center, hasPin]);

  if (!hasMapboxToken) {
    return (
      <View style={styles.wrap}>
        <Ionicons name="map" size={28} color={colors.programBlue} />
        <Text style={styles.text}>
          {pinLabel ? `Pinned: ${pinLabel}` : 'Select a city to preview the map'}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <MapView
        style={StyleSheet.absoluteFill}
        styleURL={getMapStyle('regular')}
        scrollEnabled={false}
        pitchEnabled={false}
        rotateEnabled={false}
        zoomEnabled={false}
        compassEnabled={false}
        logoEnabled={false}
        attributionEnabled={false}
        scaleBarEnabled={false}
      >
        <Camera
          ref={cameraRef}
          defaultSettings={{
            centerCoordinate: center,
            zoomLevel: hasPin ? 11.5 : 3.2,
          }}
        />
        {hasPin ? (
          <PointAnnotation id="dest-pin" coordinate={center} title={pinLabel}>
            <View style={styles.pin}>
              <Ionicons name="location" size={28} color={colors.brandTeal} />
            </View>
          </PointAnnotation>
        ) : null}
      </MapView>
      {!hasPin ? (
        <View style={styles.overlay} pointerEvents="none">
          <Text style={styles.text}>Select a city to preview the map</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    height: 168,
    borderRadius: 18,
    backgroundColor: '#E8EEF5',
    borderWidth: 1,
    borderColor: 'rgba(23,88,100,0.12)',
    overflow: 'hidden',
    marginTop: 10,
  },
  pin: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(247,250,255,0.35)',
    paddingHorizontal: 16,
  },
  text: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.textMuted,
    textAlign: 'center',
  },
});
