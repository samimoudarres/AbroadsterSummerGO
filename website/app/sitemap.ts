import type { MetadataRoute } from 'next';
import { SITE } from '@/lib/site';
import { CITIES } from '@/lib/cities';

const STATIC_PATHS: { path: string; priority: number }[] = [
  { path: '/', priority: 1 },
  { path: '/features', priority: 0.8 },
  { path: '/guides/how-to-make-friends-studying-abroad', priority: 0.9 },
  { path: '/guides/best-apps-to-meet-students-abroad', priority: 0.9 },
  { path: '/guides/meet-students-before-you-go-abroad', priority: 0.8 },
  { path: '/statistics', priority: 0.8 },
  { path: '/about', priority: 0.7 },
  { path: '/contact', priority: 0.5 },
  { path: '/programs', priority: 0.8 },
  { path: '/for-programs', priority: 0.6 },
  { path: '/support', priority: 0.4 },
  { path: '/privacy', priority: 0.3 },
  { path: '/terms', priority: 0.3 },
  { path: '/delete-account', priority: 0.3 },
];

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date('2026-12-08');
  return [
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
}
