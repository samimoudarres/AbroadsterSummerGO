'use client';

import { useState } from 'react';
import type { PublicHelper } from '@/lib/programs/directory';
import { realProfilePhotoUrl } from '@/lib/programs/photo';
import { DownloadGate } from './DownloadGate';
import styles from '../../app/programs/programs.module.css';

function reachOutLabel(count: number) {
  if (count <= 0) return 'No students on Abroadster yet';
  if (count === 1) return 'Reach out to 1 student on Abroadster';
  return `Reach out to ${count} students on Abroadster`;
}

export function ProgramStudents({
  helpers,
  studentCount,
}: {
  helpers: PublicHelper[];
  studentCount: number;
}) {
  const [gateOpen, setGateOpen] = useState(false);
  const count = Math.max(studentCount, helpers.length);
  const faces = helpers.filter((helper) => Boolean(realProfilePhotoUrl(helper.avatarUrl))).slice(0, 6);

  return (
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>Talk with students</h2>
      <div className={styles.card}>
        {count === 0 ? (
          <p className={styles.meta}>
            No current or alumni students from this program are available to answer
            questions yet.
          </p>
        ) : (
          <div className={styles.studentPreview}>
            {faces.length ? (
              <div className={styles.avatarRow} aria-hidden="true">
                {faces.map((helper, index) => (
                  <span key={`${helper.avatarUrl}-${index}`} className={styles.face}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={helper.avatarUrl || ''} alt="" />
                  </span>
                ))}
              </div>
            ) : null}
            <div className={styles.studentPreviewCopy}>
              <strong>{reachOutLabel(count)}</strong>
              <p className={styles.meta}>
                Download Abroadster to message students from this program.
              </p>
            </div>
            <button
              type="button"
              className={styles.ask}
              onClick={() => setGateOpen(true)}
            >
              Reach out
            </button>
          </div>
        )}
      </div>
      <DownloadGate open={gateOpen} onClose={() => setGateOpen(false)} />
    </section>
  );
}
