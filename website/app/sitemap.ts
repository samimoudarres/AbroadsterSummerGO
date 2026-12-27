import type { MetadataRoute } from 'next';
import { SITE } from '@/lib/site';
import { CITIES } from '@/lib/cities';
import { loadIndexableProgramsForSitemap } from '@/lib/programs/catalog';

// Regenerate at most every 10 minutes so newly published program profiles that pass
// the indexation quality gate appear without a redeploy.
export const revalidate = 600;

const STATIC_PATHS: { path: string; priority: number }[] = [
  { path: '/', priority: 1 },
  { path: '/programs', priority: 0.9 },
  { path: '/features', priority: 0.8 },
  { path: '/guides/how-to-make-friends-studying-abroad', priority: 0.9 },
  { path: '/guides/best-apps-to-meet-students-abroad', priority: 0.9 },
  { path: '/guides/meet-students-before-you-go-abroad', priority: 0.8 },
  { path: '/statistics', priority: 0.8 },
  { path: '/about', priority: 0.7 },
  { path: '/for-programs', priority: 0.6 },
  { path: '/contact', priority: 0.5 },
  { path: '/support', priority: 0.4 },
  { path: '/privacy', priority: 0.3 },
  { path: '/terms', priority: 0.3 },
  { path: '/delete-account', priority: 0.3 },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const lastModified = new Date('2026-12-26');
  const entries: MetadataRoute.Sitemap = [
    ...STATIC_PATHS.map(({ path, priority }) => ({
      url: `${SITE.siteUrl}${path === '/' ? '' : path}`,
      lastModified,
      changeFrequency: 'monthly' as const,
      priority,
    })),
    ...CITIES.map((city) => ({
      url: `${SITE.siteUrl}/cities/${city.slug}`,
      lastModified,
      changeFrequency: 'monthly' as const,
      priority: 0.8,
    })),
  ];

  // Only program pages that pass the quality gate are listed. If the
  // database is unreachable, serve the static sitemap rather than failing.
  try {
    const programs = await loadIndexableProgramsForSitemap();
    for (const program of programs) {
      entries.push({
        url: `${SITE.siteUrl}/programs/${encodeURIComponent(program.slug)}`,
        lastModified: program.lastModified,
        changeFrequency: 'monthly',
        priority: 0.7,
      });
    }
  } catch (error) {
    // Static entries above remain valid on their own; log so a database
    // outage dropping program URLs is visible in server logs.
    console.error('Sitemap: program query failed, serving static entries only', error);
  }

  return entries;
}
