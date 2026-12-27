import Link from 'next/link';
import { Article, FaqSection, articleStyles as styles } from '@/components/Article';
import { pageMetadata, type Faq } from '@/lib/seo';

export const metadata = pageMetadata({
  title: 'Best Apps to Meet Students Abroad',
  description:
    'An honest comparison of the best apps to meet students abroad: Abroadster, Erasmus Friends, Tandem, Meetup, Bumble BFF, and program group chats.',
  path: '/guides/best-apps-to-meet-students-abroad',
  type: 'article',
});

const FAQS: Faq[] = [
  {
    question: 'What is the best app to meet students studying abroad?',
    answer:
      'For meeting other study abroad students in your city and program, Abroadster is built specifically for that, with a student map, program and city chats, and trip planning. Erasmus Friends is a similar option aimed at Erasmus and exchange students in Europe. For meeting locals, a language exchange app like Tandem is better.',
  },
  {
    question: 'Is there an app to find friends in my study abroad city before I arrive?',
    answer:
      'Yes. Abroadster lets you set your city, program, and semester and see other students heading to the same place, then message them before departure. As of December 2026, about 78 percent of its students were heading abroad in Spring 2027.',
  },
  {
    question: 'Are dating apps good for making friends abroad?',
    answer:
      'Usually not. Dating apps are built for dating, and most people on them are not looking for a friend group. Bumble BFF is the friend mode of a dating app and some students use it, but a purpose-built student app or your program community is a better fit for a semester abroad.',
  },
  {
    question: 'Do I need an app at all to make friends studying abroad?',
    answer:
      'No. Orientation, program events, shared housing, and recurring clubs are still the backbone of making friends abroad. Apps help most before you arrive and for meeting students outside your own program. Our guide on how to make friends studying abroad covers the full playbook.',
  },
];

export default function BestAppsPage() {
  return (
    <Article
      eyebrow="Abroadster Guides"
      title="Best Apps to Meet Students Abroad"
      meta="Last updated December 8, 2026. Written by the Abroadster team, so we are first on the list, but the pros and cons below are honest."
      seo={{
        path: '/guides/best-apps-to-meet-students-abroad',
        dateModified: '2026-12-08',
        breadcrumb: [
          { name: 'Home', path: '/' },
          { name: 'Best Apps to Meet Students Abroad', path: '/guides/best-apps-to-meet-students-abroad' },
        ],
      }}
    >
      <p className={styles.lead}>
        The best app to meet students abroad depends on who you want to meet.
        For other study abroad students in your city and program, Abroadster
        and Erasmus Friends are the purpose-built options. For locals, use a
        language exchange app like Tandem or HelloTalk. For public events,
        Meetup. Here is how they compare.
      </p>

      <section className={styles.section}>
        <h2>1. Abroadster</h2>
        <p>
          Abroadster is a free social app built only for students studying
          abroad. You set your US school, program, city, and semester, then
          see other students on a map, post in a Friend Finder feed to find
          people with similar interests, and join chats for your program,
          your school, and your city. Trip planning and shared photo albums
          are built in, which helps turn new contacts into actual plans.
        </p>
        <ul className={styles.list}>
          <li>
            <strong>Good for:</strong> meeting students before departure and
            outside your own program. As of December 2026, about 78 percent of its
            students were heading abroad in Spring 2027, and the biggest
            cities were Florence, Barcelona, Madrid, Rome, and London.
          </li>
          <li>
            <strong>Trade-offs:</strong> it is a young app, so coverage varies
            by city. It is strongest where many Spring 2027 students are
            heading and thinner in smaller destinations.
          </li>
        </ul>
      </section>

      <section className={styles.section}>
        <h2>2. Erasmus Friends</h2>
        <p>
          Erasmus Friends helps Erasmus and exchange students discover others
          heading to the same city, save profiles, and swap contact details
          when interest is mutual. It also has a community board for housing
          and questions.
        </p>
        <ul className={styles.list}>
          <li>
            <strong>Good for:</strong> European exchange students who want a
            simple pre-arrival matching flow.
          </li>
          <li>
            <strong>Trade-offs:</strong> aimed at the Erasmus and exchange
            world rather than US study abroad programs, and conversation
            moves off the app to Instagram or TikTok, so there are no program
            or city group chats or trip tools.
          </li>
        </ul>
      </section>

      <section className={styles.section}>
        <h2>3. Tandem and HelloTalk</h2>
        <p>
          Language exchange apps match you with people learning your language
          while you learn theirs. In a study abroad city, that usually means
          meeting locals your age, which is something student-only apps
          cannot offer.
        </p>
        <ul className={styles.list}>
          <li>
            <strong>Good for:</strong> practicing the local language and
            meeting people who actually live in your city.
          </li>
          <li>
            <strong>Trade-offs:</strong> one-on-one by design, so it does not
            build you a friend group or connect you with your cohort.
          </li>
        </ul>
      </section>

      <section className={styles.section}>
        <h2>4. Meetup</h2>
        <p>
          Meetup lists public group events, from language tables to hiking
          groups. Quality and student presence vary a lot by city, but in big
          capitals there is usually something on every week.
        </p>
        <ul className={styles.list}>
          <li>
            <strong>Good for:</strong> recurring, interest-based groups with
            locals and expats.
          </li>
          <li>
            <strong>Trade-offs:</strong> not student-specific, so groups skew
            older and working, and events can be hit or miss.
          </li>
        </ul>
      </section>

      <section className={styles.section}>
        <h2>5. Bumble BFF</h2>
        <p>
          Bumble BFF is the friend-finding mode inside a dating app. Some
          students use it abroad because the user base is large in big
          cities.
        </p>
        <ul className={styles.list}>
          <li>
            <strong>Good for:</strong> a big pool of people in major cities.
          </li>
          <li>
            <strong>Trade-offs:</strong> it lives inside a dating app, matches
            are one-on-one, and nobody on it is specifically a student in
            your program or semester. Abroadster is not a dating app and is
            built around cohorts, cities, and group plans instead.
          </li>
        </ul>
      </section>

      <section className={styles.section}>
        <h2>6. Program GroupMe and WhatsApp groups</h2>
        <p>
          Most programs and cohorts end up with an unofficial group chat, and
          it is often where plans actually happen. Ask your program or find
          the link through classmates during orientation.
        </p>
        <ul className={styles.list}>
          <li>
            <strong>Good for:</strong> your exact cohort, zero extra apps.
          </li>
          <li>
            <strong>Trade-offs:</strong> limited to your program, hard to find
            before arrival, and big chats get noisy fast.
          </li>
        </ul>
      </section>

      <section className={styles.section}>
        <h2>How to choose</h2>
        <p>
          Most students end up combining two: a study abroad app for their
          cohort and city, plus one recurring in-person activity. If you are
          heading to{' '}
          <Link href="/cities/florence">Florence</Link>,{' '}
          <Link href="/cities/barcelona">Barcelona</Link>,{' '}
          <Link href="/cities/madrid">Madrid</Link>,{' '}
          <Link href="/cities/rome">Rome</Link>, or{' '}
          <Link href="/cities/london">London</Link> in Spring 2027, Abroadster
          already has students there. For the non-app side, read{' '}
          <Link href="/guides/how-to-make-friends-studying-abroad">
            how to make friends studying abroad
          </Link>
          .
        </p>
      </section>

      <FaqSection faqs={FAQS} />
    </Article>
  );
}
