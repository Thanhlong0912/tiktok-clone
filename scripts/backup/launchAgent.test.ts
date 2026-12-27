import { expect, it } from 'vitest'
import { launchAgent } from './launchAgent'

it('keeps shell operators and odd folder names from breaking the file', () => {
    const file = launchAgent({
        label: 'x', repo: '/a & b/<c>', searchPath: '/bin', backupDir: '/d', log: '/d/log', hour: 12,
    })
    expect(file).toContain('<string>/a &amp; b/&lt;c&gt;</string>')
    expect(file).toContain('<key>Hour</key><integer>12</integer>')
    expect(file.replace(/&(amp|lt|gt);/g, '')).not.toContain('&')
})
