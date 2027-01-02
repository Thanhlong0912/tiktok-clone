"use client"

import { debounce } from 'debounce'
import { useEffect, useMemo, useRef, useState } from 'react'
import { BsHash } from 'react-icons/bs'
import { HiOutlineAtSymbol } from 'react-icons/hi'
import { useUser } from '@/state/session'
import { createBucketUrl } from '@/data/storage/mediaUrl'
import { fetchSuggestedAccounts, fetchTrendingHashtags } from '@/data/discovery'
import { searchAccounts, searchHashtagNames } from '@/data/search'
import { AccountPreview } from '@/domain/profile'
import { foldName } from '@/domain/mentionKey'
import { usePostStore } from '@/state/posts'
import { getHandles } from '@/data/handleLookup'

type ActiveToken = {
  start: number
  end: number
  kind: 'hashtag' | 'mention'
  query: string
}

type CaptionComposerProps = {
  value: string
  onChange: (value: string) => void
  maxLength?: number
  placeholder?: string
}

// The token being typed at the caret, e.g. "#da" or "@long".
function tokenAtCaret(text: string, caret: number): ActiveToken | null {
  const before = text.slice(0, caret)
  const match = before.match(/(?:^|\s)([#@][^\s#@]*)$/)
  if (!match) return null

  const token = match[1]
  return {
    start: caret - token.length,
    end: caret,
    kind: token[0] === '#' ? 'hashtag' : 'mention',
    query: token.slice(1),
  }
}

/**
 * TikTok-style caption field: hashtags/mentions are highlighted as you type
 * (a styled overlay sits behind a transparent-text textarea), the # / @
 * buttons insert the symbol at the caret, and matching tags/accounts are
 * suggested for the token being typed.
 */
const CaptionComposer = ({
  value,
  onChange,
  maxLength = 150,
  placeholder = 'Share what this post is about...',
}: CaptionComposerProps) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const allPosts = usePostStore((state) => state.allPosts)
  const contextUser = useUser()
  const [activeToken, setActiveToken] = useState<ActiveToken | null>(null)
  const [candidateUsers, setCandidateUsers] = useState<AccountPreview[]>([])
  const [remoteMentionResults, setRemoteMentionResults] = useState<AccountPreview[]>([])

  // Users offered as soon as "@" is typed: creators from the cached feed
  // plus a handful from the profile collection.
  useEffect(() => {
    let active = true

    const loadCandidates = async () => {
      const seen: Record<string, boolean> = {}
      const merged: AccountPreview[] = []

      // allPosts is feed-shaped (get_feed and friends), which carries no
      // handle -- see src/data/handleLookup.ts. One batched lookup for every
      // post author here, instead of a per-post fetch.
      const feedAuthors = allPosts
        .map((post) => post.profile)
        .filter((profile) => Boolean(profile?.user_id))
      const feedHandles = await getHandles(feedAuthors.map((profile) => profile.user_id))

      feedAuthors.forEach((profile) => {
        if (seen[profile.user_id]) return
        seen[profile.user_id] = true
        merged.push({
          id: profile.user_id,
          name: profile.name,
          image: profile.image,
          handle: feedHandles[profile.user_id] ?? '',
        })
      })

      try {
        const random = (await fetchSuggestedAccounts()) || []
        random.forEach((user) => {
          if (user?.id && !seen[user.id]) {
            seen[user.id] = true
            merged.push(user)
          }
        })
      } catch {
        // Feed profiles alone are still a useful list.
      }

      if (active) setCandidateUsers(merged)
    }

    loadCandidates()

    return () => {
      active = false
    }
  }, [allPosts])

  const syncActiveToken = () => {
    const el = textareaRef.current
    if (!el || el.selectionStart !== el.selectionEnd) {
      setActiveToken(null)
      return
    }
    setActiveToken(tokenAtCaret(el.value, el.selectionStart))
  }

  // Hashtag suggestions come from the hashtags table (search_hashtags for a
  // partial token, get_trending_hashtags for a bare '#'). They used to be
  // parsed out of the cached feed, which only ever covered the newest 100 posts.
  const [tagSuggestions, setTagSuggestions] = useState<string[]>([])

  useEffect(() => {
    if (activeToken?.kind !== 'hashtag') {
      setTagSuggestions([])
      return
    }

    let active = true
    const query = activeToken.query

    const timer = setTimeout(async () => {
      try {
        const tags = query
          ? await searchHashtagNames(query, 5)
          : (await fetchTrendingHashtags(5)).map((row) => row.tag)
        if (active) setTagSuggestions(tags)
      } catch {
        if (active) setTagSuggestions([])
      }
    }, 200)

    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [activeToken?.kind, activeToken?.query])

  const latestMentionRef = useRef<string>('')
  const searchMentions = useMemo(
    () =>
      debounce(async (query: string) => {
        // Answers can arrive out of order, or after the mention was finished.
        if (query !== latestMentionRef.current) return
        try {
          const res = await searchAccounts(query)
          if (query === latestMentionRef.current) setRemoteMentionResults(res || [])
        } catch {
          if (query === latestMentionRef.current) setRemoteMentionResults([])
        }
      }, 300),
    []
  )

  useEffect(() => {
    latestMentionRef.current = activeToken?.kind === 'mention' ? activeToken.query : ''
    if (activeToken?.kind === 'mention' && activeToken.query) {
      searchMentions(activeToken.query)
    } else {
      setRemoteMentionResults([])
    }
  }, [activeToken, searchMentions])

  // Only real accounts can be mentioned: the list merges known users with
  // remote search results, filters accent-insensitively, and never offers
  // the creator their own account.
  const mentionSuggestions = useMemo(() => {
    if (activeToken?.kind !== 'mention') return []

    const selfId = contextUser?.user?.id
    const seen: Record<string, boolean> = {}
    const pool = [...candidateUsers, ...remoteMentionResults].filter((user) => {
      if (!user?.id || user.id === selfId || seen[user.id]) return false
      seen[user.id] = true
      return true
    })

    // Matched against both name and handle: a typed "@long" should surface
    // an account whose display name is "Long Nguyen" (name match) just as
    // readily as one whose handle is "long.dev" but whose name is something
    // else entirely (handle match) -- the two are no longer the same field.
    const query = foldName(activeToken.query)
    const matches = query
      ? pool.filter(
          (user) =>
            foldName(user.name || '').includes(query) || foldName(user.handle || '').includes(query)
        )
      : pool

    return matches.slice(0, 5)
  }, [activeToken, candidateUsers, contextUser?.user?.id, remoteMentionResults])

  const focusAt = (position: number) => {
    requestAnimationFrame(() => {
      const el = textareaRef.current
      if (!el) return
      el.focus()
      el.setSelectionRange(position, position)
      setActiveToken(tokenAtCaret(el.value, position))
    })
  }

  // Replaces the token being typed with the picked suggestion.
  const completeToken = (replacement: string) => {
    if (!activeToken) return

    const next = (
      value.slice(0, activeToken.start) + replacement + ' ' + value.slice(activeToken.end)
    ).slice(0, maxLength)

    onChange(next)
    setActiveToken(null)
    focusAt(Math.min(activeToken.start + replacement.length + 1, next.length))
  }

  const insertSymbol = (symbol: '#' | '@') => {
    const el = textareaRef.current
    const caret = el && el.selectionStart !== null ? el.selectionStart : value.length
    const needsSpace = caret > 0 && !/\s/.test(value[caret - 1])
    const insert = `${needsSpace ? ' ' : ''}${symbol}`

    const next = (value.slice(0, caret) + insert + value.slice(caret)).slice(0, maxLength)
    if (next === value) return

    onChange(next)
    focusAt(Math.min(caret + insert.length, next.length))
  }

  const highlightedParts = useMemo(() => value.split(/([#@][^\s#@]*)/g), [value])

  const hasSuggestions =
    (activeToken?.kind === 'hashtag' && tagSuggestions.length > 0) ||
    (activeToken?.kind === 'mention' && mentionSuggestions.length > 0)

  return (
    <div className="relative">
      <div className="rounded-md border border-line bg-surface">
        <div className="relative">
          {/* Overlay renders the highlighted text; the textarea above it has
              transparent text so only the caret shows. Typography must match. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 overflow-hidden whitespace-pre-wrap break-words p-2.5 text-[15px] leading-6 text-ink"
          >
            {highlightedParts.map((part, index) =>
              /^[#@]/.test(part) ? (
                <span key={index} className="rounded-[3px] bg-[#dbe3ff] dark:bg-[#3b3b6b]">
                  {part}
                </span>
              ) : (
                <span key={index}>{part}</span>
              )
            )}
            {'​'}
          </div>

          <textarea
            ref={textareaRef}
            value={value}
            maxLength={maxLength}
            rows={4}
            onChange={(event) => {
              onChange(event.target.value)
              setActiveToken(tokenAtCaret(event.target.value, event.target.selectionStart))
            }}
            onKeyUp={syncActiveToken}
            onClick={syncActiveToken}
            onBlur={() => setActiveToken(null)}
            placeholder={placeholder}
            className="relative block w-full resize-none bg-transparent p-2.5 text-[15px] leading-6 text-transparent outline-none placeholder:text-ink-soft"
            style={{ caretColor: 'var(--tt-text)' }}
          />
        </div>

        <div className="flex items-center justify-between border-t border-line px-2.5 py-2">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onMouseDown={(event) => {
                event.preventDefault()
                insertSymbol('#')
              }}
              className="flex items-center gap-1 text-[13px] font-semibold text-ink-soft hover:text-ink"
            >
              <BsHash size={16} />
              Hashtags
            </button>
            <button
              type="button"
              onMouseDown={(event) => {
                event.preventDefault()
                insertSymbol('@')
              }}
              className="flex items-center gap-1 text-[13px] font-semibold text-ink-soft hover:text-ink"
            >
              <HiOutlineAtSymbol size={16} />
              Mention
            </button>
          </div>
          <div className="text-[12px] text-ink-soft">
            {value.length}/{maxLength}
          </div>
        </div>
      </div>

      {hasSuggestions ? (
        <div className="absolute left-0 top-full z-30 mt-1 w-full overflow-hidden rounded-xl border border-line bg-surface-elevated shadow-rail">
          {activeToken?.kind === 'hashtag'
            ? tagSuggestions.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onMouseDown={(event) => {
                    event.preventDefault()
                    completeToken(`#${tag}`)
                  }}
                  className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-surface-subtle"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-surface-subtle text-ink-soft">
                    <BsHash size={16} />
                  </span>
                  <span className="text-[14px] font-semibold text-ink">#{tag}</span>
                </button>
              ))
            : mentionSuggestions.map((profile) => (
                <button
                  key={profile.id}
                  type="button"
                  onMouseDown={(event) => {
                    event.preventDefault()
                    // profile.handle can still be '' here -- it is filled by
                    // the same batched lookup as PostMain's authorHandle (see
                    // src/data/handleLookup.ts) and this list can render
                    // before that resolves. Do nothing rather than insert a
                    // bare "@": unlike a UI label, a caption is persisted, so
                    // an unresolved handle written here would be a permanent
                    // dangling mention instead of a one-frame flash.
                    if (!profile.handle) return
                    // Written as @handle, not @name-with-spaces-stripped:
                    // handle is the unique, indexed identity mentions resolve
                    // against (see src/data/mentions.ts), so a caption
                    // stores the same string resolveMentionUserId looks up
                    // rather than a lossy derivative of the display name.
                    completeToken(`@${profile.handle}`)
                  }}
                  className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-surface-subtle"
                >
                  <img
                    src={createBucketUrl(profile.image)}
                    className="h-8 w-8 rounded-full object-cover"
                    alt={profile.name}
                  />
                  <span className="text-[14px] font-semibold text-ink">@{profile.handle}</span>
                </button>
              ))}
        </div>
      ) : null}
    </div>
  )
}

export default CaptionComposer
