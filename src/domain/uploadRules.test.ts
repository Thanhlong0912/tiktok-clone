import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ALLOWED_UPLOAD_TYPES, MAX_UPLOAD_BYTES, acceptFor, uploadFileError } from './uploadRules'

describe('uploadFileError', () => {
  it('accepts what a phone or a browser produces', () => {
    expect(uploadFileError('video', { type: 'video/quicktime', size: 1 })).toBeNull()
    expect(uploadFileError('image', { type: 'image/jpeg', size: 1 })).toBeNull()
    expect(uploadFileError('audio', { type: 'audio/mpeg', size: 1 })).toBeNull()
  })

  it('refuses types the bucket refuses', () => {
    expect(uploadFileError('image', { type: 'image/svg+xml', size: 1 })).toMatch(/JPG/)
    expect(uploadFileError('image', { type: 'image/heic', size: 1 })).toMatch(/JPG/)
    expect(uploadFileError('video', { type: '', size: 1 })).toMatch(/MP4/)
    expect(uploadFileError('video', { type: 'image/png', size: 1 })).toMatch(/MP4/)
  })

  it('refuses one byte over the limit, and not the limit itself', () => {
    expect(uploadFileError('video', { type: 'video/mp4', size: MAX_UPLOAD_BYTES })).toBeNull()
    expect(uploadFileError('video', { type: 'video/mp4', size: MAX_UPLOAD_BYTES + 1 })).toMatch(/50 MB/)
  })

  it('lists exact types for the file picker', () => {
    expect(acceptFor('image')).toContain('image/jpeg,')
    expect(acceptFor('image')).not.toContain('*')
  })
})

// A file the app accepts and the bucket refuses fails after the whole upload.
it('matches the limits in the migration', () => {
  const sql = readFileSync('supabase/migrations/0021_media_bucket_limits.sql', 'utf8')
  const types = sql.match(/allowed_mime_types = array\[([^\]]+)\]/)?.[1].match(/[a-z]+\/[a-z0-9-]+/g)

  expect(types).toEqual(ALLOWED_UPLOAD_TYPES)
  expect(sql).toContain(`file_size_limit = ${MAX_UPLOAD_BYTES},`)
})
