import type { ListeningEvent } from './listening'
import type { QueueNavigationState } from './queue'

export type Quality = 'low' | 'normal' | 'high' | 'lossless'
export type AccentId = 'peach' | 'sage' | 'blue' | 'rose'

export interface Account {
  uid: number
  login: string
  displayName: string
  avatarUrl: string | null
  hasPlus: boolean
}

export interface DeviceLogin {
  userCode: string
  verificationUrl: string
  expiresIn: number
}

export interface AuthState {
  status: 'idle' | 'loading' | 'pending' | 'authenticated' | 'error'
  device?: DeviceLogin
  account?: Account
  error?: string
  secureStorage?: boolean
}

export type AuthEvent = AuthState

export interface TrackArtist {
  id: string
  name: string
}

export interface Track {
  id: string
  title: string
  artists: TrackArtist[]
  albumId: string | null
  albumTitle: string | null
  coverUrl: string | null
  durationMs: number
  available: boolean
  explicit: boolean
  aiMarked?: boolean
}

export interface AlbumBrief {
  id: string
  title: string
  artists: TrackArtist[]
  coverUrl: string | null
  year: number | null
}

export interface ArtistBrief {
  id: string
  name: string
  coverUrl: string | null
}

export interface SearchResult {
  tracks: Track[]
  albums: AlbumBrief[]
  artists: ArtistBrief[]
}

export interface StreamInfo {
  url: string
  codec: string
  bitrateKbps: number
  requestedQuality: Quality
}

export type WaveDiversity = 'default' | 'discover' | 'favorite' | 'popular'
export type WaveLanguage = 'any' | 'russian' | 'not-russian'

export interface AppSettings {
  volume: number
  quality: Quality
  accent: AccentId
  calmBackground: boolean
  waveDiversity: WaveDiversity
  waveLanguage: WaveLanguage
  equalizerEnabled: boolean
  equalizerBands: number[]
}

export type TrackFeedback = 'like' | 'dislike' | 'none'

export interface WaveBatch {
  sessionId: string
  batchId: string | null
  tracks: Track[]
  terminated: boolean
  unknownSession?: boolean
}

export type WaveFeedbackType =
  | 'radioStarted'
  | 'trackStarted'
  | 'trackFinished'
  | 'skip'
  | 'like'
  | 'unlike'
  | 'dislike'
  | 'undislike'

export interface WaveFeedback {
  type: WaveFeedbackType
  trackId?: string
  totalPlayedSeconds?: number
}

export interface LyricLine {
  timeMs: number | null
  text: string
}

export interface LyricsResult {
  trackId: string
  text: string
  synced: boolean
  lines: LyricLine[]
}

export interface HistoryDay {
  date: string
  tracks: Track[]
}

export interface HistoryResult {
  days: HistoryDay[]
  statistics?: { plays: number; completed: number; playedSeconds: number }
}

export interface PlaylistSummary {
  kind: string
  uuid: string | null
  title: string
  trackCount: number
  coverUrl: string | null
  ownerName: string | null
  ownerUid: number | null
  isOwn: boolean
  description: string | null
}

export interface PlaylistDetail {
  playlist: PlaylistSummary
  tracks: Track[]
  revision: number
  positions: number[]
}

export interface CollectionIndex {
  likedIds: string[]
  dislikedIds: string[]
  playlists: PlaylistSummary[]
}

export interface CollectionData {
  likedTracks: Track[]
  dislikedIds: string[]
  playlists: PlaylistSummary[]
}

export interface FeedbackResult {
  trackId: string
  feedback: TrackFeedback
}

export interface WaveSessionState {
  config?: import('./wave-engine').WaveConfig
  sessionId: string
  batchId: string | null
  seeds: string[]
  usedIds: string[]
  playedIds?: string[]
  trackBatches?: Record<string, string | null>
}

export interface PlaybackState {
  queue: Track[]
  currentIndex: number
  currentTime: number
  shuffle: boolean
  navigation?: QueueNavigationState
  repeat: 'off' | 'all' | 'one'
  waveSession: WaveSessionState | null
  waveTracks: Track[]
}

export interface MiniPlayerState {
  track: Track | null
  isPlaying: boolean
  loading: boolean
  currentTime: number
  duration: number
}

export type MiniCommand = 'toggle' | 'next' | 'prev' | 'close'

export interface ControlState {
  track: Track | null
  isPlaying: boolean
  loading: boolean
  currentTime: number
  duration: number
  queueLength: number
  currentIndex: number
  shuffle: boolean
  repeat: 'off' | 'all' | 'one'
  volume: number
}

export interface ControlCommand {
  action: 'toggle' | 'play' | 'pause' | 'next' | 'prev' | 'seek' | 'volume'
  value?: number
  requestId?: string
}

export interface MusicGardenApi {
  authState: () => Promise<AuthState>
  authStart: () => Promise<DeviceLogin>
  authCancel: () => Promise<void>
  logout: () => Promise<void>
  onAuthEvent: (callback: (event: AuthEvent) => void) => () => void
  search: (text: string) => Promise<SearchResult>
  getAlbumTracks: (id: string) => Promise<Track[]>
  getArtistTracks: (id: string) => Promise<Track[]>
  getStream: (trackId: string, quality: Quality) => Promise<StreamInfo>
  getCollection: (force?: boolean) => Promise<CollectionData>
  getCollectionIndex: (force?: boolean) => Promise<CollectionIndex>
  getPlaylist: (kind: string) => Promise<PlaylistDetail>
  createPlaylist: (title: string) => Promise<PlaylistDetail>
  renamePlaylist: (kind: string, title: string) => Promise<PlaylistDetail>
  deletePlaylist: (kind: string) => Promise<void>
  addTrackToPlaylist: (kind: string, trackId: string, albumId: string | null) => Promise<PlaylistDetail>
  removeTrackFromPlaylist: (kind: string, index: number, revision: number, trackId: string, albumId: string | null) => Promise<PlaylistDetail>
  setTrackFeedback: (trackId: string, albumId: string | null, feedback: TrackFeedback) => Promise<FeedbackResult>
  waveOptions: () => Promise<import('./wave-engine').WaveOption[]>
  waveStart: (seeds: string[], excludeAI?: boolean) => Promise<WaveBatch>
  waveNext: (sessionId: string, queueIds: string[], excludeAI?: boolean) => Promise<WaveBatch>
  waveFeedback: (sessionId: string, batchId: string | null, feedback: WaveFeedback) => Promise<void>
  getLyrics: (trackId: string) => Promise<LyricsResult>
  getHistory: () => Promise<HistoryResult>
  recordHistory: (event: ListeningEvent) => Promise<void>
  reportPlay: (trackId: string, albumId: string | null, durationSeconds: number, playedSeconds: number, from: string, endPositionSeconds?: number) => Promise<void>
  getPlaybackState: () => Promise<PlaybackState | null>
  savePlaybackState: (state: PlaybackState) => Promise<void>
  openMini: () => void
  closeMini: () => void
  miniReady: () => void
  publishMiniState: (state: MiniPlayerState) => void
  onMiniState: (callback: (state: MiniPlayerState) => void) => () => void
  sendMiniCommand: (command: MiniCommand) => void
  onPlayerCommand: (callback: (command: MiniCommand) => void) => () => void
  publishControlState: (state: ControlState) => void
  onControlCommand: (callback: (command: ControlCommand) => void) => () => void
  acknowledgeControl: (requestId: string, accepted: boolean) => void
  getSettings: () => Promise<AppSettings>
  setSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>
  windowAction: (action: 'minimize' | 'maximize' | 'close') => void
}
