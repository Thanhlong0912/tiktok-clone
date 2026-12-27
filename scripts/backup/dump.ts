/** The parts of a backup that need no database, so they can be tested. */

/** COPY writes one row per line, up to a line holding only "\." */
export const countRows = (sql: string): Record<string, number> => {
    const counts: Record<string, number> = {}
    let table: string | null = null

    for (const line of sql.split('\n')) {
        if (table === null) {
            const start = /^COPY (\S+) \(.*\) FROM stdin;$/.exec(line)
            if (start) {
                table = start[1]
                counts[table] = 0
            }
        } else if (line === '\\.') {
            table = null
        } else {
            counts[table] += 1
        }
    }

    if (table !== null) throw new Error(`The dump ends in the middle of ${table}.`)
    return counts
}

/** Tables a working database cannot be without. */
const NEVER_EMPTY = ['auth.users', 'auth.identities', 'public.profiles', 'public.posts']

/** A backup nobody can sign in to, or without posts, is not a backup. */
export const missingData = (counts: Record<string, number>): string[] =>
    NEVER_EMPTY.filter((table) => !counts[table])

/** One folder per run, named so that they sort by time: 20261226T151725Z. */
export const backupName = (date: Date): string =>
    date.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '')

const BACKUP_NAME = /^\d{8}T\d{6}Z$/

export const listBackups = (names: string[]): string[] =>
    names.filter((name) => BACKUP_NAME.test(name)).sort()

/** Past the newest `keep`. Anything not named like a backup is left alone. */
export const expiredBackups = (names: string[], keep: number): string[] =>
    listBackups(names).slice(0, -keep)

/**
 * Settings for pg_dump and psql. In the environment rather than on the command
 * line, where every program on the machine can read the password.
 */
export const connectionEnv = (connection: string): Record<string, string> => {
    const url = new URL(connection)
    if (!/^postgres(ql)?:$/.test(url.protocol)) {
        throw new Error('The database address must start with postgresql://')
    }
    return {
        PGHOST: url.hostname,
        PGPORT: url.port || '5432',
        PGUSER: decodeURIComponent(url.username),
        PGPASSWORD: decodeURIComponent(url.password),
        PGDATABASE: url.pathname.slice(1) || 'postgres',
        PGSSLMODE: url.searchParams.get('sslmode') ?? 'require',
    }
}
