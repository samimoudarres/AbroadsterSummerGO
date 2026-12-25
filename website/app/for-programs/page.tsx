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

const BLANK_DETAILS = [
  { title: 'Location', value: 'Barcelona, Spain', empty: false, icon: 'M12 21s6-5.2 6-10a6 6 0 10-12 0c0 4.8 6 10 6 10zm0-8.2a1.8 1.8 0 110-3.6 1.8 1.8 0 010 3.6z' },
  { title: 'Program Cost', value: 'Information not uploaded by program', empty: true, icon: 'M4 8h16v9H4V8zm0 3h16M8 14h3' },
  { title: 'Available Terms', value: 'Information not uploaded by program', empty: true, icon: 'M6 5h12v14H6V5zm0 4h12M9 3v4M15 3v4' },
  { title: 'Courses & Majors', value: 'Information not uploaded by program', empty: true, icon: 'M5 6h6v12H5V6zm8 0h6v12h-6V6z' },
  { title: 'Housing Options', value: 'Information not uploaded by program', empty: true, icon: 'M4 11l8-6 8 6v8H4v-8zm6 8v-5h4v5' },
  { title: 'Eligibility', value: 'Information not uploaded by program', empty: true, icon: 'M12 4a8 8 0 100 16 8 8 0 000-16zm-3.2 8.2l2.2 2.2 4.4-4.4' },
  { title: 'Language', value: 'Information not uploaded by program', empty: true, icon: 'M5 6h9v8H9l-4 3V6zm8 4h6v8l-3-2h-3v-6z' },
  { title: 'Program Length', value: 'Information not uploaded by program', empty: true, icon: 'M12 5a7 7 0 100 14 7 7 0 000-14zm0 3v4l3 2' },
  { title: 'How to Apply', value: 'Information not uploaded by program', empty: true, icon: 'M7 4h7l4 4v12H7V4zm7 0v4h4M9 12h6M9 16h6' },
  { title: 'Credits & Academics', value: 'Information not uploaded by program', empty: true, icon: 'M3 10l9-5 9 5-9 5-9-5zm4 3.2V17c0 1.2 2.2 2.2 5 2.2s5-1 5-2.2v-3.8' },
] as const;

const SOCIALS = [
  { label: 'Facebook', kind: 'text', mark: 'f' },
  { label: 'X', kind: 'text', mark: 'X' },
  { label: 'Instagram', kind: 'stroke', path: 'M8 5.5h8A2.5 2.5 0 0118.5 8v8a2.5 2.5 0 01-2.5 2.5H8A2.5 2.5 0 015.5 16V8A2.5 2.5 0 018 5.5zM12 9.2A2.8 2.8 0 1014.8 12 2.8 2.8 0 0012 9.2zM16.2 7.8h.01' },
  { label: 'YouTube', kind: 'fill', path: 'M4.8 8.4A2.4 2.4 0 017.2 6h9.6a2.4 2.4 0 012.4 2.4v7.2A2.4 2.4 0 0116.8 18H7.2A2.4 2.4 0 014.8 15.6V8.4zM10.2 9.2v5.6L15.4 12l-5.2-2.8z' },
  { label: 'LinkedIn', kind: 'text', mark: 'in' },
  { label: 'Blog', kind: 'stroke', path: 'M12 4.6a7.4 7.4 0 100 14.8 7.4 7.4 0 000-14.8zM4.8 12h14.4M12 4.6c2 2.1 3 4.6 3 7.4s-1 5.3-3 7.4M12 4.6C10 6.7 9 9.2 9 12s1 5.3 3 7.4' },
  { label: 'TikTok', kind: 'fill', path: 'M14.4 5.4c.3 1.8 1.5 3.2 3.3 3.6v2.1a5.4 5.4 0 01-3.2-1.1v4.8a4.2 4.2 0 11-4.2-4.2c.2 0 .4 0 .6.1v2.2a2 2 0 101.4 1.9V5.4h2.1z' },
] as const;

const AVATARS = [
  '/for-programs/avatar-1.jpg',
  '/for-programs/avatar-2.jpg',
  '/for-programs/avatar-4.jpg',
  '/for-programs/avatar-5.jpg',
  '/for-programs/avatar-6.jpg',
] as const;

function BlankProgramDetails() {
  return (
    <div className={styles.blankScreen}>
      <h4>Program Highlights</h4>
      <div className={styles.highlightCard}>
        <span className={styles.spark} aria-hidden="true">✦</span>
        <span>Information not uploaded by program</span>
      </div>
      <h4>Program Details</h4>
      <div className={styles.detailGrid}>
        {BLANK_DETAILS.map((item) => (
          <div className={styles.detailCard} key={item.title}>
            <strong>
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d={item.icon} />
              </svg>
              {item.title}
            </strong>
            <span className={item.empty ? styles.detailEmpty : undefined}>{item.value}</span>
          </div>
        ))}
      </div>
      <h4>Follow Us</h4>
      <div className={styles.socialRow} aria-hidden="true">
        {SOCIALS.map((item) => (
          <span key={item.label} className={item.kind === 'stroke' ? styles.socialStroke : undefined}>
            {item.kind === 'text' ? (
              item.mark
            ) : (
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d={item.path} fillRule={item.label === 'YouTube' ? 'evenodd' : undefined} />
              </svg>
            )}
          </span>
        ))}
      </div>
      <p>Social links open only when the program uploads them.</p>
    </div>
  );
}

function StudentRow() {
  return (
    <div className={styles.studentRow}>
      <div className={styles.avatarStack}>
        {AVATARS.map((src) => (
          <Image key={src} src={src} alt="" width={28} height={28} className={styles.avatar} />
        ))}
      </div>
      <span>Tyler and 35 others</span>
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

      <section className={`wrap ${styles.blankBand}`}>
        <div>
          <h2>The rest of the page stays blank.</h2>
          <p>
            Students keep scrolling. Cost, housing, courses, and how to apply stay marked as not uploaded, and the social links stay closed.
          </p>
        </div>
        <BlankProgramDetails />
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
