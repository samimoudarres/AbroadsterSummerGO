import Link from 'next/link';
import { Article, FaqSection, articleStyles as styles } from '@/components/Article';
import { pageMetadata, type Faq } from '@/lib/seo';

export const metadata = pageMetadata({
  title: 'How to Make Friends Studying Abroad',
  description:
    'How to make friends during your study abroad semester: orientation, program events, clubs, housing, recurring activities, and apps like Abroadster.',
  path: '/guides/how-to-make-friends-studying-abroad',
  type: 'article',
});

const FAQS: Faq[] = [
  {
    question: 'How do I meet people studying abroad if I do not know anyone?',
    answer:
      'Start before you arrive if you can, then stack repeated contact in the first two weeks: orientation events, program activities, housing common areas, and one recurring club or sport. Apps built for study abroad students, like Abroadster, also let you see who else is heading to your city and program and message them before the semester starts.',
  },
  {
    question: 'Is it normal to feel lonely at the start of study abroad?',
    answer:
      'Yes. Almost everyone arrives knowing few or no people, and friend groups usually take a few weeks to form. The students who settle in fastest are not the most outgoing ones. They are the ones who keep showing up to the same places and say yes to plans early on.',
  },
  {
    question: 'What is the best app to make friends while studying abroad?',
    answer:
      'It depends on what you want. Abroadster is built specifically for study abroad students, with a map of students in your city, program and city chats, and trip planning. Language apps like Tandem help you meet locals, and Meetup works for public events. We compare the options honestly in our best apps guide.',
  },
  {
    question: 'How do I make friends outside my own program?',
    answer:
      'Your program is the easiest starting point, but it is a small slice of the students in your city. City-wide chats, shared housing, local clubs and sports, and apps that show students across programs are the main ways students meet people beyond their own cohort.',
  },
  {
    question: 'When should I start meeting people, before or after I arrive?',
    answer:
      'Before, if possible. Most study abroad students now connect with their cohort ahead of departure, and arriving with a few familiar names makes the first week much easier. As of December 2026, about 78 percent of students on Abroadster were heading abroad in Spring 2027 and already connecting before departure.',
  },
];

export default function HowToMakeFriendsPage() {
  return (
    <Article
      eyebrow="Abroadster Guides"
      title="How to Make Friends Studying Abroad"
      meta="Last updated December 8, 2026"
      seo={{
        path: '/guides/how-to-make-friends-studying-abroad',
        dateModified: '2026-12-08',
        breadcrumb: [
          { name: 'Home', path: '/' },
          { name: 'How to Make Friends Studying Abroad', path: '/guides/how-to-make-friends-studying-abroad' },
        ],
      }}
    >
      <p className={styles.lead}>
        The fastest way to make friends studying abroad is repeated contact
        with the same people in your first few weeks: orientation events,
        program activities, shared housing, and one recurring club or sport.
        On top of that, apps built for study abroad students help you find
        people in your city and program before you even arrive. Abroadster is
        one of them. Here is how each piece works, honestly, including the
        parts that do not involve an app at all.
      </p>

      <section className={styles.section}>
        <h2>Start before you arrive</h2>
        <p>
          Friend groups form fast in the first two weeks, so arriving with a
          few familiar names is a real head start. Look for your program or
          city group chats, introduce yourself, and suggest a low-key first
          plan like coffee after orientation. If you want a wider net than
          your own program,{' '}
          <Link href="/guides/meet-students-before-you-go-abroad">
            meeting students before you go abroad
          </Link>{' '}
          is its own skill, and it is where an app helps most. On Abroadster,
          about 78 percent of students as of December 2026 were heading abroad in
          Spring 2027 and connecting ahead of departure. See our{' '}
          <Link href="/statistics">study abroad statistics</Link> for the full
          picture.
        </p>
      </section>

      <section className={styles.section}>
        <h2>Show up to orientation and program events</h2>
        <p>
          Orientation week feels awkward for everyone, which is exactly why it
          works. Everyone there is new, nobody has a settled friend group yet,
          and simply showing up is enough. Go to the optional events too,
          especially anything with food, a city tour, or a small group format.
          Program excursions and welcome dinners are the same idea all
          semester: built-in rooms full of students in your exact situation.
        </p>
      </section>

      <section className={styles.section}>
        <h2>Pick one recurring activity</h2>
        <p>
          One-off events create acquaintances. Recurring activities create
          friends, because you see the same faces every week without having to
          organize anything. Good options in most study abroad cities:
        </p>
        <ul className={styles.list}>
          <li>A sports club, running group, or gym class with a weekly slot</li>
          <li>A language exchange or tandem program with a local student</li>
          <li>Student societies at the local university</li>
          <li>
            Erasmus Student Network (ESN) events, which run trips and socials
            for international students in many European cities
          </li>
          <li>Volunteering, a choir, or a weekly class in something you like</li>
        </ul>
        <p>
          Two or three of these is plenty. The goal is a weekly rhythm where
          people start expecting to see you.
        </p>
      </section>

      <section className={styles.section}>
        <h2>Use your housing</h2>
        <p>
          Shared housing is one of the strongest friendship engines abroad.
          Cook in the shared kitchen instead of your room, leave your door
          open when you are around, and say yes to flat dinners early on. If
          you are in a homestay or a solo apartment, you will need to work a
          bit harder elsewhere, which makes clubs and city-wide student
          groups more important.
        </p>
      </section>

      <section className={styles.section}>
        <h2>Meet students outside your program</h2>
        <p>
          Your program cohort is the easiest starting point, but in cities
          like Florence, Barcelona, and Madrid there are students from dozens
          of programs and US schools. Some of your closest friends abroad may
          not be in your classes at all. This is the gap Abroadster is built
          for: a map of students in your city, chats for your program, your
          US school, and your city as a whole, plus a Friend Finder feed
          where students post about themselves and find people with similar
          interests. As of December 2026 the biggest cities on the app were{' '}
          <Link href="/cities/florence">Florence</Link> (about 17 percent of students),{' '}
          <Link href="/cities/barcelona">Barcelona</Link> (14 percent),{' '}
          <Link href="/cities/madrid">Madrid</Link> (12 percent),{' '}
          <Link href="/cities/rome">Rome</Link> (7 percent), and{' '}
          <Link href="/cities/london">London</Link> (5 percent). If you are
          still choosing where to go, you can also{' '}
          <Link href="/programs">search study abroad programs</Link> by city,
          country, and provider.
        </p>
      </section>

      <section className={styles.section}>
        <h2>Turn chats into plans</h2>
        <p>
          The step most people skip is converting small talk into an actual
          plan. Suggest something specific, with a day and a place: a market
          on Saturday, a day trip next weekend, dinner after class. Group
          plans are lower pressure than one-on-one invites and they compound,
          because everyone brings someone new. Abroadster has trip planning
          and shared photo albums built in for exactly this, but a group chat
          and a clear suggestion work too.
        </p>
      </section>

      <section className={styles.section}>
        <h2>What does not work as well</h2>
        <p>
          Waiting to be invited, only socializing inside your apartment, and
          treating the first lonely week as a verdict on the whole semester.
          Dating apps are also a poor tool for this. They are built for a
          different purpose, and most students abroad are looking for a
          friend group, not a date. If you want a comparison of the apps
          students actually use, see our{' '}
          <Link href="/guides/best-apps-to-meet-students-abroad">
            guide to the best apps to meet students abroad
          </Link>
          .
        </p>
      </section>

      <FaqSection faqs={FAQS} />
    </Article>
  );
}
