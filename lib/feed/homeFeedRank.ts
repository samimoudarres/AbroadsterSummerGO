import type { FeedPost } from '../../data/chatTypes';

/**
 * Home feed is chronological (newest first). Soft-pin / relevance scoring
 * previously buried friends' and public posts under the viewer's own shares.
 */
export function sortHomeFeedChronological(posts: FeedPost[]): FeedPost[] {
  return [...posts].sort(
    (a, b) =>
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}

/** @deprecated Prefer sortHomeFeedChronological — kept for any legacy callers. */
export function scoreHomeFeedPost(
  _post: FeedPost,
  _author: unknown,
  _ctx: unknown,
): number {
  return 0;
}

/** @deprecated Prefer sortHomeFeedChronological */
export function sortHomeFeedPosts(
  posts: FeedPost[],
  _scoreOf?: (p: FeedPost) => number,
): FeedPost[] {
  return sortHomeFeedChronological(posts);
}
