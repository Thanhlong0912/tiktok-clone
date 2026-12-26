import { forgetSuggestedCreators } from './discovery'
import { supabase } from './supabase'
import { getViewerId } from './viewer'
import {
  ACCOUNT_PAGE_SIZE,
  type AccountCursor,
  type AccountSummary,
  type FollowListKind,
} from '@/domain/accountList'

/**
 * Access layer for the account lists added in 0007: followers, following, and
 * the two moderation lists.
 *
 * These have to be RPCs rather than PostgREST embeds. follows.to_user_id,
 * blocks.blocked_id and mutes.muted_id all reference auth.users, not
 * public.profiles, so there is no foreign key for an embed to traverse --
 * exactly the constraint fetchFollowedAccounts (./profiles) works around with two
 * capped queries and a client-side re-order. That workaround is fine for a
 * five-row sidebar and cannot page a real follower list, which is why these
 * exist.
 */

const RPC_FOR: Record<FollowListKind, string> = {
  followers: 'get_followers',
  following: 'get_following_accounts',
}

/**
 * Both lists are ordered by when the FOLLOW was created, so `followed_at`
 * means different things either side: when this account followed the profile,
 * or when the profile followed them. A cursor is therefore not interchangeable
 * between the two kinds.
 */
export async function fetchFollowList(
  kind: FollowListKind,
  userId: string,
  cursor: AccountCursor | null = null,
  limit = ACCOUNT_PAGE_SIZE
): Promise<AccountSummary[]> {
  const { data, error } = await supabase.rpc(RPC_FOR[kind], {
    p_user_id: userId,
    p_cursor: cursor,
    p_limit: limit,
  })
  if (error) throw error

  return ((data as AccountSummary[]) ?? []).map((row) => ({
    ...row,
    name: row.name ?? '',
    image: row.image ?? '',
    bio: row.bio ?? '',
    follower_count: row.follower_count ?? 0,
    is_following: Boolean(row.is_following),
    is_self: Boolean(row.is_self),
    handle: row.handle ?? '',
  }))
}

// ---------------------------------------------------------------------------
// Moderation lists.
// ---------------------------------------------------------------------------

export interface ModeratedAccount {
  user_id: string
  name: string
  image: string
  bio: string
  created_at: string
  handle: string
}

/**
 * Both RPCs LEFT JOIN profiles, so an account whose row is gone comes back with
 * the coalesced fallbacks rather than nulls -- but a null still reaches here if
 * the database predates 0011, which added the handle column to both. Normalised
 * for the same reason fetchFollowList normalises: a caller rendering `@` plus
 * this value must never print "@null".
 */
const toModeratedAccount = (row: ModeratedAccount): ModeratedAccount => ({
  ...row,
  name: row.name ?? '',
  image: row.image ?? '',
  bio: row.bio ?? '',
  handle: row.handle ?? '',
})

/**
 * Neither RPC takes a user argument: the subject is auth.uid() server-side and
 * cannot be pointed at anybody else. Both require a session.
 */
export async function fetchBlockedAccounts(limit = 100): Promise<ModeratedAccount[]> {
  const { data, error } = await supabase.rpc('get_blocked_accounts', { p_limit: limit })
  if (error) throw error
  return ((data as ModeratedAccount[]) ?? []).map(toModeratedAccount)
}

export async function fetchMutedAccounts(limit = 100): Promise<ModeratedAccount[]> {
  const { data, error } = await supabase.rpc('get_muted_accounts', { p_limit: limit })
  if (error) throw error
  return ((data as ModeratedAccount[]) ?? []).map(toModeratedAccount)
}

type AccountRelation = 'block' | 'mute'

const RELATION = {
  block: { table: 'blocks', actor: 'blocker_id', target: 'blocked_id', verb: 'block' },
  mute: { table: 'mutes', actor: 'muter_id', target: 'muted_id', verb: 'mute' },
} as const

async function addRelation(kind: AccountRelation, userId: string): Promise<void> {
  const { table, actor, target, verb } = RELATION[kind]
  const viewerId = await getViewerId()
  if (!viewerId) throw new Error(`You must be logged in to ${verb} someone`)
  if (viewerId === userId) throw new Error(`You cannot ${verb} yourself`)

  const row: Record<string, string> = { [actor]: viewerId, [target]: userId }
  const { error } = await supabase
    .from(table as string)
    // ignoreDuplicates for the reason likeComment spells out: without it
    // PostgREST emits ON CONFLICT DO UPDATE, which requires UPDATE on the
    // table. The payload is the key and nothing else, so DO NOTHING says what
    // is meant and keeps working if that grant is ever withdrawn.
    .upsert(row, { onConflict: `${actor},${target}`, ignoreDuplicates: true })

  if (error) throw error
  forgetSuggestedCreators()
}

async function removeRelation(kind: AccountRelation, userId: string): Promise<void> {
  const { table, actor, target } = RELATION[kind]
  const viewerId = await getViewerId()
  if (!viewerId) return

  const { error } = await supabase.from(table).delete().eq(actor, viewerId).eq(target, userId)

  if (error) throw error
  forgetSuggestedCreators()
}

/**
 * Blocks are enforced in every feed, search, profile and notification RPC. RLS
 * scopes the row to the blocker, which is also what stops the blocked user
 * discovering they were blocked.
 */
export const blockUser = (userId: string) => addRelation('block', userId)
export const unblockUser = (userId: string) => removeRelation('block', userId)

/**
 * Mute is the softer half of the pair. Scope matters for the copy at the call
 * site: get_feed hides muted creators; get_following_feed does NOT, and neither
 * do search, profiles or comments outside the thread reads added in 0007. So a
 * mute means "stop recommending them", not "hide them" -- which is why these
 * are separate actions rather than one with a strength dial.
 */
export const muteUser = (userId: string) => addRelation('mute', userId)
export const unmuteUser = (userId: string) => removeRelation('mute', userId)
