/**
 * Display URLs for Supabase Storage images.
 *
 * Transforms OFF by default (`USE_STORAGE_IMAGE_TRANSFORMS = false`):
 * serve original `/object/public/...` URLs; client sizes them.
 *
 * Ship note: keep USE_STORAGE_IMAGE_TRANSFORMS=false. Also disable Image
 * Transformations in Supabase Dashboard → Storage → Settings so old app
 * builds cannot burn transform quota. Free plan has no transforms; after a
 * Free downgrade, watch egress (5 GB) — serve small upload-time originals.
 *
 * When transforms are enabled (paid plan + dashboard toggle on), object URLs
 * rewrite to `/render/image/public/...?width&height&resize&quality`.
 */

export type DisplaySize = 'avatar' | 'grid' | 'cover' | 'feed' | 'full';

type TransformOpts = {
  width: number;
  height?: number;
  resize?: 'cover' | 'contain';
  quality?: number;
};

/**
 * Kill switch for `/storage/v1/render/image/...`.
 * Keep false on the free plan. Flip to true only if Image Transformations
 * are included in a paid Supabase plan.
 */
export const USE_STORAGE_IMAGE_TRANSFORMS = false;

const PRESETS: Record<Exclude<DisplaySize, 'full'>, TransformOpts> = {
  // Profile / list avatars — 3x enough for up to ~85pt circles on retina
  avatar: { width: 256, height: 256, resize: 'cover', quality: 85 },
  // Profile post grid + album photo tiles (~130px on device)
  grid: { width: 320, height: 320, resize: 'cover', quality: 65 },
  // Album preview cards on profile rail
  cover: { width: 400, height: 400, resize: 'cover', quality: 68 },
  // Home feed / collage display (not crop editor).
  // Width-only + cover — never pad letterbox bars into the bitmap.
  feed: { width: 900, resize: 'cover', quality: 72 },
};

const OBJECT_PUBLIC = '/storage/v1/object/public/';
const RENDER_PUBLIC = '/storage/v1/render/image/public/';

function isHttpUrl(url: string): boolean {
  return /^https?:\/\//i.test(url.trim());
}

/** True when this is already a Storage render (transform) URL. */
export function isStorageRenderUrl(url: string): boolean {
  return /\/storage\/v1\/render\/image\//i.test(url);
}

/** True when this is a Supabase public object URL we can transform. */
export function isStorageObjectPublicUrl(url: string): boolean {
  return /\/storage\/v1\/object\/public\//i.test(url);
}

/**
 * Strip a render URL back to the original object URL (drops transform query).
 * Non-render URLs pass through with query intact.
 */
export function toStorageObjectUrl(url: string): string {
  const raw = String(url ?? '').trim();
  if (!raw || !isStorageRenderUrl(raw)) return raw;
  const base = raw.split('?')[0] ?? raw;
  return base.replace(RENDER_PUBLIC, OBJECT_PUBLIC);
}

/**
 * Sibling thumb object uploaded as `foo_t.jpg` next to display `foo.jpg`.
 * Returns null when URL already looks like a thumb or isn't a Storage object.
 */
export function thumbSiblingObjectUrl(
  url: string | null | undefined,
): string | null {
  if (url == null) return null;
  const raw = toStorageObjectUrl(String(url).trim());
  if (!raw || !isHttpUrl(raw) || !isStorageObjectPublicUrl(raw)) return null;
  if (/_t\.[a-z0-9]+($|\?)/i.test(raw)) return raw;
  const q = raw.indexOf('?');
  const base = q >= 0 ? raw.slice(0, q) : raw;
  const query = q >= 0 ? raw.slice(q) : '';
  const dot = base.lastIndexOf('.');
  if (dot <= 0) return `${base}_t${query}`;
  return `${base.slice(0, dot)}_t${base.slice(dot)}${query}`;
}

/**
 * Rewrite a Supabase public object URL for display.
 * Free plan: never hits Image Transforms. For grid/cover/avatar, prefer the
 * upload-time `_t` sibling so feeds don't re-download 1080px originals.
 * Paid transforms: optional sized render URL when USE_STORAGE_IMAGE_TRANSFORMS.
 */
export function storageDisplayUrl(
  url: string | null | undefined,
  size: DisplaySize = 'feed',
  override?: Partial<TransformOpts>,
): string {
  if (url == null) return '';
  const raw = String(url).trim();
  if (!raw || !isHttpUrl(raw)) return raw;

  const objectUrl = toStorageObjectUrl(raw);

  // Never burn transform quota on free plan — also neutralize stale render URLs.
  if (!USE_STORAGE_IMAGE_TRANSFORMS) {
    // Already a thumb object (feed RPC may return thumb_url) — use as-is.
    if (/_t\.[a-z0-9]+($|\?)/i.test(objectUrl)) return objectUrl;
    // Only rewrite to `_t` when we KNOW the thumb exists. Blindly probing
    // missing thumbs caused 404 → blank/gray flash → full image on every
    // old photo. New uploads call markThumbExists(); feed RPC returns thumb_url.
    if (
      size === 'grid' ||
      size === 'cover' ||
      size === 'avatar' ||
      size === 'feed'
    ) {
      try {
        // Lazy require avoids circular init with thumbRegistry → displayUrl.
        const {
          hasKnownThumb,
          isThumbKnownMissing,
        } = require('./thumbRegistry') as typeof import('./thumbRegistry');
        if (!isThumbKnownMissing(objectUrl) && hasKnownThumb(objectUrl)) {
          return thumbSiblingObjectUrl(objectUrl) || objectUrl;
        }
      } catch {
        // fall through to display object
      }
    }
    return objectUrl;
  }

  if (size === 'full') return objectUrl;
  if (isStorageRenderUrl(raw)) return raw;
  if (!isStorageObjectPublicUrl(raw)) return raw;

  const preset = { ...PRESETS[size], ...override };
  // Strip prior query (e.g. ?t= cache-bust) — transforms use their own params.
  const base = objectUrl.split('?')[0] ?? objectUrl;
  const renderBase = base.replace(OBJECT_PUBLIC, RENDER_PUBLIC);
  const params = new URLSearchParams();
  params.set('width', String(preset.width));
  if (preset.height != null) params.set('height', String(preset.height));
  params.set('resize', preset.resize ?? 'cover');
  params.set('quality', String(preset.quality ?? 70));
  return `${renderBase}?${params.toString()}`;
}

/** Avatar URL — originals on free plan; sized render when transforms enabled. */
export function avatarDisplayUrl(
  url: string | null | undefined,
  pointSize: number,
): string {
  const dim = Math.min(512, Math.max(160, Math.ceil(pointSize * 3)));
  return storageDisplayUrl(url, 'avatar', {
    width: dim,
    height: dim,
    quality: 85,
  });
}

/** Map any Image-ish source through a display size (numbers / empty untouched). */
export function withDisplaySize(
  source: string | number | null | undefined,
  size: DisplaySize,
): string | number | null | undefined {
  if (source == null || typeof source === 'number') return source;
  if (typeof source !== 'string') return source;
  return storageDisplayUrl(source, size);
}

/** Collect http(s) display URLs for prefetch (skips modules / empty). */
export function collectPrefetchUrls(
  urls: Array<string | number | null | undefined>,
  size: DisplaySize,
  limit = 24,
): string[] {
  const out: string[] = [];
  for (const u of urls) {
    if (out.length >= limit) break;
    if (typeof u !== 'string' || !u.trim()) continue;
    const display = storageDisplayUrl(u, size);
    if (isHttpUrl(display)) out.push(display);
  }
  return out;
}
