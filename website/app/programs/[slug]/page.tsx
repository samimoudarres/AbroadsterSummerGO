import Link from 'next/link';
import { notFound } from 'next/navigation';
import { loadProgramBySlug, loadPublishedProfile } from '@/lib/programs/catalog';
import { loadPublicHelpers } from '@/lib/programs/directory';
import { SOCIAL_FIELDS } from '@/lib/programs/types';
import { pageMetadata } from '@/lib/seo';
import { ProgramStudents } from '@/components/programs/ProgramStudents';
import { AppStoreBadge } from '@/components/AppStoreBadge';
import styles from '../programs.module.css';

export const dynamic = 'force-dynamic';

const NOT_UPLOADED = 'Information not uploaded by program';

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
  const [published, helpers] = await Promise.all([
    loadPublishedProfile(program.id, program.logoUrl),
    loadPublicHelpers(program),
  ]);
  const draft = published.draft;
  const website = draft.officialWebsite || program.website;
  const highlights = draft.highlights.map((item) => item.trim()).filter(Boolean);
  const details = [
    ['Location', draft.locations || [program.city, program.country].filter(Boolean).join(', ') || NOT_UPLOADED],
    ['Program cost', draft.programCost || NOT_UPLOADED],
    ['Available terms', draft.availableTerms || NOT_UPLOADED],
    ['Courses and majors', draft.coursesMajors || NOT_UPLOADED],
    ['Housing', draft.housingOptions || NOT_UPLOADED],
    ['Eligibility', draft.eligibility || NOT_UPLOADED],
    ['Language', draft.language || NOT_UPLOADED],
    ['Program length', draft.programLength || NOT_UPLOADED],
    ['How to apply', draft.howToApply || NOT_UPLOADED],
    ['Credits and academics', draft.creditsAcademics || NOT_UPLOADED],
  ];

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
          ) : (
            <p className={styles.meta}>Official website unavailable</p>
          )}
          <div className={styles.block}>
            <h2>Overview</h2>
            <p>
              {draft.overview ||
                `${program.name} is listed on Abroadster. Details not uploaded by the institution are left blank.`}
            </p>
          </div>
        </div>
        {draft.photoUrls[0] ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className={styles.cover} src={draft.photoUrls[0]} alt="" />
        ) : program.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className={styles.cover} src={program.logoUrl} alt="" />
        ) : (
          <div className={styles.cover} />
        )}
      </div>

      <ProgramStudents helpers={helpers} />

      <div className={styles.appCta}>
        <div>
          <h2>Ask students in the Abroadster app</h2>
          <p className={styles.meta}>
            Browse the listing here. Download Abroadster to message current and former
            students from this program.
          </p>
        </div>
        <AppStoreBadge height={52} />
      </div>

      {draft.photoUrls.length ? (
        <div className={styles.block}>
          <h2>Photos</h2>
          <div className={styles.photos}>
            {draft.photoUrls.map((url) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={url} src={url} alt="" />
            ))}
          </div>
        </div>
      ) : (
        <div className={styles.block}>
          <h2>Photos</h2>
          <p className={styles.meta}>Photos appear here when the program uploads them.</p>
        </div>
      )}

      <div className={styles.block}>
        <h2>Highlights</h2>
        {highlights.length ? (
          <ul>
            {highlights.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        ) : (
          <p className={styles.meta}>{NOT_UPLOADED}</p>
        )}
      </div>

      <div className={styles.block}>
        <h2>Program details</h2>
        <div className={styles.details}>
          {details.map(([label, value]) => (
            <div key={label}>
              <strong>{label}</strong>
              <p className={value === NOT_UPLOADED ? styles.emptyDetail : undefined}>{value}</p>
            </div>
          ))}
        </div>
      </div>

      <div className={styles.block}>
        <h2>Links</h2>
        <p>
          {SOCIAL_FIELDS.map((item) => {
            const href = draft.social[item.key];
            if (!href) return null;
            return (
              <a
                key={item.key}
                className={styles.link}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                style={{ marginRight: 12 }}
              >
                {item.label}
              </a>
            );
          })}
        </p>
        {!SOCIAL_FIELDS.some((item) => draft.social[item.key]) ? (
          <p className={styles.meta}>Social links open only when the program uploads them.</p>
        ) : null}
      </div>
    </div>
  );
}
