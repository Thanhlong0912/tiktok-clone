import Link from 'next/link'
import { useEffect, useState } from 'react'
import { fetchIsModerator } from '@/data/moderation'
import { buttonStyles } from '@/ui/buttonStyles'

/** Shown to moderators only. The page behind it asks the server again. */
const ModerationLink = () => {
  const [isModerator, setIsModerator] = useState<boolean>(false)

  useEffect(() => {
    let active = true
    fetchIsModerator()
      .then((answer) => { if (active) setIsModerator(answer) })
      .catch((error) => console.error(error))
    return () => { active = false }
  }, [])

  return isModerator ? (
    <Link href="/moderation" className={`mt-6 ${buttonStyles({ size: 'sm', shape: 'rounded', variant: 'outline' })}`}>
      Open moderation
    </Link>
  ) : null
}

export default ModerationLink
