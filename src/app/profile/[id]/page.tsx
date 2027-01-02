import type { Metadata } from 'next'
import { fetchProfileCard, toMetadata } from '@/data/linkPreviews'
import ProfileView from '@/features/profile/ProfileView'

interface ProfilePageProps {
  params: Promise<{ id: string }>
}

/** The profile half of the same shell -- see the note in the post route. */
export async function generateMetadata({ params }: ProfilePageProps): Promise<Metadata> {
  const { id } = await params
  return toMetadata(await fetchProfileCard(id), {
    title: 'Profile',
    description: 'See this creator on TikTok Clone.',
  })
}

export default async function ProfilePage({ params }: ProfilePageProps) {
  return <ProfileView params={await params} />
}
