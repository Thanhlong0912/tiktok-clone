import { FaRegCopy, FaRegFlag } from 'react-icons/fa'
import { FiExternalLink } from 'react-icons/fi'
import {
  MdArrowBack,
  MdBlock,
  MdCheck,
  MdChevronRight,
  MdInsights,
  MdPersonOff,
  MdVolumeOff,
} from 'react-icons/md'
import type { ScoreContribution } from '@/domain/rankingExplain'

/** The parts of VideoOptionsMenu that only draw what they are given. */

export const menuRowClassName =
  'flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-[15px] font-medium hover:bg-white/10'

interface WhyThisContentProps {
  reasons: ScoreContribution[] | null
  isLoading: boolean
  onBack: () => void
}

export const WhyThisContent = ({ reasons, isLoading, onBack }: WhyThisContentProps) => {
  // Bars are relative to the strongest reason in THIS list, not to an absolute
  // scale: the panel answers "what mattered most here", and a post whose top
  // reason is a modest one would otherwise render as a row of empty tracks.
  const topWeight = reasons?.length ? Math.abs(reasons[0].weight) : 0

  return (
    <>
      <button
        role="menuitem"
        onClick={(event) => {
          event.stopPropagation()
          onBack()
        }}
        className={menuRowClassName}
      >
        <MdArrowBack size={17} />
        Why this content?
      </button>

      <div className="mt-1 border-t border-white/10 pt-2">
        {isLoading ? (
          <p className="px-2 py-2 text-[13px] text-white/60">Checking…</p>
        ) : reasons && reasons.length > 0 ? (
          <>
            {reasons.map((reason) => (
              <div key={reason.label} className="px-2 pb-2.5">
                <p className="text-[14px] font-medium leading-5">{reason.label}</p>
                {/* The bar is comparative, so it only earns its place
                    when there is a second reason to compare against --
                    a lone full-width track says nothing. */}
                {reasons.length > 1 && topWeight > 0 ? (
                  <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-white/15">
                    <div
                      className="h-full rounded-full bg-[#5fd4ee]"
                      style={{
                        width: `${Math.max(6, (Math.abs(reason.weight) / topWeight) * 100)}%`,
                      }}
                    />
                  </div>
                ) : null}
                <p className="mt-1 text-[12px] leading-4 text-white/55">{reason.detail}</p>
              </div>
            ))}
            <p className="border-t border-white/10 px-2 pt-2 text-[12px] leading-4 text-white/50">
              {reasons.length > 1 ? 'Strongest first. ' : ''}Use Not interested to see
              less like this.
            </p>
          </>
        ) : (
          /*
            A real answer, not a failure. A cold post shown to a
            viewer with no watch history genuinely ranked on nothing
            personal, and explainRanking returns an empty list for
            exactly that case -- so say so rather than inventing a
            reason or showing an error.
          */
          <p className="px-2 py-2 text-[13px] leading-5 text-white/60">
            Nothing personal yet — this one is here because it is recent and doing well
            with other viewers.
          </p>
        )}
      </div>
    </>
  )
}

interface QualityPanelProps {
  qualityLabel: string | null
  onBack: () => void
}

export const QualityPanel = ({ qualityLabel, onBack }: QualityPanelProps) => (
  <>
    <button
      role="menuitem"
      onClick={(event) => {
        event.stopPropagation()
        onBack()
      }}
      className={menuRowClassName}
    >
      <MdArrowBack size={17} />
      Quality
    </button>

    <div className="mt-1 border-t border-white/10 pt-1">
      {/*
        Every post is stored as a single file -- there are no
        transcoded renditions to switch between -- so this lists
        what actually exists rather than offering ladder rungs that
        would all resolve to the same source.
      */}
      <div className={`${menuRowClassName} justify-between`}>
        <span>Auto</span>
        <MdCheck size={18} className="text-[#5fd4ee]" />
      </div>
      <div className={`${menuRowClassName} justify-between text-white/70`}>
        <span>{qualityLabel}</span>
        <span className="text-[13px]">Source</span>
      </div>
    </div>
  </>
)

interface PostActionsProps {
  isOwnPost: boolean
  isMuting: boolean
  isBlocking: boolean
  /** Replaces "Copy link" where the post is not already open. */
  onGoToPost?: () => void
  onCopyLink: () => void
  /** Absent wherever the post was not ranked for this viewer. */
  onWhy?: () => void
  onNotInterested: () => void
  onMute: () => void
  onBlock: () => void
  onReport: () => void
}

export const PostActions = ({
  isOwnPost,
  isMuting,
  isBlocking,
  onGoToPost,
  onCopyLink,
  onWhy,
  onNotInterested,
  onMute,
  onBlock,
  onReport,
}: PostActionsProps) => (
  <>
    {onGoToPost ? (
      <button
        role="menuitem"
        onClick={(event) => {
          event.stopPropagation()
          onGoToPost()
        }}
        className={menuRowClassName}
      >
        <FiExternalLink size={15} />
        Go to post
      </button>
    ) : (
      <button
        role="menuitem"
        onClick={(event) => {
          event.stopPropagation()
          onCopyLink()
        }}
        className={menuRowClassName}
      >
        <FaRegCopy size={15} />
        Copy link
      </button>
    )}

    <div className="my-1 border-t border-white/10" />

    {/* Above Not interested deliberately: reading why this was
        recommended is what the next control acts on. */}
    {onWhy ? (
      <button
        role="menuitem"
        onClick={(event) => {
          event.stopPropagation()
          onWhy()
        }}
        className={`${menuRowClassName} justify-between`}
      >
        <span className="flex items-center gap-2.5">
          <MdInsights size={17} />
          Why this content?
        </span>
        <MdChevronRight size={17} className="text-white/70" />
      </button>
    ) : null}

    <button
      role="menuitem"
      onClick={(event) => {
        event.stopPropagation()
        onNotInterested()
      }}
      className={menuRowClassName}
    >
      <MdBlock size={16} />
      Not interested
    </button>

    {/* Only for someone else's video: blocking or muting
        yourself is rejected by a check constraint anyway. */}
    {!isOwnPost ? (
      <>
        <button
          role="menuitem"
          disabled={isMuting}
          onClick={(event) => {
            event.stopPropagation()
            onMute()
          }}
          className={`${menuRowClassName} disabled:opacity-60`}
        >
          <MdVolumeOff size={17} />
          Mute this account
        </button>

        <button
          role="menuitem"
          disabled={isBlocking}
          onClick={(event) => {
            event.stopPropagation()
            onBlock()
          }}
          className={`${menuRowClassName} disabled:opacity-60`}
        >
          <MdPersonOff size={17} />
          Block this account
        </button>
      </>
    ) : null}

    <button
      role="menuitem"
      onClick={(event) => {
        event.stopPropagation()
        onReport()
      }}
      className={`${menuRowClassName} text-[#ff8fa0]`}
    >
      <FaRegFlag size={15} />
      Report
    </button>
  </>
)
