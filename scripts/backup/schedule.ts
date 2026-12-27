/**
 * Runs `npm run backup` every day on this Mac, and shows a notification when it
 * fails. Asleep at that time, the Mac runs it on waking.
 *
 *   npm run backup:schedule               turn it on, and run it once now
 *   npm run backup:schedule -- --remove   turn it off; backups are kept
 */
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, userInfo } from 'node:os'
import path from 'node:path'
import { listBackups } from './dump'
import { launchAgent } from './launchAgent'
import { backupRoot, run } from './run'

const LABEL = 'local.tiktok-clone.backup'
const HOUR = 12
const agentFile = path.join(homedir(), 'Library', 'LaunchAgents', `${LABEL}.plist`)
const session = `gui/${userInfo().uid}`

const isLoaded = () => {
    try {
        run('launchctl', ['print', `${session}/${LABEL}`])
        return true
    } catch {
        return false
    }
}

const main = () => {
    if (isLoaded()) run('launchctl', ['bootout', `${session}/${LABEL}`])
    if (process.argv.includes('--remove')) {
        rmSync(agentFile, { force: true })
        console.log('No longer scheduled.')
        return
    }

    const root = backupRoot()
    // Scheduling something that has never worked would only fail out of sight.
    if (!existsSync(root) || listBackups(readdirSync(root)).length === 0) {
        throw new Error('Run npm run backup once by hand first.')
    }

    mkdirSync(path.dirname(agentFile), { recursive: true })
    writeFileSync(agentFile, launchAgent({
        label: LABEL,
        repo: path.resolve(__dirname, '../..'),
        // launchd starts with a bare PATH: no node, no pg_dump.
        searchPath: process.env.PATH ?? '',
        backupDir: root,
        log: path.join(root, 'backup.log'),
        hour: HOUR,
    }))
    run('plutil', ['-lint', agentFile])
    run('launchctl', ['bootstrap', session, agentFile])
    run('launchctl', ['kickstart', `${session}/${LABEL}`])
    console.log(`Every day at ${HOUR}:00, and once right now. Log: ${path.join(root, 'backup.log')}`)
}

try {
    main()
} catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
}
