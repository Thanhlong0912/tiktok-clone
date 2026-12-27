import { REPORT_REASONS, type ReportReason } from './reports'

/** 'open': reported and still up. 'removed': taken down. */
export type ModerationView = 'open' | 'removed'
export type ModerationAction = 'remove' | 'restore' | 'dismiss' | 'purge'

/** One row of get_moderation_queue. */
export interface ModerationItem {
  target_type: 'post' | 'user' | 'comment'
  target_id: string
  report_count: number
  reasons: ReportReason[]
  details: string[]
  flagged_at: string
  /** The caption, the comment, or the bio. */
  body: string | null
  video_url: string | null
  poster_key: string | null
  /** The post itself, or the one a comment is under. */
  post_id: string | null
  author_id: string
  author_name: string
  author_handle: string
  author_image: string | null
  /** False once its author has deleted it as well. */
  can_restore: boolean
}

/** "3 reports: Spam or scam, Hate speech or symbols" */
export function describeReports(item: Pick<ModerationItem, 'report_count' | 'reasons'>): string {
  const reasons = item.reasons.map(
    (reason) => REPORT_REASONS.find(({ value }) => value === reason)?.label ?? reason
  )
  return `${item.report_count} ${item.report_count === 1 ? 'report' : 'reports'}: ${reasons.join(', ')}`
}
