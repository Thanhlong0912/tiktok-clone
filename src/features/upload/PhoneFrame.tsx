import type { ReactNode } from 'react'
import { BiLoaderCircle } from 'react-icons/bi'

interface PhoneFrameProps {
  children: ReactNode
  /** Percent, or null when nothing is being uploaded. */
  uploadProgress: number | null
}

/** The preview as it will look on a phone, covered by the progress while posting. */
export default function PhoneFrame({ children, uploadProgress }: PhoneFrameProps) {
  return (
    <div className="relative aspect-[473/990] w-full shadow-[0_22px_52px_rgba(22,24,35,0.3)]">
      {uploadProgress !== null ? (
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
        {children}
      </div>
      <img
        className="pointer-events-none absolute inset-0 z-20 h-full w-full object-contain"
        src="/images/mobile-case.png"
        alt=""
      />
    </div>
  )
}
