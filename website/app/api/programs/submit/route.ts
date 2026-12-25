import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/admin/supabaseAdmin';
import { sanitizeDraft } from '@/lib/programs/sanitize';
import { readProgramSession } from '@/lib/programs/session';
import { draftHasContent } from '@/lib/programs/types';

export const runtime = 'nodejs';

function blankToNull(value: string) {
  return value.trim() ? value.trim() : null;
}

export async function POST(req: Request) {
  const session = await readProgramSession();
  if (!session) {
    return NextResponse.json({ error: 'Your editing session expired. Enter your code again.' }, { status: 401 });
  }

  const body = await req.json().catch(() => null);
  const draft = sanitizeDraft(body);
  if (!draftHasContent(draft)) {
    return NextResponse.json({ error: 'Add at least one detail, photo, or link before submitting.' }, { status: 400 });
  }

  const admin = getSupabaseAdmin();
  const now = new Date().toISOString();
  const highlights = draft.highlights.map((item) => item.trim()).filter(Boolean);

  const { error: profileError } = await admin.from('study_program_profiles').upsert(
    {
      program_id: session.programId,
      overview: blankToNull(draft.overview),
      highlights,
      photo_urls: draft.photoUrls,
      locations: blankToNull(draft.locations),
      program_cost: blankToNull(draft.programCost),
      available_terms: blankToNull(draft.availableTerms),
      courses_majors: blankToNull(draft.coursesMajors),
      housing_options: blankToNull(draft.housingOptions),
      eligibility: blankToNull(draft.eligibility),
      language: blankToNull(draft.language),
      program_length: blankToNull(draft.programLength),
      how_to_apply: blankToNull(draft.howToApply),
      credits_academics: blankToNull(draft.creditsAcademics),
      official_website: blankToNull(draft.officialWebsite),
      social_facebook: blankToNull(draft.social.facebook),
      social_x: blankToNull(draft.social.x),
      social_instagram: blankToNull(draft.social.instagram),
      social_youtube: blankToNull(draft.social.youtube),
      social_linkedin: blankToNull(draft.social.linkedin),
      social_blog: blankToNull(draft.social.blog),
      social_tiktok: blankToNull(draft.social.tiktok),
      listing_boosted_at: now,
      published_at: now,
      updated_at: now,
    },
    { onConflict: 'program_id' },
  );

  if (profileError) {
    return NextResponse.json({ error: 'Could not publish your page. Your draft is still saved.' }, { status: 500 });
  }

  if (draft.logoUrl) {
    await admin.from('study_programs').update({ logo_url: draft.logoUrl }).eq('id', session.programId);
  }

  await admin.from('program_profile_drafts').upsert(
    {
      program_id: session.programId,
      payload: draft,
      updated_at: now,
    },
    { onConflict: 'program_id' },
  );

  const { data: program } = await admin
    .from('study_programs')
    .select('slug')
    .eq('id', session.programId)
    .maybeSingle();

  return NextResponse.json({
    ok: true,
    publishedAt: now,
    slug: program?.slug || null,
  });
}
