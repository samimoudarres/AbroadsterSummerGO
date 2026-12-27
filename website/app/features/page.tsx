import { pageMetadata } from '@/lib/seo';
import Image from 'next/image';
import Link from 'next/link';
import { Phone } from '@/components/Phone';
import { Reveal } from '@/components/Reveal';
import { FEATURES, SITE } from '@/lib/site';
import styles from './features.module.css';

export const metadata = pageMetadata({
  title: 'How It Works: Map, Chats, Trips and Albums',
  description:
    'How Abroadster works for study abroad students: a map of students in your city, program and city chats, trip planning, shared albums, stamps, and profiles.',
  path: '/features',
});

export default function FeaturesPage() {
  return (
    <div className={styles.page}>
      <section className={`wrap ${styles.strip}`}>
        <p className={styles.kicker}>How it works</p>
        <h1 className={styles.title}>
          <span className={styles.brush}>Everything</span>
          <span className={styles.titleRest}> the semester needs</span>
        </h1>
        <p className={styles.lede}>
          Six screens from the real app. Scroll through and see what you get.
        </p>
      </section>

      <section className="wrap">
        {FEATURES.map((f, i) => (
          <Reveal
            key={f.slug}
            id={f.slug}
            className={`${styles.row} ${i % 2 === 1 ? styles.flip : ''}`}
          >
            <div className={styles.copy}>
              <span className={styles.stamp}>{f.stamp}</span>
              <h2>{f.title}</h2>
              <p>{f.blurb}</p>
            </div>
            <Phone src={f.image} alt={f.alt} priority={i === 0} />
          </Reveal>
        ))}
      </section>

      <section className={styles.end}>
        <div className={`wrap ${styles.endInner}`}>
          <div>
            <p className={styles.endBrush}>Ready</p>
            <p className={styles.endRest}>to join the map?</p>
          </div>
          <div className={styles.endCta}>
            <a
              href={SITE.appStoreUrl}
              className={`store-badge ${styles.badge}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Image
                src="/app-store-badge.svg"
                alt="Download on the App Store"
                width={596}
                height={200}
                unoptimized
              />
            </a>
            <Link href="/contact" className="btn btn-cream">
              Contact
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}

