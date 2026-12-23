import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { join } from 'node:path'
import { app, BrowserWindow, Menu, Tray, ipcMain, nativeImage, shell } from 'electron'
import type {
  AppSettings,
  AuthEvent,
  CollectionData,
  ControlCommand,
  ControlState,
  MiniCommand,
  MiniPlayerState,
  Quality,
  TrackFeedback,
  WaveFeedback,
  WaveFeedbackType
} from '../shared/contract'
import { AuthService } from './auth'
import { YandexMusicApi } from './api/yandex'
import { HistoryStore } from './history'
import { PlaybackStore } from './playback'
import { SettingsStore } from './store'

app.setName('Музыкальный Сад')
// Portable-сборка electron-builder кладёт данные рядом с exe, а не в %APPDATA%.
// Данные лежат в %APPDATA%\MuzykalnySad, а у портативной сборки — в MuzykalnySadData рядом с exe.
const portableDir = process.env.PORTABLE_EXECUTABLE_DIR
if (portableDir) app.setPath('userData', join(portableDir, 'MuzykalnySadData'))
else app.setPath('userData', join(app.getPath('appData'), 'MuzykalnySad'))
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

let mainWindow: BrowserWindow | null = null
let miniWindow: BrowserWindow | null = null
let tray: Tray | null = null
let auth: AuthService
let store: SettingsStore
let history: HistoryStore
let playback: PlaybackStore
let lastMiniState: MiniPlayerState | null = null
let latestControlState: ControlState | null = null
let apiToken = ''
let apiServer: Server | null = null
let likedCache: { uid: number; expiresAt: number; data: CollectionData } | null = null
let isQuitting = false
const api = new YandexMusicApi()
const CONTROL_PORT = Number(process.env.MUSICGARDEN_API_PORT) || 38491
const QUALITIES: Quality[] = ['low', 'normal', 'high', 'lossless']

function publishAuth(event: AuthEvent): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('auth:event', event)
  }
}

function createWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1040,
    minHeight: 690,
    backgroundColor: '#e9efe9',
    title: 'Музыкальный Сад',
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#00000000',
      symbolColor: '#2f4538',
      height: 64
    },
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false
    }
  })

  mainWindow.on('ready-to-show', () => mainWindow?.show())
  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault()
      mainWindow?.hide()
    }
  })
  mainWindow.on('minimize', () => {
    mainWindow?.hide()
  })
  mainWindow.on('closed', () => {
    mainWindow = null
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const devUrl = process.env.ELECTRON_RENDERER_URL
    const allowed = devUrl ? url.startsWith(devUrl) : url.startsWith('file://')
    if (!allowed) {
      event.preventDefault()
      if (/^https:\/\//i.test(url)) void shell.openExternal(url)
    }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

function requireString(value: unknown, name: string, maxLength = 256): string {
  if (typeof value !== 'string' || value.length > maxLength) {
    throw new Error(`Некорректный параметр: ${name}`)
  }
  return value
}

async function requireAccountUid(): Promise<number> {
  const state = await auth.getState()
  const uid = state.account?.uid
  if (!uid) throw new Error('Вы не вошли в аккаунт Яндекса.')
  return uid
}

const WAVE_FEEDBACK_TYPES: WaveFeedbackType[] = [
  'radioStarted',
  'trackStarted',
  'trackFinished',
  'skip',
  'like',
  'unlike',
  'dislike',
  'undislike'
]

function requireStringArray(value: unknown, name: string, maxItems: number): string[] {
  if (!Array.isArray(value) || value.length > maxItems) {
    throw new Error(`Некорректный параметр: ${name}`)
  }
  return value.map((item) => requireString(item, name, 200).trim()).filter(Boolean)
}

function showMainWindow(): void {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow()
    return
  }
  if (mainWindow.isMinimized()) mainWindow.restore()
  mainWindow.show()
  mainWindow.focus()
}

function sendPlayerCommand(command: MiniCommand): void {
  if (command === 'close') {
    if (miniWindow && !miniWindow.isDestroyed()) miniWindow.close()
    return
  }
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('player:command', command)
  }
}

function createTray(): void {
  if (tray) return
  const iconPath = app.isPackaged ? join(process.resourcesPath, 'icon.png') : join(app.getAppPath(), 'build/icon.png')
  let image = nativeImage.createFromPath(iconPath)
  if (image.isEmpty()) return
  image = image.resize({ width: 16, height: 16 })
  tray = new Tray(image)
  tray.setToolTip('Музыкальный Сад')
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Открыть Музыкальный Сад', click: () => showMainWindow() },
      { type: 'separator' },
      { label: 'Играть / Пауза', click: () => sendPlayerCommand('toggle') },
      { label: 'Следующий трек', click: () => sendPlayerCommand('next') },
      { label: 'Предыдущий трек', click: () => sendPlayerCommand('prev') },
      { type: 'separator' },
      { label: 'Мини-плеер', click: () => createMiniWindow() },
      { type: 'separator' },
      {
        label: 'Выход',
        click: () => {
          isQuitting = true
          app.quit()
        }
      }
    ])
  )
  tray.on('click', () => showMainWindow())
  tray.on('double-click', () => showMainWindow())
}

