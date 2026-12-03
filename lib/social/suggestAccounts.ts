import type { ChatProfile } from '../../data/chatTypes';
import { isSuggestExcluded } from './abroadsterOfficial';

export type SuggestedAccount = {
  profile: ChatProfile;
  score: number;
  homeUniversity: string;
  studyAbroadProgram: string;
  reason?: string;
};

function norm(s: string | null | undefined): string {
  return (s || '').trim().toLowerCase();
}

function schoolMatch(a: string, b: string): boolean {
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return false;
  return x === y || x.includes(y) || y.includes(x);
}

function titleCaseCity(s: string): string {
  return s
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

/**
 * Rank non-friend candidates for "Suggested accounts".
 * Strong signals first (program / host / home / mutuals / trips / About You),
 * weaker fill afterward. Never labels people "From your school communities".
 */
export function scoreSuggestedAccounts(opts: {
  me: ChatProfile;
  candidates: ChatProfile[];
  friendIds: Set<string> | string[];
  blockedIds?: Set<string> | string[];
  /** userId → friendIds of that user (for mutual/shared friends) */
  friendsOf?: Map<string, string[]>;
  /** userId → profile lookup for mutual school/program checks */
  profilesById?: Map<string, ChatProfile>;
  /** userId → community ids (soft ranking only — never a visible reason) */
  communitiesOf?: Map<string, string[]>;
  myCommunityIds?: string[];
  /** userId → passport/visited city keys */
  citiesOf?: Map<string, string[]>;
  myCities?: string[];
  limit?: number;
}): SuggestedAccount[] {
  const friendSet =
    opts.friendIds instanceof Set
      ? opts.friendIds
      : new Set(opts.friendIds);
  const blocked =
    opts.blockedIds instanceof Set
      ? opts.blockedIds
      : new Set(opts.blockedIds ?? []);
  const myCities = new Set((opts.myCities ?? []).map(norm).filter(Boolean));
  const myCommunities = new Set(opts.myCommunityIds ?? []);
  const limit = opts.limit ?? 50;
  const mySemester = norm(opts.me.semester);

  const scored: SuggestedAccount[] = [];
  for (const p of opts.candidates) {
    if (!p?.id || p.id === opts.me.id) continue;
    if (isSuggestExcluded(p.id, p.fullName)) continue;
    if (friendSet.has(p.id) || blocked.has(p.id)) continue;

    let score = 1; // floor so every non-friend can appear as a general suggestion
    let reason = 'Suggested for you';

    const sameAbroad = schoolMatch(
      p.studyAbroadProgram,
      opts.me.studyAbroadProgram,
    );
    const sameHome = schoolMatch(p.homeUniversity, opts.me.homeUniversity);
    const sameHost =
      Boolean(norm(p.hostCity)) &&
      Boolean(norm(opts.me.hostCity)) &&
      schoolMatch(p.hostCity || '', opts.me.hostCity || '');
    const sameSemester =
      Boolean(mySemester) && norm(p.semester) === mySemester;
    const sameProgramSemester = sameAbroad && sameSemester;

    const theirFriends = opts.friendsOf?.get(p.id) ?? [];
    let shared = 0;
    let mutualAtHome = 0;
    let mutualAtAbroad = 0;
    for (const fid of theirFriends) {
      if (!friendSet.has(fid)) continue;
      shared += 1;
      const fp = opts.profilesById?.get(fid);
      if (fp && schoolMatch(fp.homeUniversity, opts.me.homeUniversity)) {
        mutualAtHome += 1;
      }
      if (fp && schoolMatch(fp.studyAbroadProgram, opts.me.studyAbroadProgram)) {
        mutualAtAbroad += 1;
      }
    }

    const theirCities = (opts.citiesOf?.get(p.id) ?? []).map(norm);
    const sharedCities: string[] = [];
    for (const c of theirCities) {
      if (c && myCities.has(c)) sharedCities.push(c);
    }

    const theirCommunities = opts.communitiesOf?.get(p.id) ?? [];
    let sharedCommunity = false;
    for (const cid of theirCommunities) {
      if (myCommunities.has(cid)) {
        sharedCommunity = true;
        break;
      }
    }

    // Ranking weights — strongest signals first.
    if (sameProgramSemester) score += 120;
    else if (sameAbroad) score += 95;
    if (sameHost) score += 80;
    if (sameHome) score += 100;
    if (sameSemester && !sameProgramSemester) score += 40;
    if (shared > 0) score += shared * 30;
    score += mutualAtHome * 40;
    score += mutualAtAbroad * 40;
    if (sharedCities.length > 0) score += sharedCities.length * 12;
    // Soft boost only — never shown as the reason line.
    if (sharedCommunity) score += 20;

    const av = typeof p.avatar === 'string' ? p.avatar : '';
    if (
      av &&
      !av.toLowerCase().includes('ui-avatars.com') &&
      (av.includes('/avatars/') ||
        av.startsWith('file:') ||
        av.startsWith('content:'))
    ) {
      score += 18;
    }

    // Visible reason = strongest concrete match (same order as friend match).
    if (sameProgramSemester) {
      reason = 'Same study abroad program this semester';
    } else if (sameHost) {
      reason = `You're both studying in ${p.hostCity || opts.me.hostCity}`;
    } else if (sameHome) {
      reason = 'Same home university';
    } else if (sharedCities.length > 0) {
      reason = `You both want to visit ${titleCaseCity(sharedCities[0]!)}`;
    } else if (shared > 0) {
      reason = `${shared} mutual friend${shared === 1 ? '' : 's'}`;
    } else if (sameAbroad) {
      reason = 'Same study abroad program';
    } else if (sameSemester) {
      reason = 'Same semester abroad';
    } else {
      reason = 'Suggested for you';
    }

    scored.push({
      profile: p,
      score,
      homeUniversity: p.homeUniversity || '',
      studyAbroadProgram: p.studyAbroadProgram || '',
      reason,
    });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return (a.profile.fullName || '').localeCompare(b.profile.fullName || '');
  });

  // Soft-pin newest non-friend near the top only if nothing stronger exists
  // for them — still never overrides a concrete match reason already set.
  let newest: SuggestedAccount | null = null;
  let newestAt = -Infinity;
  for (const s of scored) {
    const raw = s.profile.createdAt;
    const t = raw ? Date.parse(raw) : NaN;
    if (Number.isFinite(t) && t > newestAt) {
      newestAt = t;
      newest = s;
    }
  }
  if (newest && newest.reason === 'Suggested for you') {
    newest = {
      ...newest,
      score: Math.max(newest.score, 50),
      reason: 'New on Abroadster',
    };
    const rest = scored.filter((s) => s.profile.id !== newest!.profile.id);
    // Place after strong matches (score >= 40), before pure filler.
    const strong = rest.filter((s) => s.score >= 40);
    const weak = rest.filter((s) => s.score < 40);
    return [...strong, newest, ...weak].slice(0, limit);
  }

  return scored.slice(0, limit);
}
