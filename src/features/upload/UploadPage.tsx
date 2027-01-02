"use client"

import { useRouter } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { AiOutlineCheckCircle } from "react-icons/ai"
import { BiImageAdd, BiLoaderCircle, BiVideoPlus, BiVolumeFull, BiVolumeMute } from "react-icons/bi"
import { ImMusic } from "react-icons/im"
import { IoChevronBack, IoChevronForward } from "react-icons/io5"
import { MdOutlineClosedCaption } from "react-icons/md"
import { PiKnifeLight } from 'react-icons/pi'
import ImageSlideshow from '@/features/player/ImageSlideshow'
import CaptionComposer from './CaptionComposer'
import OptionalFileField from './OptionalFileField'
import PhoneFrame from './PhoneFrame'
import subtitleFileError from './subtitleFileError'
import UploadDropZone from './UploadDropZone'
import useImagePick from './useImagePick'
import useVideoPick, { MAX_VIDEO_DURATION_LABEL } from './useVideoPick'
import ThumbnailStrip from './ThumbnailStrip'
import { UPLOAD_BLOCKED_MESSAGE } from '@/domain/accountStatus'
import EmailVerificationNotice from '@/features/auth/EmailVerificationNotice'
import { useUser } from '@/state/session'
import { publishPost, UnconfirmedPostError, type UnconfirmedPost } from '@/services/publishPost'
import UploadLayout from '@/features/navigation/UploadLayout'
import { MAX_IMAGE_UPLOAD_COUNT, type UploadPostMedia } from '@/domain/postMedia'
import { acceptFor, MAX_UPLOAD_LABEL } from '@/domain/uploadRules'
import { showToast } from '@/browser/toast'
import { reportError } from '@/data/reportError'
import type { FieldError } from '@/ui/fieldError'

type UploadMode = 'video' | 'images'

const UploadPage = () => {
    const contextUser = useUser()
    const router = useRouter()

    const [uploadMode, setUploadMode] = useState<UploadMode>('video')
    const [caption, setCaption] = useState<string>('')
    const [captionsFile, setCaptionsFile] = useState<File | null>(null)
    const [error, setError] = useState<FieldError | null>(null)
    const [isUploading, setIsUploading] = useState<boolean>(false)
    const [uploadProgress, setUploadProgress] = useState<number>(0)
    const {
        videoFile,
        videoDisplay,
        videoMeta,
        isVideoTooLong,
        isReadingVideo,
        coverOptions,
        coverIndex,
        setCoverIndex,
        isPreparingCover,
        isPreviewMuted,
        videoPreviewRef,
        applyVideoFile,
        togglePreviewSound,
        clearVideo: clearVideoPick,
    } = useVideoPick(setError)
    const {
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
    } = useImagePick(setError)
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

    const applyCaptionsFile = async (file: File) => {
        const message = await subtitleFileError(file)
        if (message) {
            setError({ type: 'File', message })
            return
        }

        setCaptionsFile(file)
        setError(null)
    }

    const clearVideo = () => {
        clearVideoPick()
        // Subtitles are timed to one video and mean nothing on the next.
        setCaptionsFile(null)
    }

    const discard = () => {
        clearVideo()
        clearImages()
        clearAudio()
        setCaption('')
        setError(null)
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
            const { captionsAttached } = await publishPost(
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
            void reportError(error, { where: 'upload' })
            if (error instanceof UnconfirmedPostError) {
                unconfirmedRef.current = { pick, post: error.post }
                showToast('Connection lost. Press Post again to check whether your post went through.', 'error')
            } else {
                showToast('Upload failed. Please try again.', 'error')
                // Refused because the account is pending? The page then says so.
                void contextUser?.checkUser()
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

  if (contextUser?.user?.accountStatus === 'PENDING') {
    return (
      <UploadLayout>
        <main className="mx-auto my-8 w-full max-w-[560px] rounded-2xl border border-line bg-surface-elevated p-6 shadow-rail">
          <h1 className="mb-4 text-[24px] font-bold tracking-tight text-ink">Upload</h1>
          <EmailVerificationNotice message={UPLOAD_BLOCKED_MESSAGE} />
        </main>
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
                                ? 'bg-surface-elevated text-accent-ink shadow-sm'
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
                                ? 'bg-surface-elevated text-accent-ink shadow-sm'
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
                            <UploadDropZone
                                inputId="videoInput"
                                title="Select a video"
                                hint="Drag and drop it here, or browse your files."
                                formats="MP4, WebM, MOV"
                                limits={`Up to 10 minutes · ${MAX_UPLOAD_LABEL}`}
                                buttonLabel="Select file"
                                accept={acceptFor('video')}
                                onFiles={(files) => void applyVideoFile(files[0])}
                            />
                        :
                            <aside className="mx-auto w-full max-w-[260px] lg:mx-0 lg:sticky lg:top-[84px]">
                                <PhoneFrame uploadProgress={isUploading ? uploadProgress : null}>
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
                                </PhoneFrame>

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
                                    <button onClick={() => clearVideo()} className="shrink-0 text-[12px] font-semibold text-accent-ink hover:text-tiktok-hover">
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
                            <UploadDropZone
                                inputId="imageInput"
                                title="Select images"
                                hint="Choose up to 10 photos for a slideshow."
                                formats="JPG, PNG, WEBP"
                                limits="Portrait or landscape"
                                buttonLabel="Select images"
                                accept={acceptFor('image')}
                                multiple
                                onFiles={applyImageFiles}
                            />
                        :
                            <aside className="mx-auto w-full max-w-[260px] lg:mx-0 lg:sticky lg:top-[84px]">
                                <PhoneFrame uploadProgress={isUploading ? uploadProgress : null}>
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
                                </PhoneFrame>

                                <div className="mt-3 flex w-full items-center justify-between gap-3 rounded-xl border border-line bg-surface-elevated p-3 shadow-sm">
                                    <div className="flex items-center truncate text-ink">
                                        <AiOutlineCheckCircle size="16" className="min-w-[16px]"/>
                                        <p className="text-[11px] pl-1 truncate text-ellipsis">
                                            {imageFiles.length} {imageFiles.length === 1 ? 'image' : 'images'} selected
                                        </p>
                                    </div>
                                    <button onClick={() => clearImages()} className="shrink-0 text-[12px] font-semibold text-accent-ink hover:text-tiktok-hover">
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
                                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-elevated text-accent-ink shadow-sm">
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
                            <OptionalFileField
                                label="Music"
                                Icon={ImMusic}
                                file={audioFile}
                                prompt="Add music (MP3, WAV, M4A...) — optional"
                                inputId="audioInput"
                                accept={`${acceptFor('audio')},.mp3`}
                                onPick={applyAudioFile}
                                onRemove={clearAudio}
                            />
                        ) : null}

                        {uploadMode === 'video' ? (
                            <OptionalFileField
                                label="Subtitles"
                                Icon={MdOutlineClosedCaption}
                                file={captionsFile}
                                prompt="Add subtitles (WebVTT .vtt) — optional"
                                hint="Viewers can switch these on from the video options menu."
                                inputId="captionsInput"
                                accept=".vtt,text/vtt"
                                onPick={(file) => void applyCaptionsFile(file)}
                                onRemove={() => setCaptionsFile(null)}
                            />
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
                                className="rounded-lg border border-tiktok bg-accent px-8 py-2.5 text-[16px] font-semibold text-white transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60 sm:mt-0"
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
                            <div role="alert" className="mt-4 text-accent-ink">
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

export default UploadPage
