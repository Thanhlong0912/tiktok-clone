import {
  hasVttExtension,
  isWebVtt,
  MAX_CAPTION_FILE_BYTES,
  MAX_CAPTION_FILE_LABEL,
} from '@/domain/captionFile'

/**
 * Why a subtitle file cannot be used, or null when it can.
 *
 * Subtitles are checked by content, not just by name: an .srt renamed to
 * .vtt uploads fine and then renders zero cues, which is impossible for the
 * creator to diagnose after the fact.
 */
export default async function subtitleFileError(file: File): Promise<string | null> {
  if (!hasVttExtension(file.name)) return 'Subtitles must be a WebVTT (.vtt) file'
  if (file.size > MAX_CAPTION_FILE_BYTES) return `Subtitles must be smaller than ${MAX_CAPTION_FILE_LABEL}`
  if (!isWebVtt(await file.text())) {
    return 'That file does not start with WEBVTT. Convert it to WebVTT first.'
  }
  return null
}
