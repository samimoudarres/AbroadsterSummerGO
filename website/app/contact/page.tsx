import type { Metadata } from 'next';
import { ContactForm } from '@/components/ContactForm';
import { Reveal } from '@/components/Reveal';
import styles from './contact.module.css';

export const metadata: Metadata = {
  alternates: { canonical: '/contact' },
  title: 'Contact',
  description: 'Get in touch with the Abroadster team.',
};

export default function ContactPage() {
  return (
    <div className={`wrap ${styles.page}`}>
      <Reveal className={styles.intro}>
        <p className={styles.kicker}>Contact</p>
        <h1 className={styles.title}>
          <span className={styles.brush}>Say hello</span>
        </h1>
        <p className={styles.lede}>
          Partnerships, press, schools, bugs, or hellos. Send a note and we will
          reply.
        </p>
      </Reveal>
      <Reveal className={styles.panel}>
        <ContactForm source="contact" />
      </Reveal>
    </div>
  );
}
