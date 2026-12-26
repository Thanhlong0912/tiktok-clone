import { describe, expect, it } from 'vitest'
import { confirmTarget } from './confirmTarget'

const LIVE = 'https://abcdefgh.supabase.co'

describe('confirmTarget', () => {
    it('refuses a hosted project nobody named', () => {
        expect(() => confirmTarget(LIVE, [])).toThrow(/--project=abcdefgh/)
        expect(() => confirmTarget(LIVE, ['--apply'])).toThrow(/"abcdefgh"/)
    })

    it('refuses when another project, or nothing, is named', () => {
        expect(() => confirmTarget(LIVE, ['--project=other'])).toThrow(/different one/)
        expect(() => confirmTarget(LIVE, ['--project='])).toThrow()
    })

    it('goes ahead when the project is named', () => {
        expect(() => confirmTarget(LIVE, ['--project=abcdefgh'])).not.toThrow()
    })

    it('does not ask on a local stack', () => {
        expect(() => confirmTarget('http://127.0.0.1:54321', [])).not.toThrow()
        expect(() => confirmTarget('http://localhost:54321', [])).not.toThrow()
        expect(() => confirmTarget('http://[::1]:54321', [])).not.toThrow()
    })

    it('is not fooled by a hosted name that starts like a local one', () => {
        expect(() => confirmTarget('https://localhost.example.com', [])).toThrow()
    })
})
