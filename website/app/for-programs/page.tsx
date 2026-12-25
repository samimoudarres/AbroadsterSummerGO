import Image from 'next/image';
import Link from 'next/link';
import { TiltCard } from '@/components/programs/TiltCard';
import { pageMetadata } from '@/lib/seo';
import styles from './for-programs.module.css';

export const metadata = pageMetadata({
  title: 'For Study Abroad Programs',
  description:
    'Upload your study abroad program information on Abroadster so prospective students see a complete page, can message current students, and find your program first.',
  path: '/for-programs',
});

const STATS = [
  { value: '2,000+', label: 'Downloads on the Abroadster app', tone: 'cream' },
  { value: '70%', label: 'Week-over-week growth in the student community', tone: 'teal' },
  { value: '78%', label: 'Of students heading abroad the following semester', tone: 'cream' },
  { value: '1,600+', label: 'Study abroad programs already listed', tone: 'teal' },
] as const;

const AVATARS = [
  '/for-programs/avatar-1.jpg',
  '/for-programs/avatar-2.jpg',
  '/for-programs/avatar-4.jpg',
  '/for-programs/avatar-5.jpg',
  '/for-programs/avatar-6.jpg',
] as const;

function StudentRow() {
  return (
    <div className={styles.studentRow}>
      <div className={styles.avatarStack}>
        {AVATARS.map((src) => (
          <Image key={src} src={src} alt="" width={28} height={28} className={styles.avatar} />
        ))}
      </div>
      <span>abdullah and 35 others</span>
      <svg className={styles.chevron} viewBox="0 0 18 18" aria-hidden="true">
        <path d="M6.5 3.5 12 9l-5.5 5.5" />
      </svg>
    </div>
  );
}

function StudentReachOut() {
  return (
    <div className={styles.appCard}>
      <StudentRow />
      <p className={styles.askLabel}>Ask about this program</p>
      <div className={styles.askLine}>
        <div className={styles.askField}>How hard is it to make friends here?</div>
        <span className={styles.postQuestion}>Post question</span>
      </div>
    </div>
  );
}

