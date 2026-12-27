const PATHS: Record<string, string> = {
  Location:
    'M12 21s7-5.4 7-11a7 7 0 1 0-14 0c0 5.6 7 11 7 11zm0-8.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z',
  'Program cost':
    'M12 3v18M16.5 7.5c0-1.7-2-3-4.5-3s-4.5 1.3-4.5 3 2 3 4.5 3 4.5 1.3 4.5 3-2 3-4.5 3-4.5-1.3-4.5-3',
  'Available terms':
    'M7 4v3M17 4v3M4 9h16M6 6h12a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z',
  'Courses and majors': 'M5 5h14v14H5zM8 9h8M8 12h8M8 15h5',
  Housing: 'M4 11.5 12 5l8 6.5V20H4zM10 20v-6h4v6',
  Eligibility: 'M5 12.5 9.5 17 19 7.5',
  Language: 'M4 6h10M9 6c0 7-3 11-5 13M8 12h8M14 6c1.5 4 4 7.5 6 9',
  'Program length': 'M12 7v5l3 2M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18z',
  'How to apply': 'M5 19h4l10-10-4-4L5 15v4zM13 7l4 4',
  'Credits and academics': 'M3 10 12 5l9 5-9 5-9-5zm3 3.2V17c0 1.5 2.7 3 6 3s6-1.5 6-3v-3.8',
  Instagram:
    'M8 4h8a4 4 0 0 1 4 4v8a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8a4 4 0 0 1 4-4zm4 4.2A3.8 3.8 0 1 0 15.8 12 3.8 3.8 0 0 0 12 8.2zM17.2 7.2h.01',
  TikTok: 'M14 4v9.2a3.8 3.8 0 1 1-3.2-3.75V12',
  Facebook: 'M14 9h3V6h-3c-2.2 0-4 1.8-4 4v2H8v3h2v7h3v-7h2.6L16 12h-3v-2c0-.6.4-1 1-1z',
  YouTube: 'M4 8.5A2.5 2.5 0 0 1 6.5 6h11A2.5 2.5 0 0 1 20 8.5v7A2.5 2.5 0 0 1 17.5 18h-11A2.5 2.5 0 0 1 4 15.5zM10 9.5v5l5-2.5z',
  LinkedIn: 'M6 9v9M6 6.5v.01M10 18v-5.2A2.8 2.8 0 0 1 12.8 10 2.8 2.8 0 0 1 15.6 12.8V18M10 10v8',
  X: 'M6 6l12 12M18 6 6 18',
  Blog: 'M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18zM3 12h18M12 3c2.5 2.8 3.8 6 3.8 9s-1.3 6.2-3.8 9c-2.5-2.8-3.8-6-3.8-9S9.5 5.8 12 3z',
  Spark: 'M12 3.5 13.4 9 19 10.5 13.4 12 12 17.5 10.6 12 5 10.5 10.6 9z',
};

export function ProgramIcon({ name }: { name: string }) {
  const d = PATHS[name] || PATHS.Spark;
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}
