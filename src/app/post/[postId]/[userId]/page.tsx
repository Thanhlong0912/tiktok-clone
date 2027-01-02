import type { Metadata } from 'next'
import { fetchPostCard, toMetadata } from '@/data/linkPreviews'
import PostDetail from '@/features/post-detail/PostDetail'

interface PostPageProps {
  params: Promise<{ userId: string; postId: string }>
}

/**
 * A server shell whose only job is the link preview.
 *
 * PostDetail below is the same client component this route has always been --
 * it is not rendered on the server in any meaningful sense, and every byte of
 * its data still comes from the browser. What this file adds is the one thing
 * a client component cannot produce: tags in the <head> that a crawler can
 * read, so a pasted post link unfurls as the post rather than as the app.
 */
export async function generateMetadata({ params }: PostPageProps): Promise<Metadata> {
  const { postId } = await params
  return toMetadata(await fetchPostCard(postId), {
    title: 'Video',
    description: 'Watch this video on TikTok Clone.',
  })
}

export default async function PostPage({ params }: PostPageProps) {
  return <PostDetail params={await params} />
}
