import type { ReactNode } from 'react'
import type { Track, TrackFeedback } from '../../../shared/contract'
import { artistsLine, formatDuration } from '../format'
import { Cover } from './Cover'
import { FeedbackButtons } from './FeedbackButtons'
import { Icon } from './Icon'

interface QueueDrawerProps {
  queue: Track[]
  currentIndex: number
  isPlaying: boolean
  loadingTrack: boolean
  onPlay: (index: number) => void
  getFeedback: (trackId: string) => TrackFeedback
  isFeedbackPending: (trackId: string) => boolean
  onFeedback: (track: Track, feedback: TrackFeedback) => void
  onClose: () => void
}

export function QueueDrawer({
  queue,
  currentIndex,
  isPlaying,
  loadingTrack,
  onPlay,
  getFeedback,
  isFeedbackPending,
  onFeedback,
  onClose
}: QueueDrawerProps): ReactNode {
  return (
    <>
      <div className="gg-drawer-scrim" onClick={onClose} />
      <aside className="gg-drawer" role="dialog" aria-modal="true" aria-label="Очередь воспроизведения">
        <header className="gg-drawer-head">
          <div>
            <p className="gg-eyebrow">очередь</p>
            <h2>Сейчас и дальше</h2>
            <p className="gg-drawer-sub">
              {queue.length > 0 ? `${queue.length} треков · ${currentIndex >= 0 ? `играет ${currentIndex + 1}-й` : 'воспроизведение остановлено'}` : 'пока пусто'}
            </p>
          </div>
          <button className="gg-sheet-close" type="button" onClick={onClose} aria-label="Закрыть очередь">
            <Icon name="close" size={18} />
          </button>
        </header>

        <div className="gg-drawer-body">
          {queue.length === 0 ? (
            <p className="gg-drawer-empty">Очередь пуста. Откройте поиск и запустите трек — следующие треки появятся здесь.</p>
          ) : (
            <div className="gg-q-list">
              {queue.map((track, index) => {
                const active = index === currentIndex
                return (
                  <div key={`${track.id}-${index}`} className={`gg-q-item${active ? ' active' : ''}`}>
                    <button
                      type="button"
                      className={`gg-q-row${active ? ' active' : ''}`}
                      onClick={() => onPlay(index)}
                      aria-label={`Играть: ${track.title}`}
                      aria-current={active ? 'true' : undefined}
                    >
                      <Cover src={track.coverUrl} alt="" className="gg-q-cover" />
                      <span className="gg-q-meta">
                        <strong>{track.title}</strong>
                        <span>{artistsLine(track.artists)}</span>
                      </span>
                      <span className="gg-q-side">
                        {active && loadingTrack ? (
                          <span className="gg-spinner small" />
                        ) : active ? (
                          <Icon name={isPlaying ? 'wave' : 'pause'} size={16} />
                        ) : (
                          formatDuration(track.durationMs)
                        )}
                      </span>
                    </button>
                    <FeedbackButtons
                      feedback={getFeedback(track.id)}
                      busy={isFeedbackPending(track.id)}
                      onChange={(value) => onFeedback(track, value)}
                    />
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </aside>
    </>
  )
}
