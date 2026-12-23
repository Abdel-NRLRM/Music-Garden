import type { ReactNode } from 'react'
import type { AppSettings, Track, TrackFeedback, WaveDiversity, WaveLanguage } from '../../../shared/contract'
import { formatCount } from '../format'
import { Icon } from './Icon'
import { TrackList } from './TrackList'

interface WaveViewProps {
  settings: AppSettings
  waveActive: boolean
  tracks: Track[]
  loading: boolean
  error: string | null
  onStart: () => void
  onNextPortion: () => void
  onSettingsChange: (patch: Partial<Pick<AppSettings, 'waveDiversity' | 'waveLanguage'>>) => void
  onClose: () => void
  onPlay: (index: number) => void
  currentTrackId: string | null
  isPlaying: boolean
  loadingTrack: boolean
  getFeedback: (trackId: string) => TrackFeedback
  isFeedbackPending: (trackId: string) => boolean
  onFeedback: (track: Track, feedback: TrackFeedback) => void
}

const DIVERSITY_OPTIONS: Array<[WaveDiversity, string]> = [
  ['default', 'Как обычно'],
  ['discover', 'Больше нового'],
  ['favorite', 'Любимое'],
  ['popular', 'Популярное']
]

const LANGUAGE_OPTIONS: Array<[WaveLanguage, string]> = [
  ['any', 'Любой'],
  ['russian', 'Русский'],
  ['not-russian', 'Иностранный']
]

const TRACK_FORMS: [string, string, string] = ['трек', 'трека', 'треков']

export function WaveView({
  settings,
  waveActive,
  tracks,
  loading,
  error,
  onStart,
  onNextPortion,
  onSettingsChange,
  onClose,
  onPlay,
  currentTrackId,
  isPlaying,
  loadingTrack,
  getFeedback,
  isFeedbackPending,
  onFeedback
}: WaveViewProps): ReactNode {
  return (
    <section className="gg-collection-sheet gg-wave-sheet" aria-label="Моя волна">
      <header className="gg-collection-head">
        <div className="gg-collection-title">
          <p className="gg-eyebrow">моя волна</p>
          <h2>Волна</h2>
          <p className="gg-collection-sub">Подборка треков по вашим настройкам; следующие порции придут сами.</p>
        </div>
        <div className="gg-collection-actions">
          <button className="gg-sheet-close" type="button" onClick={onClose} aria-label="Закрыть волну">
            <Icon name="close" size={18} />
          </button>
        </div>
      </header>

      <div className="gg-wave-controls">
        <div className="gg-wave-setting">
          <span className="gg-wave-setting-label">Разнообразие</span>
          <div className="gg-wave-choices" role="group" aria-label="Разнообразие волны">
            {DIVERSITY_OPTIONS.map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={`gg-choice${settings.waveDiversity === value ? ' active' : ''}`}
                aria-pressed={settings.waveDiversity === value}
                onClick={() => onSettingsChange({ waveDiversity: value })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="gg-wave-setting">
          <span className="gg-wave-setting-label">Язык</span>
          <div className="gg-wave-choices" role="group" aria-label="Язык волны">
            {LANGUAGE_OPTIONS.map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={`gg-choice${settings.waveLanguage === value ? ' active' : ''}`}
                aria-pressed={settings.waveLanguage === value}
                onClick={() => onSettingsChange({ waveLanguage: value })}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="gg-wave-launch">
          {waveActive ? (
            <button className="gg-btn ghost gg-wave-start" type="button" onClick={onStart} disabled={loading}>
              {loading ? <span className="gg-spinner small" /> : <Icon name="wave" size={16} />}
              Запустить заново
            </button>
          ) : null}
          {waveActive ? (
            <button className="gg-btn ghost gg-wave-more" type="button" onClick={onNextPortion} disabled={loading}>
              <Icon name="repeat" size={14} /> Ещё треки
            </button>
          ) : null}
          <span className="gg-wave-note">Настройки применятся при запуске новой волны.</span>
        </div>
      </div>

      {error ? (
        <div className="gg-banner error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={onStart}>Повторить</button>
        </div>
      ) : null}

      <div className="gg-collection-body gg-wave-body">
        {waveActive && tracks.length > 0 ? (
          <>
            <div className="gg-wave-status">
              <span className="gg-wave-dot" aria-hidden="true" />
              <span>Волна звучит · {formatCount(tracks.length, TRACK_FORMS)} в подборке</span>
            </div>
            <TrackList
              tracks={tracks}
              label="Треки моей волны"
              currentTrackId={currentTrackId}
              isPlaying={isPlaying}
              loadingTrack={loadingTrack}
              onPlay={onPlay}
              getFeedback={getFeedback}
              isFeedbackPending={isFeedbackPending}
              onFeedback={onFeedback}
            />
          </>
        ) : (
          <div className="gg-wave-empty">
            <button
              type="button"
              className="gg-wave-emblem"
              onClick={onStart}
              disabled={loading}
              aria-label="Запустить волну"
              title="Запустить волну"
            >
              {loading ? <span className="gg-spinner" /> : <Icon name="wave" size={40} />}
              <span className="gg-wave-emblem-text">{loading ? 'Подбираем…' : 'Запустить волну'}</span>
            </button>
            <h3>Волна ещё не запущена</h3>
            <p>Нажмите на круг — Яндекс подберёт треки под ваши настройки, а следующие порции придут сами.</p>
          </div>
        )}
        {loading && waveActive && tracks.length > 0 ? (
          <div className="gg-result-state"><span className="gg-spinner" /> Подбираем ещё треки…</div>
        ) : null}
      </div>
    </section>
  )
}
