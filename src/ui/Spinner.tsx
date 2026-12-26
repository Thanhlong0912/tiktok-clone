import { BiLoaderCircle } from 'react-icons/bi'

/** Decorative: say what is loading in text next to it, or with aria-busy. */
const Spinner = ({ size = 18, className = '' }: { size?: number; className?: string }) => (
  <BiLoaderCircle aria-hidden="true" size={size} className={`animate-spin ${className}`} />
)

export default Spinner
