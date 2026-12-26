/**
 * What the app accepts for upload. The media bucket enforces the same list and
 * the same size, so change supabase/migrations with this file.
 */

export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024
export const MAX_UPLOAD_LABEL = '50 MB'

export const CAPTION_TYPE = 'text/vtt'

const RULES = {
  video: {
    types: ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-m4v'],
    wrongType: 'Use an MP4, WebM or MOV video',
    tooBig: `Videos must be smaller than ${MAX_UPLOAD_LABEL}`,
  },
  image: {
    types: ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'],
    wrongType: 'Use JPG, PNG, WebP, GIF or AVIF images',
    tooBig: `Each image must be smaller than ${MAX_UPLOAD_LABEL}`,
  },
  audio: {
    types: [
      'audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/aac',
      'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/webm',
    ],
    wrongType: 'Use an MP3, M4A, AAC, WAV or OGG file for music',
    tooBig: `Music must be smaller than ${MAX_UPLOAD_LABEL}`,
  },
}

export type UploadKind = keyof typeof RULES

/** For a file input. Naming the types also makes an iPhone convert HEIC to JPEG. */
export const acceptFor = (kind: UploadKind) => RULES[kind].types.join(',')

export const ALLOWED_UPLOAD_TYPES = [
  ...RULES.video.types,
  ...RULES.image.types,
  ...RULES.audio.types,
  CAPTION_TYPE,
]

/** Why this file cannot be uploaded, or null when it can. */
export const uploadFileError = (
  kind: UploadKind,
  file: { type: string; size: number }
): string | null => {
  const rule = RULES[kind]
  if (!rule.types.includes(file.type)) return rule.wrongType
  if (file.size > MAX_UPLOAD_BYTES) return rule.tooBig
  return null
}
