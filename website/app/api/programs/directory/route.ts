import { NextResponse } from 'next/server';
import { loadProgramDirectory } from '@/lib/programs/directory';
import { clientIp, limited } from '@/lib/programs/rateLimit';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  if (limited(`directory:${clientIp(req)}`, 20, 60_000)) {
    return NextResponse.json(
      { error: 'Please wait a moment before loading the directory again.' },
      { status: 429 },
    );
  }

  try {
    const payload = await loadProgramDirectory();
    return NextResponse.json(payload, {
      headers: {
        'Cache-Control': 'public, s-maxage=45, stale-while-revalidate=120',
      },
    });
  } catch {
    return NextResponse.json({ error: 'Could not load programs right now.' }, { status: 500 });
  }
}