export default function ForProgramsPage() {
  return (
    <div className={styles.page}>
      <section className={`wrap ${styles.hero}`}>
        <div className={styles.heroCopy}>
          <p className={styles.stampLine}>For study abroad programs</p>
          <h1 className={styles.title}>Your program page is already live.</h1>
          <p className={styles.lead}>
            Prospective students are already opening study abroad programs on
            Abroadster. If your page is blank, they leave with questions, but
            filling it keeps them hooked, able to compare, and reaching the
            students who already went.
          </p>
          <div className={styles.actions}>
            <Link className={styles.primary} href="/for-programs/code">
              Have a code?
            </Link>
            <Link className={styles.secondary} href="/programs">
              See program listings
            </Link>
          </div>
          <Link className={styles.request} href="/for-programs/request">
            Request a code to update your page
          </Link>
        </div>

        <div className={styles.stack}>
          <article className={`${styles.phoneCard} ${styles.blankCard}`}>
            <p className={styles.cardKicker}>What students see now</p>
            <div className={styles.appHead}>
              <div className={styles.appLogoFallback}>YB</div>
              <div>
                <h3>YEA Barcelona</h3>
                <p>Barcelona, Spain · Europe</p>
                <p className={styles.appLink}>Official website</p>
              </div>
            </div>
            <h4>Talk with students</h4>
            <StudentReachOut />
            <h4>Program Overview</h4>
            <div className={styles.appCard}>
              Details not uploaded by the institution are left blank
            </div>
          </article>

          <article className={`${styles.phoneCard} ${styles.filledCard}`}>
            <p className={styles.cardKicker}>After you fill it in</p>
            <span className={styles.stamp}>Boosted</span>
            <div className={styles.appHead}>
              <Image src="/for-programs/yea-logo-trim.png" alt="YEA Barcelona" width={48} height={48} className={styles.programLogo} />
              <div>
                <h3>YEA Barcelona</h3>
                <p>Barcelona, Spain · Europe</p>
                <p className={styles.appLink}>Official website</p>
              </div>
            </div>
            <h4>Talk with students</h4>
            <div className={styles.appCard}>
              <StudentRow />
            </div>
            <h4>Program Overview</h4>
            <div className={styles.appCard}>
              Semester courses, housing support, and a local team in Barcelona.
            </div>
            <h4>Photos</h4>
            <div className={styles.photoRow}>
              <Image src="/for-programs/photo-desert.jpg" alt="Students in the desert" width={220} height={160} />
              <Image src="/for-programs/photo-hike.jpg" alt="Students on a hike" width={220} height={160} />
              <Image src="/for-programs/photo-athens.jpg" alt="Students overlooking Athens" width={220} height={160} />
            </div>
          </article>
        </div>
      </section>

      <section className={styles.statsBand}>
        <div className={`wrap ${styles.stats}`}>
          {STATS.map((stat) => (
            <TiltCard className={`${styles.stat} ${stat.tone === 'teal' ? styles.statTeal : styles.statCream}`} key={stat.value}>
              <strong>{stat.value}</strong>
              <span>{stat.label}</span>
            </TiltCard>
          ))}
        </div>
      </section>

      <section className={styles.appBand}>
        <div className={`wrap ${styles.appBandInner}`}>
          <div>
            <h2>Students are already inside the app.</h2>
            <p>A blank page could tell them the program is not active.</p>
          </div>
          <div className={styles.phones}>
            <figure>
              <Image src="/phones/map.png" alt="Abroadster map of students and programs" width={220} height={440} />
              <figcaption>Find the city</figcaption>
            </figure>
            <figure>
              <Image src="/phones/feed.png" alt="Abroadster student feed" width={220} height={440} />
              <figcaption>See the semester</figcaption>
            </figure>
            <figure>
              <Image src="/phones/chat.png" alt="Abroadster student chat" width={220} height={440} />
              <figcaption>Ask the group</figcaption>
            </figure>
          </div>
        </div>
      </section>

      <section className={`wrap ${styles.section}`}>
        <h2>The advantage other directories cannot offer.</h2>
        <div className={styles.grid}>
          <TiltCard className={styles.point}>
            <div className={styles.pointVisual}>
              <div className={styles.avatarStack}>
                {AVATARS.slice(0, 4).map((src) => (
                  <Image key={src} src={src} alt="" width={36} height={36} className={styles.avatar} />
                ))}
              </div>
              <span>Talk with students</span>
            </div>
            <h3>Talk to current students</h3>
            <p>Prospective students can message people who already went.</p>
          </TiltCard>
          <TiltCard className={styles.point}>
            <div className={styles.pointPhotos}>
              <Image src="/for-programs/photo-desert.jpg" alt="" width={120} height={80} />
              <Image src="/for-programs/photo-hike.jpg" alt="" width={120} height={80} />
              <Image src="/for-programs/photo-athens.jpg" alt="" width={120} height={80} />
            </div>
            <h3>A page that looks finished</h3>
            <p>Photos, cost, housing, and how to apply sit on the page students open.</p>
          </TiltCard>
          <TiltCard className={styles.point}>
            <div className={styles.pointBoost}>
              <Image src="/for-programs/yea-logo-trim.png" alt="" width={42} height={42} />
              <div>
                <strong>YEA Barcelona</strong>
                <span>Listed first</span>
              </div>
              <em>Boosted</em>
            </div>
            <h3>Boosted placement</h3>
            <p>A submitted listing moves to the top in the app and on the website.</p>
          </TiltCard>
        </div>
      </section>

      <section className={`wrap ${styles.section}`}>
        <h2>If the page stays blank, students notice.</h2>
        <div className={styles.compare}>
          <TiltCard className={styles.point}>
            <div className={styles.miniPage}>
              <div className={styles.miniHead}>
                <span className={styles.appLogoFallback}>YB</span>
                <div>
                  <strong>YEA Barcelona</strong>
                  <span>Barcelona, Spain</span>
                </div>
              </div>
              <div className={styles.miniBlank}>
                <span>+</span><span>+</span><span>+</span>
              </div>
            </div>
            <h3>Without your information</h3>
            <p>Students see the name, the city, and empty photo tiles.</p>
          </TiltCard>
          <TiltCard className={styles.point}>
            <div className={styles.miniPage}>
              <div className={styles.miniHead}>
                <Image src="/for-programs/yea-logo-trim.png" alt="" width={42} height={42} className={styles.programLogo} />
                <div>
                  <strong>YEA Barcelona</strong>
                  <span>Barcelona, Spain</span>
                </div>
              </div>
              <div className={styles.miniPhotos}>
                <Image src="/for-programs/photo-desert.jpg" alt="" width={120} height={80} />
                <Image src="/for-programs/photo-hike.jpg" alt="" width={120} height={80} />
                <Image src="/for-programs/photo-athens.jpg" alt="" width={120} height={80} />
              </div>
            </div>
            <h3>With your information</h3>
            <p>Students see your photos, overview, and a boosted listing.</p>
          </TiltCard>
        </div>
      </section>

      <section className={`wrap ${styles.seoBand}`}>
        <Image src="/phones/profile.png" alt="Abroadster profile screen" width={180} height={360} />
        <div className={styles.listingMock}>
          <Image src="/for-programs/yea-logo-trim.png" alt="" width={48} height={48} className={styles.programLogo} />
          <div>
            <strong>YEA Barcelona</strong>
            <span>Barcelona, Spain</span>
          </div>
          <div className={styles.miniPhotos}>
            <Image src="/for-programs/photo-desert.jpg" alt="" width={120} height={80} />
            <Image src="/for-programs/photo-hike.jpg" alt="" width={120} height={80} />
            <Image src="/for-programs/photo-athens.jpg" alt="" width={120} height={80} />
          </div>
        </div>
        <div>
          <h2>A finished page also helps students find you.</h2>
          <p>
            Published programs get a public Abroadster listing with your overview
            and photos.
          </p>
        </div>
      </section>

      <section className={`wrap ${styles.ctaBand}`}>
        <h2>Claim the page students are already opening.</h2>
        <p>
          If Abroadster already emailed you a code, use it to edit your listing.
          If not, request one and we will send access for your program only.
        </p>
        <div className={styles.actions}>
          <Link className={styles.primary} href="/for-programs/code">
            Have a code?
          </Link>
        </div>
        <Link className={styles.request} href="/for-programs/request">
          Request a code to update your page
        </Link>
      </section>
    </div>
  );
}
