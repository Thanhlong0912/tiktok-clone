import FollowersPage from '@/features/profile/FollowersPage'

export default function Page({ params }: { params: { id: string } }) {
  return <FollowersPage params={params} />
}
