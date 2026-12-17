import type { Metadata } from 'next';
import Link from 'next/link';
import { ContactForm } from '@/components/ContactForm';
import { Reveal } from '@/components/Reveal';
import { SITE } from '@/lib/site';
import styles from '../contact/contact.module.css';

export const metadata: Metadata = {
  alternates: { canonical: '/support' },
  title: 'Support',
  description:
    'Get help with Abroadster: account support, delete account, privacy, and contact the team.',
};

export default function SupportPage() {
  return (
    <div className={`wrap ${styles.page}`}>
      <Reveal className={styles.intro}>
        <p className={styles.kicker}>Support</p>
        <h1 className={styles.title}>
          <span className={styles.brush}>We can help</span>
        </h1>
        <p className={styles.lede}>
          Need help with the Abroadster app? Send a message with the form below
          and we will reply to the email you provide. Your note is stored
          securely. You never need our personal inbox address.
        </p>
        <ul className={styles.list}>
          <li>
            <strong>App help:</strong> login, map, trips, chat, albums, profile
          </li>
          <li>
            <strong>Account deletion:</strong> in the app go to Profile →
            Settings → Delete account, or follow{' '}
            <a href={SITE.deleteAccountUrl} target="_blank" rel="noopener noreferrer">
              these instructions
            </a>
          </li>
          <li>
            <strong>Privacy:</strong>{' '}
            <a href={SITE.privacyUrl} target="_blank" rel="noopener noreferrer">
              Privacy Policy
            </a>
            {' · '}
            <a href={SITE.termsUrl} target="_blank" rel="noopener noreferrer">
              Terms of Use
            </a>
          </li>
          <li>
            <strong>More about the product:</strong>{' '}
            <Link href="/features">How it works</Link>
            {' · '}
            <Link href="/contact">Contact</Link>
          </li>
        </ul>
      </Reveal>
      <Reveal className={styles.panel}>
        <h2
          style={{
            marginTop: 0,
            marginBottom: '0.85rem',
            fontSize: '1.15rem',
            color: 'var(--teal-deep)',
            fontFamily: 'var(--font-ui)',
            fontWeight: 650,
          }}
        >
          Send a support message
        </h2>
        <ContactForm source="support" />
      </Reveal>
    </div>
  );
}
