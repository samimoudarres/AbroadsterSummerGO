import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { Image } from 'react-native';

/**
 * Longest edge / JPEG quality for uploads.
 * Tuned for Free-plan egress (5 GB/mo): no Storage transforms, so every
 * feed/avatar/about-you load ships these bytes. Keep files small.
 */
export type UploadPreset = 'feed' | 'album' | 'aboutYou' | 'avatar';

const PRESETS: Record<
  UploadPreset,
  { maxEdge: number; quality: number }
> = {
  // Display / lightbox (~900 long edge — sharp on phone, lighter on Free egress)
  feed: { maxEdge: 900, quality: 0.68 },
  // Album lightbox / open photo
  album: { maxEdge: 900, quality: 0.66 },
  // Friend Finder card open
  aboutYou: { maxEdge: 900, quality: 0.66 },
  // Profile circles — never need more than ~512
  avatar: { maxEdge: 512, quality: 0.72 },
};

/** Grid / feed-tile thumbs — kept tiny so Free egress stays under 5 GB. */
export const THUMB_MAX_EDGE = 360;
export const THUMB_QUALITY = 0.6;

export type OptimizedUpload = {
  uri: string;
  /** True when re-encoded to JPEG via manipulator. */
  jpeg: boolean;
};

function isRemoteOrDataUri(uri: string) {
  return /^(https?:|data:)/i.test(uri);
}

function getImageSize(uri: string): Promise<{ w: number; h: number } | null> {
  return new Promise((resolve) => {
    Image.getSize(
      uri,
      (w, h) => resolve({ w, h }),
      () => resolve(null),
    );
  });
}

/**
 * Downscale + JPEG-compress a local image before Storage upload.
 * Remote/data URIs are returned unchanged (jpeg: false).
 * On failure, returns the original URI (jpeg: false).
 *
 * @deprecated opts.album — prefer preset: 'album'
 */
export async function optimizeLocalImageForUpload(
  localUri: string,
  opts?: { album?: boolean; preset?: UploadPreset },
): Promise<OptimizedUpload> {
  if (!localUri || typeof localUri !== 'string' || isRemoteOrDataUri(localUri)) {
    return { uri: localUri, jpeg: false };
  }

  const presetName: UploadPreset =
    opts?.preset ?? (opts?.album ? 'album' : 'feed');
  const { maxEdge, quality } = PRESETS[presetName];

  try {
    const size = await getImageSize(localUri);
    const actions: Array<{ resize: { width: number } | { height: number } }> =
      [];
    const longest = size ? Math.max(size.w, size.h) : null;
    // Skip re-encode when already a small JPEG — saves a freeze on 1–2 photo uploads.
    const alreadyJpeg = /\.jpe?g($|\?)/i.test(localUri);
    if (longest != null && longest <= maxEdge && alreadyJpeg) {
      return { uri: localUri, jpeg: false };
    }
    // Always re-encode HEIC/PNG (and oversized JPEG) so dumps don't ship huge.
    if (longest != null && longest > maxEdge) {
      if (size!.w >= size!.h) {
        actions.push({ resize: { width: maxEdge } });
      } else {
        actions.push({ resize: { height: maxEdge } });
      }
    }

    const result = await manipulateAsync(localUri, actions, {
      compress: quality,
      format: SaveFormat.JPEG,
    });
    if (!result.uri) return { uri: localUri, jpeg: false };
    return { uri: result.uri, jpeg: true };
  } catch {
    return { uri: localUri, jpeg: false };
  }
}

export function contentTypeForUpload(uri: string, jpeg: boolean): string {
  if (jpeg) return 'image/jpeg';
  const ext = uri.split('.').pop()?.split('?')[0]?.toLowerCase() || 'jpg';
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  return 'image/jpeg';
}

export function extensionForUpload(uri: string, jpeg: boolean): string {
  if (jpeg) return 'jpg';
  const ext = uri.split('.').pop()?.split('?')[0]?.toLowerCase() || 'jpg';
  if (ext === 'png' || ext === 'webp' || ext === 'jpg' || ext === 'jpeg') {
    return ext === 'jpeg' ? 'jpg' : ext;
  }
  return 'jpg';
}

export type OptimizedUploadPair = {
  /** ~1080px (or avatar 512) — used for open / lightbox / feed hero. */
  display: OptimizedUpload;
  /** ~400px sibling for grids / rails / lists. Null for avatars. */
  thumb: OptimizedUpload | null;
};

/**
 * Produce display + thumb variants for one local photo.
 * Thumb is skipped for avatars (already tiny) and remote URIs.
 */
export async function optimizeLocalImagePair(
  localUri: string,
  opts?: { album?: boolean; preset?: UploadPreset },
): Promise<OptimizedUploadPair> {
  const presetName: UploadPreset =
    opts?.preset ?? (opts?.album ? 'album' : 'feed');
  const display = await optimizeLocalImageForUpload(localUri, {
    preset: presetName,
  });
  if (presetName === 'avatar' || isRemoteOrDataUri(localUri)) {
    return { display, thumb: null };
  }
  try {
    const size = await getImageSize(display.uri);
    const actions: Array<{ resize: { width: number } | { height: number } }> =
      [];
    const longest = size ? Math.max(size.w, size.h) : null;
    if (longest == null || longest > THUMB_MAX_EDGE) {
      if (size && size.w >= size.h) {
        actions.push({ resize: { width: THUMB_MAX_EDGE } });
      } else if (size) {
        actions.push({ resize: { height: THUMB_MAX_EDGE } });
      } else {
        actions.push({ resize: { width: THUMB_MAX_EDGE } });
      }
    }
    const result = await manipulateAsync(display.uri, actions, {
      compress: THUMB_QUALITY,
      format: SaveFormat.JPEG,
    });
    if (!result.uri) return { display, thumb: null };
    return { display, thumb: { uri: result.uri, jpeg: true } };
  } catch {
    return { display, thumb: null };
  }
}

/**
 * Storage path convention: `…/foo.jpg` display + `…/foo_t.jpg` thumb.
 * displayUrl uses this to pick the right object without a DB column.
 */
export function thumbStoragePath(displayPath: string): string {
  const q = displayPath.indexOf('?');
  const base = q >= 0 ? displayPath.slice(0, q) : displayPath;
  const query = q >= 0 ? displayPath.slice(q) : '';
  const dot = base.lastIndexOf('.');
  if (dot <= 0) return `${base}_t${query}`;
  return `${base.slice(0, dot)}_t${base.slice(dot)}${query}`;
}
