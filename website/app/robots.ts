import type { MetadataRoute } from 'next';
import { SITE } from '@/lib/site';

export default function robots(): MetadataRoute.Robots {
  // Private/utility routes. Repeated in every named group because a named
  // user-agent group replaces the "*" group for that crawler. Program
  // detail pages stay crawlable even when noindex (quality gate), so
  // crawlers can see the directive; they are never blocked here.
  // /for-programs/code and /edit stay crawlable so their meta noindex is seen.
  const disallow = ['/admin', '/api'];
  const allow = '/';
  return {
    rules: [
      { userAgent: '*', allow, disallow },
      // Search crawlers (Googlebot/Bingbot/Applebot also match "*", listed
      // explicitly so the policy is unambiguous and future-proof).
      { userAgent: 'Googlebot', allow, disallow },
      { userAgent: 'Bingbot', allow, disallow },
      { userAgent: 'Applebot', allow, disallow },
      // AI search / answer crawlers are welcome; Abroadster wants to be cited.
      { userAgent: 'OAI-SearchBot', allow, disallow },
      { userAgent: 'ChatGPT-User', allow, disallow },
      { userAgent: 'Claude-SearchBot', allow, disallow },
      { userAgent: 'Claude-User', allow, disallow },
      { userAgent: 'PerplexityBot', allow, disallow },
      { userAgent: 'Perplexity-User', allow, disallow },
      // Model-training tokens: allowed for public marketing/directory pages
      // to maximize discovery (documented decision, SEO plan §7.2).
      { userAgent: 'GPTBot', allow, disallow },
      { userAgent: 'ClaudeBot', allow, disallow },
      { userAgent: 'Google-Extended', allow, disallow },
      { userAgent: 'Applebot-Extended', allow, disallow },
    ],
    sitemap: `${SITE.siteUrl}/sitemap.xml`,
  };
}
