import type { WaveSource } from '../../../shared/wave-engine'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { SearchResult, Track, TrackFeedback } from '../../../shared/contract'
import { emptyState } from '../assets'
import { artistsLine, errorText } from '../format'
import { Cover } from './Cover'
import { Icon, type IconName } from './Icon'
import { TrackList } from './TrackList'

export type SearchTab = 'tracks' | 'albums' | 'artists'

const SUGGESTIONS = ['Земфира', 'Мельница', 'Кино', 'Molchat Doma']
const TABS: [SearchTab, string, IconName][] = [
  ['tracks', 'Треки', 'note'],
  ['albums', 'Альбомы', 'library'],
  ['artists', 'Исполнители', 'user']
]

interface SearchSheetProps {
  query: string
  onQueryChange: (value: string) => void
  submittedQuery: string
  results: SearchResult
  tab: SearchTab
  onTabChange: (tab: SearchTab) => void
  searching: boolean
  error: string | null
  onSearch: (text?: string) => void
  onWave: (source: WaveSource) => void
  onPlay: (index: number, list: Track[]) => void
  onClose: () => void
  currentTrackId: string | null
  isPlaying: boolean
  loadingTrack: boolean
  getFeedback: (trackId: string) => TrackFeedback
  isFeedbackPending: (trackId: string) => boolean
  onFeedback: (track: Track, feedback: TrackFeedback) => void
}

