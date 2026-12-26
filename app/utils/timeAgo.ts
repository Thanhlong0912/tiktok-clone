const MINUTE = 60
const DAY = 86400
const DAYS_PER_MONTH = 146097 / 4800

/** "3 hours ago". Words and rounding are moment's fromNow(), without its 19 kB. */
export function timeAgo(date: string | number | Date, now: number = Date.now()): string {
  const elapsed = (now - new Date(date).getTime()) / 1000
  if (Number.isNaN(elapsed)) return ''

  const text = describe(Math.abs(elapsed))
  return elapsed < 0 ? `in ${text}` : `${text} ago`
}

function describe(elapsed: number): string {
  const seconds = Math.round(elapsed)
  const minutes = Math.round(elapsed / MINUTE)
  const hours = Math.round(elapsed / 3600)
  const days = Math.round(elapsed / DAY)
  const months = Math.round(elapsed / DAY / DAYS_PER_MONTH)
  const years = Math.round(elapsed / DAY / DAYS_PER_MONTH / 12)

  if (seconds < 45) return 'a few seconds'
  if (minutes <= 1) return 'a minute'
  if (minutes < 45) return `${minutes} minutes`
  if (hours <= 1) return 'an hour'
  if (hours < 22) return `${hours} hours`
  if (days <= 1) return 'a day'
  if (days < 26) return `${days} days`
  if (months <= 1) return 'a month'
  if (months < 11) return `${months} months`
  if (years <= 1) return 'a year'
  return `${years} years`
}
