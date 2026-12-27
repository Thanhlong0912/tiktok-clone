import Link from 'next/link'
import { createBucketUrl } from '@/data/storage/mediaUrl'
import { describeReports, type ModerationAction, type ModerationItem, type ModerationView } from '@/domain/moderation'
import { getImagePostIds, isImagePost } from '@/domain/postMedia'
import { timeAgo } from '@/domain/timeAgo'
import Button from '@/ui/Button'

const KIND = { post: 'Post', comment: 'Comment', user: 'Account' }

interface ModerationCardProps {
  item: ModerationItem
  view: ModerationView
  isBusy: boolean
  onAction: (item: ModerationItem, action: ModerationAction) => void
}

const ModerationCard = ({ item, view, isBusy, onAction }: ModerationCardProps) => {
  const images = getImagePostIds(item.video_url)
  // The file itself: once removed, the post's own page no longer opens.
  const media = item.video_url && !isImagePost(item.video_url) ? [item.video_url] : images
  const cover = createBucketUrl(item.poster_key || images[0])
  const name = `${KIND[item.target_type].toLowerCase()} by ${item.author_name}`

  const action = (kind: ModerationAction, label: string, isPrimary = false) => (
    <Button
      size="sm"
      shape="rounded"
      variant={isPrimary ? 'primary' : 'outline'}
      disabled={isBusy}
      onClick={() => onAction(item, kind)}
      aria-label={`${label}: ${name}`}
    >
      {label}
    </Button>
  )

  return (
    <li className="flex gap-4 py-5">
      {cover ? (
        <img src={cover} alt="" loading="lazy" className="h-32 w-[72px] shrink-0 rounded-md bg-surface-subtle object-cover" />
      ) : null}

      <div className="min-w-0 flex-1">
        <p className="text-[13px] text-ink-soft">
          {KIND[item.target_type]} by{' '}
          <Link href={`/profile/${item.author_id}`} className="font-semibold text-ink hover:underline">
            {item.author_name} @{item.author_handle}
          </Link>{' '}
          · {timeAgo(item.flagged_at)}
        </p>
        {item.body ? <p className="mt-1 whitespace-pre-line break-words text-[15px] text-ink">{item.body}</p> : null}

        {view === 'open' ? (
          <p className="mt-2 text-[14px] font-semibold text-accent-ink">{describeReports(item)}</p>
        ) : null}
        {item.details.map((detail, index) => (
          <p key={index} className="mt-1 break-words text-[14px] text-ink-soft">“{detail}”</p>
        ))}

        <p className="mt-2 flex flex-wrap gap-x-4 text-[14px] font-semibold text-accent-ink">
          {media.map((key, index) => (
            <a key={key} href={createBucketUrl(key)} target="_blank" rel="noreferrer">
              Open file{media.length > 1 ? ` ${index + 1}` : ''}
            </a>
          ))}
          {item.target_type === 'comment' && item.post_id ? (
            <Link href={`/post/${item.post_id}/${item.author_id}`}>Open the post it is under</Link>
          ) : null}
        </p>

        <div className="mt-3 flex flex-wrap gap-2">
          {view === 'open' && item.target_type !== 'user' ? action('remove', 'Take down', true) : null}
          {view === 'open' ? action('dismiss', item.target_type === 'user' ? 'Done' : 'Keep') : null}
          {view === 'removed' && item.can_restore ? action('restore', 'Put back') : null}
          {view === 'removed' && item.target_type === 'post' ? action('purge', 'Delete files') : null}
          {view === 'removed' && item.target_type === 'comment' ? action('purge', 'Clear from list') : null}
        </div>
      </div>
    </li>
  )
}

export default ModerationCard
