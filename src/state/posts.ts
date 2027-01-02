import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import { fetchFeed, fetchPost, fetchUserPosts, fetchViewerState, type FeedKind } from '@/data/posts';
import {
    createFeedSession,
    nextFeedCursor,
    type FeedCursor,
} from '@/domain/feedCursor';
import { PostWithProfile } from '@/domain/post';
import { patchPostInList, setAuthorFollowInList } from '@/domain/engagement';

/**
 * Feed state.
 *
 * Deliberately NOT persisted. The old store wrote the whole 100-post array to
 * localStorage under the shared key 'store' (which every other store also used,
 * so they clobbered each other). Persisting a page of a ranked, cursor
 * paginated feed is worse than useless: the cursor does not survive a reload,
 * and showing a stale ranking is worse than showing a skeleton for 200ms.
 */

const PAGE_SIZE = 8
const USER_PAGE_SIZE = 24

/**
 * For You holds an author's third post back for a later page, so its pages can
 * be short long before the end: only an empty one is the end. Following is a
 * plain list, where a short page is the last.
 */
const mayHaveMore = (kind: FeedKind, count: number) =>
    kind === 'for-you' ? count > 0 : count >= PAGE_SIZE

interface PostStore {
    allPosts: PostWithProfile[];
    postsByUser: PostWithProfile[];
    postById: PostWithProfile | null;
    /**
     * 'missing' is what lets the detail page tell a deleted or bogus permalink
     * apart from one that is still loading -- both used to render postById as
     * null, so a dead link spun forever.
     */
    postByIdStatus: 'idle' | 'loading' | 'ready' | 'missing' | 'error';

    feedKind: FeedKind;
    isFeedLoading: boolean;
    isPageLoading: boolean;
    feedError: boolean;
    /** A page request failed. Distinct from "reached the end" -- see hasMore. */
    pageError: boolean;
    hasMore: boolean;
    hasMoreUserPosts: boolean;
    isUserPageLoading: boolean;
    userPageError: boolean;

    setFeedKind: (kind: FeedKind) => void;
    setAllPosts: () => Promise<void>;
    loadMorePosts: () => Promise<void>;
    retryLoadMore: () => Promise<void>;
    refreshFeed: () => Promise<void>;
    /** Takes a post out of every list. The open post stays until its page closes. */
    removePost: (postId: string) => void;
    /**
     * The same post can be in the feed, on a profile grid and open at once.
     * Every change goes through here so that no copy is left behind.
     */
    patchPost: (postId: string, patch: Partial<PostWithProfile>) => void;
    setAuthorFollowed: (authorId: string, isFollowing: boolean) => void;
    /** Whose likes and follows the loaded posts carry. null is signed out. */
    setViewer: (viewerId: string | null) => void;

    setPostsByUser: (userId: string) => Promise<void>;
    /** The next page of postsByUser. */
    loadMoreUserPosts: () => Promise<void>;
    /** postsByUser is one shared slot; clear it when switching profiles. */
    clearUserPosts: () => void;
    setPostById: (postId: string) => Promise<void>;
}

// Cursor and session live outside the store: they are transport details, not
// render state, and nothing should re-render when they change.
let cursor: FeedCursor | null = null
let session = ''
let startedAt = ''
let inFlight: Promise<void> | null = null

// Each names the newest request of its kind. Switching feed, refreshing or
// opening another post does not cancel the request already in flight, so a
// response is applied only if nothing newer has started since.
let feedGeneration = 0
let userPostsRequest = 0
let postByIdRequest = 0

// undefined until the stored session has been read. Requests made before that
// already carry that session, so the first announcement changes nothing.
let viewer: string | null | undefined
let viewerGeneration = 0
// Taps made while a new viewer's state is loading. They are newer than it.
let tapsWhileLoading: {
    posts: Map<string, Partial<PostWithProfile>>
    authors: Map<string, boolean>
} | null = null

const resetPaging = () => {
    feedGeneration += 1
    inFlight = null
    cursor = null
    session = createFeedSession()
    startedAt = new Date().toISOString()
}

