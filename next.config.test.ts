import { expect, it } from 'vitest'
import config from './next.config.js'

// Next only waits for the preview tags for crawlers it knows by name. Any other
// gets them after <head>, where it does not look, and the link shows no card.
it.each([
  'Zalo/1.0',
  'Mozilla/5.0 (compatible; TelegramBot)',
  'Viber/13',
  'Line/1.0',
  'facebookexternalhit/1.1',
])('sends the link preview inside <head> to %s', (agent) => {
  expect(config.htmlLimitedBots?.test(agent)).toBe(true)
})
