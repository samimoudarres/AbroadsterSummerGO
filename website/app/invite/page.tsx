'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';

const APP_STORE =
  'https://apps.apple.com/us/app/abroadster-student-network/id6800081262';

function InviteClient() {
  const params = useSearchParams();
  const token = (params.get('t') || '').trim();
  const deep = useMemo(
    () =>
      token
        ? `abroadster:///trip/${encodeURIComponent(token)}`
        : 'abroadster://',
    [token],
  );
  const [status, setStatus] = useState('Opening Abroadster…');

  useEffect(() => {
    let left = false;
    const markLeft = () => {
      left = true;
    };
    const goStore = () => {
      if (left) return;
      left = true;
      setStatus('Taking you to the App Store…');
      window.location.href = APP_STORE;
    };

    window.location.href = deep;
    const t = window.setTimeout(goStore, 1600);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) markLeft();
    });
    window.addEventListener('pagehide', markLeft);

    return () => {
      window.clearTimeout(t);
      window.removeEventListener('pagehide', markLeft);
    };
  }, [deep]);

  return (
    <main
      style={{
        margin: 0,
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily:
          "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        background: '#175864',
        color: '#fff',
        textAlign: 'center',
        padding: 24,
      }}
    >
      <div style={{ maxWidth: 360 }}>
        <h1 style={{ fontSize: 22, margin: '0 0 8px' }}>{status}</h1>
        <p style={{ opacity: 0.9, lineHeight: 1.45, margin: '0 0 20px' }}>
          If the app doesn’t open automatically, tap below to join the trip —
          or download Abroadster from the App Store.
        </p>
        <a
          href={deep}
          style={{
            display: 'inline-block',
            background: '#fff',
            color: '#175864',
            fontWeight: 700,
            textDecoration: 'none',
            padding: '14px 22px',
            borderRadius: 12,
          }}
        >
          Open invite
        </a>
        <p style={{ marginTop: 16, fontSize: 13, opacity: 0.75 }}>
          <a href={APP_STORE} style={{ color: '#fff' }}>
            Get Abroadster on the App Store
          </a>
        </p>
      </div>
    </main>
  );
}

export default function InvitePage() {
  return (
    <Suspense
      fallback={
        <main
          style={{
            minHeight: '100vh',
            background: '#175864',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          Opening Abroadster…
        </main>
      }
    >
      <InviteClient />
    </Suspense>
  );
}
