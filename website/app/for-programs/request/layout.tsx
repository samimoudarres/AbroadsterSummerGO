import { pageMetadata } from '@/lib/seo';

export const metadata = pageMetadata({
  title: 'Request a program code',
  description: 'Request a secure code to update your study abroad program page on Abroadster.',
  path: '/for-programs/request',
});

export default function RequestProgramCodeLayout({ children }: { children: React.ReactNode }) {
  return children;
}
