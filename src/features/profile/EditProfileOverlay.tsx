import { useRouter } from 'next/navigation'
import { Cropper } from 'react-advanced-cropper';
import 'react-advanced-cropper/dist/style.css';
import React, { useEffect, useRef, useState } from 'react'
import { BsPencil } from "react-icons/bs";
import { AiOutlineClose } from "react-icons/ai";
import Avatar from '@/ui/Avatar'
import Button from '@/ui/Button'
import ModalShell from '@/ui/ModalShell'
import { Skeleton } from '@/ui/Skeleton'
import StateMessage from '@/ui/StateMessage'
import TextField, { fieldClassName, focusField } from '@/ui/TextField'
import { useGeneralStore } from '@/state/ui';
import { useUser } from '@/state/session';
import { updateProfile, updateProfileImage, fetchProfile } from '@/data/profiles';
import { uploadAvatar } from '@/services/avatar';
import { createBucketUrl } from '@/data/storage/mediaUrl';
import { deletePreviousAvatar } from '@/services/avatar';
import { showToast } from '@/browser/toast';
import { UPLOAD_BLOCKED_MESSAGE } from '@/domain/accountStatus';
import { handleError } from '@/domain/handle';
import { MAX_NAME_LENGTH } from '@/domain/profile';
import { checkHandleAvailable, setHandle } from '@/data/handles';
import type { FieldError } from '@/ui/fieldError'

interface CropperDimensions {
  height?: number | null;
  width?: number | null;
  left?: number | null;
  top?: number | null;
}