function createMiniWindow(): void {
  if (miniWindow && !miniWindow.isDestroyed()) {
    miniWindow.show()
    miniWindow.focus()
    return
  }
  miniWindow = new BrowserWindow({
    width: 340,
    height: 148,
    minWidth: 300,
    minHeight: 120,
    frame: false,
    resizable: false,
    alwaysOnTop: true,
    backgroundColor: '#edf4ee',
    title: 'Мини-плеер',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false
    }
  })
  miniWindow.setMenuBarVisibility(false)
  miniWindow.on('closed', () => {
    miniWindow = null
  })
  if (process.env.ELECTRON_RENDERER_URL) {
    void miniWindow.loadURL(`${process.env.ELECTRON_RENDERER_URL}?mini=1`)
  } else {
    void miniWindow.loadFile(join(__dirname, '../renderer/index.html'), { query: { mini: '1' } })
  }
}

function ensureApiToken(): string {
  const file = join(app.getPath('userData'), 'api-token.txt')
  try {
    if (existsSync(file)) {
      const saved = readFileSync(file, 'utf8').trim()
      if (saved.length >= 16) return saved
    }
  } catch {
    // Пересоздадим токен ниже.
  }
  const token = randomBytes(24).toString('hex')
  try {
    mkdirSync(app.getPath('userData'), { recursive: true })
    writeFileSync(file, token, 'utf8')
  } catch {
    // Если файл не записать, токен всё равно будет действовать до перезапуска.
  }
  return token
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  })
  res.end(JSON.stringify(payload))
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  let raw = ''
  for await (const chunk of req) {
    raw += Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk)
    if (raw.length > 1_000_000) throw new Error('Слишком большой запрос.')
  }
  if (!raw.trim()) return {}
  try {
    const parsed = JSON.parse(raw) as unknown
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {}
  } catch {
    throw new Error('Некорректный JSON в теле запроса.')
  }
}

async function getCollectionCached(force = false): Promise<CollectionData> {
  const uid = await requireAccountUid()
  const token = await auth.requireToken()
  if (!force && likedCache && likedCache.uid === uid && likedCache.expiresAt > Date.now()) {
    return likedCache.data
  }
  const data = await api.getCollection(token, uid)
  likedCache = { uid, expiresAt: Date.now() + 60_000, data }
  return data
}

function invalidateCollectionCache(): void {
  likedCache = null
}

function checkApiToken(req: IncomingMessage, url: URL): boolean {
  const header = req.headers['x-musicgarden-token']
  const authHeader = req.headers.authorization
  const bearer = typeof authHeader === 'string' && /^Bearer\s+/i.test(authHeader) ? authHeader.replace(/^Bearer\s+/i, '').trim() : ''
  const fromQuery = url.searchParams.get('token') || ''
  const supplied = (typeof header === 'string' ? header.trim() : '') || bearer || fromQuery
  return supplied.length > 0 && supplied === apiToken
}

