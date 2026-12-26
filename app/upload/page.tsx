"use client"

import { useRouter } from 'next/navigation'
import React, { useEffect, useRef, useState } from 'react'
import { AiOutlineCheckCircle } from "react-icons/ai"
import { BiImageAdd, BiLoaderCircle, BiSolidCloudUpload, BiVideoPlus, BiVolumeFull, BiVolumeMute } from "react-icons/bi"
import { ImMusic } from "react-icons/im"
import { IoChevronBack, IoChevronForward } from "react-icons/io5"
import { MdOutlineClosedCaption } from "react-icons/md"
import { PiKnifeLight } from 'react-icons/pi'
import ImageSlideshow from '../components/ImageSlideshow'
import CaptionComposer from '../components/upload/CaptionComposer'
import ThumbnailStrip from '../components/upload/ThumbnailStrip'
import { useUser } from '../context/user'
import useCreatePost, { UnconfirmedPostError, type UnconfirmedPost } from '../hooks/useCreatePost'
import UploadLayout from '../layouts/UploadLayout'
import { UploadError } from '../types'
import {
    hasVttExtension,
    isWebVtt,
    MAX_CAPTION_FILE_BYTES,
    MAX_CAPTION_FILE_LABEL,
} from '../utils/captionFile'
import { captureVideoFrame, readVideoMetadata, type VideoMetadata } from '../utils/posterFrame'
import { MAX_IMAGE_UPLOAD_COUNT, UploadPostMedia } from '../utils/postMedia'
import { showToast } from '../utils/toast'

type UploadMode = 'video' | 'images'

const MAX_VIDEO_SIZE_BYTES = 200 * 1024 * 1024
const MAX_VIDEO_SIZE_LABEL = '200 MB'
const MAX_VIDEO_DURATION_MS = 10 * 60 * 1000
const MAX_VIDEO_DURATION_LABEL = '10 minutes'

// Frames offered as cover options, as a fraction of the clip.
const COVER_FRACTIONS = [0.05, 0.25, 0.5, 0.75, 0.95]

