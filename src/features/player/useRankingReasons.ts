import { useState } from 'react'
import { fetchRankingSignals } from '@/data/rankingSignals'
import { explainPost, type RankingPostFacts, type ScoreContribution } from '@/domain/rankingExplain'

/** Why the ranking put this post in front of this viewer. */
export default function useRankingReasons(
  postId: string | undefined,
  postUserId: string | undefined,
  rankingFacts: RankingPostFacts | undefined
) {
  const [isWhyLoading, setIsWhyLoading] = useState<boolean>(false)
  const [whyReasons, setWhyReasons] = useState<ScoreContribution[] | null>(null)

  /**
   * Resolved on demand and never on a render path: three of the seven ranking
   * inputs are table reads, and almost nobody opens this panel. Computed once
   * per mount -- the reasons cannot change while the menu is open.
   */
  const loadWhyReasons = async () => {
    if (!rankingFacts || !postId || !postUserId || whyReasons) return

    setIsWhyLoading(true)
    try {
      // Never rejects -- an empty result is a legitimate answer here.
      const signals = await fetchRankingSignals(postId, postUserId)
      setWhyReasons(explainPost(rankingFacts, signals))
    } finally {
      setIsWhyLoading(false)
    }
  }

  return { isWhyLoading, whyReasons, loadWhyReasons }
}
