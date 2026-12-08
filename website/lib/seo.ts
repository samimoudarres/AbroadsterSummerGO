import type { Metadata } from 'next';
import { SITE } from './site';

/** Per-page metadata with canonical + OpenGraph on the canonical domain. */
export function pageMetadata({
  title,
  description,
  path,
}: {
  title: string;
  description: string;
  path: string;
}): Metadata {
  const url = `${SITE.siteUrl}${path}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title: `${title} · ${SITE.name}`,
      description,
      url,
      siteName: SITE.name,
      type: 'article',
      images: [
        {
          url: `${SITE.siteUrl}/figma/logo-filled.png`,
          width: 1024,
          height: 283,
          alt: 'Abroadster',
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: `${title} · ${SITE.name}`,
      description,
      images: [`${SITE.siteUrl}/figma/logo-filled.png`],
    },
  };
}

export type Faq = { question: string; answer: string };

export function faqJsonLd(faqs: Faq[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({
      '@type': 'Question',
      name: f.question,
      acceptedAnswer: { '@type': 'Answer', text: f.answer },
    })),
  };
}
