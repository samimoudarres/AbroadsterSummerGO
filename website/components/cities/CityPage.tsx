import Link from 'next/link';
import { Article, FaqSection, articleStyles as styles } from '@/components/Article';
import { CITIES, type City } from '@/lib/cities';
import { pageMetadata, serializeJsonLd, type Faq } from '@/lib/seo';
import { SITE } from '@/lib/site';

export function cityMetadata(city: City) {
  return pageMetadata({
    title: `Study Abroad in ${city.name}: Meet Students and Programs`,
    type: 'article',
    description: `Meet students studying abroad in ${city.name}, ${city.country}, home to about ${Math.round(city.share)} percent of Abroadster students. Join the city chat and find your cohort.`,
    path: `/cities/${city.slug}`,
  });
}

export function CityPage({ city }: { city: City }) {
  const faqs: Faq[] = [
    {
      question: `How do I meet students studying abroad in ${city.name}?`,
      answer: `Join your program cohort chat, show up to orientation and program events, and use Abroadster to see other students in ${city.name} across programs. ${city.name} accounts for about ${Math.round(city.share)} percent of students on Abroadster, with a city chat, program chats, and a Friend Finder feed to meet people before and during the semester.`,
    },
    {
      question: `How popular is ${city.name} with study abroad students on Abroadster?`,
      answer: `As of December 2026, about ${Math.round(city.share)} percent of students on Abroadster had ${city.name} as their study abroad city, making it one of the app's biggest communities. Most students on the app overall, about 78 percent, were heading abroad in Spring 2027.`,
    },
    {
      question: `Can I meet ${city.name} students before I arrive?`,
      answer: `Yes. Set ${city.name}, your program, and your semester in Abroadster and you can see and message other students heading there before departure, then keep using the city and program chats once you land.`,
    },
  ];

  return (
    <Article
      eyebrow={`Abroadster Cities · ${city.country}`}
      title={`Meet Students Studying Abroad in ${city.name}`}
      meta="Last updated December 8, 2026"
      stamp={`${city.name} · ${city.country}`}
      seo={{
        path: `/cities/${city.slug}`,
        dateModified: '2026-12-08',
        breadcrumb: [
          { name: 'Home', path: '/' },
          { name: `Study abroad in ${city.name}`, path: `/cities/${city.slug}` },
        ],
      }}
    >
      <p className={styles.lead}>
        {city.name} is one of the biggest study abroad communities on
        Abroadster, home to about {Math.round(city.share)} percent of
        students on the app, most of them heading there in Spring 2027.
        Abroadster lets you see who else is in {city.name}, join the city
        chat and your program chat, and meet people before you arrive.
      </p>

      <section className={styles.section}>
        <h2>Studying abroad in {city.name}</h2>
        <p>{city.blurb}</p>
        {city.programs.length > 0 ? (
          <>
            <p>Programs with students in {city.name} on Abroadster include:</p>
            <ul className={styles.chips}>
              {city.programs.map((program) => (
                <li key={program}>{program}</li>
              ))}
            </ul>
            <p>
              Your program cohort is the easiest first circle, and the
              city-wide community is how you meet students beyond it. You can
              also{' '}
              <Link href="/programs">
                search study abroad programs in {city.name} and beyond
              </Link>{' '}
              in the Abroadster directory.
            </p>
          </>
        ) : (
          <p>
            Students land at different universities and programs across the
            city, so a city-wide community is how you meet people beyond
            your own cohort. You can also{' '}
            <Link href="/programs">
              search study abroad programs in {city.name} and beyond
            </Link>{' '}
            in the Abroadster directory.
          </p>
        )}
      </section>

      <section className={styles.section}>
        <h2>How meeting people in {city.name} works on Abroadster</h2>
        <ul className={styles.list}>
          <li>
            <strong>Map:</strong> see students by their study abroad city, so
            you know who else is in {city.name} this semester.
          </li>
          <li>
            <strong>Friend Finder feed:</strong> students post about
            themselves, their interests, and their travel plans, so you can
            find people you will actually click with.
          </li>
          <li>
            <strong>Chats:</strong> join chats for your program, your US
            school, and {city.name} as a whole.
          </li>
          <li>
            <strong>Trips and albums:</strong> plan weekend trips together
            and share one photo album for the whole group.
          </li>
        </ul>
        <p>
          It works before departure too. Most Abroadster students join in the
          semester before they leave, specifically to meet their cohort
          early. See{' '}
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
        <h2>Other top study abroad cities</h2>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: serializeJsonLd({
              '@context': 'https://schema.org',
              '@type': 'ItemList',
              name: 'Other top study abroad cities',
              itemListElement: CITIES.filter((c) => c.slug !== city.slug).map((c, index) => ({
                '@type': 'ListItem',
                position: index + 1,
                name: `Study abroad in ${c.name}, ${c.country}`,
                url: `${SITE.siteUrl}/cities/${c.slug}`,
              })),
            }),
          }}
        />
        <div className={styles.cityGrid}>
          {CITIES.filter((c) => c.slug !== city.slug).map((c) => (
            <Link key={c.slug} href={`/cities/${c.slug}`} className={styles.cityCard}>
              <span className={styles.cityCardName}>{c.name}</span>
              <span className={styles.cityCardMeta}>{c.country}</span>
              <span className={styles.cityCardShare}>
                About {Math.round(c.share)}% of students
              </span>
            </Link>
          ))}
        </div>
        <p>
          Full breakdown is on the{' '}
          <Link href="/statistics">study abroad statistics page</Link>.
        </p>
      </section>

      <FaqSection faqs={faqs} />
    </Article>
  );
}
