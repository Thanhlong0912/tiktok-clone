import { expect, it } from 'vitest'
import { describeReports } from './moderation'

it('says how many reports and why', () => {
  expect(describeReports({ report_count: 1, reasons: ['spam'] })).toBe('1 report: Spam or scam')
  expect(describeReports({ report_count: 3, reasons: ['hate', 'ip'] }))
    .toBe('3 reports: Hate speech or symbols, Intellectual property')
})
