import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/admin/supabaseAdmin';
import { clientIp, limited } from '@/lib/programs/rateLimit';
import {
  hashSecret,
  newSessionToken,
  normalizeProgramCode,
  sessionCookie,
  sessionExpiryIso,
} from '@/lib/programs/session';

export const runtime = 'nodejs';

export async function POST(req: Request) {
  const ip = clientIp(req);
  if (limited(`redeem:${ip}`, 8, 15 * 60_000)) {
    return NextResponse.json({ error: 'Too many attempts. Please wait a few minutes.' }, { status: 429 });
  }

  const body = (await req.json().catch(() => ({}))) as { code?: string };
  const normalized = normalizeProgramCode(String(body.code || ''));
  if (normalized.length < 8) {
    return NextResponse.json({ error: 'Enter the code from your Abroadster email.' }, { status: 400 });
  }

  const admin = getSupabaseAdmin();
  const { data: codeRow, error } = await admin
    .from('program_access_codes')
    .select('id, program_id, revoked_at')
    .eq('code_hash', hashSecret(normalized))
    .maybeSingle();

  if (error || !codeRow || codeRow.revoked_at) {
    return NextResponse.json({ error: 'That code is not valid. Check the email, or request a new code.' }, { status: 401 });
  }

  const token = newSessionToken();
  const { error: sessionError } = await admin.from('program_edit_sessions').insert({
    program_id: codeRow.program_id,
    code_id: codeRow.id,
    token_hash: hashSecret(token),
    expires_at: sessionExpiryIso(),
  });
  if (sessionError) {
    return NextResponse.json({ error: 'Could not open your program page. Please try again.' }, { status: 500 });
  }

  await admin
    .from('program_access_codes')
    .update({ last_used_at: new Date().toISOString() })
    .eq('id', codeRow.id);

  const res = NextResponse.json({ ok: true });
  const cookie = sessionCookie(token);
  res.cookies.set(cookie.name, cookie.value, cookie);
  return res;
}
