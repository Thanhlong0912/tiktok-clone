import { APP_NAME } from '@/domain/brand'

/** The same mark as src/app/icon.svg. */
const Logo = () => (
  <span className="inline-flex items-center gap-2 text-ink">
    <svg aria-hidden="true" viewBox="0 0 32 32" className="h-8 w-8">
      <rect width="32" height="32" rx="9" className="fill-accent" />
      <path d="M12 10.2v11.6a1.2 1.2 0 0 0 1.8 1l9.6-5.8a1.2 1.2 0 0 0 0-2l-9.6-5.8a1.2 1.2 0 0 0-1.8 1Z" fill="#fff" />
      <circle cx="25" cy="7" r="3" fill="#fbbf24" />
    </svg>
    <span className="text-[24px] font-extrabold leading-none tracking-tight">{APP_NAME}</span>
  </span>
)

export default Logo
