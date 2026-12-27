import type { Metadata } from 'next'
import ModerationPage from '@/features/moderation/ModerationPage'

export const metadata: Metadata = { title: 'Moderation', robots: { index: false } }

export default function Page() {
  return <ModerationPage />
}
