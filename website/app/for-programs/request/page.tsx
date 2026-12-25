'use client';

import { FormEvent, useState } from 'react';
import Link from 'next/link';
import styles from '../for-programs.module.css';

export default function RequestProgramCodePage() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/programs/request-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          programName: form.get('programName'),
          programCity: form.get('programCity'),
          contactName: form.get('contactName'),
          email: form.get('email'),
          role: form.get('role'),
          message: form.get('message'),
          company: form.get('company'),
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(json.error || 'Could not send your request.');
        return;
      }
      setSent(true);
    } catch {
      setError('Could not send your request. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.formShell}>
      <p className={styles.kicker}>Secure access</p>
      <h1>Request a code</h1>
      <p className={styles.lead}>
        Tell us which program you represent. We will email a code that can edit
        only that listing.
      </p>
      {sent ? (
        <p className={styles.ok}>
          Request received. We will email your program code after we confirm the
          listing.
        </p>
      ) : (
        <form onSubmit={onSubmit}>
          <label className={styles.field}>
            <span>Program name</span>
            <input name="programName" required placeholder="CIEE Barcelona" />
          </label>
          <label className={styles.field}>
            <span>City</span>
            <input name="programCity" placeholder="Barcelona" />
          </label>
          <label className={styles.field}>
            <span>Your name</span>
            <input name="contactName" required />
          </label>
          <label className={styles.field}>
            <span>Work email</span>
            <input name="email" type="email" required />
          </label>
          <label className={styles.field}>
            <span>Your role</span>
            <input name="role" placeholder="Admissions, marketing, resident director" />
          </label>
          <label className={styles.field}>
            <span>Anything we should know</span>
            <textarea name="message" rows={4} />
          </label>
          <input name="company" tabIndex={-1} autoComplete="off" style={{ display: 'none' }} />
          {error ? <p className={styles.error}>{error}</p> : null}
          <div className={styles.actions}>
            <button className={styles.primary} type="submit" disabled={busy}>
              {busy ? 'Sending…' : 'Request a code'}
            </button>
          </div>
        </form>
      )}
      <Link className={styles.request} href="/for-programs/code">
        Have a code?
      </Link>
    </div>
  );
}
