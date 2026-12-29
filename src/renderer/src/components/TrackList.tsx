import type { WaveSource } from '../../../shared/wave-engine'
import { useEffect, useState, type ReactNode } from 'react'
import type { Track, TrackFeedback } from '../../../shared/contract'
import { artistsLine, formatDuration } from '../format'
import { Cover } from './Cover'
import { FeedbackButtons } from './FeedbackButtons'
import { Icon } from './Icon'

interface TrackListProps {
  tracks: Track[]
  currentTrackId: string | null
  isPlaying: boolean
  loadingTrack: boolean
  onWave?: (source: WaveSource) => void
  onPlay: (index: number) => void
  getFeedback: (trackId: string) => TrackFeedback
  isFeedbackPending: (trackId: string) => boolean
  onFeedback: (track: Track, feedback: TrackFeedback) => void
  label: string
  onRemove?: (index: number, track: Track) => void
}

export function TrackList({
  tracks,
  currentTrackId,
  isPlaying,
  loadingTrack,
  onWave,
  onPlay,
  getFeedback,
  isFeedbackPending,
  onFeedback,
  label,
  onRemove
}: TrackListProps): ReactNode {
  const [visible, setVisible] = useState(100)
  useEffect(() => {
    setVisible(100)
  }, [label])
  const shownTracks = tracks.slice(0, visible)
  return (
    <div className="gg-track-list" role="list" aria-label={label}>
      <div className="gg-track-row gg-track-head" aria-hidden="true">
        <span className="gg-track-idx">#</span>
        <span className="gg-track-main">Трек</span>
        <span className="gg-track-album">Альбом</span>
        <span className="gg-track-time">Время</span>
        <span className="gg-track-actions-head">Оценка</span>
      </div>
      {shownTracks.map((track, index) => {
        const active = currentTrackId === track.id
        return (
          <div key={`${track.id}-${index}`} className={`gg-track-item${onWave ? ' can-wave' : ''}${active ? ' active' : ''}${onRemove ? ' has-remove' : ''}`} role="listitem">
            <button
              type="button"
              className="gg-track-play"
              disabled={!track.available}
              onClick={() => onPlay(index)}
              aria-label={`Играть: ${track.title}`}
              aria-current={active ? 'true' : undefined}
            >
              <span className="gg-track-idx">
                {active && loadingTrack ? (
                  <span className="gg-spinner small" />
                ) : active && isPlaying ? (
                  <Icon name="wave" size={17} />
                ) : (
                  String(index + 1).padStart(2, '0')
                )}
              </span>
              <span className="gg-track-main">
                <Cover src={track.coverUrl} alt="" className="gg-track-cover" />
                <span className="gg-track-meta">
                  <strong>{track.title}</strong>
                  <span>{artistsLine(track.artists)}</span>
                </span>
              </span>
              <span className="gg-track-album">{track.albumTitle ?? '—'}</span>
              <span className="gg-track-time">{formatDuration(track.durationMs)}</span>
            </button>
            {onWave && <button className="gg-choice gg-track-wave" type="button" title="Волна по треку"
              aria-label={'Волна по треку ' + track.title} disabled={!track.available}
              onClick={() => onWave({ seed: 'track:' + track.id, title: track.title })}><Icon name="wave" size={15} /></button>}
            <FeedbackButtons
              feedback={getFeedback(track.id)}
              busy={isFeedbackPending(track.id)}
              onChange={(value) => onFeedback(track, value)}
            />
            {onRemove ? (
              <button
                type="button"
                className="gg-track-remove"
                onClick={() => onRemove(index, track)}
                aria-label={`Убрать из плейлиста: ${track.title}`}
                title="Убрать из плейлиста"
              >
                <Icon name="close" size={13} />
              </button>
            ) : null}
          </div>
        )
      })}
      {visible < tracks.length ? (
        <button type="button" className="gg-btn ghost gg-track-more" onClick={() => setVisible((value) => value + 100)}>
          Показать ещё {Math.min(100, tracks.length - visible)} из {tracks.length - visible}
        </button>
      ) : null}
    </div>
  )
}
