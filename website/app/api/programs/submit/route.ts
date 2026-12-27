import { after, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/admin/supabaseAdmin';
import { sanitizeDraft } from '@/lib/programs/sanitize';
import { readProgramSession } from '@/lib/programs/session';
import { mapIdentity } from '@/lib/programs/catalog';
import { evaluateProgramIndexation } from '@/lib/programs/indexation';
import { draftHasContent } from '@/lib/programs/types';
import { submitIndexNow } from '@/lib/indexnow';
import { SITE } from '@/lib/site';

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
    .select('id, slug, name, short_name, provider, city, country, logo_url, accent_hex, domains, is_active')
    .eq('id', session.programId)
    .maybeSingle();

  // Notify IndexNow (Bing) after the response, only when the published
  // profile passes the indexation quality gate. Best-effort: failures are
  // swallowed inside submitIndexNow and never affect publishing.
  if (program?.slug && program.is_active) {
    const identity = mapIdentity(program, draft.officialWebsite || null);
    const { indexable } = evaluateProgramIndexation({
      program: identity,
      draft,
      publishedAt: now,
    });
    if (indexable) {
      const url = `${SITE.siteUrl}/programs/${encodeURIComponent(program.slug.trim())}`;
      after(() => submitIndexNow([url, `${SITE.siteUrl}/programs`]));
    }
  }

  return NextResponse.json({
    ok: true,
    publishedAt: now,
    slug: program?.slug || null,
  });
}
