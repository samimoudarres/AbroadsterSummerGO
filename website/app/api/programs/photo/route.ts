import { randomUUID } from 'crypto';
import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/admin/supabaseAdmin';
import { clientIp, limited } from '@/lib/programs/rateLimit';
import { readProgramSession } from '@/lib/programs/session';

export const runtime = 'nodejs';

const MAX_BYTES = 2_400_000;

export async function POST(req: Request) {
  const session = await readProgramSession();
  if (!session) {
    return NextResponse.json({ error: 'Your editing session expired. Enter your code again.' }, { status: 401 });
  }
  if (limited(`photo:${session.programId}:${clientIp(req)}`, 30, 60 * 60_000)) {
    return NextResponse.json({ error: 'Photo upload limit reached for now. Try again later.' }, { status: 429 });
  }

  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  const kind = String(form?.get('kind') || 'photo');
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Choose a photo to upload.' }, { status: 400 });
  }
  if (file.size <= 0 || file.size > MAX_BYTES) {
    return NextResponse.json({ error: 'Please upload a photo under 2.4 MB.' }, { status: 400 });
  }

  const type = file.type === 'image/png' || file.type === 'image/webp' ? file.type : 'image/jpeg';
  const ext = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg';
  const folder = kind === 'logo' ? 'logo' : 'photos';
  const path = `${session.programId}/${folder}/${randomUUID()}.${ext}`;
  const bytes = Buffer.from(await file.arrayBuffer());

  const admin = getSupabaseAdmin();
  const { error } = await admin.storage.from('program-photos').upload(path, bytes, {
    contentType: type,
    upsert: false,
  });
  if (error) {
    return NextResponse.json({ error: 'Could not upload that photo. Please try another image.' }, { status: 500 });
  }

  const { data } = admin.storage.from('program-photos').getPublicUrl(path);
  if (!data.publicUrl) {
    return NextResponse.json({ error: 'Photo uploaded, but the public link failed.' }, { status: 500 });
  }

  return NextResponse.json({ ok: true, url: data.publicUrl });
}
