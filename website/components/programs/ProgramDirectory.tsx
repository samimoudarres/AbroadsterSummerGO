'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CursorPlane } from '@/components/programs/CursorPlane';
import { TiltCard } from '@/components/programs/TiltCard';
import { normalizeSchoolText } from '@/lib/programs/match';
import type { DirectoryPayload, DirectoryProgram } from '@/lib/programs/directory';
import { realProfilePhotoUrl } from '@/lib/programs/photo';
import { PROSPECTIVE_REGIONS } from '@/lib/programs/regions';
import styles from './directory.module.css';

const ProgramMapHero = dynamic(
  () => import('./ProgramMapHero').then((mod) => mod.ProgramMapHero),
  { ssr: false },
);

const PAGE_SIZE = 24;

type SortKey = 'students' | 'name' | 'updated';

function matchesQuery(program: DirectoryProgram, query: string) {
  const needle = normalizeSchoolText(query);
  if (!needle) return true;
  const hay = normalizeSchoolText(
    `${program.name} ${program.shortName} ${program.provider} ${program.city} ${program.country} ${program.slug} ${program.region || ''}`,
  );
  return needle.split(' ').filter(Boolean).every((word) => hay.includes(word));
}

function AvatarStack({ program }: { program: DirectoryProgram }) {
  const photos = program.previewStudents.filter((student) => Boolean(realProfilePhotoUrl(student.avatarUrl)));
  if (!photos.length) return null;
  return (
    <div className={styles.avatars} aria-hidden="true">
      {photos.map((student, index) => (
        <span
          key={`${program.id}-${student.avatarUrl}-${index}`}
          className={styles.avatar}
          style={{ zIndex: 8 - index }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={student.avatarUrl || ''} alt="" />
        </span>
      ))}
    </div>
  );
}

export function ProgramDirectory() {
  const [payload, setPayload] = useState<DirectoryPayload | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [clearing, setClearing] = useState(false);
  const [region, setRegion] = useState<string | null>(null);
  const [country, setCountry] = useState<string | null>(null);
  const [city, setCity] = useState<string | null>(null);
  const [studentsOnly, setStudentsOnly] = useState(false);
  const [helpersOnly, setHelpersOnly] = useState(false);
  const [infoOnly, setInfoOnly] = useState(false);
  const [sort, setSort] = useState<SortKey>('students');
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLElement>(null);

  useEffect(() => {
    let cancelled = false;
    void fetch('/api/programs/directory')
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Could not load programs.');
        if (!cancelled) {
          setPayload(json as DirectoryPayload);
          setError('');
        }
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const programs = useMemo(() => payload?.programs ?? [], [payload]);

  const countryOptions = useMemo(() => {
    const source = region
      ? programs.filter((program) => program.region === region)
      : programs;
    return [...new Set(source.map((program) => program.country).filter(Boolean))].sort((a, b) =>
      a.localeCompare(b),
    );
  }, [programs, region]);

  const cityOptions = useMemo(() => {
    if (!country) return [];
    return [
      ...new Set(
        programs
          .filter((program) => program.country === country)
          .map((program) => program.city)
          .filter(Boolean),
      ),
    ].sort((a, b) => a.localeCompare(b));
  }, [programs, country]);

  const filtered = useMemo(() => {
    const rows = programs.filter((program) => {
      if (!matchesQuery(program, query)) return false;
      if (region && program.region !== region) return false;
      if (country && program.country !== country) return false;
      if (city && program.city !== city) return false;
      if (studentsOnly && program.studentCount < 1) return false;
      if (helpersOnly && program.helperCount < 1) return false;
      if (infoOnly && !program.hasInfo) return false;
      return true;
    });

    rows.sort((a, b) => {
      if (sort === 'name') return a.name.localeCompare(b.name);
      if (sort === 'updated') {
        return String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')) || b.studentCount - a.studentCount;
      }
      return b.studentCount - a.studentCount || Number(b.boosted) - Number(a.boosted) || a.name.localeCompare(b.name);
    });
    return rows;
  }, [programs, query, region, country, city, studentsOnly, helpersOnly, infoOnly, sort]);

  useEffect(() => {
    setVisible(PAGE_SIZE);
  }, [query, region, country, city, studentsOnly, helpersOnly, infoOnly, sort]);

  function clearSearch() {
    if (!query) return;
    setClearing(true);
    window.setTimeout(() => {
      setQuery('');
      setClearing(false);
      searchRef.current?.focus();
    }, 180);
  }

  function resetFilters() {
    setQuery('');
    setRegion(null);
    setCountry(null);
    setCity(null);
    setStudentsOnly(false);
    setHelpersOnly(false);
    setInfoOnly(false);
    setSort('students');
  }

  const shown = filtered.slice(0, visible);
  const loading = !payload && !error;

  return (
    <div className={styles.page}>
      <section ref={stageRef} className={styles.stage}>
        <ProgramMapHero programs={filtered} region={region} country={country} city={city} />
        <CursorPlane stageRef={stageRef} />
        <div className={styles.stageInner}>
      <div className={styles.stageCopy}>
      <section className={styles.hero}>
        <p className={styles.kicker}>Study abroad directory</p>
        <h1 className={styles.title}>
          <span>Find the program.</span>
          <span>See who is already there.</span>
        </h1>
        <p className={styles.lead}>
          Search the same study abroad programs students use in Abroadster. Programs
          with the most students on the app show up first. Open a listing to read
          details, photos, and who you can talk with after you download the app.
        </p>
      </section>
      </div>

      <section className={styles.toolbar}>
        <div className={styles.searchWrap}>
          <input
            ref={searchRef}
            className={`${styles.search} ${clearing ? styles.searchClearing : ''}`}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search program, city, country, or provider"
            aria-label="Search study abroad programs"
          />
          {query ? (
            <button type="button" className={styles.clear} onClick={clearSearch}>
              Clear
            </button>
          ) : null}
        </div>
        <button
          type="button"
          className={styles.filterToggle}
          onClick={() => setFiltersOpen(true)}
        >
          Filters
        </button>
        <label className={styles.sort}>
          <span>Sort</span>
          <select value={sort} onChange={(event) => setSort(event.target.value as SortKey)}>
            <option value="students">Most students on Abroadster</option>
            <option value="name">Name A to Z</option>
            <option value="updated">Recently updated listings</option>
          </select>
        </label>
      </section>

      <section className={styles.chips} aria-label="Quick filters">
        {PROSPECTIVE_REGIONS.map((item) => (
          <button
            key={item}
            type="button"
            className={`${styles.chip} ${region === item ? styles.chipOn : ''}`}
            onClick={() => {
              setRegion(region === item ? null : item);
              setCountry(null);
              setCity(null);
            }}
          >
            {item}
          </button>
        ))}
        <button
          type="button"
          className={`${styles.chip} ${studentsOnly ? styles.chipOn : ''}`}
          onClick={() => setStudentsOnly((value) => !value)}
        >
          Students on Abroadster
        </button>
        <button
          type="button"
          className={`${styles.chip} ${helpersOnly ? styles.chipOn : ''}`}
          onClick={() => setHelpersOnly((value) => !value)}
        >
          Students you can ask
        </button>
        <button
          type="button"
          className={`${styles.chip} ${infoOnly ? styles.chipOn : ''}`}
          onClick={() => setInfoOnly((value) => !value)}
        >
          Program info uploaded
        </button>
      </section>

      {countryOptions.length ? (
        <section className={styles.chips} aria-label="Countries">
          {(region ? countryOptions : countryOptions.slice(0, 18)).map((item) => (
            <button
              key={item}
              type="button"
              className={`${styles.chip} ${country === item ? styles.chipOn : ''}`}
              onClick={() => {
                setCountry(country === item ? null : item);
                setCity(null);
              }}
            >
              {item}
            </button>
          ))}
        </section>
      ) : null}

      {cityOptions.length ? (
        <section className={styles.chips} aria-label="Cities">
          {cityOptions.map((item) => (
            <button
              key={item}
              type="button"
              className={`${styles.chip} ${city === item ? styles.chipOn : ''}`}
              onClick={() => setCity(city === item ? null : item)}
            >
              {item}
            </button>
          ))}
        </section>
      ) : null}
        </div>
      </section>

      <section className={`wrap ${styles.resultsHead}`}>
        <p>
          {loading
            ? 'Loading programs'
            : `${filtered.length} program${filtered.length === 1 ? '' : 's'}`}
        </p>
        {(query || region || country || city || studentsOnly || helpersOnly || infoOnly) && (
          <button type="button" className={styles.reset} onClick={resetFilters}>
            Clear filters
          </button>
        )}
      </section>

      {error ? <p className={`wrap ${styles.error}`}>{error}</p> : null}

      <section className={`wrap ${styles.grid}`}>
        {loading
          ? Array.from({ length: 8 }, (_, index) => (
              <div key={index} className={styles.skeleton} />
            ))
          : shown.map((program, index) => (
              <TiltCard key={program.id} className={styles.cardTilt}>
                <Link
                  href={`/programs/${program.slug}`}
                  className={styles.card}
                  style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}
                >
                  <div className={styles.cardMedia}>
                    {program.photoUrl || program.logoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={program.photoUrl || program.logoUrl || ''} alt="" />
                    ) : (
                      <span style={{ background: program.accent }}>
                        {(program.shortName || program.name).slice(0, 2).toUpperCase()}
                      </span>
                    )}
                  </div>
                  <div className={styles.cardBody}>
                    {program.boosted ? <em className={styles.boost}>Boosted</em> : null}
                    <h2>{program.name}</h2>
                    <p className={styles.meta}>
                      {[program.city, program.country].filter(Boolean).join(', ')}
                    </p>
                    <div className={styles.cardFoot}>
                      <strong className={styles.count}>
                        {program.studentCount <= 0
                          ? 'No students on Abroadster yet'
                          : program.studentCount === 1
                            ? 'Reach out to 1 student on Abroadster'
                            : `Reach out to ${program.studentCount} students on Abroadster`}
                      </strong>
                      <AvatarStack program={program} />
                    </div>
                  </div>
                </Link>
              </TiltCard>
            ))}
      </section>

      {!loading && !filtered.length ? (
        <div className={`wrap ${styles.empty}`}>
          <p>No programs match those filters.</p>
          <button type="button" onClick={resetFilters}>
            Show every program
          </button>
        </div>
      ) : null}

      {visible < filtered.length ? (
        <div className={`wrap ${styles.moreWrap}`}>
          <button
            type="button"
            className={styles.more}
            onClick={() => setVisible((count) => count + PAGE_SIZE)}
          >
            Show more programs
          </button>
        </div>
      ) : null}

      {filtersOpen ? (
        <div className={styles.drawerBack} onClick={() => setFiltersOpen(false)}>
          <aside
            className={styles.drawer}
            onClick={(event) => event.stopPropagation()}
            aria-label="Program filters"
          >
            <div className={styles.drawerHead}>
              <h2>Filters</h2>
              <button type="button" onClick={() => setFiltersOpen(false)}>
                Close
              </button>
            </div>
            <p>Region</p>
            <div className={styles.chips}>
              {PROSPECTIVE_REGIONS.map((item) => (
                <button
                  key={item}
                  type="button"
                  className={`${styles.chip} ${region === item ? styles.chipOn : ''}`}
                  onClick={() => {
                    setRegion(region === item ? null : item);
                    setCountry(null);
                    setCity(null);
                  }}
                >
                  {item}
                </button>
              ))}
            </div>
            <button type="button" className={styles.more} onClick={() => setFiltersOpen(false)}>
              See {filtered.length} programs
            </button>
          </aside>
        </div>
      ) : null}
    </div>
  );
}
