import type { Metadata, Viewport } from 'next';
import { Courier_Prime, Plus_Jakarta_Sans } from 'next/font/google';
import { headers } from 'next/headers';
import { Analytics } from '@vercel/analytics/next';
import { SiteShell } from '@/components/SiteShell';
import { SITE } from '@/lib/site';
import './globals.css';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

const courier = Courier_Prime({
  weight: ['400', '700'],
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-courier',
});

const navSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: '600',
  display: 'swap',
  variable: '--font-nav',
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE.siteUrl),
  title: {
    default: `${SITE.name} · ${SITE.tagline}`,
    template: `%s · ${SITE.name}`,
  },
  description:
    'Abroadster is the social map for students studying abroad. Find classmates nearby, plan trips, share albums, and stay in touch.',
  // No canonical here: it would be inherited by every page and mark
  // them all as duplicates of the homepage. Each page sets its own.
  openGraph: {
    title: `${SITE.name} · ${SITE.tagline}`,
    description: 'See where everyone’s traveling and join the adventure.',
    type: 'website',
    url: SITE.siteUrl,
    siteName: SITE.name,
    locale: 'en_US',
    images: [
      {
        url: '/figma/logo-filled.png',
        width: 1024,
        height: 283,
        alt: 'Abroadster',
      },
    ],
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/favicon.png', sizes: '48x48', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
};

const JSON_LD = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': `${SITE.siteUrl}/#organization`,
      name: 'Abroadster',
      legalName: 'Simvest Co.',
      description:
        'Abroadster is a free social app and study abroad program directory that helps students meet other students in their city and program.',
      url: SITE.siteUrl,
      logo: `${SITE.siteUrl}/figma/logo-filled.png`,
      founder: {
        '@type': 'Person',
        name: 'Sami Moudarres',
        affiliation: { '@type': 'CollegeOrUniversity', name: 'Duke University' },
      },
      sameAs: [SITE.appStoreUrl, SITE.googlePlayUrl, SITE.instagramUrl, SITE.tiktokUrl],
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE.siteUrl}/#website`,
      name: 'Abroadster',
      url: SITE.siteUrl,
      inLanguage: 'en-US',
      publisher: { '@id': `${SITE.siteUrl}/#organization` },
    },
    {
      '@type': 'SoftwareApplication',
      name: 'Abroadster: Study Abroad',
      applicationCategory: 'SocialNetworkingApplication',
      operatingSystem: 'iOS, Android',
      url: SITE.siteUrl,
      downloadUrl: [SITE.appStoreUrl, SITE.googlePlayUrl],
      installUrl: [SITE.appStoreUrl, SITE.googlePlayUrl],
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
      author: { '@id': `${SITE.siteUrl}/#organization` },
      description:
        'Abroadster helps students studying abroad meet other students in their city and program, join city and program chats, plan trips together, and share photo albums.',
    },
  ],
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const headerList = await headers();
  const isAdminRoute = headerList.get('x-admin-route') === '1';
  const isInviteRoute = headerList.get('x-invite-route') === '1';
  const bare = isAdminRoute || isInviteRoute;

  return (
    <html lang="en-US" className={`${courier.variable} ${navSans.variable}`}>
      <body className={courier.className}>
        {!bare ? (
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD).replace(/</g, '\\u003c') }}
          />
        ) : null}
        {bare ? children : <SiteShell>{children}</SiteShell>}
        {!bare ? <Analytics /> : null}
      </body>
    </html>
  );
}
