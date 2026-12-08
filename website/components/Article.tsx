import Link from 'next/link';
import type { ReactNode } from 'react';
import { SITE } from '@/lib/site';
import { faqJsonLd, type Faq } from '@/lib/seo';
import styles from './article.module.css';

export { styles as articleStyles };

/** Shared shell for guide/city/statistics/about pages. */
export function Article({
  eyebrow,
  title,
  meta,
  children,
}: {
  eyebrow: string;
  title: string;
  meta?: string;
  children: ReactNode;
}) {
  return (
    <article className={`wrap ${styles.doc}`}>
      <p className={styles.eyebrow}>{eyebrow}</p>
      <h1 className={styles.title}>{title}</h1>
      {meta ? <p className={styles.meta}>{meta}</p> : null}
      {children}
      <AppCta />
    </article>
  );
}

export function AppCta() {
  return (
    <div className={styles.cta}>
      <p>
        Abroadster is a free app for students studying abroad. Find students
        in your city and program, join city and program chats, and plan trips
        together.
      </p>
      <div className={styles.ctaLinks}>
        <a href={SITE.appStoreUrl} target="_blank" rel="noopener noreferrer">
          Download on the App Store
        </a>
        <a href={SITE.googlePlayUrl} target="_blank" rel="noopener noreferrer">
          Get it on Google Play
        </a>
        <Link href="/features">How it works</Link>
      </div>
    </div>
  );
}

/** Visible FAQ section plus matching FAQPage JSON-LD. */
export function FaqSection({ faqs }: { faqs: Faq[] }) {
  return (
    <section className={styles.section}>
      <h2>Frequently asked questions</h2>
      {faqs.map((f) => (
        <div key={f.question}>
          <h3>{f.question}</h3>
          <p>{f.answer}</p>
        </div>
      ))}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd(faqs)) }}
      />
    </section>
  );
}
