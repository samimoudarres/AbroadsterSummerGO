import Link from 'next/link';
import { notFound } from 'next/navigation';
import { loadProgramBySlug, loadPublishedProfile } from '@/lib/programs/catalog';
import { SOCIAL_FIELDS } from '@/lib/programs/types';
import { pageMetadata } from '@/lib/seo';
import styles from '../programs.module.css';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const program = await loadProgramBySlug(slug);
  if (!program) {
    return pageMetadata({
      title: 'Study abroad program',
      description: 'Study abroad program listing on Abroadster.',
      path: `/programs/${slug}`,
    });
  }
  const published = await loadPublishedProfile(program.id, program.logoUrl);
  const place = [program.city, program.country].filter(Boolean).join(', ');
  return pageMetadata({
    title: `${program.name} in ${place || 'study abroad'}`,
    description:
      published.draft.overview ||
      `${program.name} is a study abroad program${place ? ` in ${place}` : ''}. See the Abroadster listing and talk with students in the app.`,
    path: `/programs/${program.slug}`,
  });
}

export default async function ProgramDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const program = await loadProgramBySlug(slug);
  if (!program) notFound();
  const published = await loadPublishedProfile(program.id, program.logoUrl);
  const draft = published.draft;
  const website = draft.officialWebsite || program.website;
  const highlights = draft.highlights.map((item) => item.trim()).filter(Boolean);
  const details = [
    ['Location', draft.locations || [program.city, program.country].filter(Boolean).join(', ')],
    ['Program cost', draft.programCost],
    ['Available terms', draft.availableTerms],
    ['Courses and majors', draft.coursesMajors],
    ['Housing', draft.housingOptions],
    ['Eligibility', draft.eligibility],
    ['Language', draft.language],
    ['Program length', draft.programLength],
    ['How to apply', draft.howToApply],
    ['Credits and academics', draft.creditsAcademics],
  ].filter(([, value]) => Boolean(value));

  return (
    <div className={`wrap ${styles.page}`}>
      <p>
        <Link className={styles.link} href="/programs">
          All programs
        </Link>
      </p>
      <div className={styles.hero}>
        <div>
          {published.boosted ? <span className={styles.boost}>Boosted listing</span> : null}
          <h1 className={styles.title}>{program.name}</h1>
          <p className={styles.meta}>{[program.city, program.country].filter(Boolean).join(', ')}</p>
          {website ? (
            <p>
              <a className={styles.link} href={website} target="_blank" rel="noopener noreferrer">
                Official website
              </a>
            </p>
          ) : null}
          <div className={styles.block}>
            <h2>Overview</h2>
            <p>
              {draft.overview ||
                `${program.name} is listed on Abroadster. Details not uploaded by the institution are left blank.`}
            </p>
          </div>
        </div>
        {draft.photoUrls[0] ? (
          <img className={styles.cover} src={draft.photoUrls[0]} alt="" />
        ) : (
          <div className={styles.cover} />
        )}
      </div>

      {draft.photoUrls.length ? (
        <div className={styles.block}>
          <h2>Photos</h2>
          <div className={styles.photos}>
            {draft.photoUrls.map((url) => (
              <img key={url} src={url} alt="" />
            ))}
          </div>
        </div>
      ) : null}

      {highlights.length ? (
        <div className={styles.block}>
          <h2>Highlights</h2>
          <ul>
            {highlights.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {details.length ? (
        <div className={styles.block}>
          <h2>Program details</h2>
          <div className={styles.details}>
            {details.map(([label, value]) => (
              <div key={label}>
                <strong>{label}</strong>
                <p>{value}</p>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className={styles.block}>
        <h2>Links</h2>
        <p>
          {SOCIAL_FIELDS.map((item) => {
            const href = draft.social[item.key];
            if (!href) return null;
            return (
              <a key={item.key} className={styles.link} href={href} target="_blank" rel="noopener noreferrer" style={{ marginRight: 12 }}>
                {item.label}
              </a>
            );
          })}
        </p>
        <p className={styles.meta}>
          Prospective students can talk with current and former students from this program in the Abroadster app.
        </p>
      </div>
    </div>
  );
}
