export type NotificationType = 'like' | 'comment' | 'follow' | 'repost' | 'mention'

export interface NotificationItem {
  id: string
  type: NotificationType
  created_at: string
  read_at: string | null
  actor_id: string
  actor_name: string
  actor_image: string
  actor_handle: string
  post_id: string | null
  post_poster_key: string
  post_media: string
  preview: string
}

export interface NotificationCursor {
  ts: string
  id: string
}

export function nextNotificationCursor(
  items: NotificationItem[]
): NotificationCursor | null {
  if (items.length < 1) return null
  const last = items[items.length - 1]
  return { ts: last.created_at, id: last.id }
}
