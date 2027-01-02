import FollowersPage from '@/features/profile/FollowersPage'

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <FollowersPage params={await params} />
}
