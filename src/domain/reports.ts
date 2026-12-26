export type ReportReason =
  | 'spam'
  | 'nudity'
  | 'violence'
  | 'hate'
  | 'harassment'
  | 'misinformation'
  | 'ip'
  | 'other'

export const REPORT_REASONS: Array<{ value: ReportReason; label: string }> = [
  { value: 'spam', label: 'Spam or scam' },
  { value: 'nudity', label: 'Nudity or sexual content' },
  { value: 'violence', label: 'Violence or dangerous acts' },
  { value: 'hate', label: 'Hate speech or symbols' },
  { value: 'harassment', label: 'Harassment or bullying' },
  { value: 'misinformation', label: 'Misinformation' },
  { value: 'ip', label: 'Intellectual property' },
  { value: 'other', label: 'Something else' },
]
