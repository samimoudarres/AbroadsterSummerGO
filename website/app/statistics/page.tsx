import Link from 'next/link';
import { Article, FaqSection, articleStyles as styles } from '@/components/Article';
import { CITIES } from '@/lib/cities';
import { pageMetadata, serializeJsonLd, type Faq } from '@/lib/seo';
import { SITE } from '@/lib/site';

export const metadata = pageMetadata({
  title: 'Study Abroad Statistics: Where Students Are Going in Spring 2027',
  description:
    'Original Abroadster data: about 78 percent of students heading abroad in Spring 2027, top host cities by share of students, and top programs.',
  path: '/statistics',
  type: 'article',
});

const FAQS: Faq[] = [
  {
    question: 'Where are the most study abroad students going in Spring 2027?',
    answer:
      'Among students on Abroadster as of December 2026, the biggest host cities by share of students were Florence (about 17 percent), Barcelona (about 14 percent), Madrid (about 12 percent), Rome (about 7 percent), and London (about 5 percent). Together, those five cities account for about 55 percent of students on the app.',
  },
  {
    question: 'When do study abroad students start meeting their cohort?',
    answer:
      'Before departure, mostly. As of December 2026, about 78 percent of students on Abroadster were heading abroad in Spring 2027, meaning most joined in the semester before leaving specifically to connect with their city and program cohort early.',
  },
  {
    question: 'What are the most common study abroad programs on Abroadster?',
    answer:
      'The most common programs among Abroadster students in December 2026 included Lorenzo de Medici (LdM) and Florence University of the Arts (FUA) in Florence, CIEE in Barcelona and Madrid, and CEA CAPA in Florence.',
  },
];

const STAT_CARDS = [
  {
    num: '78%',
    label: 'of students on Abroadster were heading abroad in Spring 2027, connecting before departure',
  },
  {
    num: '55%',
    label: 'of students are concentrated in just five cities: Florence, Barcelona, Madrid, Rome, and London',
  },
  {
    num: '~26%',
    label: 'of students are in Spain, split between Barcelona and Madrid',
  },
  {
    num: '~24%',
    label: 'of students are in Italy, split between Florence and Rome',
  },
];

export default function StatisticsPage() {
  const maxShare = Math.max(...CITIES.map((c) => c.share));

  return (
    <Article
      eyebrow="Abroadster Data"
      title="Study Abroad Statistics: Where Students Are Going in Spring 2027"
      meta="Snapshot: December 2026. Percentages of students on Abroadster."
      stamp="Data · Dec 2026"
      seo={{
        path: '/statistics',
        article: false,
        breadcrumb: [
          { name: 'Home', path: '/' },
          { name: 'Study abroad statistics', path: '/statistics' },
        ],
      }}
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: serializeJsonLd({
            '@context': 'https://schema.org',
            '@type': 'Dataset',
            name: 'Where study abroad students are going in Spring 2027',
            description:
              'Percentages of students on Abroadster by study abroad host city and term, snapshot December 2026.',
            url: `${SITE.siteUrl}/statistics`,
            creator: {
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
            temporalCoverage: '2026-12',
            inLanguage: 'en-US',
          }),
        }}
      />
      <p className={styles.lead}>
        Abroadster is a social app for students studying abroad. This page
        shares what its student community shows about where students are
        going in Spring 2027 and how they connect, in percentages rather
        than raw counts.
      </p>

      <section className={styles.section}>
        <h2>The headline numbers</h2>
        <div className={styles.statGrid}>
          {STAT_CARDS.map((card) => (
            <div key={card.num} className={styles.statCard}>
              <span className={styles.statNum}>{card.num}</span>
              <span className={styles.statLabel}>{card.label}</span>
            </div>
          ))}
        </div>
        <p>
          The Spring 2027 share is the story: most students join before they
          leave, specifically to meet people in their city and program ahead
          of arrival. That matches what students tell us directly, that
          meeting people before going abroad is the main reason they
          download the app.
        </p>
      </section>

      <section className={styles.section}>
        <h2>Top host cities, by share of students</h2>
        <p>
          Italy and Spain dominate. Florence alone accounts for about 17
          percent of all students on Abroadster, and the top five cities
          together hold a majority of the community.
        </p>
        <div>
          {CITIES.map((city) => (
            <div key={city.slug} className={styles.barRow}>
              <span className={styles.barCity}>
                <Link href={`/cities/${city.slug}`}>{city.name}</Link>
              </span>
              <span className={styles.barTrack}>
                <span
                  className={styles.barFill}
                  style={{ display: 'block', width: `${(city.share / maxShare) * 100}%` }}
                />
              </span>
              <span className={styles.barPct}>{Math.round(city.share)}%</span>
            </div>
          ))}
        </div>
        <p>
          Spanish cities (Barcelona and Madrid) together account for about
          26 percent of students, Italian cities (Florence and Rome) about
          24 percent. Demand is concentrated enough that students in these
          cities can realistically find a community before they land.
        </p>
      </section>

      <section className={styles.section}>
        <h2>Top programs</h2>
        <p>
          You can{' '}
          <Link href="/programs">search these and other study abroad programs</Link>{' '}
          in the Abroadster directory. The most common programs among
          Abroadster students in December 2026 were Lorenzo de Medici (LdM) in Florence, CIEE in
          Barcelona, Florence University of the Arts (FUA), CEA CAPA in
          Florence, and CIEE in Madrid. Florence programs take three of the
          top spots, which fits Florence being the biggest host city on the
          app.
        </p>
        <ul className={styles.chips}>
          <li>Lorenzo de Medici (LdM)</li>
          <li>CIEE Barcelona</li>
          <li>Florence University of the Arts (FUA)</li>
          <li>CEA CAPA Florence</li>
          <li>CIEE Madrid</li>
        </ul>
      </section>

      <section className={styles.section}>
        <h2>What this suggests</h2>
        <ul className={styles.list}>
          <li>
            Students want to meet their cohort before departure, not after
            orientation. Pre-departure connection is the norm for the Spring
            2027 class.
          </li>
          <li>
            Demand concentrates in a handful of cities, which means students
            in Florence, Barcelona, and Madrid can realistically find a
            community before they land.
          </li>
          <li>
            Program cohorts are only part of the social picture. In big host
            cities, students from many programs share the same streets, and
            city-wide connection matters.
          </li>
        </ul>
        <p>
          For the student side of this, see{' '}
          <Link href="/guides/meet-students-before-you-go-abroad">
            how to meet students before you go abroad
          </Link>{' '}
          and{' '}
          <Link href="/guides/how-to-make-friends-studying-abroad">
            how to make friends studying abroad
          </Link>
          .
        </p>
      </section>

      <section className={styles.section}>
        <h2>Methodology</h2>
        <p>
          These percentages come from Abroadster&apos;s own app data, checked
          in December 2026, and describe the Abroadster student community,
          not all study abroad students worldwide. City and program shares
          reflect what students entered on their profiles. We update this
          page as the picture changes. Journalists and researchers are
          welcome to cite it with a link to this page.
        </p>
      </section>

      <FaqSection faqs={FAQS} />
    </Article>
  );
}
