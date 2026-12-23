import { useEffect, useRef, type ReactNode } from 'react'
import type { LyricsResult, Track } from '../../../shared/contract'
import { artistsLine } from '../format'
import { Icon } from './Icon'

interface LyricsDrawerProps {
  track: Track
  lyrics: LyricsResult | null
  loading: boolean
  error: string | null
  currentTime: number
  onClose: () => void
  onRetry: () => void
  onSeek: (seconds: number) => void
}

export function LyricsDrawer({
  track,
  lyrics,
  loading,
  error,
  currentTime,
  onClose,
  onRetry,
  onSeek
}: LyricsDrawerProps): ReactNode {
  const lineRefs = useRef<Array<HTMLButtonElement | null>>([])
  const synced = Boolean(lyrics?.synced)
  let activeIndex = -1
  if (synced && lyrics) {
    const nowMs = currentTime * 1000
    for (let index = 0; index < lyrics.lines.length; index += 1) {
      const timeMs = lyrics.lines[index].timeMs
      if (timeMs !== null && timeMs <= nowMs + 150) activeIndex = index
    }
  }

  useEffect(() => {
    if (!synced || activeIndex < 0) return
    const line = lineRefs.current[activeIndex]
    if (!line) return
    const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    line.scrollIntoView({ block: 'center', behavior: reduced ? 'auto' : 'smooth' })
  }, [activeIndex, synced, lyrics?.trackId])

  return (
    <>
      <div className="gg-drawer-scrim" onClick={onClose} />
      <aside className="gg-drawer gg-drawer-lyrics" role="dialog" aria-modal="true" aria-label="Текст песни">
        <header className="gg-drawer-head">
          <div>
            <p className="gg-eyebrow">текст песни</p>
            <h2>{track.title}</h2>
            <p className="gg-drawer-sub">{artistsLine(track.artists)}</p>
          </div>
          <button className="gg-sheet-close" type="button" onClick={onClose} aria-label="Закрыть текст">
            <Icon name="close" size={18} />
          </button>
        </header>

        <div className="gg-lyrics-body">
          {loading ? (
            <div className="gg-result-state"><span className="gg-spinner" /> Ищем текст…</div>
          ) : null}

          {!loading && error ? (
            <div className="gg-lyrics-message">
              <p>{error}</p>
              <button className="gg-btn ghost" type="button" onClick={onRetry}>Попробовать снова</button>
            </div>
          ) : null}

          {!loading && !error && lyrics && lyrics.lines.length === 0 ? (
            <div className="gg-lyrics-message">
              <h3>Текста пока нет</h3>
              <p>Яндекс Музыка не нашла текст для этого трека.</p>
            </div>
          ) : null}

          {!loading && !error && lyrics && lyrics.lines.length > 0 ? (
            <>
              <p className="gg-lyrics-hint">
                {synced ? 'Строки подстраиваются под музыку — нажмите на строку, чтобы перейти к ней.' : 'Текст без синхронизации.'}
              </p>
              <div className={`gg-lyrics-lines${synced ? ' synced' : ''}`} aria-label="Текст песни">
                {lyrics.lines.map((line, index) => {
                  const active = synced && index === activeIndex
                  return (
                    <button
                      key={`${index}-${line.timeMs ?? 'plain'}`}
                      ref={(element) => { lineRefs.current[index] = element }}
                      type="button"
                      className={`gg-lyrics-line${active ? ' active' : ''}${synced ? ' clickable' : ''}`}
                      aria-current={active ? 'true' : undefined}
                      disabled={line.timeMs === null}
                      onClick={() => {
                        if (line.timeMs !== null) onSeek(line.timeMs / 1000)
                      }}
                    >
                      {line.text}
                    </button>
                  )
                })}
              </div>
            </>
          ) : null}
        </div>
      </aside>
    </>
  )
}
