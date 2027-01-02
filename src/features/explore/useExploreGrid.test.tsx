// @vitest-environment happy-dom
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react-dom/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchFeed, fetchPostsByHashtag } from '@/data/posts'
import { searchAll, searchVideos } from '@/data/search'
import type { PostWithProfile } from '@/domain/post'
import useExploreGrid from './useExploreGrid'

vi.mock('@/data/posts', () => ({ fetchFeed: vi.fn(), fetchPostsByHashtag: vi.fn() }))
vi.mock('@/data/search', () => ({ searchAll: vi.fn(), searchVideos: vi.fn() }))
vi.mock('@/data/discovery', () => ({
  fetchTrendingCreators: vi.fn(async () => []),
  fetchTrendingHashtags: vi.fn(async () => []),
}))

const posts = (count: number, prefix = 'post') =>
  Array.from({ length: count }, (_, index) => ({ id: `${prefix}-${index}` }) as PostWithProfile)
const videos = (count: number) => ({ users: [], hashtags: [], videos: posts(count) })

let root: Root
let grid: ReturnType<typeof useExploreGrid>

const Probe = ({ query }: { query: string }) => {
  grid = useExploreGrid(query)
  return null
}

const show = (query: string) => act(async () => root.render(<Probe query={query} />))
/** Types a query and lets the debounce and the request finish. */
const search = async (query: string) => {
  await show(query)
  await act(async () => {
    grid.startSearch(query)
    await vi.advanceTimersByTimeAsync(400)
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  root = createRoot(document.createElement('div'))
})

afterEach(() => {
  act(() => root.unmount())
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

describe('useExploreGrid', () => {
  it('reports a failed search as an error, and can try it again', async () => {
    vi.mocked(searchAll).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(videos(3))
    await search('cafe')
    expect(grid).toMatchObject({ searchError: true, isLoading: false })

    await act(async () => {
      grid.retrySearch()
      await vi.advanceTimersByTimeAsync(400)
    })
    expect(grid.searchError).toBe(false)
    expect(grid.gridPosts).toHaveLength(3)
  })

  it('reports a failed hashtag as an error, and can try it again', async () => {
    vi.mocked(fetchPostsByHashtag).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(posts(2))
    await show('#cafe')
    expect(grid).toMatchObject({ searchError: true, isLoading: false })

    await act(async () => grid.retrySearch())
    expect(grid.searchError).toBe(false)
    expect(grid.gridPosts).toHaveLength(2)
  })

  it('is loading from the moment a search starts, not once typing pauses', async () => {
    await show('cafe')
    act(() => grid.startSearch('cafe'))
    expect(grid.isLoading).toBe(true)
  })

  it('does not load forever on a lone #', async () => {
    vi.mocked(searchAll).mockResolvedValue(videos(1))
    await show('cafe')
    act(() => grid.startSearch('cafe'))
    await search('#')
    expect(grid.isLoading).toBe(false)
  })

  it('keeps the page and offers a retry when loading more fails', async () => {
    vi.mocked(searchAll).mockResolvedValueOnce(videos(12))
    vi.mocked(searchVideos).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(posts(5, 'next'))
    await search('cafe')

    await act(async () => grid.loadMoreGrid())
    expect(grid).toMatchObject({ pagingError: true, hasMoreGrid: true })
    expect(grid.gridPosts).toHaveLength(12)

    await act(async () => grid.loadMoreGrid())
    expect(grid).toMatchObject({ pagingError: false, hasMoreGrid: false })
    expect(grid.gridPosts).toHaveLength(17)
  })

  it('offers nothing more after a first page that came back short', async () => {
    vi.mocked(searchAll).mockResolvedValueOnce(videos(5))
    await search('cafe')
    expect(grid.gridPosts).toHaveLength(5)
    expect(grid.hasMoreGrid).toBe(false)
  })

  // At most two posts an author per page, so a short page is not the last.
  it('the discover grid goes on until a page is empty', async () => {
    vi.mocked(fetchFeed)
      .mockResolvedValueOnce(posts(5))
      .mockResolvedValueOnce(posts(2, 'next'))
      .mockResolvedValueOnce([])
    await show('')
    await act(async () => grid.loadDiscover())
    expect(grid.hasMoreGrid).toBe(true)

    await act(async () => grid.loadMoreGrid())
    expect(grid.gridPosts).toHaveLength(7)
    expect(grid.hasMoreGrid).toBe(true)

    await act(async () => grid.loadMoreGrid())
    expect(grid.hasMoreGrid).toBe(false)
  })
})
