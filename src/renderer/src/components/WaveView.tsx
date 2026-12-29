import { useState, useEffect, type ReactNode } from 'react'
import { personal, validConfig, type WaveConfig, type WaveSource, type WaveOption } from '../../../shared/wave-engine'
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
  uid: number
  initial: WaveSource | null
  current: Track | null
  active?: WaveConfig
  onStart: (config: WaveConfig) => void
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
  settings, uid, initial, current, active,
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
  const key = 'wave-presets-v1-' + uid
  const [presets, setPresets] = useState<WaveConfig[]>(() => {
    try {
      const raw: unknown = JSON.parse(localStorage.getItem(key) ?? '[]')
      return Array.isArray(raw) ? raw.filter(validConfig).slice(0, 40) : []
    } catch { return [] }
  })
  const [source, setSource] = useState<WaveSource>(initial ?? active ?? personal)
  const [excludeAI, setExcludeAI] = useState(active?.excludeAI ?? false)
  const [options, setOptions] = useState<WaveOption[] | null>(null)
  const [retry, setRetry] = useState(0)
  const [saveError, setSaveError] = useState('')
  useEffect(() => {
    let live = true
    setOptions(null)
    window.musicGarden.waveOptions().then(rows => { if (live) setOptions(rows) })
      .catch(() => { if (live) setOptions([]) })
    return () => { live = false }
  }, [retry])
  const configurable = source.seed === personal.seed || source.seed.startsWith('setting')
  const config: WaveConfig = { seed: source.seed, title: source.title, excludeAI,
    waveDiversity: configurable ? settings.waveDiversity : 'default',
    waveLanguage: configurable ? settings.waveLanguage : 'any' }
  const choices: WaveOption[] = [{ ...personal, group: 'Основное' }]
  if (current) {
    choices.push({ seed: 'track:' + current.id, title: 'Трек · ' + current.title, group: 'Сейчас играет' })
    for (const artist of current.artists) if (artist.id) choices.push({ seed: 'artist:' + artist.id, title: 'Артист · ' + artist.name, group: 'Сейчас играет' })
    if (current.albumId) choices.push({ seed: 'album:' + current.albumId, title: 'Альбом · ' + (current.albumTitle || current.title), group: 'Сейчас играет' })
  }
  choices.push(...options ?? [])
  if (!choices.some(c => c.seed === source.seed)) choices.push({ ...source, group: 'Выбрано' })
  const groups = [...new Set(choices.map(c => c.group))]
  const saved = presets.findIndex(p => p.seed === config.seed && p.waveDiversity === config.waveDiversity &&
    p.waveLanguage === config.waveLanguage && p.excludeAI === excludeAI)
  function toggleSaved(): void {
    const next = saved < 0 ? [...presets, config] : presets.filter((_, i) => i !== saved)
    try {
      localStorage.setItem(key, JSON.stringify(next))
      setPresets(next)
      setSaveError('')
    } catch { setSaveError('Не удалось сохранить подборку на этом устройстве.') }
  }
  function apply(preset: WaveConfig): void {
    setSource(preset)
    setExcludeAI(preset.excludeAI)
    if (preset.seed === personal.seed || preset.seed.startsWith('setting')) {
      onSettingsChange({ waveDiversity: preset.waveDiversity, waveLanguage: preset.waveLanguage })
    }
  }
  const launch = () => onStart(config)
  return (
    <section className="gg-collection-sheet gg-wave-sheet" aria-label="Моя волна">
      <header className="gg-collection-head">
        <div className="gg-collection-title">
          <p className="gg-eyebrow">моя волна</p>
          <h2>Волна</h2>
          <p className="gg-collection-sub">{waveActive ? 'Текущая подборка · ' + (active?.title ?? personal.title) : 'Выберите, с чего начать подборку.'}</p>
        </div>
        <div className="gg-collection-actions">
          <button className="gg-sheet-close" type="button" onClick={onClose} aria-label="Закрыть волну">
            <Icon name="close" size={18} />
          </button>
        </div>
      </header>

      <div className="gg-wave-controls">
        <div className="gg-wave-launch">
          <label className="gg-wave-setting-label" htmlFor="wave-source">Источник</label>
          <select id="wave-source" value={source.seed} onChange={event => {
            const choice = choices.find(c => c.seed === event.target.value)
            if (choice) setSource(choice)
          }}>
            {groups.map(group => <optgroup key={group} label={group}>
              {choices.filter(c => c.group === group).map(c => <option key={c.seed} value={c.seed}>{c.title}</option>)}
            </optgroup>)}
          </select>
          {presets.length > 0 && <select aria-label="Сохранённые волны" value="" onChange={event => apply(presets[Number(event.target.value)])}>
            <option value="" disabled>Мои волны ({presets.length})</option>
            {presets.map((p,i) => <option key={i} value={i}>{[p.title,
              p.waveDiversity !== 'default' && DIVERSITY_OPTIONS.find(d => d[0] === p.waveDiversity)?.[1],
              p.waveLanguage !== 'any' && LANGUAGE_OPTIONS.find(d => d[0] === p.waveLanguage)?.[1],
              p.excludeAI && 'Фильтр ИИ'].filter(Boolean).join(' · ')}</option>)}
          </select>}
          <button type="button" className="gg-choice" disabled={saved < 0 && presets.length >= 40} onClick={toggleSaved}>
            {saved >= 0 ? 'Убрать из моих волн' : presets.length >= 40 ? 'Сохранено 40 из 40' : 'Сохранить волну'}
          </button>
        </div>
        {saveError && <span role="alert">{saveError}</span>}
        {options === null ? <span className="gg-wave-note">Загружаем подборки Яндекса…</span> : !options.length &&
          <button className="gg-choice" type="button" onClick={() => setRetry(n => n + 1)}>Подборки недоступны · Повторить</button>}
        {configurable && <>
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
        </>}
        <label className="gg-wave-filter">
          <input type="checkbox" aria-describedby="wave-ai-note" checked={excludeAI} onChange={e => setExcludeAI(e.target.checked)} />
          Пропускать треки с пометкой ИИ · эксперимент
        </label>
        <span id="wave-ai-note" className="gg-wave-note">
          Фильтр проверяет только пометки Яндекса, включая частичную и предполагаемую генерацию.
          Если ни автор, ни Яндекс не отметили использование ИИ или пометка не дошла до плеера, трек может попасть в волну.
        </span>
        <div className="gg-wave-launch">
          <button type="button" className="gg-btn primary gg-wave-start" onClick={launch} disabled={loading}>
            <Icon name="wave" size={16} /> {waveActive ? 'Запустить новую волну' : 'Запустить волну'}
          </button>
          {waveActive && <button type="button" className="gg-btn ghost gg-wave-more" onClick={onNextPortion} disabled={loading}>Ещё треки</button>}
          <span className="gg-wave-note">Настройки применятся при новом запуске.</span>
        </div>
      </div>

      {error ? (
        <div className="gg-banner error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={launch}>Повторить</button>
        </div>
      ) : null}

      <div className="gg-collection-body gg-wave-body">
        {waveActive && tracks.length > 0 ? (
          <>
            <div className="gg-wave-status">
              <span className="gg-wave-dot" aria-hidden="true" />
              <span>Волна · {formatCount(tracks.length, TRACK_FORMS)} в подборке</span>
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
        ) : null}
        {loading ? (
          <div className="gg-result-state"><span className="gg-spinner" /> Подбираем ещё треки…</div>
        ) : null}
      </div>
    </section>
  )
}
