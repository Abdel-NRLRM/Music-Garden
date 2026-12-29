import type { WaveSource } from '../../../shared/wave-engine'
import { useEffect, useState, type ReactNode } from 'react'
import type { CollectionData, HistoryResult, PlaylistDetail, Track, TrackFeedback } from '../../../shared/contract'
import { emptyState } from '../assets'
import { formatCount, formatHistoryDate } from '../format'
import { Cover } from './Cover'
import { Icon } from './Icon'
import { TrackList } from './TrackList'

export type CollectionTab = 'liked' | 'playlists' | 'history'

interface CollectionViewProps {
  collection: CollectionData | null
  loading: boolean
  error: string | null
  tab: CollectionTab
  onTabChange: (tab: CollectionTab) => void
  onRefresh: () => void
  onClose: () => void
  onSearch: () => void
  onWave: (source: WaveSource) => void
  onPlay: (index: number, list: Track[]) => void
  currentTrackId: string | null
  isPlaying: boolean
  loadingTrack: boolean
  getFeedback: (trackId: string) => TrackFeedback
  isFeedbackPending: (trackId: string) => boolean
  onFeedback: (track: Track, feedback: TrackFeedback) => void
  selectedPlaylist: PlaylistDetail | null
  playlistKind: string | null
  playlistLoading: boolean
  playlistError: string | null
  onOpenPlaylist: (kind: string) => void
  onClosePlaylist: () => void
  onCreatePlaylist: (title: string) => Promise<void>
  onRenamePlaylist: (kind: string, title: string) => Promise<void>
  onDeletePlaylist: (kind: string) => Promise<void>
  onRemovePlaylistTrack: (index: number) => Promise<void>
  history: HistoryResult | null
  historyLoading: boolean
  historyError: string | null
}

const TRACK_FORMS: [string, string, string] = ['трек', 'трека', 'треков']

