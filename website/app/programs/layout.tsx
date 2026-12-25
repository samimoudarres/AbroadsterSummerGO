import { pageMetadata } from '@/lib/seo';

export const metadata = pageMetadata({
  title: 'Study Abroad Programs',
  description:
    'Search study abroad programs on Abroadster. See program pages, photos, and details uploaded by institutions.',
  path: '/programs',
});

export default function ProgramsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
