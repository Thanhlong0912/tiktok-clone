import type { ModerationAction, ModerationItem, ModerationView } from '@/domain/moderation'
import { supabase } from './supabase'

/** The server checks again on every call below; this only decides what to show. */
export async function fetchIsModerator(): Promise<boolean> {
  const { data, error } = await supabase.rpc('is_moderator')
  if (error) throw error
  return data === true
}

export async function fetchModerationQueue(view: ModerationView): Promise<ModerationItem[]> {
  const { data, error } = await supabase.rpc('get_moderation_queue', { p_view: view })
  if (error) throw error
  return (data as ModerationItem[]) ?? []
}

export async function moderate(
  item: Pick<ModerationItem, 'target_type' | 'target_id'>,
  action: ModerationAction
): Promise<void> {
  const { error } = await supabase.rpc('moderate_content', {
    p_target_type: item.target_type,
    p_target_id: item.target_id,
    p_action: action,
  })
  if (error) throw error
}

/** The files only this removed post uses. */
export async function fetchPurgeableMedia(postId: string): Promise<string[]> {
  const { data, error } = await supabase.rpc('get_purgeable_media', { p_post_id: postId })
  if (error) throw error
  return (data as string[]) ?? []
}
