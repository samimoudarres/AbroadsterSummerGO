import { NextResponse } from 'next/server';
import { Resend } from 'resend';
import { getSupabaseAdmin } from '@/lib/admin/supabaseAdmin';
import { SITE } from '@/lib/site';
import { clientIp, limited } from '@/lib/programs/rateLimit';
import { cleanText } from '@/lib/programs/sanitize';

export const runtime = 'nodejs';

function ownerInbox() {
  return process.env.CONTACT_TO?.trim() || SITE.supportEmail || 'Sami@abroadster.org';
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  if (limited(`request:${ip}`, 5, 60 * 60_000)) {
    return NextResponse.json({ error: 'Too many requests. Please try again later.' }, { status: 429 });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if (cleanText(body.company, 80)) {
    return NextResponse.json({ ok: true });
  }

  const programName = cleanText(body.programName, 160);
  const programCity = cleanText(body.programCity, 80);
  const contactName = cleanText(body.contactName, 80);
  const email = cleanText(body.email, 120).toLowerCase();
  const role = cleanText(body.role, 80);
  const message = cleanText(body.message, 800);

  if (!programName || !contactName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: 'Add the program name, your name, and a valid email.' }, { status: 400 });
  }

  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('program_code_requests')
    .insert({
      program_name: programName,
      program_city: programCity || null,
      contact_name: contactName,
      email,
      role: role || null,
      message: message || null,
    })
    .select('id')
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: 'Could not send your request. Please email Sami@abroadster.org.' }, { status: 500 });
  }

  const text = [
    'A study abroad program requested a code to update its Abroadster page.',
    '',
    `Request ID: ${data?.id ?? '(unknown)'}`,
    `Program: ${programName}`,
    `City: ${programCity || '(not given)'}`,
    `Contact: ${contactName} <${email}>`,
    `Role: ${role || '(not given)'}`,
    '',
    message || '(no message)',
    '',
    'Issue a code from Admin → Program codes.',
  ].join('\n');

  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (apiKey) {
    try {
      const resend = new Resend(apiKey);
      await resend.emails.send({
        from: process.env.CONTACT_FROM?.trim() || 'Abroadster <onboarding@resend.dev>',
        to: [ownerInbox()],
        replyTo: email,
        subject: `Program code request: ${programName}`,
        text,
      });
    } catch (err) {
      console.error('Program code request email failed', err);
    }
  }

  return NextResponse.json({ ok: true });
}
