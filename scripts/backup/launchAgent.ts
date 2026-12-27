export interface Agent {
    label: string
    repo: string
    searchPath: string
    backupDir: string
    log: string
    hour: number
}

const xml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const ON_FAILURE = `osascript -e 'display notification "Open backup.log to see why." with title "tiktok-clone: backup failed"'`

/** The file macOS reads to run the backup once a day. */
export const launchAgent = ({ label, repo, searchPath, backupDir, log, hour }: Agent): string => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${xml(label)}</string>
  <key>WorkingDirectory</key><string>${xml(repo)}</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/sh</string>
    <string>-c</string>
    <string>${xml(`date; npm run -s backup || { ${ON_FAILURE}; exit 1; }`)}</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key><string>${xml(searchPath)}</string>
    <key>BACKUP_DIR</key><string>${xml(backupDir)}</string>
  </dict>
  <key>StartCalendarInterval</key>
  <dict><key>Hour</key><integer>${hour}</integer><key>Minute</key><integer>0</integer></dict>
  <key>StandardOutPath</key><string>${xml(log)}</string>
  <key>StandardErrorPath</key><string>${xml(log)}</string>
  <key>Umask</key><integer>63</integer>
</dict>
</plist>
`
