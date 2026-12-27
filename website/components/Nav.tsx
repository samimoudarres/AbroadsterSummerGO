'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import { useRef, useState } from 'react';
import { SITE } from '@/lib/site';
import styles from './Nav.module.css';

const links = [
  { href: '/features', label: 'How it works' },
  { href: '/#about', label: 'About' },
  { href: '/contact', label: 'Contact' },
  { href: '/privacy', label: 'Privacy' },
];

const DIRECTORY_HREF = '/programs';
const DIRECTORY_LABEL = "I'm thinking about studying abroad";

export function Nav() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const ctaRef = useRef<HTMLAnchorElement>(null);

  function magnet(event: React.PointerEvent<HTMLAnchorElement>) {
    const node = ctaRef.current;
    if (!node) return;
    if (window.matchMedia('(pointer: coarse)').matches) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const rect = node.getBoundingClientRect();
    const x = event.clientX - (rect.left + rect.width / 2);
    const y = event.clientY - (rect.top + rect.height / 2);
    node.style.transform = `translate(${x * 0.18}px, ${y * 0.22}px)`;
  }

  function resetMagnet() {
    const node = ctaRef.current;
    if (node) node.style.transform = '';
  }

  return (
    <header className={styles.header}>
      <div className={`wrap ${styles.bar}`}>
        <Link href="/" className={styles.brand} aria-label="Abroadster home">
          <Image
            src="/figma/logo-header.png"
            alt="Abroadster"
            width={347}
            height={160}
            priority
            className={styles.logo}
          />
        </Link>

        <nav className={styles.pill} aria-label="Primary">
          {links.map((l) => {
            const active = l.href !== '/#about' && pathname === l.href;
            return (
              <Link
                key={l.href}
                href={l.href}
                className={`${styles.link} ${active ? styles.active : ''}`}
              >
                {l.label}
              </Link>
            );
          })}
        </nav>

        <div className={styles.right}>
          <Link
            ref={ctaRef}
            href={DIRECTORY_HREF}
            className={`${styles.cta} ${pathname.startsWith('/programs') ? styles.ctaActive : ''}`}
            onPointerMove={magnet}
            onPointerLeave={resetMagnet}
          >
            {DIRECTORY_LABEL}
          </Link>
          <a
            href={SITE.appStoreUrl}
            className={`store-badge ${styles.badgeDesk}`}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Download on the App Store"
          >
            <Image
              src="/app-store-badge.svg"
              alt="Download on the App Store"
              width={596}
              height={200}
              className={styles.badgeImg}
              unoptimized
            />
          </a>
          <button
            type="button"
            className={styles.menu}
            aria-expanded={open}
            aria-controls="mnav"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? 'Close' : 'Menu'}
          </button>
        </div>
      </div>

      {open && (
        <div id="mnav" className={styles.mobile}>
          <Link
            href={DIRECTORY_HREF}
            className={styles.mcta}
            onClick={() => setOpen(false)}
          >
            {DIRECTORY_LABEL}
          </Link>
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={styles.mlink}
              onClick={() => setOpen(false)}
            >
              {l.label}
            </Link>
          ))}
          <a
            href={SITE.appStoreUrl}
            className={`store-badge ${styles.mbadge}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => setOpen(false)}
          >
            <Image
              src="/app-store-badge.svg"
              alt="Download on the App Store"
              width={596}
              height={200}
              unoptimized
            />
          </a>
        </div>
      )}
    </header>
  );
}