export function SearchSheet({
  query,
  onQueryChange,
  submittedQuery,
  results,
  tab,
  onTabChange,
  searching,
  error,
  onSearch,
  onWave,
  onPlay,
  onClose,
  currentTrackId,
  isPlaying,
  loadingTrack,
  getFeedback,
  isFeedbackPending,
  onFeedback
}: SearchSheetProps): ReactNode {
  const [detail, setDetail] = useState<{ seed: string; title: string; tracks: Track[]; loading: boolean; error?: string } | null>(null)
  const request = useRef(0)
  async function openDetail(kind: 'album' | 'artist', id: string, title: string): Promise<void> {
    const generation = ++request.current
    setDetail({ seed: kind + ":" + id, title, tracks: [], loading: true })
    try {
      const tracks = kind === 'album' ? await window.musicGarden.getAlbumTracks(id) : await window.musicGarden.getArtistTracks(id)
      if (generation === request.current) setDetail({ seed: kind + ":" + id, title, tracks, loading: false })
    } catch (error) {
      if (generation === request.current) setDetail({ seed: kind + ":" + id, title, tracks: [], loading: false, error: errorText(error) })
    }
  }
  useEffect(() => { request.current++; setDetail(null) }, [submittedQuery, tab])
  useEffect(() => () => { request.current++ }, [])
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const counts: Record<SearchTab, number> = {
    tracks: results.tracks.length,
    albums: results.albums.length,
    artists: results.artists.length
  }
  const hasQuery = submittedQuery.trim().length > 0
  const noResults = hasQuery && !searching && !error && counts[tab] === 0

  function submit(event: FormEvent): void {
    event.preventDefault()
    onSearch()
  }

  return (
    <section className="gg-search-sheet" aria-label="Поиск по Яндекс Музыке">
      <header className="gg-search-head">
        <form className="gg-search-form" onSubmit={submit} role="search">
          <Icon name="search" size={20} />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="Найти трек, альбом или исполнителя…"
            aria-label="Поисковый запрос"
            maxLength={200}
            autoComplete="off"
          />
          {query.length > 0 && (
            <button
              className="gg-search-clear"
              type="button"
              onClick={() => {
                onQueryChange('')
                inputRef.current?.focus()
              }}
              aria-label="Очистить строку"
            >
              <Icon name="close" size={14} />
            </button>
          )}
          <button className="gg-search-submit" type="submit" disabled={searching || !query.trim()}>
            {searching ? 'Ищем…' : 'Найти'}
          </button>
        </form>
        <button className="gg-sheet-close" type="button" onClick={onClose} aria-label="Закрыть поиск">
          <Icon name="close" size={18} />
        </button>
      </header>

      <div className="gg-tabs" role="tablist" aria-label="Тип результатов">
        {TABS.map(([id, label, icon]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`gg-tab${tab === id ? ' active' : ''}`}
            onClick={() => onTabChange(id)}
          >
            <Icon name={icon} size={15} /> {label} <span>{counts[id]}</span>
          </button>
        ))}
      </div>

      <div className="gg-search-body">
        {error && (
          <div className="gg-banner error" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => onSearch()}>Повторить</button>
          </div>
        )}

        {searching && !error && (
          <div className="gg-result-state"><span className="gg-spinner" /> Ищем в Яндекс Музыке…</div>
        )}

        {!searching && !hasQuery && !error && (
          <div className="gg-search-intro">
            <p className="gg-eyebrow">поиск по Яндекс Музыке</p>
            <h3>Что послушаем?</h3>
            <p>Найдите трек, альбом или исполнителя — или начните с одного из настроений.</p>
            <div className="gg-suggestions">
              {SUGGESTIONS.map((name) => (
                <button key={name} type="button" className="gg-suggestion" onClick={() => onSearch(name)}>
                  {name}
                </button>
              ))}
            </div>
          </div>
        )}

        {detail && (
          <>
            <button type="button" className="gg-back-btn" onClick={() => { request.current++; setDetail(null) }}>К результатам поиска</button>
            <h3>{detail.title}</h3>
            <button type="button" className="gg-btn ghost" onClick={() => onWave({ seed: detail.seed, title: detail.title })}>
              <Icon name="wave" size={15} /> Волна по {detail.seed.startsWith('artist:') ? 'исполнителю' : 'альбому'}
            </button>
            {detail.loading ? <p className="gg-result-state">Загружаем треки…</p> : detail.error ? (
              <div className="gg-banner error" role="alert">{detail.error}</div>
            ) : detail.tracks.length ? (
              <TrackList onWave={onWave} tracks={detail.tracks} label={detail.title} currentTrackId={currentTrackId}
                isPlaying={isPlaying} loadingTrack={loadingTrack} onPlay={index => onPlay(index, detail.tracks)}
                getFeedback={getFeedback} isFeedbackPending={isFeedbackPending} onFeedback={onFeedback} />
            ) : <p className="gg-result-state">Нет доступных треков.</p>}
          </>
        )}

        {!detail && !searching && hasQuery && !error && noResults && (
          <div className="gg-search-empty">
            <img
              className="gg-search-empty-art"
              src={emptyState}
              alt="Красная панда с лейкой среди комнатных растений"
              draggable={false}
            />
            <h3>Ничего не нашлось</h3>
            <p>Попробуйте другой запрос или проверьте раскладку клавиатуры.</p>
          </div>
        )}

        {!detail && !searching && hasQuery && !error && !noResults && tab === 'tracks' && (
          <TrackList onWave={onWave}
            tracks={results.tracks}
            label="Найденные треки"
            currentTrackId={currentTrackId}
            isPlaying={isPlaying}
            loadingTrack={loadingTrack}
            onPlay={(index) => onPlay(index, results.tracks)}
            getFeedback={getFeedback}
            isFeedbackPending={isFeedbackPending}
            onFeedback={onFeedback}
          />
        )}

        {!detail && !searching && hasQuery && !error && !noResults && tab === 'albums' && (
          <div className="gg-cards-grid" aria-label="Найденные альбомы">
            {results.albums.map((album) => (
              <button type="button" className="gg-media-card gg-media-card-action" key={album.id} onClick={() => void openDetail('album', album.id, album.title)}>
                <Cover src={album.coverUrl} alt={`Обложка альбома ${album.title}`} className="gg-media-cover" />
                <strong>{album.title}</strong>
                <span>{artistsLine(album.artists)}{album.year ? ` · ${album.year}` : ''}</span>
              </button>
            ))}
          </div>
        )}

        {!detail && !searching && hasQuery && !error && !noResults && tab === 'artists' && (
          <div className="gg-cards-grid gg-artists-grid" aria-label="Найденные исполнители">
            {results.artists.map((artist) => (
              <button type="button" className="gg-media-card gg-media-card-action gg-artist-card" key={artist.id} onClick={() => void openDetail('artist', artist.id, artist.name)}>
                <Cover src={artist.coverUrl} alt={`Фото ${artist.name}`} className="gg-media-cover round" />
                <strong>{artist.name}</strong>
                <span>исполнитель</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}
