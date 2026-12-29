import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type {
  AccentId,
  AppSettings,
  AuthState,
  CollectionData,
  HistoryResult,
  LyricsResult,
  PlaylistDetail,
  Quality,
  SearchResult,
  StreamInfo,
  Track,
  TrackFeedback,
  WaveFeedbackType,
  WaveSessionState
} from '../../shared/contract'
import { ACCENTS, emptyState, gardenBg, logo64, logo128 } from './assets'
import { errorText, formatTime } from './format'
import { AuthScreen } from './components/AuthScreen'
import { CollectionView, type CollectionTab } from './components/CollectionView'
import { Cover } from './components/Cover'
import { FeedbackButtons } from './components/FeedbackButtons'
import { Icon, IconDefs } from './components/Icon'
import { LyricsDrawer } from './components/LyricsDrawer'
import { QueueDrawer } from './components/QueueDrawer'
import { SearchSheet, type SearchTab } from './components/SearchSheet'
import { SettingsDrawer } from './components/SettingsDrawer'
import { WaveView } from './components/WaveView'
import { AudioEngine } from './audio-engine'
import { QueueNavigator } from '../../shared/queue'
import { ListeningSession } from '../../shared/listening'
import { newWaveTracks, nextWaveIndex, recentWaveIds, sameWaveQueue, trimWaveTracks, unplayedWaveIndices, waveTrackRef, WAVE_PREFETCH_THRESHOLD } from '../../shared/wave'

type View = 'now' | 'search' | 'collection' | 'wave'
type Overlay = 'none' | 'queue' | 'settings' | 'lyrics' | 'playlist'
type RepeatMode = 'off' | 'all' | 'one'
type ToastKind = 'success' | 'error'

type WaveSession = WaveSessionState

const EMPTY_RESULTS: SearchResult = { tracks: [], albums: [], artists: [] }
const DEFAULT_SETTINGS: AppSettings = {
  volume: 0.8,
  quality: 'high',
  accent: 'peach',
  calmBackground: false,
  waveDiversity: 'default',
  waveLanguage: 'any',
  equalizerEnabled: false,
  equalizerBands: [0, 0, 0, 0, 0, 0]
}

