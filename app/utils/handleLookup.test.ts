import { beforeEach, describe, expect, it, vi } from 'vitest'

const queries: string[][] = []
vi.mock('@/libs/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        in: async (_column: string, ids: string[]) => {
          queries.push(ids)
          return { data: ids.map((id) => ({ user_id: id, handle: `h-${id}` })), error: null }
        },
      }),
    }),
  },
}))

import { getHandles, peekHandle } from './handleLookup'

beforeEach(() => { queries.length = 0 })

describe('getHandles', () => {
  it('sends calls made together as one query', async () => {
    const [a, b] = await Promise.all([getHandles(['a']), getHandles(['b', 'a'])])
    expect(queries).toEqual([['a', 'b']])
    expect([a, b]).toEqual([{ a: 'h-a' }, { b: 'h-b', a: 'h-a' }])
  })

  it('does not ask again for an id that is already on its way', async () => {
    const page = getHandles(['c', 'd'])
    await Promise.resolve()
    expect(queries).toHaveLength(1)

    expect(await getHandles(['c'])).toEqual({ c: 'h-c' })
    await page
    expect(queries).toHaveLength(1)
  })

  it('makes a known handle readable without waiting', async () => {
    expect(peekHandle('e')).toBe('')
    await getHandles(['e'])
    expect(peekHandle('e')).toBe('h-e')
  })
})
