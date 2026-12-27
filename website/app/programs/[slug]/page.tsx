import Link from 'next/link';
import { notFound } from 'next/navigation';
import { loadProgramBySlug, loadPublishedProfile } from '@/lib/programs/catalog';
import { loadProgramDirectory, loadPublicHelpers } from '@/lib/programs/directory';
import { evaluateProgramIndexation } from '@/lib/programs/indexation';
import { SOCIAL_FIELDS } from '@/lib/programs/types';
import { breadcrumbJsonLd, pageMetadata, serializeJsonLd } from '@/lib/seo';
import { SITE } from '@/lib/site';
import { ProgramStudents } from '@/components/programs/ProgramStudents';
import { ProgramPhotoRail } from '@/components/programs/ProgramPhotoRail';
import { ProgramIcon } from '@/components/programs/ProgramIcons';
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
      robots: { index: false, follow: true },
    });
  }
  const published = await loadPublishedProfile(program.id, program.logoUrl);
  const place = [program.city, program.country].filter(Boolean).join(', ');
  // Quality gate (SEO plan §3.2): stub listings stay crawlable in the
  // directory but out of search indexes until the program publishes a
  // complete profile.
  const { indexable } = evaluateProgramIndexation({
    program,
    draft: published.draft,
    publishedAt: published.publishedAt,
  });
  return pageMetadata({
    title: place ? `${program.name} in ${place}` : program.name,
    // Provider is in the description when it is not already in the name.
    description:
      published.draft.overview ||
      `${program.name}${program.provider && !program.name.toLowerCase().includes(program.provider.toLowerCase()) ? ` by ${program.provider}` : ''} is a study abroad program${place ? ` in ${place}` : ''}. See the Abroadster listing and talk with students in the app.`,
    path: `/programs/${encodeURIComponent(program.slug)}`,
    image: published.draft.photoUrls[0] || published.draft.logoUrl || program.logoUrl || undefined,
    robots: indexable ? undefined : { index: false, follow: true },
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
  let studentCount = helpers.length;
  try {
    const directory = await loadProgramDirectory();
    studentCount = directory.programs.find((row) => row.id === program.id)?.studentCount ?? helpers.length;
  } catch {
    studentCount = helpers.length;
  }
  const logo = draft.logoUrl || program.logoUrl;
  const initials = (program.shortName || program.name)
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');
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

  const place = [program.city, program.country].filter(Boolean).join(', ');
  const sameAs = [
    ...new Set(
      [website, ...SOCIAL_FIELDS.map((item) => draft.social[item.key])].filter(
        (url): url is string => Boolean(url),
      ),
    ),
  ];
  const { indexable } = evaluateProgramIndexation({
    program,
    draft,
    publishedAt: published.publishedAt,
  });
  const programJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'EducationalOccupationalProgram',
    name: program.name,
    url: `${SITE.siteUrl}/programs/${encodeURIComponent(program.slug)}`,
    ...(draft.overview ? { description: draft.overview } : {}),
    ...(program.provider
      ? {
          provider: {
            '@type': 'Organization',
            name: program.provider,
            ...(website ? { url: website } : {}),
          },
        }
      : {}),
    ...(place
      ? {
          location: {
            '@type': 'Place',
            address: {
              '@type': 'PostalAddress',
              ...(program.city ? { addressLocality: program.city } : {}),
              ...(program.country ? { addressCountry: program.country } : {}),
            },
          },
        }
      : {}),
    ...(draft.photoUrls[0] || logo ? { image: draft.photoUrls[0] || logo } : {}),
    ...(sameAs.length ? { sameAs } : {}),
    ...(draft.eligibility ? { programPrerequisites: draft.eligibility } : {}),
  };
  const breadcrumb = breadcrumbJsonLd([
    { name: 'Home', path: '/' },
    { name: 'Study abroad programs', path: '/programs' },
    { name: program.name, path: `/programs/${encodeURIComponent(program.slug)}` },
  ]);

  return (
    <div className={`wrap ${styles.page}`}>
      {indexable ? (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(programJsonLd) }}
        />
      ) : null}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumb) }}
      />
      <Link className={styles.back} href="/programs">
        All programs
      </Link>

      <header className={styles.header}>
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img className={styles.logo} src={logo} alt={`${program.name} logo`} />
        ) : (
          <div className={styles.logoFallback} style={{ background: program.accent }}>
            {initials || 'P'}
          </div>
        )}
        <div className={styles.headerCopy}>
          {published.boosted ? <p className={styles.meta}>Boosted listing</p> : null}
          <h1>{program.name}</h1>
          <p className={styles.meta}>{[program.city, program.country].filter(Boolean).join(', ')}</p>
          {studentCount > 0 ? (
            <p className={styles.meta}>
              {studentCount} student{studentCount === 1 ? '' : 's'} on Abroadster
            </p>
          ) : null}
          {website ? (
            <a className={styles.link} href={website} target="_blank" rel="noopener noreferrer">
              Official website
            </a>
          ) : (
            <p className={styles.meta}>Official website unavailable</p>
          )}
        </div>
      </header>

      <ProgramStudents helpers={helpers} studentCount={studentCount} />

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Program Overview</h2>
        <div className={styles.card}>
          <p className={styles.body}>
            {draft.overview ||
              `${program.name} is listed on Abroadster. Details not uploaded by the institution are left blank.`}
          </p>
        </div>
      </section>

      <ProgramPhotoRail photos={draft.photoUrls} programName={program.name} />

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Program Highlights</h2>
        <div className={styles.card}>
          <div className={styles.highlightGrid}>
            {(highlights.length ? highlights : [NOT_UPLOADED]).map((item, index) => (
              <div key={`${item}-${index}`} className={styles.highlightRow}>
                <span className={styles.spark} aria-hidden="true">
                  <ProgramIcon name="Spark" />
                </span>
                <p className={`${styles.highlightText} ${!highlights.length ? styles.emptyDetail : ''}`}>
                  {item}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Program Details</h2>
        <div className={styles.detailGrid}>
          {details.map(([label, value]) => (
            <article key={label} className={styles.detailCard}>
              <div className={styles.detailHead}>
                <span className={styles.detailIcon} aria-hidden="true">
                  <ProgramIcon name={label} />
                </span>
                <span>{label}</span>
              </div>
              <p className={`${styles.detailValue} ${value === NOT_UPLOADED ? styles.emptyDetail : ''}`}>
                {value}
              </p>
            </article>
          ))}
        </div>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Follow Us</h2>
        <div className={styles.socialRow}>
          {SOCIAL_FIELDS.map((item) => {
            const href = draft.social[item.key];
            if (!href) {
              return (
                <span key={item.key} className={`${styles.socialBtn} ${styles.socialBtnOff}`} aria-hidden="true">
                  <ProgramIcon name={item.label} />
                </span>
              );
            }
            return (
              <a
                key={item.key}
                className={styles.socialBtn}
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={item.label}
              >
                <ProgramIcon name={item.label} />
              </a>
            );
          })}
        </div>
        {!SOCIAL_FIELDS.some((item) => draft.social[item.key]) ? (
          <p className={styles.meta}>Social links open only when the program uploads them.</p>
        ) : null}
      </section>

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
    </div>
  );
}
