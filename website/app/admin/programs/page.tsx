'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';

type ProgramHit = { id: string; name: string; city: string | null; country: string | null };
type CodeRequest = {
  id: string;
  program_name: string;
  program_city: string | null;
  contact_name: string;
  email: string;
  role: string | null;
  created_at: string;
};

export default function AdminProgramCodesPage() {
  const [query, setQuery] = useState('');
  const [programs, setPrograms] = useState<ProgramHit[]>([]);
  const [requests, setRequests] = useState<CodeRequest[]>([]);
  const [issued, setIssued] = useState('');
  const [error, setError] = useState('');

  async function load(nextQuery = query) {
    const res = await fetch(`/api/admin/program-codes?q=${encodeURIComponent(nextQuery)}`);
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || 'Could not load program codes.');
      return;
    }
    setPrograms(json.programs || []);
    setRequests(json.requests || []);
    setError('');
  }

  useEffect(() => {
    void load('');
  }, []);

  async function issue(programId: string) {
    setIssued('');
    const res = await fetch('/api/admin/program-codes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ programId }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(json.error || 'Could not issue a code.');
      return;
    }
    setIssued(`${json.program.name}: ${json.code}`);
  }

  function onSearch(event: FormEvent) {
    event.preventDefault();
    void load(query);
  }

  return (
    <main style={{ padding: 24, fontFamily: 'sans-serif' }}>
      <p>
        <Link href="/admin">Back to admin</Link>
      </p>
      <h1>Program codes</h1>
      <p>Issue a code after a program requests access. The code opens only that listing.</p>
      <form onSubmit={onSearch}>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search program or city"
        />
        <button type="submit">Search</button>
      </form>
      {error ? <p>{error}</p> : null}
      {issued ? <p>New code, copy it now: {issued}</p> : null}
      <ul>
        {programs.map((program) => (
          <li key={program.id}>
            {program.name} · {[program.city, program.country].filter(Boolean).join(', ')}{' '}
            <button type="button" onClick={() => void issue(program.id)}>
              Issue code
            </button>
          </li>
        ))}
      </ul>
      <h2>Recent requests</h2>
      <ul>
        {requests.map((request) => (
          <li key={request.id}>
            {request.program_name} ({request.program_city || 'city not given'}) · {request.contact_name} · {request.email}
          </li>
        ))}
      </ul>
    </main>
  );
}
