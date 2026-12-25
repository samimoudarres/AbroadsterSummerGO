import { NextResponse } from 'next/server';
import { loadEditorDraft, loadProgramIdentity } from '@/lib/programs/catalog';
import { readProgramSession } from '@/lib/programs/session';

export const runtime = 'nodejs';

export async function GET() {
  const session = await readProgramSession();
  if (!session) {
    return NextResponse.json({ error: 'Enter your program code to continue.' }, { status: 401 });
  }

  const program = await loadProgramIdentity(session.programId);
  if (!program) {
    return NextResponse.json({ error: 'This program listing is no longer available.' }, { status: 404 });
  }

  const editor = await loadEditorDraft(program.id, program.logoUrl);
  return NextResponse.json({
    program: {
      ...program,
      logoUrl: editor.draft.logoUrl || program.logoUrl,
      website: editor.draft.officialWebsite || program.website,
    },
    draft: editor.draft,
    savedAt: editor.savedAt,
    publishedAt: editor.publishedAt,
  });
}
