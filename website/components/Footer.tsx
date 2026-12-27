import Link from 'next/link';
import Image from 'next/image';
import { SITE } from '@/lib/site';
import styles from './Footer.module.css';

export function Footer() {
  const year = new Date().getFullYear();
  return (
    <footer className={styles.footer}>
      <div className={`wrap ${styles.inner}`}>
        <div className={styles.brand}>
          <Image
            src="/figma/logo-header.png"
            alt="Abroadster"
            width={200}
            height={64}
            className={styles.logo}
          />
          <p className={styles.tagline}>{SITE.tagline}</p>
          <a
            href={SITE.appStoreUrl}
            className={`store-badge ${styles.badge}`}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Download on the App Store"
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
        <div className={styles.cols}>
          <div>
            <h3>Explore</h3>
            <Link href="/">Home</Link>
            <Link href="/features">How it works</Link>
            <Link href="/#about">About</Link>
            <Link href="/contact">Contact</Link>
            <Link href="/programs">Study abroad programs</Link>
            <Link href="/for-programs">For Programs</Link>
          </div>
          <div>
            <h3>Legal</h3>
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
            <Link href="/delete-account">Delete account</Link>
            <Link href="/support">Support</Link>
          </div>
          <div>
            <h3>Say hello</h3>
            <Link href="/support">Support</Link>
            <Link href="/contact">Contact form</Link>
          </div>
        </div>
      </div>
      <div className={styles.copy}>
        <div className="wrap">
          <nav className={styles.resources} aria-label="Guides and cities">
            <span className={styles.resourcesLabel}>Guides:</span>
            <Link href="/guides/how-to-make-friends-studying-abroad">
              Make friends abroad
            </Link>
            <span aria-hidden="true">·</span>
            <Link href="/guides/best-apps-to-meet-students-abroad">
              Best apps
            </Link>
            <span aria-hidden="true">·</span>
            <Link href="/guides/meet-students-before-you-go-abroad">
              Before you go
            </Link>
            <span aria-hidden="true">·</span>
            <Link href="/statistics">Statistics</Link>
            <span aria-hidden="true">·</span>
            <Link href="/about">About</Link>
            <span aria-hidden="true">·</span>
            <Link href="/programs">Programs</Link>
            <span aria-hidden="true">·</span>
            <Link href="/cities/florence">Florence</Link>
            <span aria-hidden="true">·</span>
            <Link href="/cities/barcelona">Barcelona</Link>
            <span aria-hidden="true">·</span>
            <Link href="/cities/madrid">Madrid</Link>
            <span aria-hidden="true">·</span>
            <Link href="/cities/rome">Rome</Link>
            <span aria-hidden="true">·</span>
            <Link href="/cities/london">London</Link>
          </nav>
          <div>© {year} Abroadster</div>
        </div>
      </div>
    </footer>
  );
}

