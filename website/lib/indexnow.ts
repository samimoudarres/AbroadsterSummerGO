import { SITE } from './site';

/**
 * IndexNow (Bing/Yandex) submission for newly published program pages.
 * The key is public by design: it is served at /<key>.txt to prove domain
 * ownership. Submission is best-effort and must never break publishing.
 */
export const INDEXNOW_KEY = 'ba7f1c12c5a65315c9c1952c8105f9f4';

export async function submitIndexNow(urls: string[]): Promise<void> {
  if (process.env.NODE_ENV !== 'production') return;
  // Vercel previews also run NODE_ENV=production; only ping from real prod.
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production') return;
  const urlList = urls.filter((url) => url.startsWith(`${SITE.siteUrl}/`));
  if (!urlList.length) return;
  try {
    const response = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        host: new URL(SITE.siteUrl).host,
        key: INDEXNOW_KEY,
        keyLocation: `${SITE.siteUrl}/${INDEXNOW_KEY}.txt`,
        urlList,
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      console.error('IndexNow submission failed', response.status);
    }
  } catch {
    // Search engines still discover the page via sitemap and internal links.
  }
}
