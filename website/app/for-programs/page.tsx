import Link from 'next/link';
import { pageMetadata } from '@/lib/seo';
import styles from './for-programs.module.css';

export const metadata = pageMetadata({
  title: 'For Study Abroad Programs',
  description:
    'Upload your study abroad program information on Abroadster so prospective students see a complete page, can message current students, and find your program first.',
  path: '/for-programs',
});

export default function ForProgramsPage() {
  return (
    <div className={`wrap ${styles.page}`}>
      <section className={styles.hero}>
        <div>
          <p className={styles.kicker}>Postcard from Abroadster</p>
          <h1 className={styles.title}>Your program page is already live.</h1>
          <p className={styles.lead}>
            Prospective students are already opening study abroad programs on
            Abroadster. If your page is blank, they leave with questions. If it
            is full, they stay, compare, and reach the students who already
            went.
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

        <div className={styles.stack} aria-hidden="true">
          <article className={`${styles.card} ${styles.blankCard}`}>
            <div className={styles.cardTop}>
              <div className={styles.logo}>CI</div>
              <div>
                <h3>CIEE Barcelona</h3>
                <p className={styles.muted}>Barcelona, Spain · 36 students</p>
              </div>
            </div>
            <div className={styles.blankLine}>
              Details not uploaded by the institution are left blank
            </div>
            <div className={styles.photoRow}>
              <div className={styles.photoSlot}>+</div>
              <div className={styles.photoSlot}>+</div>
              <div className={styles.photoSlot}>+</div>
            </div>
          </article>
          <article className={`${styles.card} ${styles.filledCard}`}>
            <span className={styles.stamp}>Boosted</span>
            <div className={styles.cardTop}>
              <div className={styles.logo}>CI</div>
              <div>
                <h3>Your program, filled in</h3>
                <p className={styles.muted}>Photos, cost, housing, how to apply</p>
              </div>
            </div>
            <div className={styles.blankLine}>
              A complete overview students can actually use before they commit.
            </div>
            <div className={styles.photoRow}>
              <div className={styles.filledPhoto} />
              <div className={styles.filledPhoto} />
              <div className={styles.filledPhoto} />
            </div>
          </article>
        </div>
      </section>

      <section className={styles.stats}>
        <div className={styles.stat}>
          <strong>2,000+</strong>
          <span>downloads on the Abroadster app</span>
        </div>
        <div className={styles.stat}>
          <strong>70%</strong>
          <span>week-over-week growth in the student community</span>
        </div>
        <div className={styles.stat}>
          <strong>78%</strong>
          <span>of students on Abroadster were heading abroad the following semester</span>
        </div>
        <div className={styles.stat}>
          <strong>1,600+</strong>
          <span>study abroad programs already listed for students to open</span>
        </div>
      </section>

      <section className={styles.section}>
        <h2>Students are choosing programs before they land.</h2>
        <p>
          Abroadster is where students meet their city and program cohort early.
          They search programs, save the ones they like, and ask what daily life
          is actually like. A blank page tells them the program is not paying
          attention. A complete page tells them you are.
        </p>
      </section>

      <section className={styles.section}>
        <h2>The advantage other directories cannot offer.</h2>
        <div className={styles.grid}>
          <article className={styles.point}>
            <h3>Talk to current students</h3>
            <p>
              Prospective students can reach current and former students from
              your program inside the app. That conversation is more trusted
              than a brochure.
            </p>
          </article>
          <article className={styles.point}>
            <h3>A page that looks finished</h3>
            <p>
              Overview, photos, cost, housing, terms, and how to apply sit on
              the same page students already open. Empty fields stay visibly
              blank until you upload them.
            </p>
          </article>
          <article className={styles.point}>
            <h3>Boosted placement</h3>
            <p>
              When you submit your information, your listing moves to the top
              for prospective students in the app and on the Abroadster website,
              marked as boosted.
            </p>
          </article>
        </div>
      </section>

      <section className={styles.section}>
        <h2>If the page stays blank, students notice.</h2>
        <div className={styles.compare}>
          <article className={styles.point}>
            <h3>Without your information</h3>
            <p>
              Students see the program name, city, and empty photo tiles. Cost,
              housing, and how to apply all say the information was not
              uploaded. Many will open the next program instead.
            </p>
          </article>
          <article className={styles.point}>
            <h3>With your information</h3>
            <p>
              Students see your photos, your overview, and working links. Your
              listing is boosted first, and your program page is included in
              Abroadster search pages that help students find you.
            </p>
          </article>
        </div>
      </section>

      <section className={styles.section}>
        <h2>Uploading also helps students find you on the web.</h2>
        <p>
          A published Abroadster program page has its own public listing, with
          your overview and photos, so students searching for study abroad
          programs can land on a page that actually describes yours. Programs
          that upload are the ones we can show first.
        </p>
      </section>

      <section className={styles.ctaBand}>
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