export const usePostStore = create<PostStore>()(
    devtools((set, get) => ({
        allPosts: [],
        postsByUser: [],
        postById: null,
        postByIdStatus: 'idle',

        feedKind: 'for-you',
        isFeedLoading: false,
        isPageLoading: false,
        feedError: false,
        pageError: false,
        hasMore: true,
        hasMoreUserPosts: false,
        isUserPageLoading: false,
        userPageError: false,

        setFeedKind: (kind: FeedKind) => {
            if (get().feedKind === kind) return
            resetPaging()
            set({ feedKind: kind, allPosts: [], hasMore: true, isPageLoading: false, feedError: false, pageError: false })
            void get().setAllPosts()
        },

        setAllPosts: async () => {
            // Already have a page and a live session: nothing to do. This is
            // what stops the feed refetching on every mount.
            if (get().allPosts.length > 0 && session) return

            resetPaging()
            const generation = feedGeneration
            set({ isFeedLoading: true, isPageLoading: false, feedError: false, pageError: false, hasMore: true })

            try {
                const posts = await fetchFeed(get().feedKind, null, session, PAGE_SIZE)
                if (generation !== feedGeneration) return

                cursor = nextFeedCursor(null, session, posts, startedAt)
                set({
                    allPosts: posts,
                    isFeedLoading: false,
                    hasMore: mayHaveMore(get().feedKind, posts.length),
                })
            } catch (error) {
                console.error(error)
                if (generation !== feedGeneration) return
                set({ isFeedLoading: false, feedError: true })
            }
        },

        loadMorePosts: async () => {
            const state = get()
            if (!state.hasMore || state.isPageLoading || state.isFeedLoading) return
            // Coalesce: the scroll handler can fire several times before the
            // first request lands.
            if (inFlight) return inFlight

            const generation = feedGeneration
            set({ isPageLoading: true, pageError: false })

            inFlight = (async () => {
                try {
                    const posts = await fetchFeed(state.feedKind, cursor, session, PAGE_SIZE)
                    if (generation !== feedGeneration) return

                    if (posts.length < 1) {
                        set({ isPageLoading: false, hasMore: false })
                        return
                    }

                    cursor = nextFeedCursor(cursor, session, posts, startedAt)

                    // get_feed dedups server-side via feed_seen, but the
                    // following feed is a plain keyset -- guard both.
                    const existing: Record<string, boolean> = {}
                    get().allPosts.forEach((post) => {
                        existing[post.id] = true
                    })
                    const fresh = posts.filter((post) => !existing[post.id])

                    set({
                        allPosts: get().allPosts.concat(fresh),
                        isPageLoading: false,
                        hasMore: mayHaveMore(state.feedKind, posts.length),
                    })
                } catch (error) {
                    console.error(error)
                    if (generation !== feedGeneration) return
                    // hasMore is cleared so the scroll handler stops re-firing
                    // the same failing request on every scroll event, and
                    // pageError distinguishes this from a genuine end of feed
                    // so the UI can offer a retry instead of "all caught up".
                    set({ isPageLoading: false, hasMore: false, pageError: true })
                } finally {
                    if (generation === feedGeneration) inFlight = null
                }
            })()

            return inFlight
        },

        retryLoadMore: async () => {
            set({ hasMore: true, pageError: false })
            await get().loadMorePosts()
        },

        refreshFeed: async () => {
            resetPaging()
            set({ allPosts: [], hasMore: true, isPageLoading: false, feedError: false, pageError: false })
            await get().setAllPosts()
        },

        removePost: (postId: string) => {
            const isKept = (post: PostWithProfile) => post.id !== postId
            set({
                allPosts: get().allPosts.filter(isKept),
                postsByUser: get().postsByUser.filter(isKept),
            })
        },

        patchPost: (postId: string, patch: Partial<PostWithProfile>) => {
            const { allPosts, postsByUser, postById } = get()
            const isOpen = postById?.id === postId
            const authorId = (isOpen
                ? postById
                : allPosts.concat(postsByUser).find((post) => post.id === postId)
            )?.user_id

            tapsWhileLoading?.posts.set(postId, { ...tapsWhileLoading.posts.get(postId), ...patch })
            set({
                allPosts: patchPostInList(allPosts, postId, patch),
                postsByUser: patchPostInList(postsByUser, postId, patch),
                postById: isOpen ? { ...postById, ...patch } : postById,
            })

            if (patch.is_following !== undefined && authorId) {
                get().setAuthorFollowed(authorId, patch.is_following)
            }
        },

        setAuthorFollowed: (authorId: string, isFollowing: boolean) => {
            const { allPosts, postsByUser, postById } = get()

            tapsWhileLoading?.authors.set(authorId, isFollowing)
            set({
                allPosts: setAuthorFollowInList(allPosts, authorId, isFollowing),
                postsByUser: setAuthorFollowInList(postsByUser, authorId, isFollowing),
                postById: postById && setAuthorFollowInList([postById], authorId, isFollowing)[0],
            })
        },

        setViewer: (viewerId: string | null) => {
            if (viewerId === viewer) return
            const isFirst = viewer === undefined
            viewer = viewerId
            if (isFirst) return

            const generation = ++viewerGeneration
            const taps = { posts: new Map(), authors: new Map() }
            tapsWhileLoading = null

            const updateAll = (update: (post: PostWithProfile) => PostWithProfile) => {
                const { allPosts, postsByUser, postById } = get()
                set({
                    allPosts: allPosts.map(update),
                    postsByUser: postsByUser.map(update),
                    postById: postById && update(postById),
                })
            }

            updateAll((post) => ({
                ...post,
                is_liked: false,
                is_saved: false,
                is_reposted: false,
                is_following: false,
            }))

            // A feed that belongs to the previous viewer starts over; one that
            // is merely on screen keeps its place and is brought up to date.
            if (get().feedKind === 'following' || get().isFeedLoading) {
                if (!viewerId) set({ feedKind: 'for-you' })
                void get().refreshFeed()
            } else if (get().isPageLoading) {
                feedGeneration += 1
                inFlight = null
                set({ isPageLoading: false })
                void get().loadMorePosts()
            }

            const { allPosts, postsByUser, postById } = get()
            const posts = allPosts.concat(postsByUser, postById ?? [])
            if (!viewerId || posts.length < 1) return

            tapsWhileLoading = taps
            const unique = (ids: string[]) => Array.from(new Set(ids))

            fetchViewerState(
                viewerId,
                unique(posts.map((post) => post.id)),
                unique(posts.map((post) => post.user_id))
            )
                .then(({ engagement, followedIds }) => {
                    if (generation !== viewerGeneration) return
                    const requested = new Set(posts.map((post) => post.id))

                    updateAll((post) => requested.has(post.id) ? {
                        ...post,
                        ...engagement.get(post.id),
                        is_following: followedIds.has(post.user_id),
                        ...taps.posts.get(post.id),
                        ...(taps.authors.has(post.user_id)
                            ? { is_following: taps.authors.get(post.user_id) }
                            : {}),
                    } : post)
                })
                .catch((error) => console.error(error))
                .finally(() => {
                    if (generation === viewerGeneration) tapsWhileLoading = null
                })
        },

        setPostsByUser: async (userId: string) => {
            const request = ++userPostsRequest
            const askedAs = viewerGeneration
            const result = await fetchUserPosts(userId, 'posts', null, USER_PAGE_SIZE)
            if (request !== userPostsRequest) return
            if (askedAs !== viewerGeneration) return get().setPostsByUser(userId)
            set({
                postsByUser: result,
                hasMoreUserPosts: result.length >= USER_PAGE_SIZE,
                isUserPageLoading: false,
                userPageError: false,
            });
        },

        loadMoreUserPosts: async () => {
            const { postsByUser, hasMoreUserPosts, isUserPageLoading } = get()
            const last = postsByUser[postsByUser.length - 1]
            if (!last || !hasMoreUserPosts || isUserPageLoading) return

            // Not a new request number: a first page asked for since makes this
            // one out of date, not the other way round.
            const request = userPostsRequest
            const askedAs = viewerGeneration
            const isStale = () => request !== userPostsRequest || askedAs !== viewerGeneration
            set({ isUserPageLoading: true, userPageError: false })

            try {
                const page = await fetchUserPosts(last.user_id, 'posts', { ts: last.created_at, id: last.id }, USER_PAGE_SIZE)
                if (isStale()) return
                const known = new Set(get().postsByUser.map((post) => post.id))
                set({
                    postsByUser: get().postsByUser.concat(page.filter((post) => !known.has(post.id))),
                    hasMoreUserPosts: page.length >= USER_PAGE_SIZE,
                })
            } catch (error) {
                console.error(error)
                if (!isStale()) set({ userPageError: true })
            } finally {
                if (request === userPostsRequest) set({ isUserPageLoading: false })
            }
        },

        clearUserPosts: () => {
            // An answer still on its way belongs to the profile being left.
            userPostsRequest += 1
            set({ postsByUser: [], hasMoreUserPosts: false, isUserPageLoading: false, userPageError: false })
        },

        setPostById: async (postId: string) => {
            // Show the copy we already have while the fresh one loads. Anything
            // else is cleared: without this the previous post stayed on screen
            // while the new one loaded.
            const request = ++postByIdRequest
            const askedAs = viewerGeneration
            const local =
                get().allPosts.filter((post) => post.id === postId)[0] ??
                get().postsByUser.filter((post) => post.id === postId)[0] ??
                null

            set({ postById: local, postByIdStatus: 'loading' })

            try {
                const result = await fetchPost(postId)
                if (request !== postByIdRequest) return
                if (askedAs !== viewerGeneration) return get().setPostById(postId)
                set({
                    postById: result,
                    postByIdStatus: result ? 'ready' : 'missing',
                })
            } catch (error) {
                console.error(error)
                if (request !== postByIdRequest) return
                // Not 'missing': the post may be fine, and trying again can work.
                set({ postByIdStatus: 'error' })
            }
        },
    }))
)
