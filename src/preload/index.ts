import { contextBridge, ipcRenderer } from 'electron'
import type {
  AppSettings,
  AuthEvent,
  AuthState,
  CollectionData,
  CollectionIndex,
  ControlCommand,
  ControlState,
  DeviceLogin,
  FeedbackResult,
  HistoryResult,
  LyricsResult,
  MiniCommand,
  MiniPlayerState,
  MusicGardenApi,
  PlaybackState,
  PlaylistDetail,
  Quality,
  SearchResult,
  StreamInfo,
  TrackFeedback,
  WaveBatch,
  WaveFeedback
} from '../shared/contract'

const api: MusicGardenApi = {
  authState: () => ipcRenderer.invoke('auth:state') as Promise<AuthState>,
  authStart: () => ipcRenderer.invoke('auth:start') as Promise<DeviceLogin>,
  authCancel: () => ipcRenderer.invoke('auth:cancel') as Promise<void>,
  logout: () => ipcRenderer.invoke('auth:logout') as Promise<void>,
  onAuthEvent: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: AuthEvent): void => callback(payload)
    ipcRenderer.on('auth:event', listener)
    return () => ipcRenderer.removeListener('auth:event', listener)
  },
  search: (text: string) => ipcRenderer.invoke('music:search', text) as Promise<SearchResult>,
  getAlbumTracks: (id) => ipcRenderer.invoke('music:album', id),
  getArtistTracks: (id) => ipcRenderer.invoke('music:artist', id),
  getStream: (trackId: string, quality: Quality) =>
    ipcRenderer.invoke('music:stream', trackId, quality) as Promise<StreamInfo>,
  getCollection: (force) => ipcRenderer.invoke('collection:get', force) as Promise<CollectionData>,
  getCollectionIndex: (force) => ipcRenderer.invoke('collection:index', force) as Promise<CollectionIndex>,
  getPlaylist: (kind: string) =>
    ipcRenderer.invoke('collection:playlist', kind) as Promise<PlaylistDetail>,
  createPlaylist: (title: string) =>
    ipcRenderer.invoke('collection:create-playlist', title) as Promise<PlaylistDetail>,
  renamePlaylist: (kind: string, title: string) =>
    ipcRenderer.invoke('collection:rename-playlist', kind, title) as Promise<PlaylistDetail>,
  deletePlaylist: (kind: string) =>
    ipcRenderer.invoke('collection:delete-playlist', kind) as Promise<void>,
  addTrackToPlaylist: (kind: string, trackId: string, albumId: string | null) =>
    ipcRenderer.invoke('collection:add-playlist-track', kind, trackId, albumId) as Promise<PlaylistDetail>,
  removeTrackFromPlaylist: (kind, index, revision, trackId, albumId) =>
    ipcRenderer.invoke('collection:remove-playlist-track', kind, index, revision, trackId, albumId) as Promise<PlaylistDetail>,
  setTrackFeedback: (trackId: string, albumId: string | null, feedback: TrackFeedback) =>
    ipcRenderer.invoke('collection:feedback', trackId, albumId, feedback) as Promise<FeedbackResult>,
  waveOptions: () => ipcRenderer.invoke('wave:options'),
  waveStart: (seeds, excludeAI) => ipcRenderer.invoke('wave:start', seeds, excludeAI) as Promise<WaveBatch>,
  waveNext: (sessionId, queueIds, excludeAI) =>
    ipcRenderer.invoke('wave:next', sessionId, queueIds, excludeAI) as Promise<WaveBatch>,
  waveFeedback: (sessionId: string, batchId: string | null, feedback: WaveFeedback) =>
    ipcRenderer.invoke('wave:feedback', sessionId, batchId, feedback) as Promise<void>,
  getLyrics: (trackId: string) => ipcRenderer.invoke('lyrics:get', trackId) as Promise<LyricsResult>,
  getHistory: () => ipcRenderer.invoke('history:get') as Promise<HistoryResult>,
  recordHistory: (event) => ipcRenderer.invoke('history:add', event) as Promise<void>,
  reportPlay: (trackId: string, albumId: string | null, durationSeconds: number, playedSeconds: number, from: string, endPositionSeconds?: number) =>
    ipcRenderer.invoke('history:report', trackId, albumId, durationSeconds, playedSeconds, from, endPositionSeconds) as Promise<void>,
  getPlaybackState: () => ipcRenderer.invoke('playback:get') as Promise<PlaybackState | null>,
  savePlaybackState: (state: PlaybackState) =>
    ipcRenderer.invoke('playback:save', state) as Promise<void>,
  openMini: () => ipcRenderer.send('mini:open'),
  closeMini: () => ipcRenderer.send('mini:close'),
  miniReady: () => ipcRenderer.send('mini:ready'),
  publishMiniState: (state: MiniPlayerState) => ipcRenderer.send('mini:publish-state', state),
  onMiniState: (callback: (state: MiniPlayerState) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, state: MiniPlayerState): void => callback(state)
    ipcRenderer.on('mini:state', listener)
    return () => ipcRenderer.removeListener('mini:state', listener)
  },
  sendMiniCommand: (command: MiniCommand) => ipcRenderer.send('mini:command', command),
  onPlayerCommand: (callback: (command: MiniCommand) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, command: MiniCommand): void => callback(command)
    ipcRenderer.on('player:command', listener)
    return () => ipcRenderer.removeListener('player:command', listener)
  },
  publishControlState: (state: ControlState) => ipcRenderer.send('control:publish', state),
  onControlCommand: (callback: (command: ControlCommand) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, command: ControlCommand): void => callback(command)
    ipcRenderer.on('control:command', listener)
    return () => ipcRenderer.removeListener('control:command', listener)
  },
  acknowledgeControl: (requestId, accepted) => ipcRenderer.send('control:ack', requestId, accepted),
  getSettings: () => ipcRenderer.invoke('settings:get') as Promise<AppSettings>,
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch) as Promise<AppSettings>,
  windowAction: (action) => ipcRenderer.send('window:action', action)
}

contextBridge.exposeInMainWorld('musicGarden', api)
