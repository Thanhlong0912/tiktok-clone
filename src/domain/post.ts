export type PostMediaKind = 'video' | 'image'

/**
 * One row of public.feed_post. Counters and the viewer's own like/save/repost/
 * follow state arrive WITH the post from get_feed, so a card renders without
 * fetching anything of its own.
 */
export interface PostWithProfile {
  id: string;
  user_id: string;
  video_url: string;
  text: string;
  created_at: string;
  /** Storage key of the cover frame. Empty for posts uploaded before covers. */
  poster_key: string;
  media_kind: PostMediaKind;
  duration_ms: number | null;
  width: number | null;
  height: number | null;
  like_count: number;
  comment_count: number;
  save_count: number;
  repost_count: number;
  share_count: number;
  view_count: number;
  is_liked: boolean;
  is_saved: boolean;
  is_reposted: boolean;
  is_following: boolean;
  /**
   * Ranking score as the exact decimal STRING the server sent. Never parse it:
   * the feed cursor compares it as a numeric tuple server-side, and a JS
   * round-trip changes the value. See src/domain/feedCursor.ts.
   */
  score: string;
  profile: {
      user_id: string;
      name: string;
      image: string;
  }
}