export function CollectionView({
  collection,
  loading,
  error,
  tab,
  onTabChange,
  onRefresh,
  onClose,
  onSearch,
  onWave,
  onPlay,
  currentTrackId,
  isPlaying,
  loadingTrack,
  getFeedback,
  isFeedbackPending,
  onFeedback,
  selectedPlaylist,
  playlistKind,
  playlistLoading,
  playlistError,
  onOpenPlaylist,
  onClosePlaylist,
  onCreatePlaylist,
  onRenamePlaylist,
  onDeletePlaylist,
  onRemovePlaylistTrack,
  history,
  historyLoading,
  historyError
}: CollectionViewProps): ReactNode {
  const likedTracks = collection?.likedTracks ?? []
  const playlists = collection?.playlists ?? []
  const [creating, setCreating] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [renaming, setRenaming] = useState(false)
  const [renameTitle, setRenameTitle] = useState('')
  const [actionBusy, setActionBusy] = useState(false)

  useEffect(() => {
    setRenaming(false)
    setRenameTitle(selectedPlaylist?.playlist.title ?? '')
    setActionBusy(false)
  }, [selectedPlaylist?.playlist.kind])

  async function submitCreate(): Promise<void> {
    const title = newTitle.trim()
    if (!title || actionBusy) return
    setActionBusy(true)
    await onCreatePlaylist(title)
    setActionBusy(false)
    setNewTitle('')
    setCreating(false)
  }

  async function submitRename(): Promise<void> {
    const kind = selectedPlaylist?.playlist.kind
    const title = renameTitle.trim()
    if (!kind || !title || actionBusy) return
    setActionBusy(true)
    await onRenamePlaylist(kind, title)
    setActionBusy(false)
    setRenaming(false)
  }

  async function confirmDelete(kind: string, title: string): Promise<void> {
    if (actionBusy) return
    if (typeof window.confirm === 'function' && !window.confirm(`Удалить плейлист «${title}»? Это действие нельзя отменить.`)) return
    setActionBusy(true)
    await onDeletePlaylist(kind)
    setActionBusy(false)
  }

  function renderPlaylistDetail(): ReactNode {
    if (!selectedPlaylist) return null
    const { playlist, tracks } = selectedPlaylist
    return (
      <>
        <button className="gg-back-btn" type="button" onClick={onClosePlaylist}>
          <Icon name="arrow" size={14} className="gg-flip" /> Все плейлисты
        </button>
        <div className="gg-playlist-hero">
          <Cover src={playlist.coverUrl} alt="" className="gg-playlist-hero-cover" />
          <div className="gg-playlist-hero-info">
            <p className="gg-eyebrow">плейлист{playlist.isOwn ? ' · мой' : ''}</p>
            <h3>{playlist.title}</h3>
            <p className="gg-playlist-hero-meta">
              {playlist.ownerName ? `${playlist.ownerName} · ` : ''}
              {formatCount(playlist.trackCount, TRACK_FORMS)}
            </p>
            {playlist.description ? <p className="gg-playlist-hero-desc">{playlist.description}</p> : null}
            {tracks.some(track => track.available) ? (
              <button className="gg-btn primary gg-playlist-play" type="button" onClick={() => onPlay(tracks.findIndex(track => track.available), tracks)}>
                <Icon name="play" size={14} /> Слушать
              </button>
            ) : null}
            {(playlist.uuid || playlist.ownerUid) && (
              <button type="button" className="gg-btn ghost" onClick={() => onWave({
                seed: 'playlist:' + (playlist.uuid || playlist.ownerUid + '_' + playlist.kind), title: playlist.title
              })}><Icon name="wave" size={15} /> Волна по плейлисту</button>
            )}
            {playlist.isOwn ? (
              renaming ? (
                <form
                  className="gg-inline-form gg-playlist-rename"
                  onSubmit={(event) => {
                    event.preventDefault()
                    void submitRename()
                  }}
                >
                  <input
                    className="gg-text-input"
                    type="text"
                    value={renameTitle}
                    onChange={(event) => setRenameTitle(event.target.value)}
                    placeholder="Новое название"
                    maxLength={200}
                    autoFocus
                    disabled={actionBusy}
                    aria-label="Новое название плейлиста"
                  />
                  <button className="gg-btn primary" type="submit" disabled={actionBusy || !renameTitle.trim()}>
                    Сохранить
                  </button>
                  <button
                    className="gg-btn ghost"
                    type="button"
                    onClick={() => {
                      setRenaming(false)
                      setRenameTitle(playlist.title)
                    }}
                    disabled={actionBusy}
                  >
                    Отмена
                  </button>
                </form>
              ) : (
                <div className="gg-playlist-edit">
                  <button
                    className="gg-btn ghost"
                    type="button"
                    onClick={() => {
                      setRenameTitle(playlist.title)
                      setRenaming(true)
                    }}
                    disabled={actionBusy}
                  >
                    Переименовать
                  </button>
                  <button
                    className="gg-btn ghost gg-btn-danger"
                    type="button"
                    onClick={() => void confirmDelete(playlist.kind, playlist.title)}
                    disabled={actionBusy}
                  >
                    Удалить
                  </button>
                </div>
              )
            ) : null}
          </div>
        </div>
        {tracks.length === 0 ? (
          <p className="gg-drawer-empty">
            В этом плейлисте пока нет треков. Добавить трек можно со страницы «Сейчас» кнопкой «В плейлист».
          </p>
        ) : (
          <TrackList onWave={onWave}
            tracks={tracks}
            label={`Треки плейлиста «${playlist.title}»`}
            currentTrackId={currentTrackId}
            isPlaying={isPlaying}
            loadingTrack={loadingTrack}
            onPlay={(index) => onPlay(index, tracks)}
            getFeedback={getFeedback}
            isFeedbackPending={isFeedbackPending}
            onFeedback={onFeedback}
            onRemove={
              playlist.isOwn
                ? (index) => {
                    if (actionBusy) return
                    setActionBusy(true)
                    void onRemovePlaylistTrack(index).finally(() => setActionBusy(false))
                  }
                : undefined
            }
          />
        )}
      </>
    )
  }

  function renderPlaylistsTab(): ReactNode {
    if (selectedPlaylist) return renderPlaylistDetail()
    if (playlistLoading) {
      return (
        <div className="gg-result-state">
          <span className="gg-spinner" /> Открываем плейлист…
        </div>
      )
    }
    if (playlistError) {
      return (
        <div className="gg-banner error" role="alert">
          <span>{playlistError}</span>
          {playlistKind ? <button type="button" onClick={() => onOpenPlaylist(playlistKind)}>Повторить</button> : null}
        </div>
      )
    }
    const createTools = (
      <div className="gg-playlist-tools">
        <button
          className="gg-btn primary"
          type="button"
          onClick={() => setCreating((prev) => !prev)}
          disabled={actionBusy}
        >
          {creating ? 'Свернуть' : '+ Новый плейлист'}
        </button>
        {creating ? (
          <form
            className="gg-inline-form"
            onSubmit={(event) => {
              event.preventDefault()
              void submitCreate()
            }}
          >
            <input
              className="gg-text-input"
              type="text"
              value={newTitle}
              onChange={(event) => setNewTitle(event.target.value)}
              placeholder="Название плейлиста"
              maxLength={200}
              autoFocus
              disabled={actionBusy}
              aria-label="Название нового плейлиста"
            />
            <button className="gg-btn primary" type="submit" disabled={actionBusy || !newTitle.trim()}>
              Создать
            </button>
            <button
              className="gg-btn ghost"
              type="button"
              onClick={() => {
                setCreating(false)
                setNewTitle('')
              }}
              disabled={actionBusy}
            >
              Отмена
            </button>
          </form>
        ) : null}
      </div>
    )
    if (playlists.length === 0) {
      return (
        <>
          {createTools}
          <div className="gg-collection-empty compact">
            <h3>Пока пусто</h3>
            <p>Создайте свой плейлист или добавьте треки из Яндекс Музыки — они появятся здесь.</p>
          </div>
        </>
      )
    }
    return (
      <>
        {createTools}
        <div className="gg-playlist-grid" aria-label="Плейлисты пользователя">
          {playlists.map((playlist) => (
            <button
              key={`${playlist.kind}-${playlist.uuid ?? ''}`}
              type="button"
              className="gg-playlist-card"
              onClick={() => onOpenPlaylist(playlist.kind)}
              aria-label={`Открыть плейлист: ${playlist.title}`}
            >
              <Cover src={playlist.coverUrl} alt="" className="gg-playlist-cover" />
              <span className="gg-playlist-meta">
                <strong>{playlist.title}</strong>
                <span>
                  {formatCount(playlist.trackCount, TRACK_FORMS)}
                  {playlist.ownerName && !playlist.isOwn ? ` · ${playlist.ownerName}` : ''}
                </span>
              </span>
            </button>
          ))}
        </div>
      </>
    )
  }

  function renderLikedTab(): ReactNode {
    if (likedTracks.length === 0) {
      return (
        <div className="gg-collection-empty">
          <img className="gg-collection-empty-art" src={emptyState} alt="" draggable={false} />
          <h3>Пока нет любимых треков</h3>
          <p>Здесь появятся треки, которым вы сказали «нравится». Отмечайте их сердечком.</p>
          <button className="gg-btn primary" type="button" onClick={onSearch}>Найти музыку</button>
        </div>
      )
    }
    return (
      <TrackList onWave={onWave}
        tracks={likedTracks}
        label="Мне нравится"
        currentTrackId={currentTrackId}
        isPlaying={isPlaying}
        loadingTrack={loadingTrack}
        onPlay={(index) => onPlay(index, likedTracks)}
        getFeedback={getFeedback}
        isFeedbackPending={isFeedbackPending}
        onFeedback={onFeedback}
      />
    )
  }

  function renderHistoryTab(): ReactNode {
    if (historyError) {
      return (
        <div className="gg-banner error" role="alert">
          <span>{historyError}</span>
          <button type="button" onClick={onRefresh}>Обновить</button>
        </div>
      )
    }
    if (historyLoading && !history) {
      return (
        <div className="gg-result-state">
          <span className="gg-spinner" /> Открываем историю…
        </div>
      )
    }
    if (!history) {
      return (
        <div className="gg-collection-empty compact">
          <h3>История пока пуста</h3>
          <p>Прослушивания появятся здесь после запуска треков.</p>
          <button className="gg-btn ghost" type="button" onClick={onRefresh}>Обновить</button>
        </div>
      )
    }
    if (history.days.length === 0) {
      return (
        <div className="gg-collection-empty compact">
          <h3>История пуста</h3>
          <p>В истории приложения пока нет прослушиваний.</p>
          <button className="gg-btn ghost" type="button" onClick={onRefresh}>Обновить</button>
        </div>
      )
    }
    return (
      <div className="gg-history-list">
        {history.statistics ? (
          <p className="gg-playlist-hero-meta">Прослушиваний: {history.statistics.plays} · завершено: {history.statistics.completed} · {Math.round(history.statistics.playedSeconds / 60)} мин.</p>
        ) : null}
        {history.days.map((day) => (
          <section className="gg-history-day" key={day.date}>
            <h3 className="gg-history-date">
              {formatHistoryDate(day.date)}
              <span>{formatCount(day.tracks.length, TRACK_FORMS)}</span>
            </h3>
            <TrackList onWave={onWave}
              tracks={day.tracks}
              label={`История: ${formatHistoryDate(day.date)}`}
              currentTrackId={currentTrackId}
              isPlaying={isPlaying}
              loadingTrack={loadingTrack}
              onPlay={(index) => onPlay(index, day.tracks)}
              getFeedback={getFeedback}
              isFeedbackPending={isFeedbackPending}
              onFeedback={onFeedback}
            />
          </section>
        ))}
      </div>
    )
  }

  return (
    <section className="gg-collection-sheet" aria-label="Коллекция">
      <header className="gg-collection-head">
        <div className="gg-collection-title">
          <p className="gg-eyebrow">коллекция</p>
          <h2>Мой сад</h2>
          <p className="gg-collection-sub">Треки, которым вы сказали «нравится», и ваши плейлисты.</p>
        </div>
        <div className="gg-collection-actions">
          <button className="gg-btn ghost gg-refresh-btn" type="button" onClick={onRefresh} disabled={loading}>
            {loading ? <span className="gg-spinner small" /> : <Icon name="repeat" size={14} />}
            Обновить
          </button>
          <button className="gg-sheet-close" type="button" onClick={onClose} aria-label="Закрыть коллекцию">
            <Icon name="close" size={18} />
          </button>
        </div>
      </header>

      {!selectedPlaylist ? (
        <div className="gg-tabs" role="tablist" aria-label="Разделы коллекции">
          <button
            className={`gg-tab${tab === 'liked' ? ' active' : ''}`}
            type="button"
            role="tab"
            aria-selected={tab === 'liked'}
            onClick={() => onTabChange('liked')}
          >
            <Icon name="heart" size={15} /> Мне нравится
            {likedTracks.length > 0 ? <span>{likedTracks.length}</span> : null}
          </button>
          <button
            className={`gg-tab${tab === 'playlists' ? ' active' : ''}`}
            type="button"
            role="tab"
            aria-selected={tab === 'playlists'}
            onClick={() => onTabChange('playlists')}
          >
            <Icon name="library" size={15} /> Плейлисты
            {playlists.length > 0 ? <span>{playlists.length}</span> : null}
          </button>
          <button
            className={`gg-tab${tab === 'history' ? ' active' : ''}`}
            type="button"
            role="tab"
            aria-selected={tab === 'history'}
            onClick={() => onTabChange('history')}
          >
            <Icon name="history" size={15} /> История
            {history && history.days.length > 0 ? <span>{history.days.length}</span> : null}
          </button>
        </div>
      ) : null}

      <div className="gg-collection-body">
        {tab !== 'history' && error ? (
          <div className="gg-banner error" role="alert">
            <span>{error}</span>
            <button type="button" onClick={onRefresh}>Обновить</button>
          </div>
        ) : null}

        {tab !== 'history' && !collection && loading && !error ? (
          <div className="gg-result-state">
            <span className="gg-spinner" /> Открываем коллекцию…
          </div>
        ) : null}

        {tab !== 'history' && !collection && !loading && !error ? (
          <div className="gg-collection-empty compact">
            <h3>Коллекция не загрузилась</h3>
            <p>Попробуйте обновить данные.</p>
            <button className="gg-btn ghost" type="button" onClick={onRefresh}>Обновить</button>
          </div>
        ) : null}

        {tab === 'history' ? renderHistoryTab() : null}
        {tab !== 'history' && collection && tab === 'liked' ? renderLikedTab() : null}
        {tab !== 'history' && collection && tab === 'playlists' ? renderPlaylistsTab() : null}
      </div>
    </section>
  )
}
