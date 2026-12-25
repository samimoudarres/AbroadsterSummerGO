'use client';

import { FormEvent, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import styles from '../for-programs.module.css';

export default function ProgramCodePage() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/programs/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || 'That code did not work.');
        return;
      }
      router.push('/for-programs/edit');
    } catch {
      setError('Could not check that code. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.formShell}>
      <p className={styles.kicker}>Program access</p>
      <h1>Enter your code</h1>
      <p className={styles.lead}>
        This code opens only the program page it was issued for. Your edits stay
        private until you submit them.
      </p>
      <form onSubmit={onSubmit}>
        <label className={styles.field}>
          <span>Program code</span>
          <input
            value={code}
            onChange={(event) => setCode(event.target.value)}
            placeholder="AB-XXXX-XXXX"
            autoComplete="one-time-code"
            autoCapitalize="characters"
            required
          />
        </label>
        {error ? <p className={styles.error}>{error}</p> : null}
        <div className={styles.actions}>
          <button className={styles.primary} type="submit" disabled={busy}>
            {busy ? 'Checking…' : 'Open my program page'}
          </button>
        </div>
      </form>
      <Link className={styles.request} href="/for-programs/request">
        Request a code to update your page
      </Link>
    </div>
  );
}
