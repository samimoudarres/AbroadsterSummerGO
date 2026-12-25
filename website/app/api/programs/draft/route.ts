import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/admin/supabaseAdmin';
import { sanitizeDraft } from '@/lib/programs/sanitize';
import { readProgramSession } from '@/lib/programs/session';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const session = await readProgramSession();
  if (!session) {
    return NextResponse.json({ error: 'Your editing session expired. Enter your code again.' }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const draft = sanitizeDraft(body);
  const admin = getSupabaseAdmin();
  const updatedAt = new Date().toISOString();
  const { error } = await admin.from('program_profile_drafts').upsert(
    {
      program_id: session.programId,
      payload: draft,
      updated_at: updatedAt,
    },
    { onConflict: 'program_id' },
  );

  if (error) {
    return NextResponse.json({ error: 'Could not save your draft. Keep this page open and try again.' }, { status: 500 });
  }

  return NextResponse.json({ ok: true, savedAt: updatedAt, draft });
}
