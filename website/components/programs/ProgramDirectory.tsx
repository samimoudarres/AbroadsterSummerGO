'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CursorPlane } from '@/components/programs/CursorPlane';
import { TiltCard } from '@/components/programs/TiltCard';
import { normalizeSchoolText } from '@/lib/programs/match';
import type { DirectoryPayload, DirectoryProgram } from '@/lib/programs/directory';
import { sameCity, topCities, topCountries } from '@/lib/programs/directoryFilters';
import { realProfilePhotoUrl } from '@/lib/programs/photo';
import { PROSPECTIVE_REGIONS } from '@/lib/programs/regions';
import styles from './directory.module.css';

const ProgramMapHero = dynamic(
  () => import('./ProgramMapHero').then((mod) => mod.ProgramMapHero),
  { ssr: false },
);

const PAGE_SIZE = 24;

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
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [showScrollCue, setShowScrollCue] = useState(false);
  const [cityReveal, setCityReveal] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLElement>(null);
  const resultsRef = useRef<HTMLElement>(null);
  const searchArmedRef = useRef(false);
  const prevCountryRef = useRef<string | null>(null);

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

  const countryOptions = useMemo(() => topCountries(programs, region, 10), [programs, region]);

  const cityOptions = useMemo(() => {
    if (!country) return [];
    return topCities(programs, country, 7);
  }, [programs, country]);

  const mapPrograms = useMemo(() => {
    return programs.filter((program) => {
      if (region && program.region !== region) return false;
      if (country && program.country !== country) return false;
      if (city && !sameCity(program.city, city)) return false;
      return true;
    });
  }, [programs, region, country, city]);

  const filtered = useMemo(() => {
    const rows = programs.filter((program) => {
      if (!matchesQuery(program, query)) return false;
      if (region && program.region !== region) return false;
      if (country && program.country !== country) return false;
      if (city && !sameCity(program.city, city)) return false;
      return true;
    });

    rows.sort(
      (a, b) =>
        b.studentCount - a.studentCount || Number(b.boosted) - Number(a.boosted) || a.name.localeCompare(b.name),
    );
    return rows;
  }, [programs, query, region, country, city]);

  useEffect(() => {
    setVisible(PAGE_SIZE);
  }, [query, region, country, city]);

  useEffect(() => {
    const previous = prevCountryRef.current;
    prevCountryRef.current = country;
    if (!country || country === previous) {
      if (!country) setCityReveal(false);
      return;
    }

    setCityReveal(true);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fade = window.setTimeout(() => setCityReveal(false), 1100);
    const nudge = window.setTimeout(() => {
      window.scrollBy({
        top: window.innerWidth < 900 ? 84 : 118,
        behavior: reduce ? 'auto' : 'smooth',
      });
    }, reduce ? 0 : 80);

    return () => {
      window.clearTimeout(fade);
      window.clearTimeout(nudge);
    };
  }, [country]);

  useEffect(() => {
    if (!city) {
      setShowScrollCue(false);
      return;
    }
    const update = () => {
      const stage = stageRef.current;
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      setShowScrollCue(rect.bottom > window.innerHeight * 0.42);
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [city]);

  function scrollToPrograms() {
    resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function scrollSearchToTop() {
    const input = searchRef.current;
    if (!input) return;
    const header = document.querySelector('header');
    const headerHeight = header instanceof HTMLElement ? header.getBoundingClientRect().height : 72;
    const target = Math.max(0, window.scrollY + input.getBoundingClientRect().top - headerHeight - 12);
    if (Math.abs(window.scrollY - target) < 28) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: target, behavior: reduce ? 'auto' : 'smooth' });
  }

  function clearSearch() {
    if (!query) return;
    setClearing(true);
    window.setTimeout(() => {
      setQuery('');
      setClearing(false);
      searchArmedRef.current = false;
      searchRef.current?.focus();
    }, 180);
  }

  function resetFilters() {
    setQuery('');
    setRegion(null);
    setCountry(null);
    setCity(null);
    searchArmedRef.current = false;
  }

  const shown = filtered.slice(0, visible);
  const loading = !payload && !error;

  return (
    <div className={styles.page}>
      <section ref={stageRef} className={styles.stage}>
        <ProgramMapHero programs={mapPrograms} region={region} country={country} city={city} />
        <CursorPlane stageRef={stageRef} />
        <div className={styles.stageInner}>
      <div className={styles.stageCopy}>
      <section className={styles.hero}>
        <p className={styles.kicker}>Study abroad directory</p>
        <h1 className={styles.title}>
          <span>Find the program.</span>
          <span>Ask students already there.</span>
        </h1>
        <p className={styles.lead}>
          Search where you want to study and find the best program for you.
        </p>
      </section>
      </div>

      <section className={styles.toolbar}>
        <div className={styles.searchWrap}>
          <input
            ref={searchRef}
            className={`${styles.search} ${clearing ? styles.searchClearing : ''}`}
            value={query}
            onChange={(event) => {
              const next = event.target.value;
              setQuery(next);
              if (next.trim() && !searchArmedRef.current) {
                searchArmedRef.current = true;
                window.requestAnimationFrame(() => {
                  window.setTimeout(scrollSearchToTop, 40);
                });
              }
              if (!next.trim()) searchArmedRef.current = false;
            }}
            placeholder="Search program, city, country, or provider"
            aria-label="Search study abroad programs"
          />
          {query ? (
            <button type="button" className={styles.clear} onClick={clearSearch}>
              Clear
            </button>
          ) : null}
        </div>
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
      </section>

      {countryOptions.length ? (
        <section className={styles.chips} aria-label="Countries">
          {countryOptions.map((item) => (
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
        <section
          className={`${styles.chips} ${styles.cityChips} ${cityReveal ? styles.cityChipsReveal : ''}`}
          aria-label="Cities"
        >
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
        {showScrollCue ? (
          <button type="button" className={styles.scrollCue} onClick={scrollToPrograms}>
            <span>Scroll to discover</span>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M12 4v14M6 13l6 6 6-6"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        ) : null}
      </section>

      <section ref={resultsRef} className={`wrap ${styles.resultsHead}`}>
        <p>
          {loading
            ? 'Loading programs'
            : `${filtered.length} program${filtered.length === 1 ? '' : 's'}`}
        </p>
        {(query || region || country || city) && (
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
                      <img src={program.photoUrl || program.logoUrl || ''} alt="" loading="lazy" />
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

    </div>
  );
}
