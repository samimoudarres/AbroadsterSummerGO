'use client';

import { useEffect, useState } from 'react';
import styles from '../../app/programs/programs.module.css';

export function ProgramPhotoRail({ photos, programName }: { photos: string[]; programName?: string }) {
  const [viewer, setViewer] = useState<number | null>(null);
  const items = photos.length ? photos : [];

  useEffect(() => {
    if (viewer == null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setViewer(null);
      if (event.key === 'ArrowRight' && items.length) {
        setViewer((current) => (current == null ? 0 : (current + 1) % items.length));
      }
      if (event.key === 'ArrowLeft' && items.length) {
        setViewer((current) =>
          current == null ? 0 : (current + items.length - 1) % items.length,
        );
      }
    };
    document.addEventListener('keydown', onKey);
    const original = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = original;
    };
  }, [viewer, items.length]);

  return (
    <section className={styles.photosSection}>
      <h2 className={styles.sectionTitle}>Photos</h2>
      <div className={styles.photoRail}>
        {items.length
          ? items.map((url, index) => (
              <button
                key={`${url}-${index}`}
                type="button"
                className={styles.album}
                onClick={() => setViewer(index)}
                aria-label={`Open program photo ${index + 1}`}
              >
                <span className={styles.albumBack} />
                <span className={styles.albumMid} />
                <span className={styles.albumFront}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt={programName ? `Photo ${index + 1} from ${programName}` : `Program photo ${index + 1}`} loading="lazy" />
                </span>
              </button>
            ))
          : Array.from({ length: 3 }, (_, index) => (
              <div key={`placeholder-${index}`} className={styles.album} aria-hidden="true">
                <span className={styles.albumBack} />
                <span className={styles.albumMid} />
                <span className={`${styles.albumFront} ${styles.albumEmpty}`} />
              </div>
            ))}
      </div>
      {!items.length ? (
        <p className={styles.photoNote}>Photos appear here when the program uploads them.</p>
      ) : null}

      {viewer != null && items[viewer] ? (
        <div className={styles.viewer} onClick={() => setViewer(null)}>
          <button
            type="button"
            className={styles.viewerClose}
            onClick={() => setViewer(null)}
            aria-label="Close photo"
          >
            Close
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className={styles.viewerImage}
            src={items[viewer]}
            alt={programName ? `Photo from ${programName}` : 'Program photo'}
            onClick={(event) => event.stopPropagation()}
          />
          {items.length > 1 ? (
            <div className={styles.viewerNav} onClick={(event) => event.stopPropagation()}>
              <button
                type="button"
                onClick={() => setViewer((viewer + items.length - 1) % items.length)}
              >
                Previous
              </button>
              <span>
                {viewer + 1} / {items.length}
              </span>
              <button
                type="button"
                onClick={() => setViewer((viewer + 1) % items.length)}
              >
                Next
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
