'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { AppProgramPreview, WebsiteProgramPreview } from './ProgramPreviews';
import { emptyProgramDraft, SOCIAL_FIELDS, type ProgramDraft, type ProgramIdentity } from '@/lib/programs/types';
import styles from './editor.module.css';

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

async function resizeImage(file: File, maxEdge: number): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not prepare that photo.');
  ctx.drawImage(bitmap, 0, 0, width, height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
  if (!blob) throw new Error('Could not prepare that photo.');
  return blob;
}

export function ProgramEditor() {
  const [program, setProgram] = useState<ProgramIdentity | null>(null);
  const [draft, setDraft] = useState<ProgramDraft>(emptyProgramDraft());
  const [preview, setPreview] = useState<'website' | 'app'>('website');
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [error, setError] = useState('');
  const [publishedSlug, setPublishedSlug] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const skipSave = useRef(true);
  const saveTimer = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetch('/api/programs/session')
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Enter your program code to continue.');
        if (cancelled) return;
        setProgram(json.program);
        setDraft({ ...emptyProgramDraft(), ...json.draft, social: { ...emptyProgramDraft().social, ...json.draft?.social } });
        setReady(true);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (skipSave.current) {
      skipSave.current = false;
      return;
    }
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    setSaveState('saving');
    saveTimer.current = window.setTimeout(() => {
      void fetch('/api/programs/draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft),
      })
        .then(async (res) => {
          if (!res.ok) throw new Error('save failed');
          setSaveState('saved');
        })
        .catch(() => setSaveState('error'));
    }, 700);
    return () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current);
    };
  }, [draft, ready]);

  const statusLabel = useMemo(() => {
    if (saveState === 'saving') return 'Saving…';
    if (saveState === 'saved') return 'All changes saved';
    if (saveState === 'error') return 'Could not autosave. Keep this page open.';
    return 'Edits autosave as you type';
  }, [saveState]);

  function update<K extends keyof ProgramDraft>(key: K, value: ProgramDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  async function upload(file: File, kind: 'photo' | 'logo') {
    setError('');
    const blob = await resizeImage(file, kind === 'logo' ? 512 : 1200);
    const form = new FormData();
    form.set('file', new File([blob], `${kind}.jpg`, { type: 'image/jpeg' }));
    form.set('kind', kind);
    const res = await fetch('/api/programs/photo', { method: 'POST', body: form });
    const json = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
    if (!res.ok || !json.url) throw new Error(json.error || 'Could not upload that photo.');
    return json.url;
  }

  async function onSubmit() {
    setError('');
    const res = await fetch('/api/programs/submit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(draft),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string; slug?: string };
    if (!res.ok) {
      setError(json.error || 'Could not submit your changes.');
      return;
    }
    setPublishedSlug(json.slug || program?.slug || null);
    setSaveState('saved');
  }

  if (!program) {
    return (
      <div className={styles.shell}>
        <p>{error || 'Opening your program page…'}</p>
        {error ? (
          <p>
            <Link href="/for-programs/code">Enter your code</Link>
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className={`wrap ${styles.shell}`}>
      <div className={styles.top}>
        <div>
          <p className={styles.status}>Editing {program.name}</p>
          <h1>Update your listing</h1>
        </div>
        <p className={styles.status}>{statusLabel}</p>
      </div>

      <div className={styles.layout}>
        <div className={styles.form}>
          <section className={styles.section}>
            <h2>Identity</h2>
            <p className={styles.hint}>This is the first thing students see on your page.</p>
            <div className={styles.logoRow}>
              <div className={styles.logoPreview}>
                {draft.logoUrl || program.logoUrl ? (
                  <img src={draft.logoUrl || program.logoUrl || ''} alt="" />
                ) : (
                  program.shortName.slice(0, 2)
                )}
              </div>
              <label className={styles.addPhoto}>
                Upload logo
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  hidden
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (!file) return;
                    void upload(file, 'logo')
                      .then((url) => update('logoUrl', url))
                      .catch((err: Error) => setError(err.message));
                  }}
                />
              </label>
            </div>
            <label className={styles.field}>
              <span>Official website</span>
              <input
                value={draft.officialWebsite}
                onChange={(event) => update('officialWebsite', event.target.value)}
                placeholder="https://"
              />
            </label>
            <label className={styles.field}>
              <span>Location line</span>
              <input
                value={draft.locations}
                onChange={(event) => update('locations', event.target.value)}
                placeholder={`${program.city}, ${program.country}`}
              />
            </label>
          </section>

          <section className={styles.section}>
            <h2>Program overview</h2>
            <label className={styles.field}>
              <span>What should a prospective student know first?</span>
              <textarea
                rows={6}
                value={draft.overview}
                onChange={(event) => update('overview', event.target.value)}
              />
            </label>
          </section>

          <section className={styles.section}>
            <h2>Photos</h2>
            <p className={styles.hint}>Upload up to 8 photos. They appear in the app and on your website listing.</p>
            <div className={styles.photos}>
              {draft.photoUrls.map((url) => (
                <div className={styles.photo} key={url}>
                  <img src={url} alt="" />
                  <button
                    type="button"
                    aria-label="Remove photo"
                    onClick={() => update('photoUrls', draft.photoUrls.filter((item) => item !== url))}
                  >
                    ×
                  </button>
                </div>
              ))}
              {draft.photoUrls.length < 8 ? (
                <label className={styles.addPhoto}>
                  +
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    hidden
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (!file) return;
                      void upload(file, 'photo')
                        .then((url) => update('photoUrls', [...draft.photoUrls, url]))
                        .catch((err: Error) => setError(err.message));
                    }}
                  />
                </label>
              ) : null}
            </div>
          </section>

          <section className={styles.section}>
            <h2>Highlights</h2>
            {draft.highlights.map((item, index) => (
              <label className={styles.field} key={`highlight-${index}`}>
                <span>Highlight {index + 1}</span>
                <input
                  value={item}
                  onChange={(event) => {
                    const next = [...draft.highlights];
                    next[index] = event.target.value;
                    update('highlights', next);
                  }}
                />
              </label>
            ))}
            {draft.highlights.length < 8 ? (
              <button
                type="button"
                className={styles.addPhoto}
                style={{ marginTop: 10, minHeight: 42, width: '100%' }}
                onClick={() => update('highlights', [...draft.highlights, ''])}
              >
                Add a highlight
              </button>
            ) : null}
          </section>

          <section className={styles.section}>
            <h2>Program details</h2>
            {(
              [
                ['programCost', 'Program cost'],
                ['availableTerms', 'Available terms'],
                ['coursesMajors', 'Courses and majors'],
                ['housingOptions', 'Housing options'],
                ['eligibility', 'Eligibility'],
                ['language', 'Language'],
                ['programLength', 'Program length'],
                ['howToApply', 'How to apply'],
                ['creditsAcademics', 'Credits and academics'],
              ] as const
            ).map(([key, label]) => (
              <label className={styles.field} key={key}>
                <span>{label}</span>
                <textarea
                  rows={key === 'programCost' || key === 'language' || key === 'programLength' || key === 'availableTerms' ? 2 : 3}
                  value={draft[key]}
                  onChange={(event) => update(key, event.target.value)}
                />
              </label>
            ))}
          </section>

          <section className={styles.section}>
            <h2>Social links</h2>
            {SOCIAL_FIELDS.map((item) => (
              <label className={styles.field} key={item.key}>
                <span>{item.label}</span>
                <input
                  value={draft.social[item.key]}
                  onChange={(event) =>
                    setDraft((current) => ({
                      ...current,
                      social: { ...current.social, [item.key]: event.target.value },
                    }))
                  }
                  placeholder="https://"
                />
              </label>
            ))}
          </section>

          {error ? <p className={styles.error}>{error}</p> : null}
          {publishedSlug ? (
            <p>
              Submitted. Students will see this on the app and on{' '}
              <Link href={`/programs/${publishedSlug}`}>your website listing</Link>.
            </p>
          ) : null}
          <div className={styles.submitBar}>
            <button className={styles.submit} type="button" onClick={() => void onSubmit()}>
              Done / submit changes
            </button>
            <span className={styles.status}>Submitting publishes this page and boosts the listing.</span>
          </div>
        </div>

        <aside className={styles.previewPane}>
          <div className={styles.toggle}>
            <button
              type="button"
              className={preview === 'website' ? styles.active : undefined}
              onClick={() => setPreview('website')}
            >
              Website preview
            </button>
            <button
              type="button"
              className={preview === 'app' ? styles.active : undefined}
              onClick={() => setPreview('app')}
            >
              App preview
            </button>
          </div>
          {preview === 'website' ? (
            <WebsiteProgramPreview program={program} draft={draft} boosted />
          ) : (
            <AppProgramPreview program={program} draft={draft} />
          )}
        </aside>
      </div>
    </div>
  );
}
