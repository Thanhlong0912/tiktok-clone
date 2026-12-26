import { supabase } from './supabase'

/** What a viewer's behaviour tells the ranking: watches, shares, dismissals. */

// Kept here rather than read from the session: a watch is reported as the page
// closes, when there is no time left to wait for an answer.
let hasViewer = true
export const setHasViewer = (value: boolean) => { hasViewer = value }

/**
 * Fire-and-forget: the feed must never stall or surface an error because a
 * watch sample failed to record. Signed-out viewers send nothing: only
 * `authenticated` may call these RPCs, so each call was a refused request.
 */
export function recordWatch(input: {
  postId: string
  watchMs: number
  completion: number
  loops: number
  skipped: boolean
}): void {
  if (!hasViewer) return

  void supabase
    .rpc('record_watch', {
      p_post_id: input.postId,
      p_watch_ms: input.watchMs,
      p_completion: input.completion,
      p_loops: input.loops,
      p_skipped: input.skipped,
    })
    .then(({ error }) => {
      if (error) console.error('record_watch', error)
    })
}

export function recordShare(postId: string): void {
  if (!hasViewer) return

  void supabase.rpc('record_share', { p_post_id: postId }).then(({ error }) => {
    if (error) console.error('record_share', error)
  })
}

export async function markNotInterested(postId: string, reason = 'not_interested'): Promise<void> {
  const { error } = await supabase.rpc('mark_not_interested', {
    p_post_id: postId,
    p_reason: reason,
  })
  if (error) throw error
}
