'use client';

import { useEffect, useId, useRef } from 'react';
import { SITE } from '@/lib/site';
import { AppStoreBadge } from '@/components/AppStoreBadge';
import styles from './downloadGate.module.css';

type Props = {
  open: boolean;
  studentName?: string;
  onClose: () => void;
};

export function DownloadGate({ open, studentName, onClose }: Props) {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const original = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = original;
      previous?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className={styles.backdrop} onClick={onClose}>
      <div
        className={styles.panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        <button
          ref={closeRef}
          type="button"
          className={styles.close}
          onClick={onClose}
          aria-label="Close"
        >
          Close
        </button>
        <p className={styles.kicker}>Abroadster app</p>
        <h2 id={titleId} className={styles.title}>
          Download the app to reach out
          {studentName ? ` to ${studentName}` : ''}
        </h2>
        <p className={styles.copy}>
          You can browse every program here. Messaging current and former students
          happens in Abroadster, so download the app to ask them about classes,
          housing, and what the city is actually like.
        </p>
        <div className={styles.actions}>
          <AppStoreBadge height={52} />
          <a
            className={styles.play}
            href={SITE.googlePlayUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            Get it on Google Play
          </a>
        </div>
      </div>
    </div>
  );
}
