import React, { useEffect, useMemo, useState } from 'react';
import {
  Image as RNImage,
  StyleSheet,
  View,
  type ImageStyle,
  type StyleProp,
} from 'react-native';
import { colors } from '../../constants/theme';
import { isStorageRenderUrl } from '../../lib/images/displayUrl';
import {
  markThumbExists,
  markThumbMissing,
} from '../../lib/images/thumbRegistry';

type SourceInput =
  | number
  | string
  | { uri: string }
  | null
  | undefined;

const PLACEHOLDER_BG = colors.brandCream;

function toUri(source: SourceInput): string | null {
  if (source == null || source === '') return null;
  if (typeof source === 'number') return null;
  if (typeof source === 'string') {
    const uri = source.trim();
    return uri || null;
  }
  if (typeof source === 'object' && 'uri' in source && source.uri) {
    const uri = String(source.uri).trim();
    return uri || null;
  }
  return null;
}

function toRNSource(source: SourceInput) {
  if (source == null || source === '') return undefined;
  if (typeof source === 'number') return source;
  const uri = toUri(source);
  return uri ? { uri } : undefined;
}

function originalFromRender(uri: string): string | null {
  if (!isStorageRenderUrl(uri)) return null;
  const base = uri.split('?')[0] ?? uri;
  return base.replace(
    '/storage/v1/render/image/public/',
    '/storage/v1/object/public/',
  );
}

function displayFromThumb(uri: string): string | null {
  if (!/_t\.[a-z0-9]+($|\?)/i.test(uri)) return null;
  return uri.replace(/_t(\.[a-z0-9]+)($|\?)/i, '$1$2');
}

export type CachedImageProps = {
  source: SourceInput;
  fallbackSource?: SourceInput;
  style?: StyleProp<ImageStyle>;
  contentFit?: 'cover' | 'contain' | 'fill' | 'none' | 'scale-down';
  resizeMode?: 'cover' | 'contain' | 'stretch' | 'center';
  recyclingKey?: string;
  priority?: 'low' | 'normal' | 'high';
  transition?: number;
  accessibilityIgnoresInvertColors?: boolean;
  onLoadDimensions?: (width: number, height: number) => void;
};

/** Web: RN Image + cream shell so empty frames never look black/gray. */
export function CachedImage({
  source,
  fallbackSource,
  style,
  resizeMode = 'cover',
  accessibilityIgnoresInvertColors,
  onLoadDimensions,
}: CachedImageProps) {
  const primaryUri = toUri(source);
  const explicitFallback = toUri(fallbackSource ?? null);
  const autoFallback = primaryUri
    ? originalFromRender(primaryUri) || displayFromThumb(primaryUri)
    : null;
  const fallbackUri =
    explicitFallback ||
    (autoFallback && autoFallback !== primaryUri ? autoFallback : null);

  const [useFallback, setUseFallback] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    setUseFallback(false);
    setRetryKey(0);
  }, [primaryUri, fallbackUri]);

  const activeUri = useFallback && fallbackUri ? fallbackUri : primaryUri;

  const rnSource = useMemo(() => {
    if (useFallback && fallbackUri) return { uri: fallbackUri };
    return toRNSource(source);
  }, [useFallback, fallbackUri, source]);

  if (!rnSource) {
    return <View style={[style, styles.placeholder]} />;
  }

  return (
    <View style={[style, styles.shell]}>
      <RNImage
        key={`${activeUri ?? 'img'}-${retryKey}`}
        source={rnSource}
        style={StyleSheet.absoluteFill}
        resizeMode={resizeMode}
        accessibilityIgnoresInvertColors={accessibilityIgnoresInvertColors}
        onLoad={(e) => {
          const w = e?.nativeEvent?.source?.width;
          const h = e?.nativeEvent?.source?.height;
          if (w && h && onLoadDimensions) onLoadDimensions(w, h);
          if (
            !useFallback &&
            primaryUri &&
            /_t\.[a-z0-9]+($|\?)/i.test(primaryUri)
          ) {
            markThumbExists(primaryUri);
          }
        }}
        onError={() => {
          if (!useFallback && fallbackUri) {
            if (primaryUri && /_t\.[a-z0-9]+($|\?)/i.test(primaryUri)) {
              markThumbMissing(primaryUri);
            }
            setUseFallback(true);
            return;
          }
          if (retryKey < 2) {
            const next = retryKey + 1;
            setTimeout(() => setRetryKey(next), 350 * next);
          }
        }}
      />
    </View>
  );
}

export const cachedImageStyles = StyleSheet.create({
  fill: { width: '100%', height: '100%' },
});

const styles = StyleSheet.create({
  shell: {
    overflow: 'hidden',
    backgroundColor: PLACEHOLDER_BG,
  },
  placeholder: {
    backgroundColor: PLACEHOLDER_BG,
  },
});
