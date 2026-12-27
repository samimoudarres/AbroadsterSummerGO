import Link from 'next/link';
import { Article, FaqSection, articleStyles as styles } from '@/components/Article';
import { pageMetadata, type Faq } from '@/lib/seo';

export const metadata = pageMetadata({
  title: 'About',
  description:
    'Abroadster is a free social app helping students studying abroad meet others in their city and program. Founded by Sami Moudarres, run by Simvest Co.',
  path: '/about',
});

const FAQS: Faq[] = [
  {
    question: 'What is Abroadster?',
    answer:
      'Abroadster is a free social app for students studying abroad. It helps students meet other students in their city and program before and during their semester, with a map, a Friend Finder feed, program and city chats, trip planning, and shared photo albums.',
  },
  {
    question: 'Who founded Abroadster?',
    answer:
      'Abroadster was founded by Sami Moudarres, a Duke University junior studying Economics, who built it while studying abroad in Florence in Fall 2026. The app is run by his company, Simvest Co.',
  },
  {
    question: 'Is Abroadster a dating app?',
    answer:
      'No. Abroadster is for friendship and community among study abroad students: finding people in your city and program, joining group chats, and planning trips together.',
  },
  {
    question: 'How many students use Abroadster?',
    answer:
      'As of December 2026, about 78 percent of students on Abroadster were heading abroad in Spring 2027, with Florence, Barcelona, and Madrid the biggest host cities. The full breakdown is on the statistics page.',
  },
];

export default function AboutPage() {
  return (
    <Article
      eyebrow="About"
      title="About Abroadster"
      seo={{
        path: '/about',
        article: false,
        breadcrumb: [
          { name: 'Home', path: '/' },
          { name: 'About Abroadster', path: '/about' },
        ],
      }}
    >
      <p className={styles.lead}>
        Abroadster is a free social app that helps students studying abroad
        meet other students in their city and program, before and during
        their semester. Students set their US school, program, city, and
        semester, then find each other on a map, in a Friend Finder feed, and
        in chats for their program, school, and city.
      </p>

      <section className={styles.section}>
        <h2>Why it exists</h2>
        <p>
          Study abroad students arrive in a new city where the people they
          most want to meet, other students in the same situation, are
          scattered across programs, schools, and neighborhoods. Friend
          groups form in the first few weeks, often before students have
          found each other. Abroadster exists to close that gap: connect
          students before departure, show them who else is in their city, and
          give them group chats and trip planning so new contacts turn into
          real plans and shared photo albums.
        </p>
      </section>

      <section className={styles.section}>
        <h2>Who built it</h2>
        <p>
          Abroadster was founded by Sami Moudarres, a Duke University junior
          studying Economics. He built the app while studying abroad in
          Florence in Fall 2026, after seeing how hard it was for students in
          different programs in the same city to find each other. Abroadster
          is run by Simvest Co.
        </p>
      </section>

      <section className={styles.section}>
        <h2>Where students are</h2>
        <p>
          As of December 2026, about 78 percent of students on Abroadster were
          heading abroad in Spring 2027. The biggest cities were{' '}
          <Link href="/cities/florence">Florence</Link>,{' '}
          <Link href="/cities/barcelona">Barcelona</Link>,{' '}
          <Link href="/cities/madrid">Madrid</Link>,{' '}
          <Link href="/cities/rome">Rome</Link>, and{' '}
          <Link href="/cities/london">London</Link>. Full numbers and
          methodology are on the{' '}
          <Link href="/statistics">statistics page</Link>.
        </p>
      </section>

      <section className={styles.section}>
        <h2>For programs and universities</h2>
        <p>
          Study abroad programs can offer students a ready-made community for
          their cohort and city. If you work with a program or university and
          want to talk about it, <Link href="/contact">get in touch</Link>.
        </p>
      </section>

      <FaqSection faqs={FAQS} />
    </Article>
  );
}
