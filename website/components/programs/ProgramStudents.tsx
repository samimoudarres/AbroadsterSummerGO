'use client';

import { useState } from 'react';
import type { PublicHelper } from '@/lib/programs/directory';
import { DownloadGate } from './DownloadGate';
import styles from '../../app/programs/programs.module.css';

export function ProgramStudents({ helpers }: { helpers: PublicHelper[] }) {
  const [gateName, setGateName] = useState<string | null>(null);

  return (
    <div className={styles.block}>
      <h2>Talk with students</h2>
      {helpers.length === 0 ? (
        <p className={styles.meta}>
          No current or alumni students from this program are available to answer
          questions yet.
        </p>
      ) : (
        <>
          <div className={styles.avatarRow}>
            {helpers.slice(0, 6).map((helper, index) => (
              <span key={`${helper.firstName}-${index}`} className={styles.face}>
                {helper.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={helper.avatarUrl} alt="" />
                ) : (
                  helper.firstName.slice(0, 1)
                )}
              </span>
            ))}
            <p>
              {helpers.length === 1
                ? `${helpers[0].firstName} is in this program`
                : `${helpers[0].firstName} and ${helpers.length - 1} other${
                    helpers.length === 2 ? '' : 's'
                  }`}
            </p>
          </div>
          <div className={styles.studentList}>
            {helpers.map((helper, index) => (
              <div key={`${helper.firstName}-${index}`} className={styles.studentRow}>
                <span className={styles.face}>
                  {helper.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={helper.avatarUrl} alt="" />
                  ) : (
                    helper.firstName.slice(0, 1)
                  )}
                </span>
                <div>
                  <strong>{helper.firstName}</strong>
                  <p className={styles.meta}>
                    {[helper.homeUniversity, helper.participantStatus, helper.semester]
                      .filter(Boolean)
                      .join(' · ')}
                    {helper.verified ? ' · Verified student' : ''}
                  </p>
                </div>
                <button
                  type="button"
                  className={styles.ask}
                  onClick={() => setGateName(helper.firstName)}
                >
                  Reach out
                </button>
              </div>
            ))}
          </div>
        </>
      )}
      <DownloadGate
        open={gateName != null}
        studentName={gateName ?? undefined}
        onClose={() => setGateName(null)}
      />
    </div>
  );
}