function sendControlCommand(action: ControlCommand['action'], value?: number): void {
  const command: ControlCommand = { action }
  if (typeof value === 'number' && Number.isFinite(value)) command.value = value
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('control:command', command)
}

function startControlServer(): void {
  if (apiServer) return
  apiToken = ensureApiToken()
  apiServer = createServer((req, res) => {
    void handleControlRequest(req, res).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error)
      sendJson(res, 500, { ok: false, error: message })
    })
  })
  apiServer.on('error', () => {
    // Порт занят или сервер недоступен — приложение продолжает работать без внешнего API.
  })
  apiServer.listen(CONTROL_PORT, '127.0.0.1')
}

async function handleControlRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const url = new URL(req.url || '/', 'http://127.0.0.1')
  const pathname = url.pathname.replace(/\/+$/, '') || '/'
  const method = req.method || 'GET'

  if (method === 'GET' && pathname === '/api/health') {
    sendJson(res, 200, { ok: true, app: 'Музыкальный сад', version: app.getVersion() })
    return
  }
  if (!checkApiToken(req, url)) {
    sendJson(res, 401, { ok: false, error: 'Нужен заголовок X-MusicGarden-Token (файл api-token.txt в папке MuzykalnySad).' })
    return
  }

  try {
    if (method === 'GET' && pathname === '/api/state') {
      sendJson(res, 200, { ok: true, state: latestControlState })
      return
    }

    if (method === 'POST' && pathname === '/api/command') {
      const body = await readJsonBody(req)
      const action = body.action
      if (action === 'toggle' || action === 'play' || action === 'pause' || action === 'next' || action === 'prev' || action === 'seek' || action === 'volume') {
        const value = typeof body.value === 'number' ? body.value : undefined
        sendControlCommand(action, value)
        sendJson(res, 200, { ok: true, action, value })
        return
      }
      sendJson(res, 400, { ok: false, error: 'Допустимые action: toggle, play, pause, next, prev, seek, volume.' })
      return
    }

    if (method === 'POST' && ['/api/play', '/api/pause', '/api/toggle', '/api/next', '/api/prev'].includes(pathname)) {
      const action = pathname.slice('/api/'.length) as ControlCommand['action']
      sendControlCommand(action)
      sendJson(res, 200, { ok: true, action })
      return
    }

    if (method === 'GET' && pathname === '/api/liked') {
      const query = (url.searchParams.get('query') || '').trim().toLowerCase()
      const limitRaw = Number(url.searchParams.get('limit') || '50')
      const offsetRaw = Number(url.searchParams.get('offset') || '0')
      const limit = Number.isFinite(limitRaw) ? Math.min(200, Math.max(1, Math.trunc(limitRaw))) : 50
      const offset = Number.isFinite(offsetRaw) ? Math.max(0, Math.trunc(offsetRaw)) : 0
      const collection = await getCollectionCached(url.searchParams.get('refresh') === '1')
      const all = collection.likedTracks
      const filtered = query
        ? all.filter((track) => {
            const haystack = [track.title, track.albumTitle ?? '', ...track.artists.map((artist) => artist.name)].join(' ').toLowerCase()
            return haystack.includes(query)
          })
        : all
      sendJson(res, 200, {
        ok: true,
        total: all.length,
        matched: filtered.length,
        offset,
        limit,
        tracks: filtered.slice(offset, offset + limit)
      })
      return
    }

    if (method === 'GET' && pathname === '/api/collection') {
      const collection = await getCollectionCached(url.searchParams.get('refresh') === '1')
      sendJson(res, 200, {
        ok: true,
        likedCount: collection.likedTracks.length,
        dislikedCount: collection.dislikedIds.length,
        playlists: collection.playlists
      })
      return
    }

    if (method === 'GET' && pathname === '/api/collection/playlists') {
      const collection = await getCollectionCached(url.searchParams.get('refresh') === '1')
      sendJson(res, 200, { ok: true, playlists: collection.playlists })
      return
    }

    if (method === 'GET' && pathname === '/api/search') {
      const q = (url.searchParams.get('q') || url.searchParams.get('query') || '').trim()
      if (!q) {
        sendJson(res, 400, { ok: false, error: 'Укажите параметр q — поисковый запрос.' })
        return
      }
      const limitRaw = Number(url.searchParams.get('limit') || '20')
      const limit = Number.isFinite(limitRaw) ? Math.min(100, Math.max(1, Math.trunc(limitRaw))) : 20
      const token = await auth.requireToken()
      const result = await api.search(token, q)
      sendJson(res, 200, {
        ok: true,
        query: q,
        tracks: result.tracks.slice(0, limit),
        albums: result.albums.slice(0, limit),
        artists: result.artists.slice(0, limit)
      })
      return
    }

    if (method === 'POST' && pathname === '/api/playlists') {
      const body = await readJsonBody(req)
      const title = typeof body.title === 'string' ? body.title.trim() : ''
      if (!title) {
        sendJson(res, 400, { ok: false, error: 'Укажите title плейлиста.' })
        return
      }
      const token = await auth.requireToken()
      const uid = await requireAccountUid()
      const detail = await api.createPlaylist(token, uid, title)
      invalidateCollectionCache()
      sendJson(res, 201, { ok: true, playlist: detail.playlist, revision: detail.revision, tracks: detail.tracks })
      return
    }

    const playlistMatch = pathname.match(/^\/api\/playlists\/([^/]+)(?:\/(rename|tracks)(?:\/(\d+))?)?$/)
    if (playlistMatch) {
      const kind = decodeURIComponent(playlistMatch[1])
      const tail = playlistMatch[2]
      const indexPart = playlistMatch[3]
      const token = await auth.requireToken()
      const uid = await requireAccountUid()

      if (method === 'GET' && !tail) {
        const detail = await api.getPlaylist(token, uid, kind)
        sendJson(res, 200, { ok: true, playlist: detail.playlist, revision: detail.revision, tracks: detail.tracks })
        return
      }
      if (method === 'POST' && tail === 'rename') {
        const body = await readJsonBody(req)
        const title = typeof body.title === 'string' ? body.title.trim() : ''
        if (!title) {
          sendJson(res, 400, { ok: false, error: 'Укажите title.' })
          return
        }
        const detail = await api.renamePlaylist(token, uid, kind, title)
        invalidateCollectionCache()
        sendJson(res, 200, { ok: true, playlist: detail.playlist, revision: detail.revision, tracks: detail.tracks })
        return
      }
      if (method === 'DELETE' && !tail) {
        await api.deletePlaylist(token, uid, kind)
        invalidateCollectionCache()
        sendJson(res, 200, { ok: true, deleted: kind })
        return
      }
      if (method === 'POST' && tail === 'tracks' && !indexPart) {
        const body = await readJsonBody(req)
        const inputTracks: Array<{ id: string; albumId: string | null }> = []
        if (typeof body.trackId === 'string' && body.trackId.trim()) {
          inputTracks.push({
            id: body.trackId.trim(),
            albumId: typeof body.albumId === 'string' ? body.albumId.trim() : null
          })
        }
        if (Array.isArray(body.tracks)) {
          for (const raw of body.tracks) {
            if (!raw || typeof raw !== 'object') continue
            const item = raw as Record<string, unknown>
            const id = typeof item.id === 'string' ? item.id.trim() : typeof item.trackId === 'string' ? item.trackId.trim() : ''
            if (!id) continue
            const albumId = typeof item.albumId === 'string' ? item.albumId.trim() : null
            inputTracks.push({ id, albumId })
          }
        }
        if (inputTracks.length === 0) {
          sendJson(res, 400, { ok: false, error: 'Передайте trackId/albumId или массив tracks.' })
          return
        }
        let detail = await api.getPlaylist(token, uid, kind)
        for (const item of inputTracks) {
          detail = await api.addTrackToPlaylist(token, uid, kind, item.id, item.albumId)
        }
        invalidateCollectionCache()
        sendJson(res, 200, { ok: true, added: inputTracks.length, playlist: detail.playlist, revision: detail.revision, tracks: detail.tracks })
        return
      }
      if (method === 'DELETE' && tail === 'tracks' && indexPart !== undefined) {
        const index = Number(indexPart)
        if (!Number.isInteger(index) || index < 0) {
          sendJson(res, 400, { ok: false, error: 'Некорректный индекс трека.' })
          return
        }
        const detail = await api.removeTrackFromPlaylist(token, uid, kind, index)
        invalidateCollectionCache()
        sendJson(res, 200, { ok: true, playlist: detail.playlist, revision: detail.revision, tracks: detail.tracks })
        return
      }
    }

    sendJson(res, 404, { ok: false, error: `Неизвестный маршрут: ${method} ${pathname}` })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    const status = /войдите|сессия|OAuth|401|unauthorized/i.test(message) ? 401 : 500
    sendJson(res, status, { ok: false, error: message })
  }
}

