// @vitest-environment happy-dom
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react-dom/test-utils'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { showToast } from '@/browser/toast'
import { createComment, deleteComment, fetchPostComments } from '@/data/comments'
import CommentThread from './CommentThread'

vi.mock('@/data/comments', () => ({
  COMMENT_PAGE_SIZE: 20,
  REPLY_PAGE_SIZE: 10,
  createComment: vi.fn(),
  deleteComment: vi.fn(),
  fetchCommentReplies: vi.fn(),
  fetchPostComments: vi.fn(),
  likeComment: vi.fn(),
  unlikeComment: vi.fn(),
}))
vi.mock('@/browser/toast', () => ({ showToast: vi.fn() }))
vi.mock('@/state/session', () => ({ useUser: () => ({ user: { id: 'me' }, isCheckingUser: false }) }))
vi.mock('@/state/ui', () => ({ useGeneralStore: () => vi.fn() }))
vi.mock('@/data/storage/mediaUrl', () => ({ createBucketUrl: (key: string) => key }))
vi.mock('@/features/post/CaptionText', () => ({ default: ({ text }: { text: string }) => <p>{text}</p> }))

const mine = {
  id: 'c1', post_id: 'p', parent_id: null, user_id: 'me', text: 'hello', created_at: '2027-01-01T00:00:00Z',
  like_count: 0, reply_count: 2, is_liked: false, is_author_liked: false, is_post_author: false,
  profile: { user_id: 'me', name: 'Me', image: '', handle: 'me' },
}

let root: Root
let host: HTMLDivElement
const button = (name: string) =>
  Array.from(host.querySelectorAll('button')).find(
    (element) => element.getAttribute('aria-label') === name || element.textContent === name
  )
const press = (name: string) => act(async () => { button(name)!.click() })

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.mocked(fetchPostComments).mockResolvedValue([mine])
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => root.render(<CommentThread postId="p" />))
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
})

const write = async (text: string) => {
  const input = host.querySelector('input')!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  return input
}

it('a comment that was posted is not called failed when the list cannot be read again', async () => {
  vi.mocked(createComment).mockResolvedValueOnce()
  vi.mocked(fetchPostComments).mockRejectedValueOnce(new Error('offline'))
  const input = await write('nice')
  await press('Post')

  expect(createComment).toHaveBeenCalledWith('me', 'p', 'nice', null)
  expect(showToast).not.toHaveBeenCalledWith('Could not post your comment', 'error')
  // Cleared, so pressing Post again does not send it twice.
  expect(input.value).toBe('')
})

it('a comment that failed stays in the box', async () => {
  vi.mocked(createComment).mockRejectedValueOnce(new Error('refused'))
  const input = await write('nice')
  await press('Post')
  expect(showToast).toHaveBeenCalledWith('Could not post your comment', 'error')
  expect(input.value).toBe('nice')
})

it('deleting a comment takes a second press', async () => {
  await press('Delete comment')
  expect(deleteComment).not.toHaveBeenCalled()
  await press('Cancel')
  await press('Delete comment')
  await press('Confirm deleting this comment')
  expect(deleteComment).toHaveBeenCalledWith('c1')
  expect(host.textContent).not.toContain('hello')
})
