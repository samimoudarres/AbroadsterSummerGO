import type { Metadata } from 'next';
import { LegalDoc } from '@/components/LegalDoc';
import { PrivacySummary } from '@/components/PrivacySummary';
import {
  PRIVACY_POLICY_EFFECTIVE,
  PRIVACY_POLICY_SECTIONS,
  PRIVACY_POLICY_TITLE,
} from '@/lib/legal/privacy';

export const metadata: Metadata = {
  alternates: { canonical: '/privacy' },
  title: 'Privacy Policy',
  description:
    'Abroadster Privacy Policy: how we collect, use, and protect your information.',
};

export default function PrivacyPage() {
  return (
    <>
      <PrivacySummary />
      <div id="full-policy">
        <LegalDoc
          title={PRIVACY_POLICY_TITLE}
          effective={PRIVACY_POLICY_EFFECTIVE}
          sections={PRIVACY_POLICY_SECTIONS}
          otherHref="/terms"
          otherLabel="Terms of Service"
        />
      </div>
    </>
  );
}
