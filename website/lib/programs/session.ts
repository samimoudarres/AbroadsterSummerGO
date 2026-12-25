import { createHash, randomBytes, timingSafeEqual } from 'crypto';
import { cookies } from 'next/headers';
import { getSupabaseAdmin } from '@/lib/admin/supabaseAdmin';

export const PROGRAM_COOKIE = 'abroadster_program_session';
const SESSION_DAYS = 14;

export function normalizeProgramCode(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function hashSecret(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function newProgramCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(8);
  let raw = '';
  for (const byte of bytes) raw += alphabet[byte % alphabet.length];
  return `AB-${raw.slice(0, 4)}-${raw.slice(4)}`;
}

export function newSessionToken(): string {
  return randomBytes(32).toString('hex');
}

export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export async function readProgramSession(): Promise<{
  programId: string;
  sessionId: string;
} | null> {
  const jar = await cookies();
  const token = jar.get(PROGRAM_COOKIE)?.value;
  if (!token || token.length < 32) return null;

  const admin = getSupabaseAdmin();
  const { data, error } = await admin
    .from('program_edit_sessions')
    .select('id, program_id, expires_at')
    .eq('token_hash', hashSecret(token))
    .maybeSingle();

  if (error || !data) return null;
  if (new Date(data.expires_at).getTime() <= Date.now()) return null;
  return { programId: String(data.program_id), sessionId: String(data.id) };
}

export function sessionCookie(token: string) {
  return {
    name: PROGRAM_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  };
}

export function sessionExpiryIso() {
  return new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000).toISOString();
}
