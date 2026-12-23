import { useEffect, useState, type ReactNode } from 'react'
import type { MiniPlayerState } from '../../../shared/contract'
import { artistsLine, formatTime } from '../format'
import { Cover } from './Cover'
import { Icon, IconDefs } from './Icon'

const EMPTY_STATE: MiniPlayerState = {
  track: null,
  isPlaying: false,
  loading: false,
  currentTime: 0,
  duration: 0
}

export function MiniPlayer(): ReactNode {
  const [state, setState] = useState<MiniPlayerState>(EMPTY_STATE)

  useEffect(() => {
    const unsubscribe = window.musicGarden.onMiniState((next) => setState(next))
    window.musicGarden.miniReady()
    return unsubscribe
  }, [])

  const track = state.track
  const progress = state.duration > 0 ? Math.min(100, Math.max(0, (state.currentTime / state.duration) * 100)) : 0

  return (
    <div className="gg-mini">
      <IconDefs />
      <div className="gg-mini-head">
        <span className="gg-mini-brand">Музыкальный Сад · мини</span>
        <button
          type="button"
          className="gg-mini-close"
          onClick={() => window.musicGarden.closeMini()}
          aria-label="Закрыть мини-плеер"
          title="Закрыть"
        >
          <Icon name="close" size={13} />
        </button>
      </div>
      {track ? (
        <div className="gg-mini-body">
          <Cover src={track.coverUrl} alt="" className="gg-mini-cover" />
          <div className="gg-mini-info">
            <strong>{track.title}</strong>
            <span>{artistsLine(track.artists)}</span>
            <small>
              {formatTime(state.currentTime)} / {formatTime(state.duration || track.durationMs / 1000)}
            </small>
          </div>
          <div className="gg-mini-controls">
            <button type="button" onClick={() => window.musicGarden.sendMiniCommand('prev')} aria-label="Предыдущий трек">
              <Icon name="prev" size={14} />
            </button>
            <button
              type="button"
              className="gg-mini-play"
              onClick={() => window.musicGarden.sendMiniCommand('toggle')}
              aria-label={state.isPlaying ? 'Пауза' : 'Играть'}
            >
              {state.loading ? (
                <span className="gg-spinner small light" />
              ) : (
                <Icon name={state.isPlaying ? 'pause' : 'play'} size={17} />
              )}
            </button>
            <button type="button" onClick={() => window.musicGarden.sendMiniCommand('next')} aria-label="Следующий трек">
              <Icon name="next" size={14} />
            </button>
          </div>
        </div>
      ) : (
        <div className="gg-mini-empty">Сейчас ничего не играет</div>
      )}
      <div className="gg-mini-progress" aria-hidden="true">
        <span style={{ width: `${progress}%` }} />
      </div>
    </div>
  )
}
