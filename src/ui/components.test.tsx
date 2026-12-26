// @vitest-environment happy-dom
import type { ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react-dom/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { showToast } from '@/browser/toast'
import AsyncContent from './AsyncContent'
import Avatar from './Avatar'
import Button from './Button'
import LoadMore from './LoadMore'
import ModalShell from './ModalShell'
import Tabs, { nextTabIndex, TabPanel } from './Tabs'
import TextField, { focusField } from './TextField'
import ToastHost, { toastDuration } from './Toast'

let root: Root
let host: HTMLElement

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  document.body.innerHTML = ''
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const render = (node: ReactNode) => act(() => root.render(node))
const get = <T extends HTMLElement = HTMLElement>(selector: string) => host.querySelector<T>(selector)!
const press = (key: string, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init })
  act(() => void (document.activeElement ?? document.body).dispatchEvent(event))
  return event
}

describe('ModalShell', () => {
  const Page = ({ isOpen, onClose = () => {}, isInnerOpen = false, onInnerClose = () => {} }: {
    isOpen: boolean
    onClose?: () => void
    isInnerOpen?: boolean
    onInnerClose?: () => void
  }) => (
    <>
      <button id="opener">Open</button>
      <ModalShell isOpen={isOpen} label="Outer" onClose={onClose}>
        <button id="first">First</button>
        <button id="last">Last</button>
      </ModalShell>
      <ModalShell isOpen={isInnerOpen} label="Inner" onClose={onInnerClose}>
        <button id="inner">Inner</button>
      </ModalShell>
    </>
  )

  it('takes focus when it opens and gives it back when it closes', () => {
    render(<Page isOpen={false} />)
    get('#opener').focus()

    render(<Page isOpen />)
    expect(document.activeElement).toBe(get('#first'))

    render(<Page isOpen={false} />)
    expect(document.activeElement).toBe(get('#opener'))
  })

  it('starts on the element marked data-autofocus', () => {
    render(
      <ModalShell isOpen label="Form" onClose={() => {}}>
        <button>Close</button>
        <input data-autofocus="" />
      </ModalShell>
    )
    expect(document.activeElement).toBe(get('input'))
  })

  it('keeps Tab inside, from either end and after focus was lost', () => {
    render(<Page isOpen />)

    press('Tab', { shiftKey: true })
    expect(document.activeElement).toBe(get('#last'))
    press('Tab')
    expect(document.activeElement).toBe(get('#first'))

    get('#first').blur()
    expect(document.activeElement).toBe(document.body)
    press('Tab')
    expect(document.activeElement).toBe(get('#first'))
  })

  it('does not move focus when the parent renders with a new onClose', () => {
    render(<Page isOpen onClose={() => {}} />)
    get('#last').focus()
    render(<Page isOpen onClose={() => {}} />)
    expect(document.activeElement).toBe(get('#last'))
  })

  it('closes only the top dialog on Escape', () => {
    const onClose = vi.fn()
    const onInnerClose = vi.fn(() => root.render(<Page isOpen onClose={onClose} />))
    render(<Page isOpen onClose={onClose} />)
    render(<Page isOpen onClose={onClose} isInnerOpen onInnerClose={onInnerClose} />)

    press('Escape')
    expect(onInnerClose).toHaveBeenCalledTimes(1)
    expect(onClose).not.toHaveBeenCalled()

    press('Escape')
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('leaves Escape to a control that has already handled it', () => {
    const onClose = vi.fn()
    render(
      <ModalShell isOpen label="Comments" onClose={onClose}>
        <input onKeyDown={(event) => event.preventDefault()} />
      </ModalShell>
    )
    press('Escape')
    expect(onClose).not.toHaveBeenCalled()
  })

  it('locks the page scroll until the last dialog has closed', () => {
    document.body.style.overflow = 'auto'
    render(<Page isOpen isInnerOpen />)
    expect(document.body.style.overflow).toBe('hidden')
    render(<Page isOpen isInnerOpen={false} />)
    expect(document.body.style.overflow).toBe('hidden')
    render(<Page isOpen={false} />)
    expect(document.body.style.overflow).toBe('auto')
  })
})

describe('Tabs', () => {
  const items = [
    { id: 'top', label: 'Top' },
    { id: 'users', label: 'Accounts' },
    { id: 'videos', label: 'Videos' },
  ] as const

  it('knows which tab each key moves to', () => {
    expect(nextTabIndex('ArrowRight', 2, 3)).toBe(0)
    expect(nextTabIndex('ArrowLeft', 0, 3)).toBe(2)
    expect(nextTabIndex('Home', 2, 3)).toBe(0)
    expect(nextTabIndex('End', 0, 3)).toBe(2)
    expect(nextTabIndex('a', 1, 3)).toBe(-1)
  })

  it('moves focus with the arrows and opens only when pressed', () => {
    const onChange = vi.fn()
    render(<Tabs id="results" label="Results" items={items} value="top" onChange={onChange} />)
    const [top, users] = Array.from(host.querySelectorAll<HTMLElement>('[role="tab"]'))

    expect([top.tabIndex, users.tabIndex]).toEqual([0, -1])
    top.focus()
    press('ArrowRight')
    expect(document.activeElement).toBe(users)
    expect(onChange).not.toHaveBeenCalled()

    act(() => users.click())
    expect(onChange).toHaveBeenCalledWith('users')
    act(() => top.click())
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('names its panel after the open tab', () => {
    render(
      <>
        <Tabs id="results" label="Results" items={items} value="users" onChange={() => {}} />
        <TabPanel id="results" value="users">Rows</TabPanel>
      </>
    )
    const tab = get('[aria-selected="true"]')
    const panel = get('[role="tabpanel"]')
    expect(tab.getAttribute('aria-controls')).toBe(panel.id)
    expect(panel.getAttribute('aria-labelledby')).toBe(tab.id)
  })
})

describe('AsyncContent', () => {
  const show = (state: { isLoading?: boolean; hasError?: boolean; isEmpty?: boolean }, onRetry = () => {}) =>
    render(
      <AsyncContent
        isLoading={Boolean(state.isLoading)}
        skeleton={<i>skeleton</i>}
        loadingLabel="Loading videos"
        error={state.hasError ? { title: 'Could not load videos.', onRetry } : null}
        isEmpty={state.isEmpty}
        empty={<i>empty</i>}
        loadedLabel="3 videos"
      >
        <i>content</i>
      </AsyncContent>
    )

  it('shows one state at a time and announces it', () => {
    show({ isLoading: true, isEmpty: true })
    expect(get('i').textContent).toBe('skeleton')
    expect(get('[aria-busy]').getAttribute('aria-busy')).toBe('true')
    expect(get('[role="status"]').textContent).toBe('Loading videos')

    show({ isEmpty: true })
    expect(get('i').textContent).toBe('empty')

    show({})
    expect(get('i').textContent).toBe('content')
    expect(get('[role="status"]').textContent).toBe('3 videos')
  })

  it('shows a failure as a failure even when the list is empty', () => {
    const onRetry = vi.fn()
    show({ hasError: true, isEmpty: true }, onRetry)
    expect(get('[role="alert"]').textContent).toContain('Could not load videos.')
    expect(host.querySelector('i')).toBeNull()
    act(() => get('button').click())
    expect(onRetry).toHaveBeenCalledTimes(1)
  })
})

describe('Button', () => {
  it('ignores clicks while loading but keeps its name and focus', () => {
    const onClick = vi.fn()
    render(<Button onClick={onClick}>Save</Button>)
    get('button').focus()
    render(<Button onClick={onClick} isLoading>Save</Button>)

    act(() => get('button').click())
    expect(onClick).not.toHaveBeenCalled()
    expect(get('button').textContent).toBe('Save')
    expect(document.activeElement).toBe(get('button'))
  })

  it('does not submit a form twice', () => {
    const onSubmit = vi.fn((event: { preventDefault: () => void }) => event.preventDefault())
    render(<form onSubmit={onSubmit}><Button type="submit" isLoading>Log in</Button></form>)
    act(() => get('button').click())
    expect(onSubmit).not.toHaveBeenCalled()
  })
})

describe('LoadMore', () => {
  const show = (props: Partial<Parameters<typeof LoadMore>[0]>) =>
    render(<LoadMore hasMore isLoading={false} onLoadMore={() => {}} {...props} />)

  it('offers a retry when a page fails', () => {
    const onLoadMore = vi.fn()
    show({ hasError: true, onLoadMore })
    expect(get('[role="alert"]')).not.toBeNull()
    expect(get('button').textContent).toBe('Try again')
    act(() => get('button').click())
    expect(onLoadMore).toHaveBeenCalledTimes(1)
  })

  it('moves focus to the end message when the last page takes the button away', () => {
    show({})
    get('button').focus()
    act(() => get('button').click())
    show({ isLoading: true })
    show({ hasMore: false })
    expect(document.activeElement?.textContent).toBe('That is everything.')
  })

  it('says nothing about the end of a list that never had a second page', () => {
    show({ hasMore: false })
    expect(host.textContent).toBe('')
  })
})

describe('Avatar', () => {
  // happy-dom never loads images, and reports every one as finished and empty.
  const imageIs = (complete: boolean) =>
    vi.spyOn(HTMLImageElement.prototype, 'complete', 'get').mockReturnValue(complete)

  afterEach(() => vi.restoreAllMocks())

  it('falls back when the picture failed before React was there to notice', () => {
    imageIs(true)
    render(<Avatar src="https://example.test/a.jpg" />)
    expect(host.querySelector('img')).toBeNull()
  })

  it('falls back when the picture is missing or fails, and tries a new one', () => {
    imageIs(false)
    render(<Avatar src="" alt="Jane" />)
    expect(get('[role="img"]').getAttribute('aria-label')).toBe('Jane')

    render(<Avatar src="https://example.test/a.jpg" />)
    act(() => void get('img').dispatchEvent(new Event('error')))
    expect(host.querySelector('img')).toBeNull()

    render(<Avatar src="https://example.test/b.jpg" />)
    expect(get<HTMLImageElement>('img').src).toBe('https://example.test/b.jpg')
  })
})

describe('TextField', () => {
  it('ties the label, the error and the hint to the input', () => {
    render(<TextField label="Email" name="email" value="" onChange={() => {}} error="Required" hint="Work email" />)
    const input = get('input')
    const describedBy = input.getAttribute('aria-describedby')!.split(' ')

    expect(get<HTMLLabelElement>('label').htmlFor).toBe(input.id)
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(describedBy.map((id) => document.getElementById(id)?.textContent)).toEqual(['Required', 'Work email'])
  })

  it('says nothing about an error when there is none', () => {
    render(<TextField label="Email" name="email" value="" onChange={() => {}} />)
    expect(get('input').hasAttribute('aria-invalid')).toBe(false)
    expect(get('input').hasAttribute('aria-describedby')).toBe(false)
  })

  it('can be focused by name', () => {
    render(<form><TextField label="Email" name="email" value="" onChange={() => {}} /></form>)
    focusField(get<HTMLFormElement>('form'), 'email')
    expect(document.activeElement).toBe(get('input'))
  })
})

describe('ToastHost', () => {
  it('has its live region ready before the first message', () => {
    render(<ToastHost />)
    expect(get('[role="status"]').textContent).toBe('')
    act(() => showToast('Link copied'))
    expect(get('[role="status"]').textContent).toBe('Link copied')
  })

  it('keeps a failure up longer than a success', () => {
    vi.useFakeTimers()
    render(<ToastHost />)
    act(() => {
      showToast('Saved')
      showToast('Could not save', 'error')
    })
    act(() => void vi.advanceTimersByTime(3000))
    expect(get('[role="status"]').textContent).toBe('Could not save')
    act(() => void vi.advanceTimersByTime(2500))
    expect(get('[role="status"]').textContent).toBe('')
    expect(toastDuration({ kind: 'info', message: 'x'.repeat(500) })).toBe(8000)
  })
})
