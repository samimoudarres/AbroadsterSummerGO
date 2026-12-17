import type { Metadata } from 'next';
import { SITE } from '../../lib/site';

/** Trip invite smart-link previews use the teal A app icon (not the wordmark). */
export const metadata: Metadata = {
  robots: { index: false, follow: false },
  title: 'Trip invite',
  description: 'Open this trip invite in Abroadster, or get the app on the App Store.',
  openGraph: {
    title: 'Join my trip on Abroadster',
    description: 'Open this invite in the Abroadster app to join the trip.',
    type: 'website',
    url: `${SITE.siteUrl}/invite`,
    siteName: SITE.name,
    images: [
      {
        url: '/brand/abroadster-app-icon.png',
        width: 1024,
        height: 1024,
        alt: 'Abroadster',
      },
    ],
  },
  twitter: {
    card: 'summary',
    title: 'Join my trip on Abroadster',
    description: 'Open this invite in the Abroadster app to join the trip.',
    images: [`${SITE.siteUrl}/brand/abroadster-app-icon.png`],
  },
};

export default function InviteLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
