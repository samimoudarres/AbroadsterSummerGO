'use client';

import type { ProgramDraft, ProgramIdentity } from '@/lib/programs/types';
import { SOCIAL_FIELDS } from '@/lib/programs/types';
import styles from './editor.module.css';

const NOT_UPLOADED = 'Information not uploaded by program';

function textOrBlank(value: string) {
  return value.trim() || NOT_UPLOADED;
}

function overviewCopy(program: ProgramIdentity, draft: ProgramDraft) {
  if (draft.overview.trim()) return draft.overview.trim();
  if (program.city && program.country) {
    return `${program.name} is listed in ${program.city}, ${program.country}. Details not uploaded by the institution are left blank`;
  }
  return `${program.name}. Details not uploaded by the institution are left blank`;
}

function Logo({ program, draft }: { program: ProgramIdentity; draft: ProgramDraft }) {
  const src = draft.logoUrl || program.logoUrl;
  if (src) {
    return <img className={styles.appLogo} src={src} alt="" />;
  }
  return (
    <div className={styles.appLogo} style={{ display: 'grid', placeItems: 'center', background: program.accent, color: 'white' }}>
      {(program.shortName || program.name).slice(0, 2).toUpperCase()}
    </div>
  );
}

function PhotoRail({ draft }: { draft: ProgramDraft }) {
  if (!draft.photoUrls.length) {
    return (
      <div className={styles.rail}>
        <div className={styles.railSlot}>+</div>
        <div className={styles.railSlot}>+</div>
        <div className={styles.railSlot}>+</div>
      </div>
    );
  }
  return (
    <div className={styles.rail}>
      {draft.photoUrls.map((url) => (
        <img key={url} src={url} alt="" />
      ))}
    </div>
  );
}

function Details({ program, draft }: { program: ProgramIdentity; draft: ProgramDraft }) {
  const rows = [
    ['Location', draft.locations || [program.city, program.country].filter(Boolean).join(', ') || NOT_UPLOADED],
    ['Program Cost', textOrBlank(draft.programCost)],
    ['Available Terms', textOrBlank(draft.availableTerms)],
    ['Courses & Majors', textOrBlank(draft.coursesMajors)],
    ['Housing Options', textOrBlank(draft.housingOptions)],
    ['Eligibility', textOrBlank(draft.eligibility)],
    ['Language', textOrBlank(draft.language)],
    ['Program Length', textOrBlank(draft.programLength)],
    ['How to Apply', textOrBlank(draft.howToApply)],
    ['Credits & Academics', textOrBlank(draft.creditsAcademics)],
  ];
  return (
    <div className={styles.detailGrid}>
      {rows.map(([title, value]) => (
        <div className={styles.detail} key={title}>
          <strong>{title}</strong>
          <span className={value === NOT_UPLOADED ? styles.empty : undefined}>{value}</span>
        </div>
      ))}
    </div>
  );
}

function Socials({ draft }: { draft: ProgramDraft }) {
  return (
    <div className={styles.socials}>
      {SOCIAL_FIELDS.map((item) => {
        const href = draft.social[item.key];
        if (!href) return <span key={item.key}>{item.label}</span>;
        return (
          <a key={item.key} href={href} target="_blank" rel="noopener noreferrer">
            {item.label}
          </a>
        );
      })}
    </div>
  );
}

export function AppProgramPreview({
  program,
  draft,
}: {
  program: ProgramIdentity;
  draft: ProgramDraft;
}) {
  const website = draft.officialWebsite || program.website;
  const highlights = draft.highlights.map((item) => item.trim()).filter(Boolean);
  return (
    <div className={styles.phone}>
      <div className={styles.phoneScroll}>
        <div className={styles.appPad}>
          <p className={styles.back}>Back</p>
          <div className={styles.appHead}>
            <Logo program={program} draft={draft} />
            <div>
              <h3 className={styles.appTitle}>{program.name}</h3>
              <p className={styles.appMeta}>
                {program.city}
                {program.country ? `, ${program.country}` : ''}
              </p>
              <p className={styles.appMeta}>{program.country || 'Destination'}</p>
            </div>
          </div>
          {website ? (
            <a className={styles.appLink} href={website} target="_blank" rel="noopener noreferrer">
              Official website
            </a>
          ) : (
            <p className={styles.appMeta}>Official website unavailable</p>
          )}
          <h4 className={styles.appSection}>Talk with students</h4>
          <div className={styles.appCard}>
            <p className={styles.appMeta}>Current and former students from this program can answer questions here.</p>
          </div>
          <h4 className={styles.appSection}>Program Overview</h4>
          <div className={styles.appCard}>{overviewCopy(program, draft)}</div>
          <h4 className={styles.appSection}>Photos</h4>
          <PhotoRail draft={draft} />
          <h4 className={styles.appSection}>Program Highlights</h4>
          <div className={styles.appCard}>
            {(highlights.length ? highlights : [NOT_UPLOADED]).map((item) => (
              <p key={item} className={highlights.length ? undefined : styles.empty}>
                {item}
              </p>
            ))}
          </div>
          <h4 className={styles.appSection}>Program Details</h4>
          <Details program={program} draft={draft} />
          <h4 className={styles.appSection}>Follow Us</h4>
          <Socials draft={draft} />
        </div>
      </div>
    </div>
  );
}

export function WebsiteProgramPreview({
  program,
  draft,
  boosted,
}: {
  program: ProgramIdentity;
  draft: ProgramDraft;
  boosted?: boolean;
}) {
  const website = draft.officialWebsite || program.website;
  const highlights = draft.highlights.map((item) => item.trim()).filter(Boolean);
  return (
    <div className={styles.webPreview}>
      {boosted ? <span className={styles.boost}>Boosted listing</span> : null}
      <div className={styles.appHead}>
        <Logo program={program} draft={draft} />
        <div>
          <h3 className={styles.appTitle}>{program.name}</h3>
          <p className={styles.appMeta}>
            {[program.city, program.country].filter(Boolean).join(', ')}
          </p>
        </div>
      </div>
      {website ? (
        <a className={styles.appLink} href={website} target="_blank" rel="noopener noreferrer">
          Official website
        </a>
      ) : null}
      {draft.photoUrls[0] ? (
        <img
          src={draft.photoUrls[0]}
          alt=""
          style={{ width: '100%', height: 180, objectFit: 'cover', borderRadius: 16, marginTop: 12 }}
        />
      ) : (
        <div className={styles.railSlot} style={{ width: '100%', marginTop: 12 }}>
          Photos appear here
        </div>
      )}
      <h4 className={styles.appSection}>Overview</h4>
      <div className={styles.appCard}>{overviewCopy(program, draft)}</div>
      <h4 className={styles.appSection}>Photos</h4>
      <PhotoRail draft={draft} />
      <h4 className={styles.appSection}>Highlights</h4>
      <div className={styles.appCard}>
        {(highlights.length ? highlights : ['Highlights appear here once you add them.']).join(' · ')}
      </div>
      <h4 className={styles.appSection}>Details</h4>
      <Details program={program} draft={draft} />
      <h4 className={styles.appSection}>Links</h4>
      <Socials draft={draft} />
    </div>
  );
}
