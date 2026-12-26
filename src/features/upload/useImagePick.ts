import { useEffect, useState } from 'react'
import { MAX_IMAGE_UPLOAD_COUNT } from '@/domain/postMedia'
import type { FieldError } from '@/ui/fieldError'

/** The photos being posted, the one on show, and the music under them. */
export default function useImagePick(setError: (error: FieldError | null) => void) {
  const [imageFiles, setImageFiles] = useState<File[]>([])
  const [imageDisplays, setImageDisplays] = useState<string[]>([])
  const [previewImageIndex, setPreviewImageIndex] = useState<number>(0)
  const [audioFile, setAudioFile] = useState<File | null>(null)
  const [audioDisplay, setAudioDisplay] = useState<string>('')

  useEffect(() => {
    return () => {
      imageDisplays.forEach((imageUrl) => URL.revokeObjectURL(imageUrl))
    }
  }, [imageDisplays])

  useEffect(() => {
    return () => {
      if (audioDisplay) URL.revokeObjectURL(audioDisplay)
    }
  }, [audioDisplay])

  const applyImageFiles = (selectedFiles: File[]) => {
    if (selectedFiles.length > MAX_IMAGE_UPLOAD_COUNT) {
      setError({ type: 'File', message: `You can upload up to ${MAX_IMAGE_UPLOAD_COUNT} images` })
      return
    }

    const validImages = selectedFiles.filter((file) => file.type.startsWith('image/'))
    if (validImages.length !== selectedFiles.length) {
      setError({ type: 'File', message: 'Only image files are supported' })
      return
    }

    setImageDisplays(validImages.map((file) => URL.createObjectURL(file)))
    setImageFiles(validImages)
    setPreviewImageIndex(0)
    setError(null)
  }

  const showPreviewImage = (step: 1 | -1) => {
    const count = imageDisplays.length
    if (count < 1) return
    setPreviewImageIndex((current) => (current + step + count) % count)
  }

  const applyAudioFile = (file: File) => {
    if (!file.type.startsWith('audio/')) {
      setError({ type: 'File', message: 'Only audio files are supported for music' })
      return
    }

    setAudioDisplay(URL.createObjectURL(file))
    setAudioFile(file)
    setError(null)
  }

  const clearImages = () => {
    setImageDisplays([])
    setImageFiles([])
    setPreviewImageIndex(0)
  }

  const clearAudio = () => {
    setAudioFile(null)
    setAudioDisplay('')
  }

  return {
    imageFiles,
    imageDisplays,
    previewImageIndex,
    setPreviewImageIndex,
    audioFile,
    audioDisplay,
    applyImageFiles,
    showPreviewImage,
    applyAudioFile,
    clearImages,
    clearAudio,
  }
}
