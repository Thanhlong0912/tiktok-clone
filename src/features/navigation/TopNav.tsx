import Link from 'next/link';
import { useRouter } from 'next/navigation'
import { BiSearch, BiUser } from "react-icons/bi"
import { AiOutlinePlus } from "react-icons/ai"
import { BsHash, BsThreeDotsVertical } from "react-icons/bs"
import { FiLogOut } from "react-icons/fi"
import React, { memo, useEffect, useMemo, useRef, useState } from 'react'
import { useUser } from '@/state/session';
import { useGeneralStore } from '@/state/ui';
import { showToast } from '@/browser/toast';
import { UPLOAD_BLOCKED_MESSAGE } from '@/domain/accountStatus';
import { AccountPreview } from '@/domain/profile';
import { searchAccounts, searchHashtagNames } from '@/data/search';
import { createBucketUrl } from '@/data/storage/mediaUrl';
import { debounce } from 'debounce';
import Avatar from '@/ui/Avatar';
import ThemeToggle from './ThemeToggle';

const TopNav = () => {
  const userContext = useUser()
  const router = useRouter();

  const [searchProfiles, setSearchProfiles] = useState<AccountPreview[]>([])
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [showMenu, setShowMenu] = useState<boolean>(false)
  const [isSearchOpen, setIsSearchOpen] = useState<boolean>(false)
  const menuRef = useRef<HTMLDivElement | null>(null)
  const menuButtonRef = useRef<HTMLButtonElement | null>(null)
  const searchRef = useRef<HTMLDivElement | null>(null)
  // Answers can arrive out of order, or after the field was cleared.
  const latestQueryRef = useRef<string>('')
  const setIsLoginOpen = useGeneralStore((state) => state.setIsLoginOpen)
  const setIsEditProfileOpen = useGeneralStore((state) => state.setIsEditProfileOpen)
  const [tagSuggestions, setTagSuggestions] = useState<string[]>([])

  // Hashtags come from the hashtags table now. They used to be re-parsed out of
  // the cached feed array, so autocomplete could only ever see tags belonging
  // to the newest 100 posts in the whole app.
  useEffect(() => {
    const query = searchQuery.trim()
    if (query.length < 2) {
      setTagSuggestions([])
      return
    }

    let active = true
    const timer = setTimeout(async () => {
      try {
        const tags = await searchHashtagNames(query, 4)
        if (active) setTagSuggestions(tags)
      } catch {
        if (active) setTagSuggestions([])
      }
    }, 250)

    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [searchQuery])

  const clearSearch = () => {
    latestQueryRef.current = ''
    setSearchProfiles([])
    setSearchQuery('')
  }

  useEffect(() => { setIsEditProfileOpen(false) }, [setIsEditProfileOpen])

  useEffect(() => {
    const onClickOutside = (e: MouseEvent | FocusEvent) => {
      const target = e.target as Node
      if (!menuRef.current?.contains(target)) setShowMenu(false)
      if (!searchRef.current?.contains(target)) setIsSearchOpen(false)
    }
    document.addEventListener('mousedown', onClickOutside)
    // Tab out of either one closes it too.
    document.addEventListener('focusin', onClickOutside)
    return () => {
      document.removeEventListener('mousedown', onClickOutside)
      document.removeEventListener('focusin', onClickOutside)
    }
  }, [])

  // useMemo is load-bearing: this used to be created fresh on every render, so
  // each keystroke got its own debounce timer starting from zero and every one
  // of them fired. It was one query per character, just 500ms late.
  const handleSearchName = useMemo(() => debounce(async (query: string) => {
    if (query !== latestQueryRef.current) return
    if (query === '') return setSearchProfiles([])

    try {
        const result = await searchAccounts(query)
        if (query === latestQueryRef.current) setSearchProfiles(result ?? [])
    } catch (error) {
        console.error(error)
        if (query === latestQueryRef.current) setSearchProfiles([])
    }
  }, 500), [])

  const isPending = userContext?.user?.accountStatus === 'PENDING'

  const goTo = () => {
    if (isPending) return showToast(UPLOAD_BLOCKED_MESSAGE, 'error')
    // `user` is null both before and after the auth check settles, so
    // prompting on null alone showed the login overlay to a signed-in visitor
    // who clicked Upload in the moment before their session loaded. While the
    // check is still in flight, route and let the upload page's own guard
    // decide -- it waits for the same flag.
    if (!userContext?.user && !userContext?.isCheckingUser) return setIsLoginOpen(true)
    router.push('/upload')
  }

  return (
    <header id="TopNav" className="fixed left-0 top-0 z-40 flex h-[60px] w-full items-center border-b border-line bg-surface">
      <div className={`mx-auto flex w-full items-center justify-between gap-4 px-4 `}>

        <Link href="/" className="shrink-0">
          <img className="w-[115px] min-w-[115px] dark:hidden" src="/images/tiktok-logo.png" alt="TikTok" />
          {/* This file has a wide empty margin, so it is drawn larger and cropped. */}
          <span className="hidden h-[34px] w-[115px] items-center justify-center overflow-hidden dark:flex">
            <img className="w-[150px] max-w-none" src="/images/tiktok-logo-white.png" alt="TikTok" />
          </span>
        </Link>

        <div
          role="search"
          aria-label="Site"
          ref={searchRef}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setIsSearchOpen(false)
          }}
          className="relative hidden w-full max-w-[430px] items-center rounded-full bg-surface-subtle focus-within:ring-2 focus-within:ring-ink md:flex"
        >
          <input
            type="text"
            aria-label="Search"
            autoComplete="off"
            onFocus={() => setIsSearchOpen(true)}
            value={searchQuery}
            onChange={(event) => {
              setSearchQuery(event.target.value)
              setIsSearchOpen(true)
              latestQueryRef.current = event.target.value
              handleSearchName(event.target.value)
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing && searchQuery.trim()) {
                setIsSearchOpen(false)
                router.push(`/explore?q=${encodeURIComponent(searchQuery.trim())}`)
              }
            }}
            className="w-full bg-transparent py-2.5 pl-4 text-[15px] text-ink placeholder-ink-soft focus:outline-none"
            placeholder="Search accounts and videos"
          />

          {isSearchOpen && searchQuery.trim() && (searchProfiles.length > 0 || tagSuggestions.length > 0) ? (
            <div className="absolute left-0 top-[52px] z-20 w-full overflow-hidden rounded-xl border border-line bg-surface-elevated py-1 shadow-rail">
              {tagSuggestions.map((tag) => (
                <button
                  key={tag}
                  onClick={() => {
                    clearSearch()
                    router.push(`/explore?q=${encodeURIComponent(`#${tag}`)}`)
                  }}
                  className="flex w-full items-center gap-2.5 px-3 py-2 tt-focus-inset hover:bg-surface-subtle"
                >
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-subtle text-ink-soft">
                    <BsHash size={18} />
                  </span>
                  <span className="truncate text-[15px] font-medium text-ink">#{tag}</span>
                </button>
              ))}
              {searchProfiles.map((profile) => (
                <Link
                  key={profile.id}
                  href={`/profile/${profile?.id}`}
                  onClick={() => setIsSearchOpen(false)}
                  className="flex items-center gap-2.5 px-3 py-2 hover:bg-surface-subtle"
                >
                  <Avatar src={createBucketUrl(profile?.image)} className="h-9 w-9" />
                  <span className="truncate text-[15px] font-medium text-ink">@{profile?.handle}</span>
                </Link>
              ))}
              <button
                onClick={() => {
                  const q = searchQuery.trim()
                  clearSearch()
                  router.push(`/explore?q=${encodeURIComponent(q)}`)
                }}
                className="flex w-full items-center gap-2.5 border-t border-line px-3 py-2.5 text-[14px] font-semibold text-accent-ink hover:bg-surface-subtle"
              >
                <BiSearch size={17} />
                View all results for “{searchQuery.trim()}”
              </button>
            </div>
          ) : null}

          <div className="border-l border-line px-4 py-1">
            <BiSearch className="text-ink-soft" size={22} />
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => goTo()}
            // Not `disabled`: pressing it has to say why.
            aria-disabled={isPending || undefined}
            className="hidden items-center gap-1 rounded-md border border-line px-2.5 py-[7px] text-ink transition-colors hover:bg-surface-subtle aria-disabled:cursor-not-allowed aria-disabled:opacity-50 md:flex"
          >
            <AiOutlinePlus size={20} />
            <span className="text-[15px] font-medium">Upload</span>
          </button>

          <ThemeToggle />

          {!userContext?.user?.id ? (
            <div className="flex items-center gap-2">
              <button
                onClick={() => setIsLoginOpen(true)}
                className="whitespace-nowrap rounded-md bg-accent px-4 py-[7px] text-[15px] font-semibold text-white transition-colors hover:bg-accent-hover md:px-5"
              >
                Log in
              </button>
              <BsThreeDotsVertical aria-hidden="true" className="hidden text-ink md:block" size={22} />
            </div>
          ) : (
            <div
              className="relative"
              ref={menuRef}
              onKeyDown={(event) => {
                if (event.key !== 'Escape' || !showMenu) return
                setShowMenu(false)
                menuButtonRef.current?.focus()
              }}
            >
              <button
                ref={menuButtonRef}
                aria-label="Account menu"
                aria-expanded={showMenu}
                onClick={() => setShowMenu((v) => !v)}
                className="mt-1 rounded-full border border-line"
              >
                <Avatar src={createBucketUrl(userContext?.user?.image || '')} className="h-[35px] w-[35px]" />
              </button>

              {showMenu ? (
                <div className="absolute right-0 top-[46px] w-[160px] overflow-hidden rounded-xl border border-line bg-surface-elevated py-1 text-ink shadow-rail">
                  <button
                    onClick={() => {
                      router.push(`/profile/${userContext?.user?.id}`)
                      setShowMenu(false)
                    }}
                    className="flex w-full items-center gap-2 px-3 py-3 hover:bg-surface-subtle"
                  >
                    <BiUser size={20} />
                    <span className="text-sm font-semibold">Profile</span>
                  </button>
                  <button
                    onClick={async () => {
                      await userContext?.logout()
                      setShowMenu(false)
                    }}
                    className="flex w-full items-center gap-2 border-t border-line px-3 py-3 hover:bg-surface-subtle"
                  >
                    <FiLogOut size={20} />
                    <span className="text-sm font-semibold">Log out</span>
                  </button>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </header>
  )
}

// Rendered inside every page, so without memo each page state change redraws it.
export default memo(TopNav)
