import { spawnSync } from 'node:child_process'
import { homedir } from 'node:os'
import path from 'node:path'

/** Outside the repo, which is public: a backup holds emails and password hashes. */
export const backupRoot = (): string =>
    process.env.BACKUP_DIR || path.join(homedir(), 'Backups', 'tiktok-clone')

export const requireEnv = (name: string): string => {
    const value = process.env[name]
    if (!value) throw new Error(`Missing required environment variable ${name}`)
    return value
}

/** Runs a program to the end and returns what it printed. Throws if it failed. */
export const run = (
    command: string,
    args: string[],
    { env = {}, input }: { env?: Record<string, string>; input?: string } = {}
): string => {
    const result = spawnSync(command, args, {
        env: { ...process.env, ...env },
        input,
        encoding: 'utf8',
        maxBuffer: 1024 ** 3,
    })
    if (result.error) throw result.error
    if (result.status !== 0) {
        throw new Error(`${command} failed:\n${result.stderr.trim().slice(-2000)}`)
    }
    return result.stdout
}

export const sql = (env: Record<string, string>, args: string[], input?: string): string =>
    run('psql', ['-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1', ...args], {
        env: { PGOPTIONS: '-c client_min_messages=warning', ...env },
        input,
    }).trim()
