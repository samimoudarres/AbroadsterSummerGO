'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import type { PublicProgramListing } from '@/lib/programs/types';
import styles from './programs.module.css';

export default function ProgramsSearchPage() {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<PublicProgramListing[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    const handle = window.setTimeout(() => {
      void fetch(`/api/programs/search?q=${encodeURIComponent(query)}`)
        .then(async (res) => {
          const json = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(json.error || 'Could not search programs.');
          setResults(json.results || []);
          setError('');
        })
        .catch((err: Error) => setError(err.message));
    }, 220);
    return () => window.clearTimeout(handle);
  }, [query]);

  return (
    <div className={`wrap ${styles.page}`}>
      <h1 className={styles.title}>Study abroad programs</h1>
      <p className={styles.lead}>
        Search programs students are already opening on Abroadster. Listings with
        uploaded information appear first.
      </p>
      <input
        className={styles.search}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Search by program, city, or country"
        aria-label="Search study abroad programs"
      />
      {error ? <p>{error}</p> : null}
      <div className={styles.list}>
        {results.map((program) => (
          <Link className={styles.card} href={`/programs/${program.slug}`} key={program.id}>
            {program.photoUrl || program.logoUrl ? (
              <img src={program.photoUrl || program.logoUrl || ''} alt="" />
            ) : (
              <div className={styles.logo} />
            )}
            <div>
              {program.boosted ? <span className={styles.boost}>Boosted</span> : null}
              <h2>{program.name}</h2>
              <p className={styles.meta}>
                {[program.city, program.country].filter(Boolean).join(', ')}
              </p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