const Upload = () => {
    const contextUser = useUser()
    const router = useRouter()

    let [uploadMode, setUploadMode] = useState<UploadMode>('video');
    let [videoDisplay, setVideoDisplay] = useState<string>('');
    let [imageDisplays, setImageDisplays] = useState<string[]>([]);
    let [caption, setCaption] = useState<string>('');
    let [videoFile, setVideoFile] = useState<File | null>(null);
    let [imageFiles, setImageFiles] = useState<File[]>([]);
    let [audioFile, setAudioFile] = useState<File | null>(null);
    let [audioDisplay, setAudioDisplay] = useState<string>('');
    const [captionsFile, setCaptionsFile] = useState<File | null>(null);
    let [error, setError] = useState<UploadError | null>(null);
    let [isUploading, setIsUploading] = useState<boolean>(false);
    let [uploadProgress, setUploadProgress] = useState<number>(0);
    let [isDraggingOver, setIsDraggingOver] = useState<boolean>(false);
    const [videoMeta, setVideoMeta] = useState<VideoMetadata | null>(null);
    const [isVideoTooLong, setIsVideoTooLong] = useState<boolean>(false);
    const [coverOptions, setCoverOptions] = useState<Array<{ file: File; url: string }>>([]);
    const [coverIndex, setCoverIndex] = useState<number>(0);
    const [isPreparingCover, setIsPreparingCover] = useState<boolean>(false);
    const [isPreviewMuted, setIsPreviewMuted] = useState<boolean>(true);
    const [previewImageIndex, setPreviewImageIndex] = useState<number>(0);
    const videoPreviewRef = useRef<HTMLVideoElement | null>(null)
    // True until the duration is known. Posting before that skipped the limit.
    const [isReadingVideo, setIsReadingVideo] = useState<boolean>(false);
    // Names the current pick. Reading a file takes a while, and by the time it
    // is done the creator may have changed or discarded it.
    const videoPickRef = useRef<number>(0)
    // A publish that lost its connection, and the pick it was made from. Trying
    // again with the same pick checks for that post before making another.
    const unconfirmedRef = useRef<{ pick: File | File[]; post: UnconfirmedPost } | null>(null)

    // Waits for the auth check to settle. `user` is null both before and after
    // it, so redirecting on null alone bounced a signed-in visitor straight
    // back to the feed whenever /upload was opened directly -- a deep link, a
    // bookmark or a hard refresh -- because the session had not loaded yet.
    const isCheckingUser = contextUser?.isCheckingUser ?? true

    useEffect(() => {
        if (isCheckingUser) return
        if (!contextUser?.user) router.push('/')
    }, [contextUser, isCheckingUser, router])

    useEffect(() => {
        return () => {
            if (videoDisplay) {
                URL.revokeObjectURL(videoDisplay)
            }
        }
    }, [videoDisplay])

    useEffect(() => {
        return () => {
            imageDisplays.forEach((imageUrl) => URL.revokeObjectURL(imageUrl))
        }
    }, [imageDisplays])

    useEffect(() => {
        return () => {
            if (audioDisplay) {
                URL.revokeObjectURL(audioDisplay)
            }
        }
    }, [audioDisplay])

    const applyVideoFile = async (file: File) => {
        if (!file.type.startsWith('video/')) {
            setError({ type: 'File', message: 'Only video files are supported' })
            return
        }

        // The limit and the message used to disagree: this rejected anything
        // over 50 MB while telling the user the cap was 2 GB.
        if (file.size > MAX_VIDEO_SIZE_BYTES) {
            setError({ type: 'File', message: `Videos must be smaller than ${MAX_VIDEO_SIZE_LABEL}` })
            return
        }

        setIsPreviewMuted(true)
        setVideoDisplay(URL.createObjectURL(file))
        setVideoFile(file)
        setError(null)
        setIsVideoTooLong(false)
        setVideoMeta(null)
        setIsReadingVideo(true)

        // Duration was never checked, despite the drop zone promising a limit.
        const pick = ++videoPickRef.current
        const meta = await readVideoMetadata(file)
        if (pick !== videoPickRef.current) return
        setIsReadingVideo(false)
        if (meta && meta.durationMs > MAX_VIDEO_DURATION_MS) {
            // Recorded in state, not just as an error message. validate() clears
            // `error` before re-checking and only ever looked at file presence,
            // so an over-length video showed the warning and then posted anyway.
            setIsVideoTooLong(true)
            setError({ type: 'File', message: `Videos must be shorter than ${MAX_VIDEO_DURATION_LABEL}` })
            return
        }
        setVideoMeta(meta)

        await buildCoverOptions(file, meta, pick)
    }

    /**
     * Browsers prohibit unmuted autoplay. Keep the preview clean and autoplay
     * muted, then use this explicit creator gesture to enable the source audio.
     */
    const togglePreviewSound = () => {
        const video = videoPreviewRef.current
        const shouldMute = !isPreviewMuted

        setIsPreviewMuted(shouldMute)
        if (!video) return

        video.muted = shouldMute
        if (!shouldMute) {
            video.volume = 1
            video.play().catch(() => {
                video.muted = true
                setIsPreviewMuted(true)
            })
        }
    }

    /**
     * Pre-renders a few candidate cover frames so the creator can pick one.
     * Without a cover, every grid tile has to download video bytes to paint
     * its first frame.
     */
    const buildCoverOptions = async (file: File, meta: VideoMetadata | null, pick: number) => {
        setIsPreparingCover(true)
        coverOptions.forEach((option) => URL.revokeObjectURL(option.url))
        setCoverOptions([])
        setCoverIndex(0)

        try {
            const durationSeconds = (meta?.durationMs ?? 0) / 1000
            const times = durationSeconds > 0
                ? COVER_FRACTIONS.map((fraction) => durationSeconds * fraction)
                : [0]

            const frames: Array<{ file: File; url: string }> = []
            for (const time of times) {
                const capture = await captureVideoFrame(file, time)
                if (pick !== videoPickRef.current) {
                    frames.forEach((frame) => URL.revokeObjectURL(frame.url))
                    return
                }
                if (capture) {
                    frames.push({ file: capture.file, url: URL.createObjectURL(capture.file) })
                } else if (frames.length < 1) {
                    // This file cannot be drawn. Post waits for the covers, and
                    // each further attempt can take 10 seconds to give up.
                    break
                }
            }

            setCoverOptions(frames)
        } catch (error) {
            // A missing cover degrades the thumbnail; it must not block posting.
            console.error(error)
        } finally {
            if (pick === videoPickRef.current) setIsPreparingCover(false)
        }
    }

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

    const onDropZoneDragOver = (event: React.DragEvent<HTMLElement>) => {
        event.preventDefault()
        setIsDraggingOver(true)
    }

    const onDropZoneDragLeave = () => setIsDraggingOver(false)

    const onDropZoneDrop = (event: React.DragEvent<HTMLElement>) => {
        event.preventDefault()
        setIsDraggingOver(false)

        const droppedFiles = Array.from(event.dataTransfer.files || [])
        if (droppedFiles.length < 1) return

        if (uploadMode === 'video') {
            applyVideoFile(droppedFiles[0])
        } else {
            applyImageFiles(droppedFiles)
        }
    }

    const onVideoChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const files = event.target.files;

        if (files && files.length > 0) {
            applyVideoFile(files[0])
        }

        event.target.value = ''
    }

    const onImagesChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const selectedFiles = Array.from(event.target.files || [])

        if (selectedFiles.length < 1) {
            event.target.value = ''
            return
        }

        applyImageFiles(selectedFiles)
        event.target.value = ''
    }

    const onAudioChange = (event: React.ChangeEvent<HTMLInputElement>) => {
        const files = event.target.files

        if (!files || files.length < 1) {
            event.target.value = ''
            return
        }

        const file = files[0]
        if (!file.type.startsWith('audio/')) {
            setError({ type: 'File', message: 'Only audio files are supported for music' })
            event.target.value = ''
            return
        }

        setAudioDisplay((previous) => {
            if (previous) {
                URL.revokeObjectURL(previous)
            }
            return URL.createObjectURL(file)
        })
        setAudioFile(file)
        setError(null)
        event.target.value = ''
    }

    /**
     * Subtitles are checked by content, not just by name: an .srt renamed to
     * .vtt uploads fine and then renders zero cues, which is impossible for the
     * creator to diagnose after the fact.
     */
    const onCaptionsChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const files = event.target.files

        if (!files || files.length < 1) {
            event.target.value = ''
            return
        }

        const file = files[0]
        event.target.value = ''

        if (!hasVttExtension(file.name)) {
            setError({ type: 'File', message: 'Subtitles must be a WebVTT (.vtt) file' })
            return
        }

        if (file.size > MAX_CAPTION_FILE_BYTES) {
            setError({ type: 'File', message: `Subtitles must be smaller than ${MAX_CAPTION_FILE_LABEL}` })
            return
        }

        if (!isWebVtt(await file.text())) {
            setError({ type: 'File', message: 'That file does not start with WEBVTT. Convert it to WebVTT first.' })
            return
        }

        setCaptionsFile(file)
        setError(null)
    }

    const forgetVideoPick = () => {
        videoPickRef.current += 1
        setIsReadingVideo(false)
        setIsPreparingCover(false)
    }

    const discard = () => {
        forgetVideoPick()
        // Object urls and cover frames were left behind here, so discarding and
        // re-picking leaked a blob per attempt and could post the previous
        // clip's cover with the new video.
        if (videoDisplay) URL.revokeObjectURL(videoDisplay)
        imageDisplays.forEach((imageUrl) => URL.revokeObjectURL(imageUrl))
        if (audioDisplay) URL.revokeObjectURL(audioDisplay)
        coverOptions.forEach((option) => URL.revokeObjectURL(option.url))

        setVideoDisplay('')
        setVideoFile(null)
        setVideoMeta(null)
        setIsVideoTooLong(false)
        setIsPreviewMuted(true)
        setCoverOptions([])
        setCoverIndex(0)
        setImageDisplays([])
        setImageFiles([])
        setPreviewImageIndex(0)
        setAudioFile(null)
        setAudioDisplay('')
        setCaptionsFile(null)
        setCaption('')
        setError(null)
    }

    const clearVideo = () => {
        forgetVideoPick()
        // Subtitles are timed to one video and mean nothing on the next.
        setCaptionsFile(null)
        setVideoDisplay('')
        setVideoFile(null)
        setVideoMeta(null)
        setIsVideoTooLong(false)
        setIsPreviewMuted(true)
        // Object URLs for the cover thumbnails leak until revoked.
        coverOptions.forEach((option) => URL.revokeObjectURL(option.url))
        setCoverOptions([])
        setCoverIndex(0)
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

    const validate = () => {
        setError(null)
        let isError = false

        if (uploadMode === 'video' && !videoFile) {
            setError({ type: 'File', message: 'A video is required'})
            isError = true
        } else if (uploadMode === 'video' && isVideoTooLong) {
            setError({ type: 'File', message: `Videos must be shorter than ${MAX_VIDEO_DURATION_LABEL}`})
            isError = true
        } else if (uploadMode === 'images' && imageFiles.length < 1) {
            setError({ type: 'File', message: 'At least 1 image is required'})
            isError = true
        } else if (uploadMode === 'images' && imageFiles.length > MAX_IMAGE_UPLOAD_COUNT) {
            setError({ type: 'File', message: `You can upload up to ${MAX_IMAGE_UPLOAD_COUNT} images`})
            isError = true
        } else if (!caption.trim()) {
            setError({ type: 'caption', message: 'A caption is required'})
            isError = true
        }
        return isError
    }

    const createNewPost = async () => {
        let isError = validate()
        if (isError) return
        if (!contextUser?.user) return

        const media: UploadPostMedia | null = uploadMode === 'video'
            ? videoFile ? { type: 'video', file: videoFile } : null
            : { type: 'images', files: imageFiles, audioFile }

        if (!media) return
        const pick = media.type === 'video' ? media.file : media.files
        const unconfirmed = unconfirmedRef.current
        setIsUploading(true)
        setUploadProgress(0)

        try {
            const { captionsAttached } = await useCreatePost(
                media,
                contextUser?.user?.id,
                caption.trim(),
                setUploadProgress,
                {
                    poster: uploadMode === 'video' ? coverOptions[coverIndex]?.file ?? null : null,
                    metadata: uploadMode === 'video' ? videoMeta : null,
                    captions: uploadMode === 'video' ? captionsFile : null,
                    unconfirmed: unconfirmed?.pick === pick ? unconfirmed.post : null,
                }
            )
            // The post is live either way -- only the subtitle attach can fail
            // on its own, and that must not read as a failed upload.
            showToast(
                captionsAttached
                    ? 'Your post is live!'
                    : 'Your post is live, but the subtitles could not be attached.',
                captionsAttached ? 'success' : 'error'
            )
            router.push(`/profile/${contextUser?.user?.id}`)
        } catch (error) {
            console.error(error)
            if (error instanceof UnconfirmedPostError) {
                unconfirmedRef.current = { pick, post: error.post }
                showToast('Connection lost. Press Post again to check whether your post went through.', 'error')
            } else {
                showToast('Upload failed. Please try again.', 'error')
            }
        } finally {
            // Was set false only on the happy path AFTER router.push, so a
            // throw from the navigation left the button spinning forever.
            setIsUploading(false)
        }
    }

    const modeTitle = uploadMode === 'video' ? 'Upload video' : 'Upload images'
    const modeSubtitle = uploadMode === 'video'
        ? 'Post a video to your account'
        : 'Post 1 to 10 images in show mode'

  // Held back rather than rendered behind the redirect: a logged-out visitor
  // used to be bounced before the form ever painted, and that should not
  // regress into a flash of the composer now that the redirect waits.
  if (isCheckingUser) {
    return (
      <UploadLayout>
        <div className="flex w-full items-center justify-center py-24">
          <div className="h-10 w-10 animate-spin rounded-full border-b-2 border-tiktok" />
        </div>
      </UploadLayout>
    )
  }

  return (
    <>
      <UploadLayout>
            <main className="my-6 w-full rounded-2xl border border-line bg-surface-elevated p-4 shadow-rail sm:my-8 sm:p-6 lg:p-8">
                <div className="border-b border-line pb-6">
                    <h1 className="text-[24px] font-bold tracking-tight text-ink">{modeTitle}</h1>
                    <h2 className="mt-1 text-[15px] text-ink-soft">{modeSubtitle}</h2>
                </div>

                <div className="mt-5 grid w-full grid-cols-2 rounded-xl border border-line bg-surface-subtle p-1 sm:inline-grid sm:w-auto">
                    <button
                        type="button"
                        onClick={() => {
                            setUploadMode('video')
                            setError(null)
                        }}
                        className={`flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors ${
                            uploadMode === 'video'
                                ? 'bg-surface-elevated text-tiktok shadow-sm'
                                : 'text-ink-soft hover:text-ink'
                        }`}
                    >
                        <BiVideoPlus size="18" />
                        Video
                    </button>
                    <button
                        type="button"
                        onClick={() => {
                            setUploadMode('images')
                            setError(null)
                        }}
                        className={`flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors ${
                            uploadMode === 'images'
                                ? 'bg-surface-elevated text-tiktok shadow-sm'
                                : 'text-ink-soft hover:text-ink'
                        }`}
                    >
                        <BiImageAdd size="18" />
                        Images
                    </button>
                </div>

                <div className="mt-7 gap-8 lg:grid lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start">

                    {uploadMode === 'video' ? (
                        !videoDisplay ?
                            <label
                                htmlFor="videoInput"
                                onDragOver={onDropZoneDragOver}
                                onDragLeave={onDropZoneDragLeave}
                                onDrop={onDropZoneDrop}
                                className={`
                                    md:mx-0
                                    mx-auto
                                    mt-4
                                    mb-6
                                    flex
                                    flex-col
                                    items-center
                                    justify-center
                                    w-full
                                    max-w-[260px]
                                    min-h-[470px]
                                    text-center
                                    p-6
                                    border
                                    border-dashed
                                    rounded-[28px]
                                    bg-surface-elevated
                                    shadow-rail
                                    transition-colors
                                    hover:bg-surface-subtle
                                    cursor-pointer
                                    ${isDraggingOver ? 'border-tiktok bg-surface-subtle' : 'border-line'}
                                `}
                            >
                                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-tiktok/10 text-tiktok">
                                    <BiSolidCloudUpload size="30" />
                                </span>
                                <p className="mt-5 text-[17px] font-semibold text-ink">Select a video</p>
                                <p className="mt-1.5 text-[13px] text-ink-soft">Drag and drop it here, or browse your files.</p>
                                <div className="mt-10 space-y-1 text-[13px] text-ink-soft">
                                    <p>MP4, WebM, MOV</p>
                                    <p>Up to 10 minutes · 200 MB</p>
                                </div>
                                {/*
                                  A <span>, not a second <label htmlFor="videoInput">
                                  nested inside the first: nesting two labels for
                                  the same input is invalid HTML and made some
                                  browsers open the file picker twice. The outer
                                  label already forwards the click.
                                */}
                                <span
                                    className="mt-8 w-full rounded-lg bg-tiktok px-3 py-2.5 text-center text-[15px] font-semibold text-white"
                                >
                                    Select file
                                </span>
                                <input
                                    type="file"
                                    id="videoInput"
                                    onChange={onVideoChange}
                                    hidden
                                    accept="video/*"
                                />
                            </label>
                        :
                            <aside className="mx-auto w-full max-w-[260px] lg:mx-0 lg:sticky lg:top-[84px]">
                                <div className="relative aspect-[473/990] w-full shadow-[0_22px_52px_rgba(22,24,35,0.3)]">
                                    {isUploading ? (
                                    <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/65 px-8 backdrop-blur-[2px]">
                                        <div className="mx-auto flex items-center justify-center gap-1">
                                            <BiLoaderCircle className="animate-spin" color="#F12B56" size={30} />
                                            <div className="text-white font-bold">Uploading {uploadProgress}%</div>
                                        </div>
                                        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/25">
                                            <div className="h-full bg-tiktok transition-[width]" style={{ width: `${uploadProgress}%` }} />
                                        </div>
                                    </div>
                                ) : null}

                                    <div className="absolute inset-x-[3.2%] bottom-[3.1%] top-[3.1%] z-10 overflow-hidden rounded-[28px] bg-black">
                                        <video
                                            ref={videoPreviewRef}
                                            autoPlay
                                            loop
                                            playsInline
                                            muted={isPreviewMuted}
                                            preload="metadata"
                                            className="h-full w-full object-cover"
                                            src={videoDisplay}
                                        />
                                    </div>
                                    <img
                                        className="pointer-events-none absolute inset-0 z-20 h-full w-full object-contain"
                                        src="/images/mobile-case.png"
                                        alt=""
                                    />
                                </div>

                                <div className="mt-3 flex w-full items-center justify-between gap-3 rounded-xl border border-line bg-surface-elevated p-3 shadow-sm">
                                    <div className="flex items-center truncate text-ink">
                                        <AiOutlineCheckCircle size="16" className="min-w-[16px]"/>
                                        <p className="text-[11px] pl-1 truncate text-ellipsis">{videoFile?.name}</p>
                                    </div>
                                    <button
                                        type="button"
                                        onClick={togglePreviewSound}
                                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ink-soft transition-colors hover:bg-surface-subtle hover:text-tiktok"
                                        aria-label={isPreviewMuted ? 'Turn preview sound on' : 'Turn preview sound off'}
                                        aria-pressed={!isPreviewMuted}
                                    >
                                        {isPreviewMuted ? <BiVolumeMute size="18" /> : <BiVolumeFull size="18" />}
                                    </button>
                                    <button onClick={() => clearVideo()} className="shrink-0 text-[12px] font-semibold text-tiktok hover:text-tiktok-hover">
                                        Change
                                    </button>
                                </div>

                                {/* Cover picker. The captured frame is stored as
                                    posts.poster_key so grids and the feed paint
                                    without downloading video bytes. */}
                                <div className="mt-4 rounded-xl border border-line bg-surface-elevated p-3 shadow-sm">
                                    <p className="text-[13px] font-semibold text-ink">Choose cover</p>
                                    {isPreparingCover ? (
                                        <div className="mt-2 flex items-center gap-2 text-[12px] text-ink-soft">
                                            <BiLoaderCircle className="animate-spin" size={14} />
                                            Generating covers...
                                        </div>
                                    ) : coverOptions.length > 0 ? (
                                        <ThumbnailStrip
                                            thumbnails={coverOptions.map((option) => option.url)}
                                            selectedIndex={coverIndex}
                                            onSelect={setCoverIndex}
                                            labelPrefix="Use cover"
                                        />
                                    ) : (
                                        <p className="mt-2 text-[12px] text-ink-soft">
                                            Couldn&apos;t generate a cover for this file. Your post will still upload.
                                        </p>
                                    )}
                                </div>
                            </aside>
                    ) : (
                        imageDisplays.length < 1 ?
                            <label
                                htmlFor="imageInput"
                                onDragOver={onDropZoneDragOver}
                                onDragLeave={onDropZoneDragLeave}
                                onDrop={onDropZoneDrop}
                                className={`
                                    md:mx-0
                                    mx-auto
                                    mt-4
                                    mb-6
                                    flex
                                    flex-col
                                    items-center
                                    justify-center
                                    w-full
                                    max-w-[260px]
                                    min-h-[470px]
                                    text-center
                                    p-6
                                    border
                                    border-dashed
                                    rounded-[28px]
                                    bg-surface-elevated
                                    shadow-rail
                                    transition-colors
                                    hover:bg-surface-subtle
                                    cursor-pointer
                                    ${isDraggingOver ? 'border-tiktok bg-surface-subtle' : 'border-line'}
                                `}
                            >
                                <span className="flex h-14 w-14 items-center justify-center rounded-full bg-tiktok/10 text-tiktok">
                                    <BiSolidCloudUpload size="30" />
                                </span>
                                <p className="mt-5 text-[17px] font-semibold text-ink">Select images</p>
                                <p className="mt-1.5 text-[13px] text-ink-soft">Choose up to 10 photos for a slideshow.</p>
                                <div className="mt-10 space-y-1 text-[13px] text-ink-soft">
                                    <p>JPG, PNG, WEBP</p>
                                    <p>Portrait or landscape</p>
                                </div>
                                {/* Same nested-label fix as the video drop zone above. */}
                                <span
                                    className="mt-8 w-full rounded-lg bg-tiktok px-3 py-2.5 text-center text-[15px] font-semibold text-white"
                                >
                                    Select images
                                </span>
                                <input
                                    type="file"
                                    id="imageInput"
                                    onChange={onImagesChange}
                                    hidden
                                    multiple
                                    accept="image/*"
                                />
                            </label>
                        :
                            <aside className="mx-auto w-full max-w-[260px] lg:mx-0 lg:sticky lg:top-[84px]">
                                <div className="relative aspect-[473/990] w-full shadow-[0_22px_52px_rgba(22,24,35,0.3)]">
                                    {isUploading ? (
                                    <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-black/65 px-8 backdrop-blur-[2px]">
                                        <div className="mx-auto flex items-center justify-center gap-1">
                                            <BiLoaderCircle className="animate-spin" color="#F12B56" size={30} />
                                            <div className="text-white font-bold">Uploading {uploadProgress}%</div>
                                        </div>
                                        <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/25">
                                            <div className="h-full bg-tiktok transition-[width]" style={{ width: `${uploadProgress}%` }} />
                                        </div>
                                    </div>
                                ) : null}

                                    <div className="absolute inset-x-[3.2%] bottom-[3.1%] top-[3.1%] z-10 overflow-hidden rounded-[28px] bg-black">
                                        <ImageSlideshow
                                            imageUrls={imageDisplays}
                                            audioUrl={audioDisplay}
                                            className="h-full w-full"
                                            imageClassName="object-cover"
                                            altPrefix="Upload preview image"
                                            showControls={false}
                                            showDots={false}
                                            activeIndex={previewImageIndex}
                                            onActiveIndexChange={setPreviewImageIndex}
                                        />
                                        {imageDisplays.length > 1 ? (
                                            <>
                                                <span className="pointer-events-none absolute right-3 top-8 z-10 rounded-full bg-black/50 px-2 py-0.5 text-[11px] font-semibold text-white">
                                                    {previewImageIndex + 1}/{imageDisplays.length}
                                                </span>
                                                <button
                                                    type="button"
                                                    onClick={() => showPreviewImage(-1)}
                                                    className="absolute left-2 top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-sm transition-colors hover:bg-black/60"
                                                    aria-label="Previous image"
                                                >
                                                    <IoChevronBack size={18} />
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => showPreviewImage(1)}
                                                    className="absolute right-2 top-1/2 z-10 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur-sm transition-colors hover:bg-black/60"
                                                    aria-label="Next image"
                                                >
                                                    <IoChevronForward size={18} />
                                                </button>
                                            </>
                                        ) : null}
                                    </div>
                                    <img
                                        className="pointer-events-none absolute inset-0 z-20 h-full w-full object-contain"
                                        src="/images/mobile-case.png"
                                        alt=""
                                    />
                                </div>

                                <div className="mt-3 flex w-full items-center justify-between gap-3 rounded-xl border border-line bg-surface-elevated p-3 shadow-sm">
                                    <div className="flex items-center truncate text-ink">
                                        <AiOutlineCheckCircle size="16" className="min-w-[16px]"/>
                                        <p className="text-[11px] pl-1 truncate text-ellipsis">
                                            {imageFiles.length} {imageFiles.length === 1 ? 'image' : 'images'} selected
                                        </p>
                                    </div>
                                    <button onClick={() => clearImages()} className="shrink-0 text-[12px] font-semibold text-tiktok hover:text-tiktok-hover">
                                        Change
                                    </button>
                                </div>

                                {imageDisplays.length > 1 ? (
                                    <div className="mt-4 rounded-xl border border-line bg-surface-elevated p-3 shadow-sm">
                                        <p className="text-[13px] font-semibold text-ink">Images</p>
                                        <ThumbnailStrip
                                            thumbnails={imageDisplays}
                                            selectedIndex={previewImageIndex}
                                            onSelect={setPreviewImageIndex}
                                            labelPrefix="Show image"
                                        />
                                    </div>
                                ) : null}
                            </aside>
                    )}


                    <section className="mt-8 min-w-0 lg:mt-0">
                        <div className="flex flex-col gap-4 rounded-xl border border-line bg-surface-subtle p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                            <div className="flex min-w-0 gap-3">
                                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-elevated text-tiktok shadow-sm">
                                    <PiKnifeLight size="19"/>
                                </span>
                                <div>
                                    <div className="mb-1.5 text-[15px] font-semibold text-ink">
                                        {uploadMode === 'video' ? 'Divide videos and edit' : 'Show mode preview'}
                                    </div>
                                    <div className="text-[13px] text-ink-soft">
                                        {uploadMode === 'video'
                                            ? 'You can quickly divide videos into multiple parts, remove redundant parts and turn landscape videos into portrait videos'
                                            : 'Images play as a clickable show, with vertical and horizontal photos fitted inside the viewer'}
                                    </div>
                                </div>
                            </div>
                            <div className="rounded-full bg-surface-elevated px-3 py-1.5 text-[12px] font-medium text-ink-soft shadow-sm">
                                Preview
                            </div>
                        </div>

                        {uploadMode === 'images' ? (
                            <div className="mt-5">
                                <div className="mb-1 text-[15px] text-ink">Music</div>
                                {audioFile ? (
                                    <div className="flex items-center justify-between rounded-md border border-line p-2.5">
                                        <div className="flex min-w-0 items-center gap-2">
                                            <ImMusic className="min-w-[18px] text-tiktok" size="18" />
                                            <span className="truncate text-[13px] text-ink">{audioFile.name}</span>
                                        </div>
                                        <button
                                            onClick={clearAudio}
                                            className="ml-2 text-[13px] font-semibold text-tiktok"
                                        >
                                            Remove
                                        </button>
                                    </div>
                                ) : (
                                    <label
                                        htmlFor="audioInput"
                                        className="flex cursor-pointer items-center gap-2 rounded-md border border-dashed border-line p-2.5 text-[13px] text-ink-soft hover:bg-surface-subtle"
                                    >
                                        <ImMusic size="18" />
                                        Add music (MP3, WAV, M4A...) — optional
                                    </label>
                                )}
                                <input
                                    type="file"
                                    id="audioInput"
                                    onChange={onAudioChange}
                                    hidden
                                    accept="audio/*,.mp3"
                                />
                            </div>
                        ) : null}

                        {uploadMode === 'video' ? (
                            <div className="mt-5">
                                <div className="mb-1 text-[15px] text-ink">Subtitles</div>
                                {captionsFile ? (
                                    <div className="flex items-center justify-between rounded-md border border-line p-2.5">
                                        <div className="flex min-w-0 items-center gap-2">
                                            <MdOutlineClosedCaption className="min-w-[18px] text-tiktok" size="18" />
                                            <span className="truncate text-[13px] text-ink">{captionsFile.name}</span>
                                        </div>
                                        <button
                                            onClick={() => setCaptionsFile(null)}
                                            className="ml-2 text-[13px] font-semibold text-tiktok"
                                        >
                                            Remove
                                        </button>
                                    </div>
                                ) : (
                                    <label
                                        htmlFor="captionsInput"
                                        className="flex cursor-pointer items-center gap-2 rounded-md border border-dashed border-line p-2.5 text-[13px] text-ink-soft hover:bg-surface-subtle"
                                    >
                                        <MdOutlineClosedCaption size="18" />
                                        Add subtitles (WebVTT .vtt) — optional
                                    </label>
                                )}
                                <p className="mt-1 text-[12px] text-ink-soft">
                                    Viewers can switch these on from the video options menu.
                                </p>
                                <input
                                    type="file"
                                    id="captionsInput"
                                    onChange={onCaptionsChange}
                                    hidden
                                    accept=".vtt,text/vtt"
                                />
                            </div>
                        ) : null}

                        <div className="mt-5">
                            <div className="mb-1 text-[15px] text-ink">Caption</div>
                            <CaptionComposer value={caption} onChange={setCaption} maxLength={150} />
                            <p className="mt-1 text-[12px] text-ink-soft">
                                Use # to add hashtags people can filter in Explore, and @ to mention creators.
                            </p>
                        </div>

                        <div className="mt-7 flex flex-col-reverse gap-3 sm:flex-row">
                            <button
                                disabled={isUploading}
                                onClick={() => discard()}
                                className="rounded-lg border border-line px-8 py-2.5 text-[16px] font-semibold text-ink transition-colors hover:bg-surface-subtle sm:mt-0"
                            >
                                Discard
                            </button>
                            <button
                                disabled={isUploading || (uploadMode === 'video' && (isReadingVideo || isPreparingCover))}
                                onClick={() => createNewPost()}
                                className="rounded-lg border border-tiktok bg-tiktok px-8 py-2.5 text-[16px] font-semibold text-white transition-colors hover:bg-tiktok-hover disabled:cursor-not-allowed disabled:opacity-60 sm:mt-0"
                            >
                                {isUploading ? (
                                    <span className="flex items-center gap-2">
                                        <BiLoaderCircle className="animate-spin" color="#ffffff" size={22} />
                                        {uploadProgress}%
                                    </span>
                                ) : 'Post'}
                            </button>
                        </div>

                        {error ? (
                            <div className="text-red-600 mt-4">
                                {error.message}
                            </div>
                        ) : null}

                    </section>

                </div>
            </main>
        </UploadLayout>
    </>
  )
}

export default Upload
