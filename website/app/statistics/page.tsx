import Link from 'next/link';
import { Article, FaqSection, articleStyles as styles } from '@/components/Article';
import { CITIES } from '@/lib/cities';
import { pageMetadata, type Faq } from '@/lib/seo';

export const metadata = pageMetadata({
  title: 'Study Abroad Statistics: Where Students Are Going in Spring 2027',
  description:
    'Original Abroadster data on study abroad students: 616 student profiles, 479 heading abroad in Spring 2027, top host cities Florence, Barcelona, Madrid, Rome, and London, and top programs.',
  path: '/statistics',
});

const FAQS: Faq[] = [
  {
    question: 'Where are the most study abroad students going in Spring 2027?',
    answer:
      'Among students on Abroadster as of December 2026, the biggest Spring 2027 host cities were Florence (about 107 students), Barcelona (89), Madrid (74), Rome (40), and London (29).',
  },
  {
    question: 'How many students use Abroadster?',
    answer:
      'As of December 7, 2026, Abroadster had 982 lifetime App Store downloads and 616 student profiles. Of those students, 479, about 78 percent, were heading abroad in Spring 2027.',
  },
  {
    question: 'What are the most common study abroad programs on Abroadster?',
    answer:
      'The most common programs among Abroadster students in December 2026 included Lorenzo de Medici (LdM) and Florence University of the Arts (FUA) in Florence, CIEE in Barcelona and Madrid, and CEA CAPA in Florence.',
  },
];

export default function StatisticsPage() {
  return (
    <Article
      eyebrow="Abroadster Data"
      title="Study Abroad Statistics: Where Students Are Going in Spring 2027"
      meta="Last updated December 8, 2026. Data checked December 7, 2026."
    >
      <p className={styles.lead}>
        Abroadster is a social app for students studying abroad. As of
        December 7, 2026, it had 982 lifetime App Store downloads and 616
        student profiles. Of those students, 479 (about 78 percent) were
        heading abroad in Spring 2027, most of them connecting with their
        cohort before departure. This page shares what that data shows about
        where students are going and which programs they are in.
      </p>

      <section className={styles.section}>
        <h2>Key numbers</h2>
        <table className={styles.table}>
          <tbody>
            <tr>
              <th scope="row">Lifetime App Store downloads</th>
              <td>982</td>
            </tr>
            <tr>
              <th scope="row">Student profiles</th>
              <td>616</td>
            </tr>
            <tr>
              <th scope="row">Heading abroad in Spring 2027</th>
              <td>479 (about 78 percent of students)</td>
            </tr>
          </tbody>
        </table>
        <p>
          The Spring 2027 share is the headline: most students join before
          they leave, specifically to meet people in their city and program
          ahead of arrival. That matches what students tell us directly,
          that meeting people before going abroad is the main reason they
          download the app.
        </p>
      </section>

      <section className={styles.section}>
        <h2>Top host cities</h2>
        <p>
          Students on Abroadster by study abroad city, December 2026. Italy
          and Spain dominate, with Florence the single biggest destination.
        </p>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">City</th>
              <th scope="col">Country</th>
              <th scope="col">Students on Abroadster</th>
            </tr>
          </thead>
          <tbody>
            {CITIES.map((city) => (
              <tr key={city.slug}>
                <td>
                  <Link href={`/cities/${city.slug}`}>{city.name}</Link>
                </td>
                <td>{city.country}</td>
                <td>{city.slug === 'florence' ? 'about ' : ''}{city.students}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className={styles.section}>
        <h2>Top programs</h2>
        <p>
          The most common study abroad programs among Abroadster students in
          December 2026 were Lorenzo de Medici (LdM) in Florence, CIEE in
          Barcelona, Florence University of the Arts (FUA), CEA CAPA in
          Florence, and CIEE in Madrid. Florence programs take three of the
          top spots, which fits Florence being the biggest host city on the
          app.
        </p>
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
          These figures come from Abroadster&apos;s own app data, checked on
          December 7, 2026: App Store Connect download totals and student
          profile counts from the app database, cross-checked against each
          other. City and program counts reflect what students entered on
          their profiles, so they describe the Abroadster student population,
          not all study abroad students worldwide. We update this page as
          the numbers change. Journalists and researchers are welcome to cite
          it with a link to this page.
        </p>
      </section>

      <FaqSection faqs={FAQS} />
    </Article>
  );
}
