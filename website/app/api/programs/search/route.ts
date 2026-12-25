import { NextResponse } from 'next/server';
import { listBoostedPrograms, searchPublicPrograms } from '@/lib/programs/catalog';
import { clientIp, limited } from '@/lib/programs/rateLimit';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  if (limited(`search:${clientIp(req)}`, 40, 60_000)) {
    return NextResponse.json({ error: 'Please wait a moment before searching again.' }, { status: 429 });
  }

  const url = new URL(req.url);
  const query = url.searchParams.get('q') || '';
  const [results, boosted] = await Promise.all([
    searchPublicPrograms(query, 24),
    query.trim() ? Promise.resolve([]) : listBoostedPrograms(8),
  ]);

  return NextResponse.json({ results, boosted });
}
