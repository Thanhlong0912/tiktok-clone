import type { AccountPreview, ProfileSummary } from '@/domain/profile'
import { isSignedOut, missingAsNull, publicGet } from './publicApi/client'
import { supabase } from './supabase'

export async function fetchProfile(userId: string): Promise<ProfileSummary | null> {
  if (await isSignedOut()) {
    return publicGet<ProfileSummary>(`users/${userId}`).then(({ data }) => data, missingAsNull)
  }

  const { data, error } = await supabase.rpc('get_profile', { p_user_id: userId })
  if (error) throw error

  const rows = (data as ProfileSummary[]) ?? []
  return rows.length > 0 ? rows[0] : null
}

/**
 * Accounts this user follows, as renderable profiles.
 *
 * The sidebar's "Following accounts" section used to render the SAME trending
 * creators array as "Suggested accounts" directly above it, so it showed
 * strangers under a label promising the opposite.
 *
 * Two queries rather than a PostgREST embed: follows.to_user_id references
 * auth.users, not public.profiles, so there is no foreign key for an embed to
 * traverse. Both are capped, so this stays two small round trips.
 */
export async function fetchFollowedAccounts(userId: string, limit = 5): Promise<AccountPreview[]> {
    if (!userId) return []

    try {
        const { data: follows, error: followsError } = await supabase
            .from('follows')
            .select('to_user_id')
            .eq('user_id', userId)
            .order('created_at', { ascending: false })
            .limit(limit)

        if (followsError) throw followsError

        const ids = (follows ?? []).map((row: any) => row.to_user_id).filter(Boolean)
        if (ids.length < 1) return []

        const { data: profiles, error: profilesError } = await supabase
            .from('profiles')
            .select('user_id, name, image, handle')
            .in('user_id', ids)

        if (profilesError) throw profilesError

        // Re-ordered to match the follow order, which .in() does not preserve.
        const byId = new Map((profiles ?? []).map((profile: any) => [profile.user_id, profile]))

        return ids
            .map((id: string) => byId.get(id))
            .filter(Boolean)
            .map((profile: any) => ({
                id: profile.user_id,
                name: profile.name,
                image: profile.image,
                handle: profile.handle ?? '',
            }))
    } catch (error) {
        console.error(error)
        return []
    }
}

/**
 * Filters on user_id, NOT id. `profiles.id` is a separate gen_random_uuid()
 * primary key -- every caller here holds an auth user id, and filtering on the
 * wrong one matched zero rows while PostgREST still reported success, so the
 * edit form silently saved nothing.
 *
 * .select() turns that failure mode into a real error: RLS restricts the update
 * to the caller's own row, so an empty result means the row was not found.
 */
export async function updateProfile(userId: string, name: string, bio: string): Promise<void> {
    const { data, error } = await supabase
        .from('profiles')
        .update({ name: name, bio: bio })
        .eq('user_id', userId)
        .select('user_id')

    if (error) throw error
    if (!data || data.length < 1) throw new Error('Profile not found')
}

/** Same user_id / id distinction as updateProfile -- see the note there. */
export async function updateProfileImage(userId: string, image: string): Promise<void> {
    const { data, error } = await supabase
        .from('profiles')
        .update({ image: image })
        .eq('user_id', userId)
        .select('user_id')

    if (error) throw error
    if (!data || data.length < 1) throw new Error('Profile not found')
}
