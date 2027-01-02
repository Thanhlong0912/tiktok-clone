import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { linkError, UPLOAD_BLOCKED_MESSAGE } from './accountStatus'

describe('linkError', () => {
  it('says nothing about a link that worked, or no link', () => {
    expect(linkError('')).toBeNull()
    expect(linkError('#access_token=a&type=magiclink')).toBeNull()
  })

  it('tells an expired or used link from a broken one', () => {
    expect(linkError('#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid'))
      .toMatch(/expired or has already been used/)
    expect(linkError('#error=server_error&error_code=unexpected_failure')).toMatch(/not valid/)
  })
})

it('refuses an upload with the words the database uses', () => {
  const sql = readFileSync('supabase/migrations/0023_email_verification.sql', 'utf8')
  expect(sql).toContain(UPLOAD_BLOCKED_MESSAGE)
})
