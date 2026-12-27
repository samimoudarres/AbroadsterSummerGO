import Link from 'next/link';
import { Article, FaqSection, articleStyles as styles } from '@/components/Article';
import { pageMetadata, type Faq } from '@/lib/seo';

export const metadata = pageMetadata({
  title: 'Meet Students Before You Go Abroad',
  description:
    'How to meet other students before your study abroad semester: find your program and city cohort, join group chats, and connect before departure.',
  path: '/guides/meet-students-before-you-go-abroad',
  type: 'article',
});

const FAQS: Faq[] = [
  {
    question: 'Can I meet other study abroad students before I arrive?',
    answer:
      'Yes. Program group chats, social media groups for your city and semester, and apps like Abroadster all let you connect with your cohort before departure. On Abroadster you set your city, program, and semester and can see and message students heading to the same place.',
  },
  {
    question: 'When should I start connecting with my study abroad cohort?',
    answer:
      'As soon as you know your city and program. Students typically start joining in the semester before departure, and the group gets more active in the final month. Starting early means you arrive with familiar names instead of starting from zero.',
  },
  {
    question: 'What should I say when I introduce myself to my cohort?',
    answer:
      'Keep it simple: your name, your school, your program and city, and one or two things you are into or want to do during the semester. Suggesting a concrete first plan, like coffee after orientation or a weekend day trip, gets far more replies than a general hello.',
  },
  {
    question: 'How many students are heading abroad in Spring 2027?',
    answer:
      'On Abroadster, about 78 percent of students as of December 2026 were heading abroad in Spring 2027. The biggest destinations were Florence, Barcelona, Madrid, Rome, and London. See our statistics page for details.',
  },
];

export default function MeetBeforeYouGoPage() {
  return (
    <Article
      eyebrow="Abroadster Guides"
      title="Meet Students Before You Go Abroad"
      meta="Last updated December 8, 2026"
      seo={{
        path: '/guides/meet-students-before-you-go-abroad',
        dateModified: '2026-12-08',
        breadcrumb: [
          { name: 'Home', path: '/' },
          { name: 'Meet Students Before You Go Abroad', path: '/guides/meet-students-before-you-go-abroad' },
        ],
      }}
    >
      <p className={styles.lead}>
        You do not have to wait until orientation to meet your study abroad
        cohort. Most students now connect with people in their city and
        program weeks or months before departure, through program group
        chats, city groups, and apps like Abroadster. Arriving with a few
        familiar names makes the first week dramatically easier.
      </p>

      <section className={styles.section}>
        <h2>Why pre-departure connections matter</h2>
        <p>
          Friend groups abroad form fast, often in the first two weeks. If
          you land already knowing a few people, you skip the coldest part of
          that process: you have someone to sit with at orientation, explore
          the city with, and make weekend plans with. Students consistently
          say meeting people before departure is one of the main reasons they
          use Abroadster. As of December 2026, about 78 percent of students on
          the app were heading abroad in Spring 2027 and connecting ahead of
          time. The numbers are on our{' '}
          <Link href="/statistics">statistics page</Link>.
        </p>
      </section>

      <section className={styles.section}>
        <h2>Find your program cohort</h2>
        <p>
          Start with your own program. Check your acceptance materials and
          predeparture emails for an official group or portal, and ask your
          study abroad office if there is a cohort chat. Unofficial GroupMe
          and WhatsApp groups usually form too. They can be hard to find from
          outside, so ask classmates from your school who are going to the
          same place.
        </p>
      </section>

      <section className={styles.section}>
        <h2>Find your city cohort</h2>
        <p>
          Your program is only part of the picture. In cities like Florence,
          Barcelona, and Madrid, students from dozens of programs and US
          schools arrive every semester. Abroadster shows you students by
          city, program, and semester on a map, with chats for your program,
          your US school, and your city as a whole, plus a Friend Finder feed
          where students post about themselves. The biggest Spring 2027
          cities on the app so far are{' '}
          <Link href="/cities/florence">Florence</Link> (about 17 percent of students),{' '}
          <Link href="/cities/barcelona">Barcelona</Link> (14 percent),{' '}
          <Link href="/cities/madrid">Madrid</Link> (12 percent),{' '}
          <Link href="/cities/rome">Rome</Link> (7 percent), and{' '}
          <Link href="/cities/london">London</Link> (5 percent).
        </p>
      </section>

      <section className={styles.section}>
        <h2>Introduce yourself well</h2>
        <ul className={styles.list}>
          <li>Say your name, school, program, and city</li>
          <li>Mention one or two interests or bucket-list trips</li>
          <li>
            Suggest a specific first plan, like coffee after orientation or a
            day trip in the first weekend
          </li>
          <li>
            Reply to other people too. Groups reward the students who respond,
            not just the ones who post
          </li>
        </ul>
      </section>

      <section className={styles.section}>
        <h2>Plan the first trip early</h2>
        <p>
          A shared plan gives new contacts something concrete to rally
          around. Sketch a weekend trip for the first month, share it with
          your cohort, and let people join. Abroadster has draft trip
          schedules and shared photo albums for this, so the plan and the
          photos live in one place instead of a messy group chat.
        </p>
      </section>

      <section className={styles.section}>
        <h2>Then keep it going after you land</h2>
        <p>
          Pre-departure connections are a head start, not the whole job.
          Orientation, program events, housing, and recurring activities are
          what turn contacts into friends. Our full guide on{' '}
          <Link href="/guides/how-to-make-friends-studying-abroad">
            how to make friends studying abroad
          </Link>{' '}
          covers that side, and the{' '}
          <Link href="/guides/best-apps-to-meet-students-abroad">
            best apps comparison
          </Link>{' '}
          covers the other tools students use.
        </p>
      </section>

      <FaqSection faqs={FAQS} />
    </Article>
  );
}