function registerIpc(): void {
  ipcMain.handle('auth:state', () => auth.getState())
  ipcMain.handle('auth:start', async () => {
    const device = await auth.startDevice()
    await shell.openExternal(device.verificationUrl)
    return device
  })
  ipcMain.handle('auth:cancel', () => auth.cancel())
  ipcMain.handle('auth:logout', () => auth.logout())

  ipcMain.handle('music:search', async (_event, text: unknown) => {
    const query = requireString(text, 'поисковый запрос', 200).trim()
    const token = await auth.requireToken()
    return api.search(token, query)
  })

  ipcMain.handle('music:stream', async (_event, trackId: unknown, quality: unknown) => {
    const id = requireString(trackId, 'идентификатор трека', 80).trim()
    const selected = QUALITIES.includes(quality as Quality) ? (quality as Quality) : store.get().quality
    const token = await auth.requireToken()
    return api.getStream(token, id, selected)
  })

  ipcMain.handle('collection:get', async () => {
    const token = await auth.requireToken()
    const uid = await requireAccountUid()
    return api.getCollection(token, uid)
  })

  ipcMain.handle('collection:playlist', async (_event, kind: unknown) => {
    const cleanKind = requireString(kind, 'идентификатор плейлиста', 80).trim()
    if (!cleanKind) throw new Error('Некорректный параметр: идентификатор плейлиста')
    const token = await auth.requireToken()
    const uid = await requireAccountUid()
    return api.getPlaylist(token, uid, cleanKind)
  })

  ipcMain.handle('collection:create-playlist', async (_event, title: unknown) => {
    const cleanTitle = requireString(title, 'название плейлиста', 200).trim()
    if (!cleanTitle) throw new Error('Введите название плейлиста.')
    const token = await auth.requireToken()
    const uid = await requireAccountUid()
    return api.createPlaylist(token, uid, cleanTitle)
  })

  ipcMain.handle('collection:rename-playlist', async (_event, kind: unknown, title: unknown) => {
    const cleanKind = requireString(kind, 'идентификатор плейлиста', 80).trim()
    const cleanTitle = requireString(title, 'название плейлиста', 200).trim()
    if (!cleanKind || !cleanTitle) throw new Error('Некорректное название или плейлист.')
    const token = await auth.requireToken()
    const uid = await requireAccountUid()
    return api.renamePlaylist(token, uid, cleanKind, cleanTitle)
  })

  ipcMain.handle('collection:delete-playlist', async (_event, kind: unknown) => {
    const cleanKind = requireString(kind, 'идентификатор плейлиста', 80).trim()
    if (!cleanKind) throw new Error('Некорректный параметр: идентификатор плейлиста')
    const token = await auth.requireToken()
    const uid = await requireAccountUid()
    await api.deletePlaylist(token, uid, cleanKind)
  })

  ipcMain.handle('collection:add-playlist-track', async (_event, kind: unknown, trackId: unknown, albumId: unknown) => {
    const cleanKind = requireString(kind, 'идентификатор плейлиста', 80).trim()
    const cleanTrackId = requireString(trackId, 'идентификатор трека', 80).trim()
    const cleanAlbumId = albumId === null || albumId === undefined
      ? null
      : requireString(albumId, 'идентификатор альбома', 80).trim() || null
    if (!cleanKind || !cleanTrackId) throw new Error('Некорректный параметр плейлиста или трека.')
    const token = await auth.requireToken()
    const uid = await requireAccountUid()
    return api.addTrackToPlaylist(token, uid, cleanKind, cleanTrackId, cleanAlbumId)
  })

  ipcMain.handle('collection:remove-playlist-track', async (_event, kind: unknown, index: unknown) => {
    const cleanKind = requireString(kind, 'идентификатор плейлиста', 80).trim()
    const position = Number(index)
    if (!cleanKind || !Number.isInteger(position) || position < 0 || position > 100000) {
      throw new Error('Некорректный параметр: позиция трека в плейлисте.')
    }
    const token = await auth.requireToken()
    const uid = await requireAccountUid()
    return api.removeTrackFromPlaylist(token, uid, cleanKind, position)
  })

  ipcMain.handle('collection:feedback', async (_event, trackId: unknown, albumId: unknown, feedback: unknown) => {
    const id = requireString(trackId, 'идентификатор трека', 80).trim()
    if (!id) throw new Error('Некорректный параметр: идентификатор трека')
    const album = albumId === null || albumId === undefined
      ? null
      : requireString(albumId, 'идентификатор альбома', 80).trim() || null
    if (feedback !== 'like' && feedback !== 'dislike' && feedback !== 'none') {
      throw new Error('Некорректная отметка трека')
    }
    const token = await auth.requireToken()
    const uid = await requireAccountUid()
    return api.setTrackFeedback(token, uid, id, album, feedback as TrackFeedback)
  })

  ipcMain.handle('wave:start', async (_event, seeds: unknown) => {
    const cleanSeeds = requireStringArray(seeds, 'настройки волны', 20)
    if (cleanSeeds.length === 0) throw new Error('Не выбраны настройки волны.')
    const token = await auth.requireToken()
    return api.waveStart(token, cleanSeeds)
  })

  ipcMain.handle('wave:next', async (_event, sessionId: unknown, queueIds: unknown) => {
    const session = requireString(sessionId, 'сессия волны', 200).trim()
    if (!session) throw new Error('Некорректный параметр: сессия волны')
    const queue = requireStringArray(queueIds, 'очередь волны', 500)
    const token = await auth.requireToken()
    return api.waveNext(token, session, queue)
  })

  ipcMain.handle('wave:feedback', async (_event, sessionId: unknown, batchId: unknown, feedback: unknown) => {
    const session = requireString(sessionId, 'сессия волны', 200).trim()
    if (!session) throw new Error('Некорректный параметр: сессия волны')
    const batch = batchId === null || batchId === undefined
      ? null
      : requireString(batchId, 'партия волны', 200).trim() || null
    if (!feedback || typeof feedback !== 'object' || Array.isArray(feedback)) {
      throw new Error('Некорректная обратная связь волны.')
    }
    const raw = feedback as Record<string, unknown>
    if (!WAVE_FEEDBACK_TYPES.includes(raw.type as WaveFeedbackType)) {
      throw new Error('Некорректный тип обратной связи волны.')
    }
    const parsed: WaveFeedback = { type: raw.type as WaveFeedbackType }
    if (raw.trackId !== undefined && raw.trackId !== null) {
      parsed.trackId = requireString(raw.trackId, 'идентификатор трека', 80).trim()
    }
    if (raw.totalPlayedSeconds !== undefined && raw.totalPlayedSeconds !== null) {
      const total = Number(raw.totalPlayedSeconds)
      if (!Number.isFinite(total) || total < 0) throw new Error('Некорректная длительность прослушивания.')
      parsed.totalPlayedSeconds = total
    }
    const token = await auth.requireToken()
    await api.waveFeedback(token, session, batch, parsed)
  })

  ipcMain.handle('lyrics:get', async (_event, trackId: unknown) => {
    const id = requireString(trackId, 'идентификатор трека', 80).trim()
    if (!id) throw new Error('Некорректный параметр: идентификатор трека')
    const token = await auth.requireToken()
    return api.getLyrics(token, id)
  })

  ipcMain.handle('history:get', async () => {
    const uid = await requireAccountUid()
    return history.get(uid)
  })

  ipcMain.handle('history:add', async (_event, track: unknown) => {
    const uid = await requireAccountUid()
    history.add(uid, track)
  })

  ipcMain.handle(
    'history:report',
    async (_event, trackId: unknown, albumId: unknown, durationSeconds: unknown, playedSeconds: unknown, from: unknown) => {
      const id = requireString(trackId, 'идентификатор трека', 80).trim()
      if (!id) throw new Error('Некорректный параметр: идентификатор трека')
      const album = albumId === null || albumId === undefined
        ? null
        : requireString(albumId, 'идентификатор альбома', 80).trim() || null
      const duration = Number(durationSeconds)
      const played = Number(playedSeconds)
      if (!Number.isFinite(duration) || !Number.isFinite(played) || duration < 0 || played < 0) {
        throw new Error('Некорректная длительность прослушивания.')
      }
      const source = typeof from === 'string' && from.trim() ? from.trim().slice(0, 80) : 'music-garden-desktop'
      const token = await auth.requireToken()
      const uid = await requireAccountUid()
      await api.reportPlay(token, uid, id, album, duration, played, source)
    }
  )

  ipcMain.handle('playback:get', async () => {
    const uid = await requireAccountUid()
    return playback.get(uid)
  })

  ipcMain.handle('playback:save', async (_event, state: unknown) => {
    const uid = await requireAccountUid()
    playback.save(uid, state)
  })

  ipcMain.on('mini:open', () => createMiniWindow())
  ipcMain.on('mini:close', () => {
    if (miniWindow && !miniWindow.isDestroyed()) miniWindow.close()
  })
  ipcMain.on('mini:ready', () => {
    if (miniWindow && !miniWindow.isDestroyed() && lastMiniState) {
      miniWindow.webContents.send('mini:state', lastMiniState)
    }
  })
  ipcMain.on('mini:publish-state', (_event, state: MiniPlayerState) => {
    lastMiniState = state
    if (miniWindow && !miniWindow.isDestroyed()) miniWindow.webContents.send('mini:state', state)
  })
  ipcMain.on('mini:command', (_event, command: MiniCommand) => {
    if (command === 'toggle' || command === 'next' || command === 'prev' || command === 'close') {
      sendPlayerCommand(command)
    }
  })

  ipcMain.on('control:publish', (_event, state: ControlState) => {
    latestControlState = state
  })

  ipcMain.handle('settings:get', () => store.get())
  ipcMain.handle('settings:set', (_event, patch: unknown) => {
    const safe = patch && typeof patch === 'object' && !Array.isArray(patch) ? (patch as Partial<AppSettings>) : {}
    return store.update(safe)
  })

  ipcMain.on('window:action', (event, action: unknown) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) return
    if (action === 'minimize') win.minimize()
    else if (action === 'maximize') (win.isMaximized() ? win.unmaximize() : win.maximize())
    else if (action === 'close') win.close()
  })
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })

  void app.whenReady().then(() => {
    if (process.platform === 'win32') app.setAppUserModelId('ru.muzykalnysad.app')
    store = new SettingsStore(app.getPath('userData'))
    history = new HistoryStore(app.getPath('userData'))
    playback = new PlaybackStore(app.getPath('userData'))
    auth = new AuthService(app.getPath('userData'), publishAuth)
    registerIpc()
    createWindow()
    createTray()
    startControlServer()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  })

  app.on('before-quit', () => {
    isQuitting = true
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}
