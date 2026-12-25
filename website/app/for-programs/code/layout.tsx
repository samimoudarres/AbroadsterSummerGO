import { pageMetadata } from '@/lib/seo';

export const metadata = {
  ...pageMetadata({
    title: 'Program code',
    description: 'Enter your Abroadster program code to update your study abroad listing.',
    path: '/for-programs/code',
  }),
  robots: { index: false, follow: false },
};

export default function ProgramCodeLayout({ children }: { children: React.ReactNode }) {
  return children;
}
