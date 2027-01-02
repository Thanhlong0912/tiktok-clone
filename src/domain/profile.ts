import type { AccountStatus } from './accountStatus'

/** What the forms accept. The database allows more, see migration 0024. */
export const MAX_NAME_LENGTH = 50

/** The signed-in viewer, as the UI needs them. */
export interface User {
  id: string,
  email: string,
  /** Missing when it could not be read. The database refuses what it must either way. */
  accountStatus?: AccountStatus,
  name: string,
  bio: string,
  image: string,
}

/** Enough of an account to list it: sidebar, search results, mentions. */
export interface AccountPreview {
  id: string;
  name: string;
  image: string;
  handle: string;
}

/** The row get_profile returns. */
export interface ProfileSummary {
  user_id: string
  name: string
  image: string
  bio: string
  follower_count: number
  following_count: number
  post_count: number
  total_likes: number
  is_following: boolean
  is_blocked: boolean
  is_self: boolean
  handle: string
}
