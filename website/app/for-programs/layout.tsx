import localFont from 'next/font/local';
import styles from './for-programs.module.css';

const display = localFont({
  src: './fonts/fraunces-latin.woff2',
  weight: '600 700',
  display: 'swap',
  variable: '--font-program-display',
});

const body = localFont({
  src: './fonts/nunito-sans-latin.woff2',
  weight: '400 800',
  display: 'swap',
  variable: '--font-program-body',
});

export default function ForProgramsLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${display.variable} ${body.variable} ${styles.scope}`}>{children}</div>;
}
