import { pageMetadata } from '@/lib/seo';
import styles from './programs.module.css';

export const metadata = pageMetadata({
  title: 'Study Abroad Programs',
  description:
    'Search study abroad programs by city, country, and provider. See which programs have students on Abroadster and talk with them before you go.',
  path: '/programs',
});

export default function ProgramsLayout({ children }: { children: React.ReactNode }) {
  return <div className={styles.scope}>{children}</div>;
}