const EditProfileOverlay = () => {
    const setIsEditProfileOpen = useGeneralStore((state) => state.setIsEditProfileOpen)

    const contextUser = useUser()
    const router = useRouter()

    const [file, setFile] = useState<File | null>(null);
    const [cropper, setCropper] = useState<CropperDimensions | null>(null);
    const [uploadedImage, setUploadedImage] = useState<string | null>(null);
    const [userImage, setUserImage] = useState<string | ''>('');
    const [userName, setUserName] = useState<string | ''>('');
    const [userBio, setUserBio] = useState<string | ''>('');
    const [userHandle, setUserHandle] = useState<string | ''>('');
    // What the handle was when the form loaded, so a Save that never touched
    // this field can skip set_handle entirely -- see updateUserInfo below.
    const [originalHandle, setOriginalHandle] = useState<string | ''>('');
    const [handleAvailability, setHandleAvailability] = useState<
        'idle' | 'checking' | 'available' | 'taken'
    >('idle');
    const [isUpdating, setIsUpdating] = useState(false);
    const [isLoadingProfile, setIsLoadingProfile] = useState(true);
    // The form must not open on blank fields: saving them would erase the bio.
    const [hasLoadError, setHasLoadError] = useState(false)
    const [loadAttempt, setLoadAttempt] = useState(0)
    const formRef = useRef<HTMLFormElement>(null)
    const [error, setError] = useState<FieldError | null>(null)

    const userId = contextUser?.user?.id
    // A photo is an upload, and the database refuses it too.
    const isPending = contextUser?.user?.accountStatus === 'PENDING'

    /**
     * Read straight from get_profile, so the form opens with what is saved
     * now whichever page it was opened from.
     */
    useEffect(() => {
        if (!userId) return

        let active = true
        setIsLoadingProfile(true)
        setHasLoadError(false)

        fetchProfile(userId)
            .then((profile) => {
                if (!active) return
                if (!profile) return setHasLoadError(true)
                setUserName(profile.name || '')
                setUserBio(profile.bio || '')
                setUserImage(profile.image || '')
                setUserHandle(profile.handle || '')
                setOriginalHandle(profile.handle || '')
            })
            .catch((error) => {
                console.error(error)
                if (active) setHasLoadError(true)
            })
            .finally(() => {
                if (active) setIsLoadingProfile(false)
            })

        return () => { active = false }
    }, [userId, loadAttempt])

    /**
     * Availability is checked live, on a debounce, so the field can tell the
     * user "taken" before they ever hit Save -- but only after handleError
     * passes locally. A malformed handle ("Al!ce") would otherwise fire a
     * round trip per keystroke for a value that can never be valid, and
     * handle_available would just echo back the same charset failure
     * handleError already caught for free.
     *
     * An unchanged handle skips the check entirely: set_handle treats
     * "already yours" as a no-op (see 0011's `if v_old = p_handle`), so
     * asking handle_available here would either reservation-match the
     * caller's own row (available) or, if the RPC's self-exclusion ever
     * drifted, wrongly report their own handle as taken.
     */
    useEffect(() => {
        if (!userHandle || userHandle === originalHandle || handleError(userHandle)) {
            setHandleAvailability('idle')
            return
        }

        let active = true
        setHandleAvailability('checking')

        const timer = setTimeout(async () => {
            try {
                const available = await checkHandleAvailable(userHandle)
                if (active) setHandleAvailability(available ? 'available' : 'taken')
            } catch (err) {
                console.error(err)
                // Advisory only -- a failed check should not block typing or
                // pretend to know an answer it doesn't have.
                if (active) setHandleAvailability('idle')
            }
        }, 300)

        return () => {
            active = false
            clearTimeout(timer)
        }
    }, [userHandle, originalHandle])

    useEffect(() => {
        if (!uploadedImage) return
        return () => URL.revokeObjectURL(uploadedImage)
    }, [uploadedImage])

    const getUploadedImage = (event: React.ChangeEvent<HTMLInputElement>) => {
        const selectedFile = event.target.files && event.target.files[0];

        if (selectedFile) {
            setFile(selectedFile);
            setUploadedImage(URL.createObjectURL(selectedFile));
        } else {
            setFile(null);
            setUploadedImage(null);
        }
    }

    const updateUserInfo = async () => {
        if (isUpdating || validate() || !userId) return

        const handleChanged = userHandle !== originalHandle

        try {
            setIsUpdating(true)

            // Reversible write first, irreversible write last. Name and bio
            // can be changed back freely; set_handle cannot be -- 0011 keeps
            // the old handle reserved to this account forever, so it is a
            // semi-permanent change the moment it succeeds. Running
            // updateProfile first means a failure there (the common case,
            // since it's the one with no server-side validation beyond "not
            // empty") can never leave a handle change stranded with the user
            // told "failed" while it actually went through.
            await updateProfile(userId, userName.trim(), userBio.trim())

            if (handleChanged) {
                try {
                    await setHandle(userHandle)
                    setOriginalHandle(userHandle)
                } catch (handleErr: any) {
                    // Name/bio are already committed at this point -- only
                    // the handle failed. Say so distinctly rather than the
                    // blanket "could not save your profile" below, and leave
                    // the overlay open (skip the success path that follows)
                    // so the field error is visible and the user can retry
                    // or pick a different handle, instead of closing over a
                    // save that was only half of what they asked for.
                    console.error(handleErr)
                    setError({
                        type: 'handle',
                        message: handleErr?.message || 'Could not save your username',
                    })
                    await contextUser?.checkUser()
                    router.refresh()
                    showToast('Name and bio saved, but your username could not be updated', 'error')
                    return
                }
            }

            // Refreshes the name and avatar the top nav renders from context.
            await contextUser?.checkUser()
            setIsEditProfileOpen(false)
            showToast('Profile updated')
            router.refresh()
        } catch (error) {
            // Was swallowed into console.log, and isUpdating was never reset --
            // a failed save left the button spinning with nothing to explain it.
            // Only updateProfile can throw into this catch (set_handle has
            // its own try/catch above), so nothing has been written yet and a
            // plain retry is safe.
            console.error(error)
            showToast('Could not save your profile', 'error')
        } finally {
            setIsUpdating(false)
        }
    }

    const cropAndUpdateImage = async () => {
        if (isUpdating || !userId) return

        if (!file || !cropper) {
            showToast('Choose an image first', 'error')
            return
        }

        try {
            setIsUpdating(true)

            const previousImage = userImage
            const newImageId = await uploadAvatar(file, cropper)
            await updateProfileImage(userId, newImageId)

            // Only now is the old file safe to remove: until the row above is
            // written, it is still the avatar the profile points at.
            await deletePreviousAvatar(previousImage)

            setUserImage(newImageId)
            await contextUser?.checkUser()
            setIsEditProfileOpen(false)
            showToast('Profile photo updated')
            router.refresh()
        } catch (error) {
            console.error(error)
            showToast('Could not update your profile photo', 'error')
        } finally {
            setIsUpdating(false)
        }
    }

    const errorFor = (type: string) => (error?.type === type ? error.message : '')

    const validate = () => {
        setError(null)
        let isError = false
        // Only the first problem found is shown -- setError only ever holds
        // one message, so if both fields are invalid the later check would
        // otherwise silently clobber the earlier one.
        let firstError: FieldError | null = null

        if (!userName.trim()) {
            firstError = firstError ?? { type: 'userName', message: 'A name is required' }
            isError = true
        }

        // handleAvailability is advisory (see the debounce effect above), so
        // Save re-runs handleError itself rather than trusting a "taken"/
        // "available" that may be stale from a keystroke ago. Skipped
        // entirely when the handle did not change, matching set_handle's own
        // no-op-on-unchanged behaviour.
        if (userHandle !== originalHandle) {
            const handleMessage = handleError(userHandle)
            if (handleMessage) {
                firstError = firstError ?? { type: 'handle', message: handleMessage }
                isError = true
            } else if (handleAvailability === 'taken') {
                firstError = firstError ?? { type: 'handle', message: 'That handle is taken' }
                isError = true
            }
        }

        if (firstError) {
            setError(firstError)
            focusField(formRef.current, firstError.type)
        }
        return isError
    }

    const close = () => {
        if (!isUpdating) setIsEditProfileOpen(false)
    }

    const isReady = !isLoadingProfile && !hasLoadError

    return (
        <ModalShell
            isOpen
            label="Edit profile"
            onClose={close}
            // A click that misses the panel would throw away what was typed.
            closeOnBackdrop={false}
            className="max-h-[90dvh] w-full max-w-[560px] rounded-lg bg-surface text-ink"
        >
            <div className="flex shrink-0 items-center justify-between border-b border-line p-4 sm:px-5">
                <h1 className="text-[20px] font-semibold sm:text-[22px]">Edit profile</h1>
                <button
                    type="button"
                    onClick={close}
                    aria-label="Close"
                    className="rounded-full p-1.5 text-ink hover:bg-surface-subtle"
                >
                    <AiOutlineClose aria-hidden="true" size="22" />
                </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-5" aria-busy={isLoadingProfile}>
                {isLoadingProfile ? (
                    <div className="space-y-6">
                        <p role="status" className="sr-only">Loading your profile</p>
                        <Skeleton className="mx-auto h-[95px] w-[95px] rounded-full" />
                        <Skeleton className="h-11 w-full rounded-md" />
                        <Skeleton className="h-11 w-full rounded-md" />
                        <Skeleton className="h-24 w-full rounded-md" />
                    </div>
                ) : hasLoadError ? (
                    <StateMessage
                        tone="error"
                        size="compact"
                        title="Couldn't load your profile."
                        detail="Check your connection and try again."
                        action={<Button onClick={() => setLoadAttempt((attempt) => attempt + 1)}>Try again</Button>}
                    />
                ) : uploadedImage ? (
                    <div className="circle-stencil mx-auto max-h-[420px] w-full bg-black">
                        <Cropper
                            stencilProps={{ aspectRatio: 1 }}
                            className="h-[min(400px,55dvh)]"
                            onChange={(cropper) => setCropper(cropper.getCoordinates())}
                            src={uploadedImage}
                        />
                    </div>
                ) : (
                    <form
                        id="edit-profile"
                        ref={formRef}
                        noValidate
                        onSubmit={(event) => {
                            event.preventDefault()
                            void updateUserInfo()
                        }}
                        className="space-y-5"
                    >
                        <div className="flex flex-col items-center">
                            {/* The input is hidden from view, not from the keyboard;
                                the ring shows when it has focus. */}
                            <label className={`relative rounded-full focus-within:ring-2 focus-within:ring-ink focus-within:ring-offset-2 focus-within:ring-offset-surface ${isPending ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'}`}>
                                <span className="sr-only">Change profile photo</span>
                                <input
                                    className="sr-only"
                                    type="file"
                                    disabled={isPending}
                                    aria-describedby={isPending ? 'edit-profile-photo-hint' : undefined}
                                    onChange={getUploadedImage}
                                    accept="image/png, image/jpeg, image/jpg"
                                />
                                <Avatar src={createBucketUrl(userImage)} className="h-[95px] w-[95px]" />
                                <span
                                    aria-hidden="true"
                                    className="absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-full border border-line bg-surface text-ink shadow-xl"
                                >
                                    <BsPencil size="16" />
                                </span>
                            </label>
                            {isPending ? (
                                <p id="edit-profile-photo-hint" className="mt-2 text-center text-[13px] text-ink-soft">
                                    {UPLOAD_BLOCKED_MESSAGE}
                                </p>
                            ) : null}
                        </div>

                        <TextField
                            label="Name"
                            maxLength={MAX_NAME_LENGTH}
                            name="userName"
                            autoComplete="name"
                            value={userName}
                            onChange={setUserName}
                            error={errorFor('userName')}
                            hint="This is the display name shown on your profile and posts."
                        />

                        <TextField
                            label="Username"
                            name="handle"
                            autoComplete="username"
                            autoCapitalize="none"
                            spellCheck={false}
                            value={userHandle}
                            onChange={setUserHandle}
                            error={errorFor('handle')}
                            /* Live availability, not a substitute for set_handle's own
                               check on Save -- handle_available is advisory only (see
                               src/data/handles.ts), a stale "available" here can never
                               get past validate(). */
                            hint={
                                <span
                                    role="status"
                                    className={
                                        handleAvailability === 'taken'
                                            ? 'text-accent-ink'
                                            : handleAvailability === 'available'
                                            ? 'text-green-700 dark:text-green-400'
                                            : undefined
                                    }
                                >
                                    {handleAvailability === 'checking' && 'Checking availability…'}
                                    {handleAvailability === 'available' && 'This username is available.'}
                                    {handleAvailability === 'taken' && 'That username is taken.'}
                                    {handleAvailability === 'idle' &&
                                        'Usernames can only contain letters, numbers, underscores, and periods. Changing your username will also change your profile link.'}
                                </span>
                            }
                        />

                        <div>
                            <label htmlFor="edit-profile-bio" className="mb-1 block text-[14px] font-semibold text-ink">
                                Bio
                            </label>
                            <textarea
                                id="edit-profile-bio"
                                rows={3}
                                maxLength={80}
                                value={userBio}
                                onChange={(event) => setUserBio(event.target.value)}
                                aria-describedby="edit-profile-bio-count"
                                className={`resize-none ${fieldClassName}`}
                            />
                            <p id="edit-profile-bio-count" className="mt-1 text-[12px] text-ink-soft">
                                {userBio.length}/80<span className="sr-only"> characters</span>
                            </p>
                        </div>
                    </form>
                )}
            </div>

            {isReady ? (
                <div className="flex shrink-0 justify-end gap-3 border-t border-line p-4 sm:px-5">
                    <Button
                        variant="outline"
                        shape="rounded"
                        disabled={isUpdating}
                        onClick={() => (uploadedImage ? setUploadedImage(null) : close())}
                    >
                        Cancel
                    </Button>
                    {uploadedImage ? (
                        <Button shape="rounded" isLoading={isUpdating} onClick={() => void cropAndUpdateImage()}>
                            Apply
                        </Button>
                    ) : (
                        <Button type="submit" form="edit-profile" shape="rounded" isLoading={isUpdating}>
                            Save
                        </Button>
                    )}
                </div>
            ) : null}
        </ModalShell>
    )
}

export default EditProfileOverlay
