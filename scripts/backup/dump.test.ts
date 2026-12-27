import { describe, expect, it } from 'vitest'
import { backupName, connectionEnv, countRows, expiredBackups, missingData } from './dump'

const table = (name: string, rows: string[]) =>
    [`COPY ${name} (id, text) FROM stdin;`, ...rows, '\\.', ''].join('\n')

describe('countRows', () => {
    it('counts each table, empty ones included', () => {
        const dump = table('auth.users', ['1\ta', '2\tb']) + table('public.posts', []) + 'SELECT 1;\n'
        expect(countRows(dump)).toEqual({ 'auth.users': 2, 'public.posts': 0 })
    })

    it('is not fooled by a post that looks like a dump', () => {
        const dump = table('public.posts', ['1\tCOPY public.fake (id) FROM stdin;', '2\t\\\\.'])
        expect(countRows(dump)).toEqual({ 'public.posts': 2 })
    })

    it('refuses a dump that was cut off', () => {
        expect(() => countRows('COPY public.posts (id) FROM stdin;\n1')).toThrow('public.posts')
    })
})

it('names the tables a backup cannot be without', () => {
    expect(missingData({ 'auth.users': 1, 'auth.identities': 1, 'public.profiles': 1, 'public.posts': 0 }))
        .toEqual(['public.posts'])
    expect(missingData({})).toHaveLength(4)
})

it('expires the oldest backups and nothing else', () => {
    const newest = backupName(new Date('2026-12-26T15:17:25.261Z'))
    expect(newest).toBe('20261226T151725Z')
    expect(expiredBackups([newest, 'media', '20261224T000000Z', '20261225T000000Z', 'notes.txt'], 2))
        .toEqual(['20261224T000000Z'])
    expect(expiredBackups([newest], 2)).toEqual([])
})

it('takes a connection string apart', () => {
    expect(connectionEnv('postgresql://postgres.ref:p%40ss@pooler.test:5432/postgres')).toMatchObject({
        PGHOST: 'pooler.test', PGUSER: 'postgres.ref', PGPASSWORD: 'p@ss', PGDATABASE: 'postgres',
    })
    expect(() => connectionEnv('https://x.test')).toThrow('postgresql://')
})
