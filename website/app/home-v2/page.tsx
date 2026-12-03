import Image from 'next/image';
import Link from 'next/link';
import type { Metadata } from 'next';
import { Caveat_Brush } from 'next/font/google';
import { Phone } from '@/components/Phone';
import { Reveal } from '@/components/Reveal';
import { FEATURES, SITE } from '@/lib/site';
import styles from './home-v2.module.css';

/* Caveat Brush: free thick paint-brush stand-in for Canva Handelson Two */
const brush = Caveat_Brush({
  weight: '400',
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-brush',
});

export const metadata: Metadata = {
  title: 'New home preview',
  description:
    'Preview of a smoother Abroadster landing page with postcard branding and a clearer, more modern layout.',
  robots: { index: false, follow: false },
};

const DESTINATIONS = [
  'Paris',
  'Barcelona',
  'Florence',
  'Berlin',
  'Lisbon',
  'Prague',
  'Madrid',
  'Rome',
  'Amsterdam',
  'Vienna',
  'Copenhagen',
  'Athens',
];

const PROMISES = [
  'See classmates and friends on a live study-abroad map',
  'Plan weekends with trips, invites, and shared albums',
  'Stamp posts, chat in school communities, keep the semester together',
];

export default function HomeV2PreviewPage() {
  const chips = [...DESTINATIONS, ...DESTINATIONS];

  return (
    <div className={`${styles.page} ${brush.variable}`}>
      <p className={styles.previewNote}>
        Preview · Main landing redesign (current Home stays live until switch)
      </p>

      <section className={styles.hero} aria-label="Abroadster preview hero">
        <Image
          src="/figma/stamp.png"
          alt=""
          width={136}
          height={136}
          className={styles.postage}
          aria-hidden
          priority
        />
        <div className={styles.heroInner}>
          <div className={styles.heroCopy}>
            <p className={styles.eyebrow}>Study abroad with</p>
            <Image
              src="/figma/logo-filled.png"
              alt="Abroadster"
              width={1024}
              height={283}
              className={styles.logo}
              priority
              unoptimized
              sizes="(max-width: 960px) 90vw, 520px"
            />
            <h1 className={styles.headline}>
              <span className={styles.joinWord}>JOIN</span>
              <span className={styles.headlineRest}>
                your friends&apos; next adventure
              </span>
            </h1>
            <p className={styles.lede}>
              The social map for students abroad. Classmates nearby, weekend
              trips, school chats, and photos worth keeping.
            </p>
            <div className={styles.ctaRow}>
              <a
                href={SITE.appStoreUrl}
                className={`store-badge ${styles.storeBadge}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Download on the App Store"
              >
                <Image
                  src="/figma/app-store-figma.png"
                  alt="Download on the App Store"
                  width={440}
                  height={144}
                  priority
                />
              </a>
              <Link href="/features" className={styles.secondaryCta}>
                How it works
              </Link>
            </div>
          </div>

          <div className={styles.heroVisual}>
            <div className={styles.heroGlow} aria-hidden />
            <Image
              src="/figma/phone-map-hero.png"
              alt="Abroadster map showing friends and programs in Paris"
              width={476}
              height={674}
              className={styles.heroPhone}
              priority
              sizes="(max-width: 960px) 78vw, 420px"
            />
          </div>
        </div>
      </section>

      <div className={styles.pulse} aria-label="Study abroad cities">
        <div className={styles.pulseTrack}>
          {chips.map((city, i) => (
            <span key={`${city}-${i}`} className={styles.chip}>
              <span className={styles.chipDot} aria-hidden />
              {city}
            </span>
          ))}
        </div>
      </div>

      <section id="about" className={styles.about}>
        <div className={styles.aboutGrid}>
          <Reveal>
            <p className={styles.sectionKicker}>About</p>
            <h2 className={styles.sectionTitle}>
              <span className={styles.brushAccent}>Your semester</span>
              <span className={styles.sectionTitleRest}>, in one place</span>
            </h2>
            <p className={styles.sectionBody}>
              Abroadster keeps the people, plans, and photos of study abroad
              together so weekends don&apos;t die in a group chat.
            </p>
            <ul className={styles.promiseList}>
              {PROMISES.map((item) => (
                <li key={item}>
                  <span className={styles.stampMark} aria-hidden />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </Reveal>

          <Reveal delay={0.08}>
            <div className={styles.aboutPanel}>
              <div className={styles.aboutPanelInner}>
                <p className={styles.aboutPanelTitle}>Ready when you land</p>
                <p className={styles.aboutPanelBody}>
                  Open the map, find who&apos;s already there, and jump into trips
                  your classmates are planning this weekend.
                </p>
                <Link href="/features" className={styles.panelCta}>
                  Explore features
                </Link>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      <section className={styles.beats} id="how-it-works" aria-label="How Abroadster works">
        <div className={styles.beatsHead}>
          <p className={styles.sectionKicker}>How it works</p>
          <h2 className={styles.sectionTitle}>
            <span className={styles.brushAccent}>Everything</span>
            <span className={styles.sectionTitleRest}> the semester needs</span>
          </h2>
          <p className={styles.sectionBody}>
            Same product stories as today. Clearer rhythm, more breathing room,
            postcard identity intact.
          </p>
        </div>

        {FEATURES.map((f, i) => (
          <Reveal
            key={f.slug}
            className={`${styles.beat} ${i % 2 === 1 ? styles.flip : ''}`}
            id={f.slug}
            delay={i < 2 ? 0.04 * i : 0}
          >
            <div className={styles.copy}>
              <span className={styles.stampLabel}>{f.stamp}</span>
              <h2>{f.title}</h2>
              <p>{f.blurb}</p>
            </div>
            <Phone src={f.image} alt={f.alt} priority={i < 2} />
          </Reveal>
        ))}
      </section>

      <section className={styles.close}>
        <div className={styles.closeInner}>
          <p className={styles.closeTitle}>
            <span className={styles.joinWord}>Ready</span>
            <span className={styles.closeTitleRest}> when you are</span>
          </p>
          <p className={styles.closeBody}>
            Download Abroadster and see who&apos;s already in your city.
          </p>
          <a
            href={SITE.appStoreUrl}
            className={`store-badge ${styles.storeBadge}`}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Download on the App Store"
          >
            <Image
              src="/figma/app-store-figma.png"
              alt="Download on the App Store"
              width={440}
              height={144}
            />
          </a>
        </div>
      </section>
    </div>
  );
}
