import { Fraunces, Nunito_Sans } from 'next/font/google';
import styles from './for-programs.module.css';

const display = Fraunces({
  subsets: ['latin'],
  weight: ['600', '700'],
  display: 'swap',
  variable: '--font-program-display',
});

const body = Nunito_Sans({
  subsets: ['latin'],
  weight: ['400', '600', '700', '800'],
  display: 'swap',
  variable: '--font-program-body',
});

export default function ForProgramsLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${display.variable} ${body.variable} ${styles.scope}`}>{children}</div>;
}
