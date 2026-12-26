import { supabase } from './supabase'
import type { EngagementKind } from '@/domain/engagement'

/**
 * Writes for likes, saves, reposts and follows.
 *
 * These stay as DIRECT table writes rather than moving to an RPC. RLS already
 * enforces `auth.uid() = user_id`, and the counter triggers added in 0002 keep
 * every counter exact in the same transaction. Wrapping them in a SECURITY
 * DEFINER function would replace that declarative check with hand-written
 * authorization for no benefit.
 *
 * Every row is addressed by its natural key -- (user_id, post_id) or
 * (user_id, to_user_id), both unique -- so no caller has to look up or hold on
 * to a row id before it can undo something.
 *
 * supabase-js reports a failed write in `error` and does not throw, so each one
 * is checked here: a caller's rollback only runs if this rejects.
 *
 * Turning something on that is already on is a success, not a conflict: the
 * screen can be older than the database -- another tab, another device. DO
 * NOTHING needs no UPDATE grant; see likeComment in comments.ts.
 */

const TABLE: Record<EngagementKind, string> = {
  like: 'likes',
  save: 'saves',
  repost: 'reposts',
}

export async function setInteraction(
  kind: EngagementKind,
  userId: string,
  postId: string,
  isOn: boolean
): Promise<void> {
  const table = supabase.from(TABLE[kind])

  const { error } = isOn
    ? await table.upsert(
        { user_id: userId, post_id: postId },
        { onConflict: 'user_id,post_id', ignoreDuplicates: true }
      )
    : await table.delete().eq('user_id', userId).eq('post_id', postId)

  if (error) throw error
}

export async function setFollowing(
  userId: string,
  toUserId: string,
  isOn: boolean
): Promise<void> {
  const table = supabase.from('follows')

  const { error } = isOn
    ? await table.upsert(
        { user_id: userId, to_user_id: toUserId },
        { onConflict: 'user_id,to_user_id', ignoreDuplicates: true }
      )
    : await table.delete().eq('user_id', userId).eq('to_user_id', toUserId)

  if (error) throw error
}
