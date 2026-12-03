import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View, type ImageStyle, type StyleProp } from 'react-native';
import {
  Image as ExpoImage,
  type ImageContentFit,
  type ImageProps,
} from 'expo-image';
import { colors } from '../../constants/theme';
import { isStorageRenderUrl, toStorageObjectUrl } from '../../lib/images/displayUrl';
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

/** Soft warm wash — never black/gray empty media while bits arrive. */
const PLACEHOLDER_BG = colors.brandCream;
/** Tiny neutral blurhash so expo-image paints something instantly. */
const SOFT_BLURHASH = 'L6PZfSi_.AyE_3t7t7R**0o#DgR4';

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

function toExpoSource(source: SourceInput): ImageProps['source'] {
  if (source == null || source === '') return null;
  if (typeof source === 'number') return source;
  const uri = toUri(source);
  return uri ? { uri } : null;
}

/** If display URL is a transform, recover the original object URL for fallback. */
function originalFromRender(uri: string): string | null {
  if (!isStorageRenderUrl(uri)) return null;
  const base = uri.split('?')[0] ?? uri;
  return base.replace(
    '/storage/v1/render/image/public/',
    '/storage/v1/object/public/',
  );
}

/** If we requested a `_t` thumb that doesn't exist yet, fall back to display. */
function displayFromThumb(uri: string): string | null {
  const objectUrl = toStorageObjectUrl(uri);
  if (!/_t\.[a-z0-9]+($|\?)/i.test(objectUrl)) return null;
  return objectUrl.replace(/_t(\.[a-z0-9]+)($|\?)/i, '$1$2');
}

export type CachedImageProps = {
  source: SourceInput;
  /** Optional explicit fallback (defaults to original Storage object if source is a render URL). */
  fallbackSource?: SourceInput;
  style?: StyleProp<ImageStyle>;
  contentFit?: ImageContentFit;
  resizeMode?: 'cover' | 'contain' | 'stretch' | 'center';
  recyclingKey?: string;
  priority?: 'low' | 'normal' | 'high';
  transition?: number;
  accessibilityIgnoresInvertColors?: boolean;
  onLoadDimensions?: (width: number, height: number) => void;
};

function fitFromResizeMode(
  resizeMode?: CachedImageProps['resizeMode'],
): ImageContentFit {
  if (resizeMode === 'contain') return 'contain';
  if (resizeMode === 'stretch') return 'fill';
  if (resizeMode === 'center') return 'none';
  return 'cover';
}

/** Native: expo-image with memory+disk cache + soft placeholder + thumb→display fallback. */
export function CachedImage({
  source,
  fallbackSource,
  style,
  contentFit,
  resizeMode = 'cover',
  recyclingKey,
  priority = 'normal',
  transition = 80,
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

  const activeSource = useMemo(() => {
    if (useFallback && fallbackUri) return { uri: fallbackUri };
    return toExpoSource(source);
  }, [useFallback, fallbackUri, source]);

  const fit = contentFit ?? fitFromResizeMode(resizeMode);

  if (activeSource == null) {
    return <View style={[style, styles.placeholder]} />;
  }

  return (
    <View style={[style, styles.shell]}>
      <ExpoImage
        key={`${activeUri ?? 'img'}-${retryKey}`}
        source={activeSource}
        style={StyleSheet.absoluteFill}
        contentFit={fit}
        cachePolicy="memory-disk"
        recyclingKey={recyclingKey ?? activeUri ?? undefined}
        priority={priority}
        transition={transition}
        placeholder={{ blurhash: SOFT_BLURHASH }}
        placeholderContentFit={fit}
        accessibilityIgnoresInvertColors={accessibilityIgnoresInvertColors}
        onLoad={(e) => {
          const w = e?.source?.width;
          const h = e?.source?.height;
          if (w && h && onLoadDimensions) onLoadDimensions(w, h);
          // Successful thumb load — remember so feed keeps using the small file.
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
          // Transient network/storage blip — remount once or twice.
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
