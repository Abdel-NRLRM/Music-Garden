import type { ReactNode } from 'react'
import type { TrackFeedback } from '../../../shared/contract'
import { Icon } from './Icon'

interface FeedbackButtonsProps {
  feedback: TrackFeedback
  busy?: boolean
  labeled?: boolean
  onChange: (feedback: TrackFeedback) => void
}

/** Кнопки «Нравится» и «Не нравится». Стрелки/треклики — только UI-иконки, не иллюстрации. */
export function FeedbackButtons({ feedback, busy = false, labeled = false, onChange }: FeedbackButtonsProps): ReactNode {
  const liked = feedback === 'like'
  const disliked = feedback === 'dislike'
  const base = labeled ? 'gg-pill gg-feedback-pill' : 'gg-feedback-btn'
  const likeTitle = liked ? 'Снять отметку «нравится»' : 'Отметить: нравится'
  const dislikeTitle = disliked ? 'Снять отметку «не нравится»' : 'Отметить: не нравится'

  return (
    <div className={`gg-feedback${labeled ? ' gg-feedback-labeled' : ''}`} role="group" aria-label="Оценка трека">
      <button
        type="button"
        className={`${base} like${liked ? ' active' : ''}`}
        aria-pressed={liked}
        aria-label={likeTitle}
        title={likeTitle}
        disabled={busy}
        onClick={(event) => {
          event.stopPropagation()
          onChange(liked ? 'none' : 'like')
        }}
      >
        <Icon name="heart" size={labeled ? 14 : 16} />
        {labeled ? <span>Нравится</span> : null}
      </button>
      <button
        type="button"
        className={`${base} dislike${disliked ? ' active' : ''}`}
        aria-pressed={disliked}
        aria-label={dislikeTitle}
        title={dislikeTitle}
        disabled={busy}
        onClick={(event) => {
          event.stopPropagation()
          onChange(disliked ? 'none' : 'dislike')
        }}
      >
        <Icon name="dislike" size={labeled ? 14 : 16} />
        {labeled ? <span>Не нравится</span> : null}
      </button>
    </div>
  )
}
