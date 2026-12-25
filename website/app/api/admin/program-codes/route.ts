import { NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/admin/auth';
import { getSupabaseAdmin } from '@/lib/admin/supabaseAdmin';
import { hashSecret, newProgramCode, normalizeProgramCode } from '@/lib/programs/session';

export const runtime = 'nodejs';

export async function GET(req: Request) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Sign in to the admin dashboard first.' }, { status: 401 });
  }

  const url = new URL(req.url);
  const query = (url.searchParams.get('q') || '').trim().slice(0, 80);
  const admin = getSupabaseAdmin();

  const [{ data: requests }, programs] = await Promise.all([
    admin
      .from('program_code_requests')
      .select('id, program_name, program_city, contact_name, email, role, message, created_at')
      .order('created_at', { ascending: false })
      .limit(30),
    query.length >= 2
      ? admin
          .from('study_programs')
          .select('id, name, city, country, slug')
          .eq('is_active', true)
          .or(`name.ilike.%${query.replace(/[%_,]/g, ' ')}%,city.ilike.%${query.replace(/[%_,]/g, ' ')}%`)
          .order('name')
          .limit(12)
      : Promise.resolve({ data: [] }),
  ]);

  return NextResponse.json({
    requests: requests ?? [],
    programs: programs.data ?? [],
  });
}

export async function POST(req: Request) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Sign in to the admin dashboard first.' }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as { programId?: string; label?: string };
  const programId = String(body.programId || '');
  if (!programId) {
    return NextResponse.json({ error: 'Choose a program first.' }, { status: 400 });
  }

  const admin = getSupabaseAdmin();
  const { data: program } = await admin
    .from('study_programs')
    .select('id, name, city, country')
    .eq('id', programId)
    .maybeSingle();
  if (!program) {
    return NextResponse.json({ error: 'That program was not found.' }, { status: 404 });
  }

  const code = newProgramCode();
  const normalized = normalizeProgramCode(code);
  const { error } = await admin.from('program_access_codes').insert({
    program_id: program.id,
    code_hash: hashSecret(normalized),
    code_hint: normalized.slice(-4),
    label: String(body.label || '').trim().slice(0, 80) || null,
  });
  if (error) {
    return NextResponse.json({ error: 'Could not create a code. Try again.' }, { status: 500 });
  }

  return NextResponse.json({
    ok: true,
    code,
    program: {
      id: program.id,
      name: program.name,
      city: program.city,
      country: program.country,
    },
  });
}
