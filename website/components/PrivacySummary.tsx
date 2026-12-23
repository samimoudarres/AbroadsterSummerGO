import Image from 'next/image';
import styles from './PrivacySummary.module.css';

const cards = [
  {
    title: 'A student community, verified',
    body: "Users can verify their student status using their school's .edu email address. Verification badges help students see who they can trust.",
    image: '/privacy/student-verification.png',
    alt: 'Verified Abroadster student badge',
    wideImage: true,
    width: 720,
    height: 784,
  },
  {
    title: 'Your map. Your comfort level.',
    body: 'Users can see the city you are studying in, but only approved mutual friends can see your actual location pin. You get to decide the precision of your location sharing: precise, city-level only, or hidden.',
    image: '/phones/map.png',
    alt: 'Abroadster map screen in Paris',
  },
  {
    title: 'Precise location is opt-in',
    body: 'If you choose precise location, Abroadster uses GPS only while the app is open. We do not request background or Always location access.',
    image: '/privacy/location-privacy.png',
    alt: 'Abroadster location privacy settings',
    wideImage: true,
    width: 610,
    height: 542,
  },
  {
    title: 'Share with intention',
    body: 'Your profile, posts, trips, messages, and map presence follow the audience and privacy choices you select. Private trip albums can stay limited to trip members.',
    image: '/privacy/trip-privacy-controls.jpg',
    alt: 'Abroadster trip controls for who can request and who can see a trip',
    wideImage: true,
    width: 1179,
    height: 895,
  },
];

export function PrivacySummary() {
  return (
    <section className={`wrap ${styles.summary}`} aria-labelledby="privacy-summary-title">
      <div className={styles.hero}>
        <div className={styles.heroCopy}>
          <p className={styles.eyebrow}>Your account, your choices</p>
          <h1 id="privacy-summary-title" className={styles.title}>
            Privacy &amp; Security
          </h1>
          <p className={styles.lead}>
            Meet people, make plans, and explore abroad with clear choices about
            what you share.
          </p>
          <div className={styles.actions}>
            <a className="btn btn-teal" href="#full-policy">
              Read the full policy
            </a>
            <a className="btn btn-outline" href="mailto:Sami@abroadster.org">
              Questions? Email us
            </a>
          </div>
        </div>
        <div className={styles.heroVisual}>
          <div className={styles.heroGlow} aria-hidden />
          <Image
            src="/figma/phone-map-hero.png"
            alt="Abroadster map showing friends and programs in Paris"
            width={1404}
            height={2010}
            className={styles.heroPhone}
            priority
            unoptimized
            quality={100}
            sizes="(max-width: 900px) 78vw, 420px"
          />
        </div>
      </div>

      <div className={styles.grid}>
        {cards.map((card) => (
          <article className={styles.card} key={card.title}>
            <div className={card.wideImage ? styles.wideShot : styles.phoneShot}>
              <Image
                src={card.image}
                alt={card.alt}
                width={card.width ?? 1125}
                height={card.height ?? 1998}
                className={styles.shotImage}
                sizes="(max-width: 700px) 42vw, 220px"
              />
            </div>
            <div className={styles.cardCopy}>
              <h2>{card.title}</h2>
              <p>{card.body}</p>
            </div>
          </article>
        ))}

        <article className={styles.card}>
          <div className={styles.controlPanel} aria-hidden>
            <span>Report user or content</span>
            <span>Block account</span>
            <span>Delete account</span>
          </div>
          <div className={styles.cardCopy}>
            <h2>Moderation tools to help ensure student safety</h2>
            <p>
              Report users or content, block accounts, manage permissions, and
              delete your account from Settings.
            </p>
          </div>
        </article>

        <article className={styles.card}>
          <div className={styles.shieldWrap} aria-hidden>
            <svg viewBox="0 0 120 120" className={styles.shield}>
              <path d="M60 8 104 24v34c0 28-18 45-44 54C34 103 16 86 16 58V24L60 8Z" />
              <rect x="42" y="52" width="36" height="30" rx="6" />
              <path d="M50 52v-8a10 10 0 0 1 20 0v8" fill="none" />
              <circle cx="60" cy="67" r="4" />
            </svg>
          </div>
          <div className={styles.cardCopy}>
            <h2>Your information is protected</h2>
            <p>
              Connections use HTTPS/TLS encryption, stored data is encrypted,
              and passwords are stored in hashed form.
            </p>
          </div>
        </article>
      </div>

      <div className={styles.footerCard}>
        <div>
          <h2>Want the full details?</h2>
          <p>The complete Privacy Policy is right below.</p>
        </div>
        <a className="btn btn-teal" href="#full-policy">
          Continue to full policy
        </a>
      </div>
    </section>
  );
}
