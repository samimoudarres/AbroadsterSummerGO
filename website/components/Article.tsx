import Link from 'next/link';
import type { ReactNode } from 'react';
import { SITE } from '@/lib/site';
import {
  articleJsonLd,
  breadcrumbJsonLd,
  faqJsonLd,
  serializeJsonLd,
  type BreadcrumbItem,
  type Faq,
} from '@/lib/seo';
import styles from './article.module.css';

export { styles as articleStyles };

/** Shared shell for guide/city/statistics/about pages. */
export function Article({
  eyebrow,
  title,
  meta,
  stamp = 'Abroadster Post',
  seo,
  children,
}: {
  eyebrow: string;
  title: string;
  meta?: string;
  stamp?: string;
  /** Invisible structured data; dateModified must match the visible meta line. */
  seo?: {
    path: string;
    dateModified?: string;
    breadcrumb: BreadcrumbItem[];
    /** Set false when the page carries its own schema (e.g. Dataset). */
    article?: boolean;
  };
  children: ReactNode;
}) {
  return (
    <article className={`wrap ${styles.doc}`}>
      {seo ? (
        <>
          {seo.article === false ? null : (
            <script
              type="application/ld+json"
              dangerouslySetInnerHTML={{
                __html: serializeJsonLd(
                  articleJsonLd({ headline: title, path: seo.path, dateModified: seo.dateModified }),
                ),
              }}
            />
          )}
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd(seo.breadcrumb)) }}
          />
        </>
      ) : null}
      <header className={styles.hero}>
        <span className={styles.stamp} aria-hidden="true">
          {stamp}
        </span>
        <p className={styles.eyebrow}>{eyebrow}</p>
        <h1 className={styles.title}>{title}</h1>
        {meta ? <p className={styles.meta}>{meta}</p> : null}
      </header>
      {children}
      <AppCta />
    </article>
  );
}

export function AppCta() {
  return (
    <div className={styles.cta}>
      <p className={styles.ctaTitle}>See you out there</p>
      <p>
        Abroadster is a free app for students studying abroad. Find students
        in your city and program, join city and program chats, and plan trips
        together.
      </p>
      <div className={styles.ctaLinks}>
        <a
          className={styles.ctaPrimary}
          href={SITE.appStoreUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          Download on the App Store
        </a>
        <a
          className={styles.ctaGhost}
          href={SITE.googlePlayUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          Get it on Google Play
        </a>
        <Link className={styles.ctaGhost} href="/features">
          How it works
        </Link>
      </div>
    </div>
  );
}

/** Visible FAQ section plus matching FAQPage JSON-LD. */
export function FaqSection({ faqs }: { faqs: Faq[] }) {
  return (
    <section className={styles.section}>
      <h2>Frequently asked questions</h2>
      <div className={styles.faq}>
        {faqs.map((f) => (
          <details key={f.question} className={styles.faqItem}>
            <summary>{f.question}</summary>
            <p>{f.answer}</p>
          </details>
        ))}
      </div>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqJsonLd(faqs)) }}
      />
    </section>
  );
}
