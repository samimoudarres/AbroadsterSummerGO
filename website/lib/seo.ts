import type { Metadata } from 'next';
import { SITE } from './site';

/** Collapse whitespace and truncate a meta description at a word boundary. */
export function truncateDescription(text: string, maxLength = 160): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLength) return clean;
  const cut = clean.slice(0, maxLength - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 40 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
}

/** Per-page metadata with canonical + OpenGraph on the canonical domain. */
export function pageMetadata({
  title,
  description,
  path,
  type = 'website',
  image,
  robots,
  absoluteTitle = false,
}: {
  title: string;
  description: string;
  path: string;
  type?: 'website' | 'article';
  /** Absolute or root-relative image URL; defaults to the Abroadster logo. */
  image?: string;
  robots?: Metadata['robots'];
  /** Skip the root layout's "%s · Abroadster" title template. */
  absoluteTitle?: boolean;
}): Metadata {
  const url = `${SITE.siteUrl}${path === '/' ? '' : path}`;
  const cleanDescription = truncateDescription(description);
  const socialTitle = absoluteTitle ? title : `${title} · ${SITE.name}`;
  const validImage =
    image && (/^https?:\/\//i.test(image) || image.startsWith('/')) ? image : undefined;
  const images = validImage
    ? [
        {
          url: validImage.startsWith('http') ? validImage : `${SITE.siteUrl}${validImage}`,
          alt: SITE.name,
        },
      ]
    : [
        {
          url: `${SITE.siteUrl}/figma/logo-filled.png`,
          width: 1024,
          height: 283,
          alt: 'Abroadster',
        },
      ];
  return {
    title: absoluteTitle ? { absolute: title } : title,
    description: cleanDescription,
    alternates: { canonical: url },
    ...(robots ? { robots } : {}),
    openGraph: {
      title: socialTitle,
      description: cleanDescription,
      url,
      siteName: SITE.name,
      locale: 'en_US',
      type,
      images,
    },
    twitter: {
      card: 'summary_large_image',
      title: socialTitle,
      description: cleanDescription,
      images: images.map((entry) => entry.url),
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

export type BreadcrumbItem = { name: string; path?: string };

/** BreadcrumbList matching the visible page hierarchy. */
export function breadcrumbJsonLd(items: BreadcrumbItem[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      ...(item.path
        ? { item: `${SITE.siteUrl}${item.path === '/' ? '' : item.path}` }
        : {}),
    })),
  };
}

/** Article schema for guide/city/data pages; dates must match the visible meta line. */
export function articleJsonLd({
  headline,
  path,
  dateModified,
}: {
  headline: string;
  path: string;
  dateModified?: string;
}) {
  const url = `${SITE.siteUrl}${path}`;
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    '@id': `${url}#article`,
    headline,
    inLanguage: 'en-US',
    isPartOf: { '@id': `${SITE.siteUrl}/#website` },
    url,
    mainEntityOfPage: url,
    image: `${SITE.siteUrl}/figma/logo-filled.png`,
    ...(dateModified ? { dateModified } : {}),
    author: {
      '@type': 'Organization',
      '@id': `${SITE.siteUrl}/#organization`,
      name: SITE.name,
      url: SITE.siteUrl,
    },
    publisher: {
      '@type': 'Organization',
      '@id': `${SITE.siteUrl}/#organization`,
      name: SITE.name,
      url: SITE.siteUrl,
    },
  };
}

/** Serialize JSON-LD safely for inline <script> (user text cannot break out). */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}
