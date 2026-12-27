import { pageMetadata } from '@/lib/seo';
import styles from './programs.module.css';

export const metadata = pageMetadata({
  title: 'Study Abroad Programs',
  description:
    'Search study abroad programs on Abroadster. See which programs have students on the app, read uploaded details, and download Abroadster to talk with students.',
  path: '/programs',
});

export default function ProgramsLayout({ children }: { children: React.ReactNode }) {
  return <div className={styles.scope}>{children}</div>;
}