export default function App(): ReactNode {
  const [auth, setAuth] = useState<AuthState>({ status: 'loading' })
  const [authBusy, setAuthBusy] = useState(false)
  const [authActionError, setAuthActionError] = useState<string | null>(null)

  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS)
  const [settingsError, setSettingsError] = useState<string | null>(null)
  const [view, setView] = useState<View>('now')
  const [overlay, setOverlay] = useState<Overlay>('none')

  const [query, setQuery] = useState('')
  const [submittedQuery, setSubmittedQuery] = useState('')
  const [results, setResults] = useState<SearchResult>(EMPTY_RESULTS)
  const [tab, setTab] = useState<SearchTab>('tracks')
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState<string | null>(null)

  const [queue, setQueue] = useState<Track[]>([])
  const [currentIndex, setCurrentIndex] = useState(-1)
  const [isPlaying, setIsPlaying] = useState(false)
  const [loadingTrack, setLoadingTrack] = useState(false)
  const [trackError, setTrackError] = useState<string | null>(null)
  const [streamInfo, setStreamInfo] = useState<StreamInfo | null>(null)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [shuffle, setShuffle] = useState(false)
  const [repeat, setRepeat] = useState<RepeatMode>('off')

  const [collection, setCollection] = useState<CollectionData | null>(null)
  const [collectionLoading, setCollectionLoading] = useState(false)
  const [collectionError, setCollectionError] = useState<string | null>(null)
  const [collectionTab, setCollectionTab] = useState<CollectionTab>('liked')
  const [playbackReady, setPlaybackReady] = useState(false)
  const [selectedPlaylist, setSelectedPlaylist] = useState<PlaylistDetail | null>(null)
  const [playlistKind, setPlaylistKind] = useState<string | null>(null)
  const [playlistLoading, setPlaylistLoading] = useState(false)
  const [playlistError, setPlaylistError] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<Record<string, TrackFeedback>>({})
  const [feedbackPending, setFeedbackPending] = useState<Record<string, boolean>>({})
  const [toast, setToast] = useState<{ kind: ToastKind; text: string } | null>(null)

  const [wave, setWave] = useState<WaveSession | null>(null)
  const [waveTracks, setWaveTracks] = useState<Track[]>([])
  const [waveLoading, setWaveLoading] = useState(false)
  const [waveError, setWaveError] = useState<string | null>(null)
  const [history, setHistory] = useState<HistoryResult | null>(null)
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [lyrics, setLyrics] = useState<LyricsResult | null>(null)
  const [lyricsLoading, setLyricsLoading] = useState(false)
  const [lyricsError, setLyricsError] = useState<string | null>(null)

  const audioRef = useRef<HTMLAudioElement>(null)
  const volumeTimer = useRef<number | null>(null)
  const toastTimer = useRef<number | null>(null)
  const playRequestRef = useRef(0)
  const searchRequestRef = useRef(0)
  const collectionRequestRef = useRef(0)
  const playlistRequestRef = useRef(0)
  const historyRequestRef = useRef(0)
  const lyricsRequestRef = useRef(0)
  const waveRef = useRef<WaveSession | null>(null)
  const waveTracksRef = useRef<Track[]>([])
  const waveBatchRef = useRef<Map<string, string | null>>(new Map())
  const waveLoadingRef = useRef(false)
  const waveRefillRef = useRef<Promise<boolean> | null>(null)
  const waveAdvanceRef = useRef(false)
  const waveGenerationRef = useRef(0)
  const waveFeedbackRef = useRef<Promise<void>>(Promise.resolve())
  const currentIndexRef = useRef(-1)
  const queueRef = useRef<Track[]>([])
  const audioEngineRef = useRef(new AudioEngine())
  const navigatorRef = useRef(new QueueNavigator())
  const listeningRef = useRef<ListeningSession | null>(null)
  const mediaRequestRef = useRef(0)
  const streamRetryRef = useRef(0)
  const failedTracksRef = useRef(new Set<number>())
  const currentTimeRef = useRef(0)
  const pendingResumeRef = useRef<{ trackId: string; time: number } | null>(null)
  const playbackLoadedRef = useRef<number | null>(null)

  const currentTrack = currentIndex >= 0 ? queue[currentIndex] ?? null : null

  useEffect(() => {
    const unsubscribe = window.musicGarden.onAuthEvent((event) => {
      setAuth(event)
      if (event.status !== 'pending') setAuthBusy(false)
      if (event.status === 'authenticated') setAuthActionError(null)
    })

    window.musicGarden
      .getSettings()
      .then((saved) => {
        setSettings(saved)
        if (audioRef.current) audioRef.current.volume = saved.volume
      })
      .catch(() => undefined)

    window.musicGarden
      .authState()
      .then(setAuth)
      .catch((error) => setAuth({ status: 'error', error: errorText(error) }))

    return () => {
      unsubscribe()
      if (volumeTimer.current !== null) window.clearTimeout(volumeTimer.current)
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current)
      audioEngineRef.current.dispose()
    }
  }, [])

  useEffect(() => {
    if (auth.status === 'authenticated' && auth.account) void loadCollectionIndex()
  }, [auth.status, auth.account?.uid])

  useEffect(() => {
    queueRef.current = queue
  }, [queue])

  useEffect(() => {
    currentTimeRef.current = currentTime
  }, [currentTime])

  useEffect(() => {
    if (auth.status !== 'authenticated' || !auth.account) return
    const uid = auth.account.uid
    if (playbackLoadedRef.current === uid) return
    playbackLoadedRef.current = uid
    let cancelled = false
    void window.musicGarden
      .getPlaybackState()
      .then((state) => {
        if (cancelled) return
        if (state) {
          if (state.queue.length > 0) {
            const index = Math.min(Math.max(0, state.currentIndex), state.queue.length - 1)
            queueRef.current = state.queue
            setQueue(state.queue)
            currentIndexRef.current = index
            setCurrentIndex(index)
            if (state.navigation) navigatorRef.current.restore(state.queue, state.navigation)
            if (state.currentTime > 1) {
              currentTimeRef.current = state.currentTime
              setCurrentTime(state.currentTime)
              pendingResumeRef.current = { trackId: state.queue[index].id, time: state.currentTime }
            }
          }
          setShuffle(state.shuffle)
          setRepeat(state.repeat)
          if (state.waveSession) {
            const saved = state.waveSession
            const active = sameWaveQueue(state.queue, state.waveTracks)
            const legacyPlayed = active ? state.queue.slice(state.shuffle ? state.currentIndex : 0, state.currentIndex + 1).map(waveTrackRef) : []
            const restored = { ...saved, playedIds: saved.playedIds ?? legacyPlayed }
            waveRef.current = restored
            waveTracksRef.current = state.waveTracks
            waveBatchRef.current = new Map(saved.trackBatches
              ? Object.entries(saved.trackBatches)
              : state.waveTracks.map((track) => [waveTrackRef(track), saved.batchId]))
            setWave(restored)
            setWaveTracks(state.waveTracks)
          }
        }
        setPlaybackReady(true)
      })
      .catch(() => setPlaybackReady(true))
    return () => {
      cancelled = true
    }
  }, [auth.status, auth.account?.uid])

  useEffect(() => {
    if (auth.status !== 'authenticated' || !auth.account || !playbackReady) return
    const snapshot = (): Parameters<typeof window.musicGarden.savePlaybackState>[0] => ({
      queue: queueRef.current,
      currentIndex,
      currentTime: audioRef.current && audioRef.current.src ? audioRef.current.currentTime : currentTimeRef.current,
      shuffle,
      navigation: navigatorRef.current.snapshot(),
      repeat,
      waveSession: waveRef.current,
      waveTracks: waveTracksRef.current
    })
    void window.musicGarden.savePlaybackState(snapshot()).catch(() => undefined)
    const timer = window.setInterval(() => {
      void window.musicGarden.savePlaybackState(snapshot()).catch(() => undefined)
    }, 5000)
    const onUnload = (): void => {
      finishListening()
      void window.musicGarden.savePlaybackState(snapshot()).catch(() => undefined)
    }
    window.addEventListener('beforeunload', onUnload)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('beforeunload', onUnload)
    }
  }, [auth.status, auth.account?.uid, playbackReady, queue, currentIndex, shuffle, repeat, wave, waveTracks])

  useEffect(() => {
    window.musicGarden.publishMiniState({ track: currentTrack, isPlaying, loading: loadingTrack, currentTime, duration })
  }, [currentTrack, isPlaying, loadingTrack, currentTime, duration])

  useEffect(() => {
    window.musicGarden.publishControlState({
      track: currentTrack,
      isPlaying,
      loading: loadingTrack,
      currentTime,
      duration,
      queueLength: queue.length,
      currentIndex,
      shuffle,
      repeat,
      volume: settings.volume
    })
  }, [currentTrack, isPlaying, loadingTrack, currentTime, duration, queue, currentIndex, shuffle, repeat, settings.volume])

  useEffect(() => {
    const unsubscribe = window.musicGarden.onControlCommand((command) => {
      const accepted = command.action === 'volume' || (auth.status === 'authenticated' && queueRef.current.length > 0)
      if (command.requestId) window.musicGarden.acknowledgeControl(command.requestId, accepted)
      if (!accepted) return
      if (command.action === 'toggle') togglePlay()
      else if (command.action === 'play') {
        const audio = audioRef.current
        if (audio && audio.paused) togglePlay()
      } else if (command.action === 'pause') {
        const audio = audioRef.current
        if (audio && !audio.paused) togglePlay()
      } else if (command.action === 'next') playNext(false)
      else if (command.action === 'prev') playPrev()
      else if (command.action === 'seek' && typeof command.value === 'number') seek(command.value)
      else if (command.action === 'volume' && typeof command.value === 'number') {
        changeVolume(Math.min(1, Math.max(0, command.value)))
      }
    })
    return unsubscribe
  }, [queue, currentIndex, isPlaying, shuffle, repeat, duration, currentTime, wave, settings.volume, auth.status])

  useEffect(() => {
    const unsubscribe = window.musicGarden.onPlayerCommand((command) => {
      if (command === 'toggle') togglePlay()
      else if (command === 'next') playNext(false)
      else if (command === 'prev') playPrev()
    })
    return unsubscribe
  }, [queue, currentIndex, isPlaying, shuffle, repeat, duration, currentTime, wave])

  useEffect(() => {
    if (!('mediaSession' in navigator)) return
    const media = navigator.mediaSession
    media.metadata = currentTrack ? new MediaMetadata({
      title: currentTrack.title, artist: currentTrack.artists.map(artist => artist.name).join(', '),
      album: currentTrack.albumTitle ?? '',
      artwork: currentTrack.coverUrl ? [{ src: currentTrack.coverUrl }] : []
    }) : null
    media.playbackState = currentTrack ? isPlaying ? 'playing' : 'paused' : 'none'
  }, [currentTrack, isPlaying])

  useEffect(() => {
    if (!('mediaSession' in navigator)) return
    const media = navigator.mediaSession
    const handlers: Partial<Record<MediaSessionAction, MediaSessionActionHandler>> = {
      play: () => { if (audioRef.current?.paused) togglePlay() },
      pause: () => audioRef.current?.pause(),
      nexttrack: () => playNext(false),
      previoustrack: () => playPrev(),
      seekto: details => { if (typeof details.seekTime === 'number') seek(details.seekTime) }
    }
    for (const [action, handler] of Object.entries(handlers)) {
      try { media.setActionHandler(action as MediaSessionAction, handler) } catch { /* not supported on this OS */ }
    }
    return () => { for (const action of Object.keys(handlers)) {
      try { media.setActionHandler(action as MediaSessionAction, null) } catch { /* not supported */ }
    } }
  }, [queue, currentIndex, shuffle, repeat, settings.quality])

  useEffect(() => {
    if (overlay === 'lyrics' && currentTrack && lyrics?.trackId !== currentTrack.id) {
      void loadLyrics(currentTrack.id)
    }
  }, [overlay, currentTrack?.id])

  useEffect(() => {
    audioEngineRef.current.update(settings)
  }, [settings.equalizerEnabled, settings.equalizerBands])

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        if (overlay !== 'none') setOverlay('none')
        else if (view !== 'now') setView('now')
        return
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && auth.status === 'authenticated') {
        event.preventDefault()
        setOverlay('none')
        setView('search')
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [overlay, view, auth.status])

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = settings.volume
  }, [settings.volume])

  function persistSettings(patch: Partial<AppSettings>): void {
    window.musicGarden
      .setSettings(patch)
      .then(() => setSettingsError(null))
      .catch((error) => setSettingsError(errorText(error)))
  }

  function changeAccent(accent: AccentId): void {
    setSettings((prev) => ({ ...prev, accent }))
    persistSettings({ accent })
  }

  function changeCalm(calmBackground: boolean): void {
    setSettings((prev) => ({ ...prev, calmBackground }))
    persistSettings({ calmBackground })
  }

  function changeQuality(quality: Quality): void {
    setSettings((prev) => ({ ...prev, quality }))
    persistSettings({ quality })
    const audio = audioRef.current
    const track = queueRef.current[currentIndexRef.current]
    if (track && audio && !audio.paused && quality !== settings.quality) {
      pendingResumeRef.current = { trackId: track.id, time: audio.currentTime }
      void playAt(currentIndexRef.current, queueRef.current, true, true, quality)
    }
  }

  function changeVolume(volume: number): void {
    setSettings((prev) => ({ ...prev, volume }))
    if (audioRef.current) audioRef.current.volume = volume
    if (volumeTimer.current !== null) window.clearTimeout(volumeTimer.current)
    volumeTimer.current = window.setTimeout(() => {
      volumeTimer.current = null
      persistSettings({ volume })
    }, 350)
  }

  function changeEqualizerEnabled(equalizerEnabled: boolean): void {
    setSettings((prev) => ({ ...prev, equalizerEnabled }))
    persistSettings({ equalizerEnabled })
  }

  function changeEqualizerBands(equalizerBands: number[]): void {
    const bands = equalizerBands.map((value) => Math.min(12, Math.max(-12, Math.round(Number(value) || 0))))
    setSettings((prev) => ({ ...prev, equalizerBands: bands }))
    persistSettings({ equalizerBands: bands })
  }

  function showToast(kind: ToastKind, text: string): void {
    setToast({ kind, text })
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => {
      toastTimer.current = null
      setToast(null)
    }, kind === 'error' ? 4500 : 2600)
  }

  async function loadCollectionIndex(): Promise<void> {
    const requestId = ++collectionRequestRef.current
    try {
      const index = await window.musicGarden.getCollectionIndex()
      if (requestId !== collectionRequestRef.current) return
      const nextFeedback: Record<string, TrackFeedback> = {}
      for (const id of index.dislikedIds) nextFeedback[id] = 'dislike'
      for (const id of index.likedIds) nextFeedback[id] = 'like'
      setFeedback(nextFeedback)
    } catch (error) {
      if (requestId === collectionRequestRef.current) setCollectionError(errorText(error))
    }
  }

  async function loadCollection(force = false): Promise<void> {
    const requestId = ++collectionRequestRef.current
    setCollectionLoading(true)
    setCollectionError(null)
    try {
      const data = await window.musicGarden.getCollection(force)
      if (requestId !== collectionRequestRef.current) return
      setCollection(data)
      const nextFeedback: Record<string, TrackFeedback> = {}
      for (const id of data.dislikedIds) nextFeedback[id] = 'dislike'
      for (const track of data.likedTracks) nextFeedback[track.id] = 'like'
      setFeedback(nextFeedback)
    } catch (error) {
      if (requestId === collectionRequestRef.current) setCollectionError(errorText(error))
    } finally {
      if (requestId === collectionRequestRef.current) setCollectionLoading(false)
    }
  }

  async function openPlaylist(kind: string): Promise<void> {
    const requestId = ++playlistRequestRef.current
    setPlaylistKind(kind)
    setPlaylistLoading(true)
    setPlaylistError(null)
    setSelectedPlaylist(null)
    try {
      const detail = await window.musicGarden.getPlaylist(kind)
      if (requestId !== playlistRequestRef.current) return
      setSelectedPlaylist(detail)
    } catch (error) {
      if (requestId === playlistRequestRef.current) setPlaylistError(errorText(error))
    } finally {
      if (requestId === playlistRequestRef.current) setPlaylistLoading(false)
    }
  }

  function closePlaylist(): void {
    playlistRequestRef.current += 1
    setPlaylistKind(null)
    setPlaylistLoading(false)
    setPlaylistError(null)
    setSelectedPlaylist(null)
  }

  async function createPlaylist(title: string): Promise<void> {
    try {
      const detail = await window.musicGarden.createPlaylist(title)
      setCollectionTab('playlists')
      setPlaylistError(null)
      setPlaylistKind(detail.playlist.kind)
      setSelectedPlaylist(detail)
      showToast('success', `Плейлист «${detail.playlist.title}» создан`)
      await loadCollection()
    } catch (error) {
      showToast('error', errorText(error))
    }
  }

  async function renamePlaylist(kind: string, title: string): Promise<void> {
    try {
      const detail = await window.musicGarden.renamePlaylist(kind, title)
      setSelectedPlaylist(detail)
      showToast('success', 'Плейлист переименован')
      await loadCollection()
    } catch (error) {
      showToast('error', errorText(error))
    }
  }

  async function deletePlaylist(kind: string): Promise<void> {
    try {
      await window.musicGarden.deletePlaylist(kind)
      closePlaylist()
      setCollectionTab('playlists')
      showToast('success', 'Плейлист удалён')
      await loadCollection()
    } catch (error) {
      showToast('error', errorText(error))
    }
  }

  async function removePlaylistTrack(index: number): Promise<void> {
    const kind = playlistKind
    const selected = selectedPlaylist
    const track = selected?.tracks[index]
    if (!kind || !selected || !track) return
    try {
      const detail = await window.musicGarden.removeTrackFromPlaylist(kind, index, selected.revision, track.id, track.albumId)
      setSelectedPlaylist(detail)
      showToast('success', 'Трек убран из плейлиста')
      await loadCollection()
    } catch (error) {
      showToast('error', errorText(error))
    }
  }

  function openPlaylistPicker(): void {
    setOverlay('playlist')
    if (!collection && !collectionLoading) void loadCollection()
  }

  async function addCurrentToPlaylist(kind: string, title: string): Promise<void> {
    if (!currentTrack) return
    try {
      const detail = await window.musicGarden.addTrackToPlaylist(kind, currentTrack.id, currentTrack.albumId)
      if (playlistKind === kind) setSelectedPlaylist(detail)
      setOverlay('none')
      showToast('success', `Добавлено в «${title}»`)
      await loadCollection()
    } catch (error) {
      showToast('error', errorText(error))
    }
  }

  function getTrackFeedback(trackId: string): TrackFeedback {
    return feedback[trackId] ?? 'none'
  }

  async function handleFeedback(track: Track, requested: TrackFeedback): Promise<void> {
    const trackId = track.id
    if (feedbackPending[trackId]) return
    const previous = feedback[trackId] ?? 'none'
    const target = requested === previous ? 'none' : requested
    if (target === previous) return

    const previousCollection = collection
    setFeedback((prev) => ({ ...prev, [trackId]: target }))
    setFeedbackPending((prev) => ({ ...prev, [trackId]: true }))
    setCollection((prev) => {
      if (!prev) return prev
      const likedTracks = target === 'like'
        ? [track, ...prev.likedTracks.filter((item) => item.id !== trackId)]
        : prev.likedTracks.filter((item) => item.id !== trackId)
      const dislikedIds = target === 'dislike'
        ? Array.from(new Set([...prev.dislikedIds.filter((id) => id !== trackId), trackId]))
        : prev.dislikedIds.filter((id) => id !== trackId)
      return { ...prev, likedTracks, dislikedIds }
    })

    try {
      const result = await window.musicGarden.setTrackFeedback(trackId, track.albumId, target)
      setFeedback((prev) => ({ ...prev, [trackId]: result.feedback }))
      if (result.feedback === 'like') showToast('success', 'Добавлено в «Мне нравится»')
      else if (result.feedback === 'dislike') showToast('success', 'Больше не рекомендуем')
      else showToast('success', previous === 'like' ? 'Убрано из «Мне нравится»' : 'Отметка снята')
      const session = waveRef.current
      if (session && waveBatchRef.current.has(waveTrackRef(track))) {
        const waveType: WaveFeedbackType | null =
          result.feedback === 'like'
            ? 'like'
            : result.feedback === 'dislike'
              ? 'dislike'
              : previous === 'like'
                ? 'unlike'
                : previous === 'dislike'
                  ? 'undislike'
                  : null
        if (waveType) {
          sendWave(session, { type: waveType, trackId: waveTrackRef(track) }, track)
        }
      }
    } catch (error) {
      setFeedback((prev) => ({ ...prev, [trackId]: previous }))
      setCollection(previousCollection)
      showToast('error', errorText(error))
    } finally {
      setFeedbackPending((prev) => {
        const next = { ...prev }
        delete next[trackId]
        return next
      })
    }
  }

  async function loadLyrics(trackId: string): Promise<void> {
    const requestId = ++lyricsRequestRef.current
    setLyricsLoading(true)
    setLyricsError(null)
    try {
      const result = await window.musicGarden.getLyrics(trackId)
      if (requestId !== lyricsRequestRef.current) return
      setLyrics(result)
    } catch (error) {
      if (requestId === lyricsRequestRef.current) {
        setLyrics(null)
        setLyricsError(errorText(error))
      }
    } finally {
      if (requestId === lyricsRequestRef.current) setLyricsLoading(false)
    }
  }

  function openLyrics(): void {
    if (!currentTrack) return
    setOverlay('lyrics')
  }

  async function loadHistory(): Promise<void> {
    const requestId = ++historyRequestRef.current
    setHistoryLoading(true)
    setHistoryError(null)
    try {
      const result = await window.musicGarden.getHistory()
      if (requestId !== historyRequestRef.current) return
      setHistory(result)
    } catch (error) {
      if (requestId === historyRequestRef.current) setHistoryError(errorText(error))
    } finally {
      if (requestId === historyRequestRef.current) setHistoryLoading(false)
    }
  }

  function openWave(): void {
    setOverlay('none')
    setView('wave')
  }

  function sendWave(session: WaveSession, feedback: Parameters<typeof window.musicGarden.waveFeedback>[2], track?: Track): void {
    const batchId = track ? waveBatchRef.current.get(waveTrackRef(track)) ?? null : session.batchId
    const generation = waveGenerationRef.current
    waveFeedbackRef.current = waveFeedbackRef.current.then(async () => {
      if (waveGenerationRef.current !== generation) return
      await window.musicGarden.waveFeedback(session.sessionId, batchId, feedback)
    }).catch((error) => { console.warn('Не удалось передать обратную связь волны:', errorText(error)) })
  }

  function finishListening(completed = false): void {
    const session = listeningRef.current
    if (!session) return
    listeningRef.current = null
    const event = session.finish(audioRef.current?.currentTime ?? currentTimeRef.current, completed)
    if (event.playedSeconds < 1 && !completed) return
    const track = event.track
    void window.musicGarden.recordHistory(event).then(() => {
      if (view === 'collection' && collectionTab === 'history') void loadHistory()
    }).catch((error) => console.warn('Не удалось сохранить историю:', errorText(error)))
    void window.musicGarden.reportPlay(track.id, track.albumId, Math.round(track.durationMs / 1000),
      event.playedSeconds, session.source, event.endPositionSeconds).catch(error => console.warn('Не удалось передать прослушивание:', errorText(error)))
    const waveSession = waveRef.current
    if (session.source === 'my-wave' && waveSession && waveBatchRef.current.has(waveTrackRef(track))) {
      sendWave(waveSession, { type: completed ? 'trackFinished' : 'skip', trackId: waveTrackRef(track),
        totalPlayedSeconds: event.playedSeconds }, track)
    }
  }

  async function startWave(): Promise<void> {
    if (waveLoadingRef.current) return
    const generation = ++waveGenerationRef.current
    waveLoadingRef.current = true
    setWaveLoading(true)
    setWaveError(null)
    try {
      const seeds = ['user:onyourwave']
      if (settings.waveDiversity !== 'default') seeds.push(`settingDiversity:${settings.waveDiversity}`)
      if (settings.waveLanguage !== 'any') seeds.push(`settingLanguage:${settings.waveLanguage}`)
      const batch = await window.musicGarden.waveStart(seeds)
      if (generation !== waveGenerationRef.current) return
      const tracks = newWaveTracks(batch.tracks, [])
      if (!batch.sessionId || batch.terminated || tracks.length === 0) throw new Error('Волна не вернула доступные треки. Попробуйте ещё раз.')
      const trackBatches = Object.fromEntries(tracks.map((track) => [waveTrackRef(track), batch.batchId]))
      const session: WaveSession = {
        sessionId: batch.sessionId,
        batchId: batch.batchId,
        seeds,
        usedIds: tracks.map(waveTrackRef),
        playedIds: [],
        trackBatches
      }
      finishListening()
      audioRef.current?.pause()
      waveRef.current = session
      waveTracksRef.current = tracks
      waveBatchRef.current = new Map(Object.entries(trackBatches))
      setWave(session)
      setWaveTracks(tracks)
      setView('now')
      sendWave(session, { type: 'radioStarted' })
      void playAt(nextWaveIndex(tracks, [], shuffle), tracks)
    } catch (error) {
      if (generation === waveGenerationRef.current) setWaveError(errorText(error))
    } finally {
      if (generation === waveGenerationRef.current) {
        waveLoadingRef.current = false
        setWaveLoading(false)
      }
    }
  }

  function loadMoreWave(): Promise<boolean> {
    if (waveRefillRef.current) return waveRefillRef.current
    const session = waveRef.current
    if (!session || waveLoadingRef.current) return Promise.resolve(false)
    const generation = waveGenerationRef.current
    waveLoadingRef.current = true
    setWaveLoading(true)
    setWaveError(null)
    const task = (async (): Promise<boolean> => {
      try {
        await waveFeedbackRef.current
        if (generation !== waveGenerationRef.current) return false
        let batch = await window.musicGarden.waveNext(session.sessionId, recentWaveIds(session.usedIds))
        let restarted = false
        if (batch.unknownSession || batch.terminated) {
          batch = await window.musicGarden.waveStart(session.seeds)
          restarted = true
        }
        if (generation !== waveGenerationRef.current) return false
        if (!batch.sessionId || batch.unknownSession || batch.terminated) throw new Error('Не удалось продолжить волну.')
        const live = waveRef.current!
        const oldWave = waveTracksRef.current
        const seen = [...live.usedIds, ...oldWave.map(waveTrackRef)]
        const fresh = newWaveTracks(batch.tracks, seen)
        const currentQueue = queueRef.current
        const queueIsWave = sameWaveQueue(currentQueue, oldWave)
        const current = queueIsWave ? currentQueue[currentIndexRef.current] : undefined
        const played = live.playedIds ?? []
        const nextWave = trimWaveTracks([...oldWave, ...fresh], played, current ? waveTrackRef(current) : null)
        const batchMap = restarted ? new Map<string, string | null>() : waveBatchRef.current
        for (const track of fresh) batchMap.set(waveTrackRef(track), batch.batchId)
        const retained = new Set(nextWave.map(waveTrackRef))
        for (const id of batchMap.keys()) if (!retained.has(id)) batchMap.delete(id)
        waveBatchRef.current = batchMap
        const nextSession: WaveSession = {
          ...live,
          sessionId: batch.sessionId,
          batchId: batch.batchId,
          usedIds: recentWaveIds([...live.usedIds, ...batch.tracks.map(waveTrackRef)]),
          playedIds: recentWaveIds(played),
          trackBatches: Object.fromEntries(batchMap)
        }
        waveRef.current = nextSession
        waveTracksRef.current = nextWave
        setWave(nextSession)
        setWaveTracks(nextWave)
        if (queueIsWave) {
          queueRef.current = nextWave
          setQueue(nextWave)
          if (current) {
            const index = nextWave.findIndex((track) => waveTrackRef(track) === waveTrackRef(current))
            currentIndexRef.current = index
            setCurrentIndex(index)
          }
        }
        if (restarted) sendWave(nextSession, { type: 'radioStarted' })
        if (fresh.length === 0) throw new Error('Волна пока не прислала новых треков. Нажмите «Следующий» для повторной попытки.')
        return true
      } catch (error) {
        if (generation === waveGenerationRef.current) setWaveError(errorText(error))
        return false
      } finally {
        if (generation === waveGenerationRef.current) {
          waveLoadingRef.current = false
          waveRefillRef.current = null
          setWaveLoading(false)
        }
      }
    })()
    waveRefillRef.current = task
    return task
  }

  async function advanceWave(): Promise<void> {
    if (waveAdvanceRef.current) return
    waveAdvanceRef.current = true
    const generation = waveGenerationRef.current
    const requestId = playRequestRef.current
    try {
      let session = waveRef.current
      if (!session) return
      let index = nextWaveIndex(waveTracksRef.current, session.playedIds ?? [], shuffle)
      // Wait for the same in-flight prefetch instead of issuing a competing request.
      if (index < 0) {
        await loadMoreWave()
        if (generation !== waveGenerationRef.current || requestId !== playRequestRef.current ||
            !sameWaveQueue(queueRef.current, waveTracksRef.current)) return
        session = waveRef.current
        if (!session) return
        index = nextWaveIndex(waveTracksRef.current, session.playedIds ?? [], shuffle)
      }
      if (index >= 0) void playAt(index, waveTracksRef.current, true)
      else {
        setIsPlaying(false)
        setTrackError('Не удалось получить новые треки волны. Нажмите «Следующий», чтобы повторить.')
      }
    } finally {
      if (generation === waveGenerationRef.current) waveAdvanceRef.current = false
    }
  }

  async function startLogin(): Promise<void> {
    setAuthBusy(true)
    setAuthActionError(null)
    try {
      const device = await window.musicGarden.authStart()
      setAuth((prev) => ({ ...prev, status: 'pending', device }))
    } catch (error) {
      const message = errorText(error)
      setAuthActionError(message)
      setAuth((prev) => ({ ...prev, status: 'error', error: message }))
      setAuthBusy(false)
    }
  }

  async function cancelLogin(): Promise<void> {
    await window.musicGarden.authCancel()
    setAuth((prev) => ({ ...prev, status: 'idle', device: undefined }))
  }

  async function logout(): Promise<void> {
    finishListening()
    playRequestRef.current += 1
    audioEngineRef.current.dispose()
    navigatorRef.current = new QueueNavigator()
    failedTracksRef.current.clear()
    waveGenerationRef.current += 1
    waveRefillRef.current = null
    waveAdvanceRef.current = false
    currentIndexRef.current = -1
    searchRequestRef.current += 1
    const audio = audioRef.current
    if (audio) {
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
    }
    setQueue([])
    setCurrentIndex(-1)
    setIsPlaying(false)
    setLoadingTrack(false)
    setStreamInfo(null)
    setCurrentTime(0)
    setDuration(0)
    setTrackError(null)
    setResults(EMPTY_RESULTS)
    setSubmittedQuery('')
    setQuery('')
    setSearchError(null)
    setView('now')
    setOverlay('none')
    setShuffle(false)
    setRepeat('off')
    collectionRequestRef.current += 1
    playlistRequestRef.current += 1
    setCollection(null)
    setCollectionLoading(false)
    setCollectionError(null)
    setCollectionTab('liked')
    setSelectedPlaylist(null)
    setPlaylistKind(null)
    setPlaylistLoading(false)
    setPlaylistError(null)
    historyRequestRef.current += 1
    lyricsRequestRef.current += 1
    playbackLoadedRef.current = null
    pendingResumeRef.current = null
    setPlaybackReady(false)
    currentTimeRef.current = 0
    waveRef.current = null
    waveTracksRef.current = []
    waveBatchRef.current = new Map()
    waveLoadingRef.current = false
    queueRef.current = []
    setWave(null)
    setWaveTracks([])
    setWaveLoading(false)
    setWaveError(null)
    setHistory(null)
    setHistoryLoading(false)
    setHistoryError(null)
    setLyrics(null)
    setLyricsLoading(false)
    setLyricsError(null)
    setFeedback({})
    setFeedbackPending({})
    setToast(null)
    try {
      await window.musicGarden.logout()
    } catch (error) {
      setAuthActionError(errorText(error))
    }
  }

  async function runSearch(text?: string): Promise<void> {
    const clean = (text ?? query).trim()
    if (text !== undefined) setQuery(text)
    if (!clean) return
    const requestId = ++searchRequestRef.current
    setSearching(true)
    setSearchError(null)
    try {
      const result = await window.musicGarden.search(clean)
      if (requestId !== searchRequestRef.current) return
      setResults(result)
      setSubmittedQuery(clean)
      setTab('tracks')
    } catch (error) {
      if (requestId === searchRequestRef.current) setSearchError(errorText(error))
    } finally {
      if (requestId === searchRequestRef.current) setSearching(false)
    }
  }

  function openSearch(): void {
    setOverlay('none')
    setView('search')
  }

  function openNow(): void {
    setOverlay('none')
    setView('now')
  }

  function openCollection(): void {
    setOverlay('none')
    setView('collection')
    if (!collection && !collectionLoading) void loadCollection()
    if (collectionTab === 'history') void loadHistory()
  }

  async function playAt(index: number, list: Track[] = queueRef.current, navigated = false, recovering = false, requestedQuality = settings.quality): Promise<void> {
    const track = list[index]
    if (!track) return
    if (!track.available) {
      setTrackError('Яндекс помечает этот трек как недоступный для воспроизведения.')
      return
    }
    const audio = audioRef.current
    if (!recovering) {
      finishListening()
      streamRetryRef.current = 0
      if (!navigated || list !== queueRef.current) failedTracksRef.current.clear()
      navigatorRef.current.select(list, index, navigated)
    } else listeningRef.current?.pause()
    audio?.pause()
    const requestId = ++playRequestRef.current
    mediaRequestRef.current = 0
    currentIndexRef.current = index
    setCurrentIndex(index)
    if (list !== queueRef.current) {
      queueRef.current = list
      setQueue(list)
    }
    const session = sameWaveQueue(list, waveTracksRef.current) ? waveRef.current : null
    if (session) {
      const playedIds = recentWaveIds([...(session.playedIds ?? []), waveTrackRef(track)])
      const updated = { ...session, playedIds }
      waveRef.current = updated
      setWave(updated)
    }
    if (!recovering) {
      setCurrentTime(0)
      setDuration(0)
      setStreamInfo(null)
    }
    setLoadingTrack(true)
    setTrackError(null)
    try {
      const stream = await window.musicGarden.getStream(track.id, requestedQuality)
      if (requestId !== playRequestRef.current) return
      setStreamInfo(stream)
      if (!audio) return
      try { await audioEngineRef.current.attach(audio, settings) }
      catch (error) { console.warn('Эквалайзер недоступен:', errorText(error)) }
      if (requestId !== playRequestRef.current) return
      mediaRequestRef.current = requestId
      audio.src = stream.url
      audio.volume = settings.volume
      audio.load()
      const pendingResume = pendingResumeRef.current
      pendingResumeRef.current = null
      if (pendingResume && pendingResume.trackId === track.id && pendingResume.time > 1) {
        const targetTime = Math.min(pendingResume.time, Math.max(0, (duration || track.durationMs / 1000) - 1))
        const applyResume = (): void => {
          if (requestId !== playRequestRef.current) return
          try {
            audio.currentTime = targetTime
            currentTimeRef.current = targetTime
            setCurrentTime(targetTime)
          } catch {
            // Позиция не применилась — трек начнётся сначала.
          }
        }
        if (audio.readyState >= 1) applyResume()
        else audio.addEventListener('loadedmetadata', applyResume, { once: true })
      }
      if (!recovering || !listeningRef.current) {
        listeningRef.current = new ListeningSession(track, undefined, session ? 'my-wave' : 'music-garden-desktop')
      }
      await audio.play()
      if (requestId !== playRequestRef.current) return
      listeningRef.current?.resume()
      const activeWave = sameWaveQueue(queueRef.current, waveTracksRef.current) ? waveRef.current : null
      if (requestId === playRequestRef.current && activeWave) {
        if (!recovering && waveBatchRef.current.has(waveTrackRef(track))) {
          sendWave(activeWave, { type: 'trackStarted', trackId: waveTrackRef(track) }, track)
        }
        if (unplayedWaveIndices(waveTracksRef.current, activeWave.playedIds ?? []).length <= WAVE_PREFETCH_THRESHOLD) {
          void loadMoreWave()
        }
      }
    } catch (error) {
      if (requestId === playRequestRef.current) {
        setIsPlaying(false)
        setTrackError(errorText(error))
      }
    } finally {
      if (requestId === playRequestRef.current) setLoadingTrack(false)
    }
  }

  function recoverStream(): void {
    const track = queueRef.current[currentIndexRef.current]
    const audio = audioRef.current
    if (!track || !audio || mediaRequestRef.current !== playRequestRef.current) return
    if (streamRetryRef.current < 1) {
      streamRetryRef.current++
      pendingResumeRef.current = { trackId: track.id, time: audio.currentTime || currentTimeRef.current }
      void playAt(currentIndexRef.current, queueRef.current, true, true)
    } else {
      failedTracksRef.current.add(currentIndexRef.current)
      finishListening()
      setTrackError('Поток недоступен. Переходим к следующему треку.')
      playNext(true, true)
    }
  }

  function togglePlay(): void {
    const audio = audioRef.current
    if (!audio) return
    if (loadingTrack) return
    if (!audio.src || audio.error || mediaRequestRef.current !== playRequestRef.current) {
      if (queueRef.current[currentIndexRef.current]) void playAt(currentIndexRef.current, queueRef.current)
      return
    }
    if (audio.paused) void audio.play().catch((error) => setTrackError(errorText(error)))
    else audio.pause()
  }

  function playNext(auto = false, skipFailure = false): void {
    const list = queueRef.current
    const index = currentIndexRef.current
    if (!list.length) return
    const isWave = waveRef.current && sameWaveQueue(list, waveTracksRef.current)
    if (waveAdvanceRef.current && isWave) return
    if (auto && !skipFailure) finishListening(true)
    if (auto && !skipFailure && repeat === 'one' && list[index]?.available) {
      void playAt(index, list, true)
      return
    }
    if (isWave) {
      // Manual retries clean the failure budget; repeated media failures stop instead of looping forever.
      if (skipFailure && failedTracksRef.current.size >= 3) { setIsPlaying(false); return }
      void advanceWave()
      return
    }
    const next = navigatorRef.current.next(list, index, shuffle, repeat === 'all' || !auto, failedTracksRef.current)
    if (next >= 0) void playAt(next, list, true)
    else { finishListening(); setIsPlaying(false); if (skipFailure) setTrackError('Нет доступных треков в очереди.') }
  }

  function playPrev(): void {
    const audio = audioRef.current
    if (audio && audio.currentTime > 3) {
      audio.currentTime = 0
      setCurrentTime(0)
      return
    }
    const list = queueRef.current
    const current = currentIndexRef.current
    if (!list.length) return
    let previous: number
    if (waveRef.current && sameWaveQueue(list, waveTracksRef.current)) {
      const played = waveRef.current.playedIds ?? []
      const id = list[current] ? waveTrackRef(list[current]) : ''
      const previousId = played[played.lastIndexOf(id) - 1]
      previous = list.findIndex(track => waveTrackRef(track) === previousId)
      if (previous < 0) previous = current
    } else previous = navigatorRef.current.previous(list, current, shuffle, repeat === 'all')
    if (previous >= 0) void playAt(previous, list, true)
  }

  function seek(value: number): void {
    const audio = audioRef.current
    if (!audio) return
    if (!Number.isFinite(value) || !Number.isFinite(audio.duration)) return
    const target = Math.min(audio.duration, Math.max(0, value))
    audio.currentTime = target
    setCurrentTime(target)
  }

  function cycleRepeat(): void {
    setRepeat((prev) => (prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off'))
  }

  if (auth.status !== 'authenticated' || !auth.account) {
    return (
      <>
        <IconDefs />
        <AuthScreen
          auth={auth}
          busy={authBusy}
          error={authActionError}
          onStart={() => void startLogin()}
          onCancel={() => void cancelLogin()}
          onRetry={() => void startLogin()}
        />
      </>
    )
  }

  const account = auth.account
  const accent = ACCENTS[settings.accent] ?? ACCENTS.peach
  const appStyle = {
    '--accent': accent.accent,
    '--accent-deep': accent.deep,
    '--accent-soft': accent.soft,
    '--accent-ink': accent.ink
  } as CSSProperties
  const progressFill = `${duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0}%`
  const repeatActive = repeat !== 'off'
  const repeatTitle = repeat === 'off' ? 'Повтор выключен' : repeat === 'all' ? 'Повтор очереди' : 'Повтор трека'

  return (
    <div className={`gg-app${settings.calmBackground ? ' calm' : ''}`} style={appStyle}>
      <IconDefs />

      <div className="gg-bg-wrap" aria-hidden="true">
        <div className="gg-bg-fallback" />
        <img
          className={`gg-bg-img${settings.calmBackground ? ' is-hidden' : ''}`}
          src={gardenBg}
          alt=""
          draggable={false}
        />
        <div className="gg-bg-shade" />
      </div>

      <header
        className="gg-top"
        onDoubleClick={(event) => {
          if (!(event.target as HTMLElement).closest('button')) window.musicGarden.windowAction('maximize')
        }}
      >
        <div className="gg-brand">
          <img
            className="gg-logo"
            src={logo64}
            srcSet={`${logo64} 1x, ${logo128} 2x`}
            width={42}
            height={42}
            alt=""
            draggable={false}
          />
          <div className="gg-brand-text">
            <strong>Музыкальный Сад</strong>
            <small>музыка за стеклом</small>
          </div>
        </div>
        <div className="gg-top-actions">
          <button
            className="gg-round"
            type="button"
            aria-label="Мини-плеер"
            title="Открыть мини-плеер"
            onClick={() => window.musicGarden.openMini()}
          >
            <Icon name="note" size={16} />
          </button>
          <button
            className="gg-round"
            type="button"
            aria-label="Поиск"
            title="Поиск · Ctrl K"
            onClick={openSearch}
          >
            <Icon name="search" size={16} />
          </button>
          <button
            className="gg-round"
            type="button"
            aria-label="Настройки"
            title="Настройки"
            onClick={() => setOverlay((prev) => (prev === 'settings' ? 'none' : 'settings'))}
          >
            <Icon name="settings" size={16} />
          </button>
          <button
            className="gg-user"
            type="button"
            title="Аккаунт и настройки"
            onClick={() => setOverlay((prev) => (prev === 'settings' ? 'none' : 'settings'))}
          >
            <i>{account.displayName.slice(0, 1).toUpperCase()}</i>
            <span>{account.displayName}{account.hasPlus ? ' · Плюс' : ''}</span>
          </button>
        </div>
      </header>

      {view === 'now' && currentTrack && (
        <main className="gg-stage">
          <div className="gg-cover-wrap">
            <Cover
              key={currentTrack.id}
              src={currentTrack.coverUrl}
              alt={`Обложка: ${currentTrack.title}`}
              className="gg-cover"
            />
            <div className="gg-cover-caption">
              <span>обложка · «{currentTrack.albumTitle ?? currentTrack.title}»</span>
              <span>{streamInfo ? `${streamInfo.codec} · ${streamInfo.bitrateKbps || '—'} кбит/с` : 'Яндекс Музыка'}</span>
            </div>
          </div>

          <section className="gg-glass" aria-label="Сейчас играет">
            <p className="gg-eyebrow">сейчас играет</p>
            <h2>{currentTrack.title}</h2>
            <p className="gg-artist">
              {artistsName(currentTrack)}
              {currentTrack.albumTitle ? <><span>·</span>{currentTrack.albumTitle}</> : null}
            </p>
            <div className="gg-progress">
              <span>{formatTime(currentTime)}</span>
              <input
                type="range"
                className="gg-range gg-progress-range"
                min={0}
                max={Math.max(duration, 0.1)}
                step={0.1}
                value={Math.min(currentTime, duration || 0.1)}
                onChange={(event) => seek(Number(event.target.value))}
                aria-label="Позиция воспроизведения"
                style={{ '--fill': progressFill } as CSSProperties}
              />
              <span>{formatTime(duration)}</span>
            </div>

            <div className="gg-controls">
              <button
                className={`g-ctrl${shuffle ? ' is-on' : ''}`}
                type="button"
                onClick={() => setShuffle((prev) => !prev)}
                aria-pressed={shuffle}
                aria-label={shuffle ? 'Выключить перемешивание' : 'Включить перемешивание'}
                title={shuffle ? 'Перемешивание включено' : 'Перемешать'}
              >
                <Icon name="shuffle" size={18} />
              </button>
              <button className="g-ctrl" type="button" onClick={playPrev} aria-label="Предыдущий трек" title="Предыдущий трек">
                <Icon name="prev" size={18} />
              </button>
              <button
                className="g-play"
                type="button"
                onClick={togglePlay}
                aria-label={isPlaying ? 'Пауза' : 'Играть'}
                title={isPlaying ? 'Пауза' : 'Играть'}
              >
                {loadingTrack ? <span className="gg-spinner small light" /> : <Icon name={isPlaying ? 'pause' : 'play'} size={25} />}
              </button>
              <button className="g-ctrl" type="button" onClick={() => playNext(false)} aria-label="Следующий трек" title="Следующий трек">
                <Icon name="next" size={18} />
              </button>
              <button
                className={`g-ctrl g-repeat${repeatActive ? ' is-on' : ''}`}
                type="button"
                onClick={cycleRepeat}
                aria-label={repeatTitle}
                title={repeatTitle}
              >
                <Icon name="repeat" size={18} />
                {repeat === 'one' && <span className="gg-repeat-one">1</span>}
              </button>
            </div>

            <div className="gg-pills">
              <button className="gg-pill active" type="button" onClick={() => setOverlay('queue')}>
                <Icon name="queue" size={14} /> Очередь · {queue.length}
              </button>
              <button className="gg-pill" type="button" onClick={openLyrics} title="Показать текст песни">
                <Icon name="lyrics" size={14} /> Текст
              </button>
              <button className="gg-pill" type="button" onClick={openPlaylistPicker} title="Добавить трек в плейлист">
                <Icon name="library" size={14} /> В плейлист
              </button>
              <FeedbackButtons
                feedback={getTrackFeedback(currentTrack.id)}
                busy={Boolean(feedbackPending[currentTrack.id])}
                labeled
                onChange={(value) => void handleFeedback(currentTrack, value)}
              />
            </div>

            <button className="gg-wave-mini" type="button" onClick={openWave} title="Открыть «Мою волну»">
              <Icon name="wave" size={19} />
              <span className="gg-wave-text">
                <b>Моя волна</b>
                <span>{wave ? 'волна активна · продолжить' : 'персональная подборка'}</span>
              </span>
              <Icon name="arrow" size={15} />
            </button>
          </section>
        </main>
      )}

      {view === 'now' && !currentTrack && (
        <main className="gg-empty">
          <img
            className="gg-empty-art"
            src={emptyState}
            alt="Красная панда с лейкой среди комнатных растений"
            draggable={false}
          />
          <h2>Ничего не играет</h2>
          <p>Найдите трек в поиске или запустите «Мою волну».</p>
          <div className="gg-empty-actions">
            <button className="gg-btn primary" type="button" onClick={openSearch}>Найти музыку</button>
            <button className="gg-btn ghost" type="button" onClick={openWave}>
              Включить волну
            </button>
          </div>
        </main>
      )}

      {view === 'search' && (
        <SearchSheet
          query={query}
          onQueryChange={setQuery}
          submittedQuery={submittedQuery}
          results={results}
          tab={tab}
          onTabChange={setTab}
          searching={searching}
          error={searchError}
          onSearch={(text) => void runSearch(text)}
          onPlay={(index, list) => void playAt(index, list)}
          onClose={openNow}
          currentTrackId={currentTrack?.id ?? null}
          isPlaying={isPlaying}
          loadingTrack={loadingTrack}
          getFeedback={getTrackFeedback}
          isFeedbackPending={(trackId) => Boolean(feedbackPending[trackId])}
          onFeedback={(track, value) => void handleFeedback(track, value)}
        />
      )}

      {view === 'collection' && (
        <CollectionView
          collection={collection}
          loading={collectionTab === 'history' ? historyLoading : collectionLoading}
          error={collectionError}
          tab={collectionTab}
          onTabChange={(nextTab) => {
            setCollectionTab(nextTab)
            if (nextTab !== 'playlists') closePlaylist()
            if (nextTab === 'history') void loadHistory()
          }}
          onRefresh={() => {
            if (collectionTab === 'history') void loadHistory()
            else void loadCollection(true)
          }}
          onClose={openNow}
          onSearch={openSearch}
          onPlay={(index, list) => void playAt(index, list)}
          currentTrackId={currentTrack?.id ?? null}
          isPlaying={isPlaying}
          loadingTrack={loadingTrack}
          getFeedback={getTrackFeedback}
          isFeedbackPending={(trackId) => Boolean(feedbackPending[trackId])}
          onFeedback={(track, value) => void handleFeedback(track, value)}
          selectedPlaylist={selectedPlaylist}
          playlistKind={playlistKind}
          playlistLoading={playlistLoading}
          playlistError={playlistError}
          onOpenPlaylist={(kind) => void openPlaylist(kind)}
          onClosePlaylist={closePlaylist}
          onCreatePlaylist={createPlaylist}
          onRenamePlaylist={renamePlaylist}
          onDeletePlaylist={deletePlaylist}
          onRemovePlaylistTrack={removePlaylistTrack}
          history={history}
          historyLoading={historyLoading}
          historyError={historyError}
        />
      )}

      {view === 'wave' && (
        <WaveView
          settings={settings}
          waveActive={Boolean(wave)}
          tracks={waveTracks}
          loading={waveLoading}
          error={waveError}
          onStart={() => void startWave()}
          onNextPortion={() => void loadMoreWave()}
          onSettingsChange={(patch) => void persistSettings(patch)}
          onClose={openNow}
          onPlay={(index) => {
            const list = waveTracksRef.current
            void playAt(index, list)
          }}
          currentTrackId={currentTrack?.id ?? null}
          isPlaying={isPlaying}
          loadingTrack={loadingTrack}
          getFeedback={getTrackFeedback}
          isFeedbackPending={(trackId) => Boolean(feedbackPending[trackId])}
          onFeedback={(track, value) => void handleFeedback(track, value)}
        />
      )}

      {currentTrack && view === 'now' && (
        <button
          className="gg-queue-tab"
          type="button"
          onClick={() => setOverlay((prev) => (prev === 'queue' ? 'none' : 'queue'))}
          aria-label={`Открыть очередь, треков: ${queue.length}`}
        >
          <Icon name="queue" size={15} />Очередь · {queue.length}
        </button>
      )}

      <nav className="gg-capsule" aria-label="Основная навигация">
        <button type="button" className={view === 'search' ? 'active' : ''} onClick={openSearch}>
          <Icon name="search" size={16} /> Поиск
        </button>
        <button
          type="button"
          className={view === 'collection' ? 'active' : ''}
          onClick={openCollection}
        >
          <Icon name="library" size={16} /> Коллекция
        </button>
        <button
          type="button"
          className={view === 'wave' ? 'active' : ''}
          onClick={openWave}
        >
          <Icon name="wave" size={16} /> Волна
        </button>
        <button type="button" className={view === 'now' ? 'active' : ''} onClick={openNow}>
          <Icon name="home" size={16} /> Сейчас
        </button>
      </nav>

      {overlay === 'queue' && (
        <QueueDrawer
          queue={queue}
          currentIndex={currentIndex}
          isPlaying={isPlaying}
          loadingTrack={loadingTrack}
          onPlay={(index) => void playAt(index, queue)}
          getFeedback={getTrackFeedback}
          isFeedbackPending={(trackId) => Boolean(feedbackPending[trackId])}
          onFeedback={(track, value) => void handleFeedback(track, value)}
          onClose={() => setOverlay('none')}
        />
      )}

      {overlay === 'lyrics' && currentTrack && (
        <LyricsDrawer
          track={currentTrack}
          lyrics={lyrics && lyrics.trackId === currentTrack.id ? lyrics : null}
          loading={lyricsLoading}
          error={lyricsError}
          currentTime={currentTime}
          onClose={() => setOverlay('none')}
          onRetry={() => void loadLyrics(currentTrack.id)}
          onSeek={seek}
        />
      )}

      {overlay === 'playlist' && (
        <div className="gg-modal-backdrop" onClick={() => setOverlay('none')}>
          <div
            className="gg-playlist-picker"
            role="dialog"
            aria-modal="true"
            aria-label="Добавить в плейлист"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="gg-picker-head">
              <h3>Добавить в плейлист</h3>
              <button className="gg-sheet-close" type="button" onClick={() => setOverlay('none')} aria-label="Закрыть">
                <Icon name="close" size={16} />
              </button>
            </div>
            {currentTrack ? (
              <p className="gg-picker-track">«{currentTrack.title}» — {artistsName(currentTrack)}</p>
            ) : null}
            {collectionLoading && !collection ? (
              <div className="gg-result-state">
                <span className="gg-spinner" /> Загружаем плейлисты…
              </div>
            ) : (collection?.playlists ?? []).filter((playlist) => playlist.isOwn).length === 0 ? (
              <p className="gg-drawer-empty">
                Своих плейлистов пока нет. Создайте его в разделе «Коллекция → Плейлисты».
              </p>
            ) : (
              <div className="gg-picker-list">
                {(collection?.playlists ?? [])
                  .filter((playlist) => playlist.isOwn)
                  .map((playlist) => (
                    <button
                      key={playlist.kind}
                      type="button"
                      className="gg-picker-item"
                      onClick={() => void addCurrentToPlaylist(playlist.kind, playlist.title)}
                    >
                      <Icon name="library" size={15} />
                      <span>
                        <strong>{playlist.title}</strong>
                      </span>
                    </button>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}

      {overlay === 'settings' && (
        <SettingsDrawer
          account={account}
          settings={settings}
          settingsError={settingsError}
          streamInfo={streamInfo}
          onAccent={changeAccent}
          onCalm={changeCalm}
          onQuality={changeQuality}
          onVolume={changeVolume}
          onEqualizerEnabled={changeEqualizerEnabled}
          onEqualizerBands={changeEqualizerBands}
          onLogout={() => void logout()}
          onClose={() => setOverlay('none')}
        />
      )}

      {(trackError || toast) && (
        <div
          className={`gg-toast${trackError ? ' error' : toast?.kind === 'success' ? ' success' : ' error'}`}
          role="alert"
        >
          <span>{trackError ?? toast?.text}</span>
          <button
            type="button"
            onClick={() => {
              setTrackError(null)
              setToast(null)
            }}
            aria-label="Скрыть сообщение"
          >
            <Icon name="close" size={14} />
          </button>
        </div>
      )}

      <audio
        ref={audioRef}
        preload="auto"
        crossOrigin="anonymous"
        onPlaying={() => { setIsPlaying(true); listeningRef.current?.resume() }}
        onWaiting={() => listeningRef.current?.pause()}
        onPause={() => { setIsPlaying(false); listeningRef.current?.pause() }}
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime)}
        onDurationChange={(event) => {
          const value = event.currentTarget.duration
          setDuration(Number.isFinite(value) ? value : 0)
        }}
        onEnded={() => { if (mediaRequestRef.current === playRequestRef.current) playNext(true) }}
        onError={(event) => {
          const audio = event.currentTarget
          if (!audio.src || audio.error?.code === 1) return
          recoverStream()
        }}
      />
      <span className="gg-credit" title="Автор: NRLRM">NRLRM</span>
    </div>
  )
}

function artistsName(track: Track): string {
  return track.artists.length ? track.artists.map((artist) => artist.name).join(', ') : 'Неизвестный исполнитель'
}
