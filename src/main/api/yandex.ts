import { createHmac, randomInt } from 'node:crypto'
import { aiLabels, waveOptions } from './wave-options'
import { net } from 'electron'
import { diagnostic } from '../diagnostics'
import type {
  Account,
  PlaylistSummary,
  FeedbackResult,
  LyricsResult,
  PlaylistDetail,
  Quality,
  SearchResult,
  StreamInfo,
  Track,
  TrackFeedback,
  WaveBatch,
  WaveFeedback
} from '../../shared/contract'
import {
  buildLikeId,
  buildStreamUrlFromXml,
  orderTracksByRefs,
  parseAccountStatus,
  parseAlbumTracks,
  parseArtistTracks,
  parseDislikedIds,
  parseDownloadInfo,
  parseLyricsMeta,
  parseLyricsText,
  parsePlaylistDetail,
  parsePlaylistsList,
  parseSearchResult,
  parseTrackShortRefs,
  parseWaveBatch,
  pickDownloadInfo,
  type TrackShortRef
} from './yandex-pure'

const API_BASE = 'https://api.music.yandex.net'
const MUSIC_CLIENT = 'YandexMusicDesktopAppWindows/5.13.2'
const BATCH_SIZE = 50
const LYRICS_SIGN_KEY = 'p93jhgh689SBReK6ghtw62'
const FILE_INFO_SIGN_KEY = 'kzqU4XhfCaY6B6JTHODeq5'
const FILE_INFO_CLIENT = 'YandexMusicDesktopAppWindows/5.95.0'
const FILE_INFO_CODECS = ['flac', 'flac-mp4', 'aac-mp4', 'he-aac-mp4', 'aac', 'he-aac', 'mp3']
const MAX_LIKED_TRACKS = 15000
const FETCH_CONCURRENCY = 4

export type ApiErrorCode = 'network' | 'unauthorized' | 'forbidden' | 'not_found' | 'rate_limit' | 'server' | 'unknown'

export class ApiError extends Error {
  constructor(
    public readonly code: ApiErrorCode,
    message: string,
    public readonly status?: number
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST'
  body?: BodyInit
  headers?: Record<string, string>
  signal?: AbortSignal
  retryRead?: boolean
}

const REQUEST_TIMEOUT_MS = 15_000
const MAX_READ_ATTEMPTS = 3

function isTransientStatus(status: number): boolean {
  return status === 408 || status === 429 || status >= 500
}

async function rawRequest(url: string, options: RequestOptions = {}): Promise<Response> {
  const method = options.method ?? 'GET'
  const attempts = method === 'GET' || options.retryRead ? MAX_READ_ATTEMPTS : 1
  for (let attempt = 0; attempt < attempts; attempt++) {
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS)
    const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout
    try {
      const response = await net.fetch(url, { method, body: options.body, headers: options.headers, cache: 'no-store', signal })
      if (attempt + 1 >= attempts || !isTransientStatus(response.status)) return response
      // Do not retry early when the server asks us to wait longer.
      const rawRetry = response.headers.get('retry-after')
      const seconds = rawRetry === null ? NaN : Number(rawRetry)
      const retryMs = Number.isFinite(seconds) ? Math.max(0, seconds * 1000)
        : rawRetry ? Math.max(0, Date.parse(rawRetry) - Date.now()) : NaN
      if (Number.isFinite(retryMs) && retryMs > 5000) return response
      await response.body?.cancel().catch(() => undefined)
      await new Promise(resolve => setTimeout(resolve, Number.isFinite(retryMs) ? retryMs : 350 * 2 ** attempt))
    } catch (cause) {
      if (options.signal?.aborted) throw new ApiError('network', 'Запрос отменён.')
      if (attempt + 1 >= attempts) {
        diagnostic(timeout.aborted ? 'network.timeout' : 'network.failed')
        const detail = timeout.aborted ? 'Время ожидания истекло.' : 'Проверьте интернет или системный прокси.'
        throw new ApiError('network', `Нет связи с Яндекс Музыкой. ${detail}`)
      }
      await new Promise(resolve => setTimeout(resolve, 350 * 2 ** attempt))
    }
    if (options.signal?.aborted) throw new ApiError('network', 'Запрос отменён.')
  }
  throw new ApiError('network', 'Не удалось получить ответ от Яндекса.')
}

async function readJson(response: Response, allowEmpty = false): Promise<Record<string, unknown>> {
  let payload: unknown
  try {
    const text = await response.text()
    if (allowEmpty && !text.trim()) return {}
    payload = JSON.parse(text)
  } catch {
    if (!response.ok) return {}
    throw new ApiError('server', 'Яндекс вернул некорректный ответ или прервал передачу данных.')
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    if (!response.ok) return {}
    throw new ApiError('server', 'Неизвестный формат ответа Яндекс Музыки.')
  }
  return payload as Record<string, unknown>
}

function toApiError(status: number, payload: Record<string, unknown>): ApiError {
  const detail =
    (typeof payload.error_description === 'string' && payload.error_description) ||
    (typeof payload.message === 'string' && payload.message) ||
    (typeof payload.error === 'string' && payload.error) ||
    ''
  if (status === 401) return new ApiError('unauthorized', 'Сессия Яндекса истекла. Войдите снова.', status)
  if (status === 403) return new ApiError('forbidden', detail || 'Яндекс не разрешил это действие. Проверьте подписку Плюс.', status)
  if (status === 404) return new ApiError('not_found', detail || 'Яндекс не нашёл запрошенные данные.', status)
  if (status === 429) return new ApiError('rate_limit', 'Слишком много запросов. Подождите немного и повторите.', status)
  if (status >= 500) return new ApiError('server', 'Сервис Яндекс Музыки временно недоступен. Попробуйте позже.', status)
  return new ApiError('unknown', detail || `Яндекс API ответил ошибкой ${status}.`, status)
}

interface ApiRequestOptions {
  method?: 'GET' | 'POST'
  form?: Array<[string, string]> | Record<string, string>
  json?: unknown
  allowEmpty?: boolean
  client?: string
  signal?: AbortSignal
  retryRead?: boolean
}

async function apiRequest(token: string, path: string, options: ApiRequestOptions = {}): Promise<unknown> {
  const headers: Record<string, string> = {
    Authorization: `OAuth ${token}`,
    'X-Yandex-Music-Client': options.client ?? MUSIC_CLIENT,
    'Accept-Language': 'ru'
  }
  let body: string | undefined
  if (options.json !== undefined) {
    body = JSON.stringify(options.json)
    headers['Content-Type'] = 'application/json'
  } else if (options.form) {
    const params = new URLSearchParams()
    const entries: Array<[string, string]> = Array.isArray(options.form)
      ? options.form
      : Object.entries(options.form)
    for (const [key, value] of entries) params.append(key, value)
    body = params.toString()
    headers['Content-Type'] = 'application/x-www-form-urlencoded'
  }
  const response = await rawRequest(`${API_BASE}${path}`, {
    method: options.method ?? (body ? 'POST' : 'GET'),
    body,
    headers,
    signal: options.signal,
    retryRead: options.retryRead
  })
  const payload = await readJson(response, options.allowEmpty)
  if (!response.ok) { diagnostic('api.http-error', response.status); throw toApiError(response.status, payload) }
  if (payload.result === null || payload.result === undefined) {
    if (options.allowEmpty) return null
    diagnostic('api.missing-result')
    throw new ApiError('server', 'Яндекс вернул ответ без данных.')
  }
  return payload.result
}

function postForm(token: string, path: string, form: Array<[string, string]>, allowEmpty = false): Promise<unknown> {
  return apiRequest(token, path, { method: 'POST', form, allowEmpty })
}

function postJson(token: string, path: string, json: unknown, allowEmpty = false): Promise<unknown> {
  return apiRequest(token, path, { method: 'POST', json, allowEmpty })
}

async function fetchTracksByRefs(
  token: string,
  refs: TrackShortRef[],
  options: { skipUnavailable?: boolean; preserveMissing?: boolean } = {}
): Promise<Track[]> {
  if (refs.length === 0) return []
  const keys: string[] = []
  const seenKeys = new Set<string>()
  for (const ref of refs) {
    const key = ref.id.includes(':') ? ref.id : ref.albumId ? `${ref.id}:${ref.albumId}` : ref.id
    if (!seenKeys.has(key)) {
      seenKeys.add(key)
      keys.push(key)
    }
  }
  const chunks: string[][] = []
  for (let offset = 0; offset < keys.length; offset += BATCH_SIZE) {
    chunks.push(keys.slice(offset, offset + BATCH_SIZE))
  }
  const fetched: unknown[] = []
  let nextChunk = 0
  const worker = async (): Promise<void> => {
    while (nextChunk < chunks.length) {
      const chunk = chunks[nextChunk++]
      const form: Array<[string, string]> = [['with-positions', 'true']]
      for (const key of chunk) form.push(['track-ids', key])
      const data = await apiRequest(token, '/tracks', { method: 'POST', form, retryRead: true })
      if (Array.isArray(data)) fetched.push(...data)
    }
  }
  await Promise.all(Array.from({ length: Math.min(FETCH_CONCURRENCY, chunks.length) }, () => worker()))
  return orderTracksByRefs(fetched, refs, options)
}

export class YandexMusicApi {
  async accountStatus(token: string, signal?: AbortSignal): Promise<Account> {
    const result = await apiRequest(token, '/account/status', { signal })
    return parseAccountStatus(result)
  }

  async search(token: string, text: string): Promise<SearchResult> {
    const query = text.trim()
    if (!query) return { tracks: [], albums: [], artists: [] }
    const result = await apiRequest(
      token,
      `/search?text=${encodeURIComponent(query)}&type=all&page=0&nocorrect=false`
    )
    return parseSearchResult(result)
  }

  async getAlbumTracks(token: string, id: string): Promise<Track[]> {
    const raw = await apiRequest(token, `/albums/${encodeURIComponent(id)}/with-tracks`)
    return parseAlbumTracks(raw)
  }

  async getArtistTracks(token: string, id: string): Promise<Track[]> {
    const raw = await apiRequest(token, `/artists/${encodeURIComponent(id)}/tracks?page=0&page-size=50`)
    return parseArtistTracks(raw)
  }

  private async getLosslessStream(token: string, trackId: string): Promise<StreamInfo | null> {
    const quality = 'lossless'
    const transport = 'raw'
    const codecs = FILE_INFO_CODECS
    const ts = Math.floor(Date.now() / 1000)
    const message = `${ts}${trackId}${quality}${codecs.join('')}${transport}`
    const sign = createHmac('sha256', FILE_INFO_SIGN_KEY).update(message).digest('base64').slice(0, -1)
    const params = new URLSearchParams({
      ts: String(ts),
      trackId,
      quality,
      codecs: codecs.join(','),
      transports: transport,
      sign
    })
    const result = await apiRequest(token, `/get-file-info?${params.toString()}`, { client: FILE_INFO_CLIENT })
    const raw = Array.isArray(result) ? result[0] : result
    const payload = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
    const nested = payload.downloadInfo ?? payload.download_info ?? payload.fileInfo ?? payload.file_info ?? payload
    const info = nested && typeof nested === 'object' ? (nested as Record<string, unknown>) : {}
    const urls = Array.isArray(info.urls) ? info.urls.find((item): item is string => typeof item === 'string') : undefined
    const url = typeof info.url === 'string' && info.url ? info.url : urls
    if (!url) return null
    const codec = typeof info.codec === 'string' && info.codec ? info.codec : 'flac'
    const bitrateRaw = Number(info.bitrate)
    return {
      url,
      codec,
      bitrateKbps: Number.isFinite(bitrateRaw) && bitrateRaw > 0 ? bitrateRaw : 0,
      requestedQuality: 'lossless'
    }
  }

  async getStream(token: string, trackId: string, quality: Quality): Promise<StreamInfo> {
    const id = trackId.trim()
    if (!id) throw new ApiError('not_found', 'Не указан идентификатор трека')
    if (quality === 'lossless') {
      try {
        const lossless = await this.getLosslessStream(token, id.split(':')[0])
        if (lossless) return lossless
      } catch (error) {
        // Fallback only for a server-confirmed unavailable/unsupported format.
        if (!(error instanceof ApiError) || ![400, 403, 404].includes(error.status ?? 0)) throw error
      }
    }
    const result = await apiRequest(token, `/tracks/${encodeURIComponent(id)}/download-info`)
    const info = pickDownloadInfo(parseDownloadInfo(result), quality)

    const xmlResponse = await rawRequest(info.downloadInfoUrl, {
      headers: {
        Authorization: `OAuth ${token}`,
        'X-Yandex-Music-Client': MUSIC_CLIENT
      }
    })
    if (!xmlResponse.ok) {
      throw new ApiError('server', `CDN Яндекса не отдал поток (${xmlResponse.status}).`, xmlResponse.status)
    }
    const xml = await xmlResponse.text()
    return {
      url: buildStreamUrlFromXml(xml),
      codec: info.codec,
      bitrateKbps: info.bitrateKbps,
      requestedQuality: quality
    }
  }

  async getLibraryIndex(token: string, uid: number): Promise<{ likedRefs: TrackShortRef[]; dislikedIds: string[]; playlists: PlaylistSummary[] }> {
    const [likesResult, dislikesResult, playlistsResult] = await Promise.all([
      apiRequest(token, `/users/${uid}/likes/tracks`),
      apiRequest(token, `/users/${uid}/dislikes/tracks`),
      apiRequest(token, `/users/${uid}/playlists/list`)
    ])
    return {
      likedRefs: parseTrackShortRefs(likesResult).slice(0, MAX_LIKED_TRACKS),
      dislikedIds: parseDislikedIds(dislikesResult),
      playlists: parsePlaylistsList(playlistsResult, uid)
    }
  }

  async getLikedTracks(token: string, refs: TrackShortRef[]): Promise<Track[]> {
    return fetchTracksByRefs(token, refs)
  }

  private async getPlaylistSnapshot(token: string, uid: number, kind: string) {
    const result = await apiRequest(token, `/users/${uid}/playlists/${encodeURIComponent(kind)}`)
    const detail = parsePlaylistDetail(result, uid)
    if (!detail) throw new ApiError('not_found', 'Яндекс не отдал данные плейлиста.')
    return detail
  }

  async getPlaylist(token: string, uid: number, kind: string): Promise<PlaylistDetail> {
    const detail = await this.getPlaylistSnapshot(token, uid, kind)
    const tracks = await fetchTracksByRefs(token, detail.trackRefs, { preserveMissing: true })
    return { playlist: detail.playlist, tracks, revision: detail.revision, positions: detail.positions }
  }

  async createPlaylist(token: string, uid: number, title: string): Promise<PlaylistDetail> {
    const result = await postForm(token, `/users/${uid}/playlists/create`, [
      ['title', title],
      ['visibility', 'private']
    ])
    const raw = result && typeof result === 'object' && !Array.isArray(result) ? (result as Record<string, unknown>) : {}
    const kind = raw.kind !== undefined && raw.kind !== null ? String(raw.kind).trim() : ''
    if (!kind) throw new ApiError('server', 'Яндекс не вернул созданный плейлист.')
    return this.getPlaylist(token, uid, kind)
  }

  async renamePlaylist(token: string, uid: number, kind: string, title: string): Promise<PlaylistDetail> {
    await postForm(token, `/users/${uid}/playlists/${encodeURIComponent(kind)}/name`, [['value', title]])
    return this.getPlaylist(token, uid, kind)
  }

  async deletePlaylist(token: string, uid: number, kind: string): Promise<void> {
    const result = await postForm(token, `/users/${uid}/playlists/${encodeURIComponent(kind)}/delete`, [], true)
    if (result !== 'ok' && result !== true) {
      throw new ApiError('server', `Яндекс не подтвердил удаление плейлиста: ${JSON.stringify(result)}`)
    }
  }

  private async changePlaylist(
    token: string,
    uid: number,
    kind: string,
    diff: unknown,
    revision: number
  ): Promise<PlaylistDetail> {
    // change-relative — актуальный endpoint для правок состава плейлиста (add/delete).
    await postForm(token, `/users/${uid}/playlists/${encodeURIComponent(kind)}/change-relative`, [
      ['revision', String(revision)],
      ['diff', JSON.stringify(diff)]
    ])
    return this.getPlaylist(token, uid, kind)
  }

  async addTrackToPlaylist(token: string, uid: number, kind: string, trackId: string, albumId: string | null): Promise<PlaylistDetail> {
    return this.addTracksToPlaylist(token, uid, kind, [{ id: trackId, albumId }])
  }

  async addTracksToPlaylist(token: string, uid: number, kind: string, items: TrackShortRef[]): Promise<PlaylistDetail> {
    if (!items.length || items.length > 200) throw new ApiError('unknown', 'Передайте от 1 до 200 треков.')
    const tracks = items.map(({ id, albumId }) => {
      const [baseId, embeddedAlbum] = id.trim().split(':')
      const album = albumId?.trim() || embeddedAlbum || ''
      if (!baseId || !album) throw new ApiError('not_found', 'Для добавления необходимы идентификаторы трека и альбома.')
      return { id: baseId, albumId: album }
    })
    const detail = await this.getPlaylistSnapshot(token, uid, kind)
    if (detail.playlist.trackCount > detail.rawTrackCount) throw new ApiError('unknown', 'Яндекс вернул неполный плейлист. Добавление отменено.')
    const diff = [{ op: 'insert', at: detail.rawTrackCount, tracks }]
    return this.changePlaylist(token, uid, kind, diff, detail.revision)
  }

  async removeTrackFromPlaylist(
    token: string, uid: number, kind: string, index: number,
    expected?: { revision: number; trackId: string; albumId: string | null }
  ): Promise<PlaylistDetail> {
    const detail = await this.getPlaylistSnapshot(token, uid, kind)
    if (!Number.isInteger(index) || index < 0 || index >= detail.trackRefs.length) {
      throw new ApiError('not_found', 'Трек в плейлисте не найден.')
    }
    const track = detail.trackRefs[index]
    const position = detail.positions[index]
    if (expected && (expected.revision !== detail.revision || expected.trackId.split(':')[0] !== track.id || expected.albumId !== track.albumId)) {
      throw new ApiError('unknown', 'Плейлист изменился. Обновите список перед удалением.', 409)
    }
    const diff = [{ op: 'delete', from: position, to: position + 1, tracks: [{ id: track.id, albumId: track.albumId ?? '' }] }]
    return this.changePlaylist(token, uid, kind, diff, detail.revision)
  }

  async setTrackFeedback(
    token: string,
    uid: number,
    trackId: string,
    albumId: string | null,
    feedback: TrackFeedback
  ): Promise<FeedbackResult> {
    const cleanId = trackId.trim()
    if (!cleanId) throw new ApiError('not_found', 'Не указан идентификатор трека.')
    const likeId = buildLikeId(cleanId, albumId)
    if (feedback === 'like') {
      await postForm(token, `/users/${uid}/likes/tracks/add-multiple`, [['track-ids', likeId]])
    } else if (feedback === 'dislike') {
      await postForm(token, `/users/${uid}/dislikes/tracks/add-multiple`, [['track-ids', likeId]])
    } else {
      let firstError: unknown = null
      for (const path of [
        `/users/${uid}/likes/tracks/remove`,
        `/users/${uid}/dislikes/tracks/remove`
      ]) {
        try {
          await postForm(token, path, [['track-ids', likeId]])
        } catch (error) {
          if (error instanceof ApiError && (error.code === 'not_found' || error.status === 400 || error.status === 404)) continue
          if (!firstError) firstError = error
        }
      }
      if (firstError) throw firstError
    }
    return { trackId: cleanId, feedback }
  }

  async waveOptions(token: string) {
    const [settings, stations] = await Promise.allSettled([
      apiRequest(token, '/rotor/wave/settings'),
      apiRequest(token, '/rotor/stations/list?language=ru')
    ])
    return waveOptions(settings.status === 'fulfilled' ? settings.value : null,
      stations.status === 'fulfilled' ? stations.value : null)
  }

  private labels?: { value: Set<string>; until: number }

  private async waveLabels(token: string) {
    if (this.labels && this.labels.until > Date.now()) return this.labels.value
    const value = aiLabels(await apiRequest(token, '/disclaimers').catch(() => []))
    this.labels = { value, until: Date.now() + (value.size ? 3600000 : 60000) }
    return value
  }

  async waveStart(token: string, seeds: string[], excludeAI = false): Promise<WaveBatch> {
    const cleanSeeds = seeds.map((seed) => seed.trim()).filter(Boolean)
    if (cleanSeeds.length === 0) throw new ApiError('unknown', 'Не выбраны настройки волны.')
    const result = await postJson(token, '/rotor/session/new', {
      seeds: cleanSeeds,
      includeTracksInResponse: true
    })
    const batch = parseWaveBatch(result, excludeAI ? await this.waveLabels(token) : undefined)
    if (!batch.sessionId) throw new ApiError('unknown', 'Яндекс не вернул идентификатор волны.')
    return { sessionId: batch.sessionId, batchId: batch.batchId, tracks: batch.tracks, terminated: batch.terminated }
  }

  async waveNext(token: string, sessionId: string, queueIds: string[], excludeAI = false): Promise<WaveBatch> {
    const cleanSession = sessionId.trim()
    if (!cleanSession) throw new ApiError('not_found', 'Не указана сессия волны.')
    let result: unknown
    try {
      result = await postJson(
        token,
        `/rotor/session/${encodeURIComponent(cleanSession)}/tracks`,
        { queue: queueIds }
      )
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        return { sessionId: cleanSession, batchId: null, tracks: [], terminated: false, unknownSession: true }
      }
      throw error
    }
    const batch = parseWaveBatch(result, excludeAI ? await this.waveLabels(token) : undefined)
    return {
      sessionId: cleanSession,
      batchId: batch.batchId,
      tracks: batch.tracks,
      terminated: batch.terminated,
      unknownSession: batch.unknownSession
    }
  }

  async waveFeedback(
    token: string,
    sessionId: string,
    batchId: string | null,
    feedback: WaveFeedback
  ): Promise<void> {
    const event: Record<string, unknown> = {
      type: feedback.type,
      timestamp: new Date().toISOString()
    }
    if (feedback.trackId) event.trackId = feedback.trackId
    if (typeof feedback.totalPlayedSeconds === 'number') {
      event.totalPlayedSeconds = Math.max(0, Math.round(feedback.totalPlayedSeconds))
    }
    const body: Record<string, unknown> = { event }
    if (batchId) body.batchId = batchId
    await postJson(token, `/rotor/session/${encodeURIComponent(sessionId.trim())}/feedback`, body, true)
  }

  async getLyrics(token: string, trackId: string): Promise<LyricsResult> {
    const cleanId = trackId.trim().split(':')[0]
    if (!cleanId) throw new ApiError('not_found', 'Не указан трек для текста.')
    const fetchVariant = async (format: 'LRC' | 'TEXT'): Promise<LyricsResult> => {
      const timestamp = Math.floor(Date.now() / 1000)
      const sign = createHmac('sha256', LYRICS_SIGN_KEY).update(`${cleanId}${timestamp}`).digest('base64')
      const result = await apiRequest(
        token,
        `/tracks/${encodeURIComponent(cleanId)}/lyrics?format=${format}&timeStamp=${timestamp}&sign=${encodeURIComponent(sign)}`,
        { client: 'YandexMusicAndroid/24023621' }
      )
      const meta = parseLyricsMeta(result)
      if (!meta.downloadUrl) throw new ApiError('not_found', 'У этого трека пока нет текста.')
      const response = await rawRequest(meta.downloadUrl, { headers: { 'Accept-Language': 'ru' } })
      if (!response.ok) throw new ApiError('server', `Не удалось загрузить текст (${response.status}).`, response.status)
      const text = await response.text()
      return parseLyricsText(text, cleanId)
    }
    try {
      return await fetchVariant('LRC')
    } catch (error) {
      if (error instanceof ApiError && error.code === 'not_found') return fetchVariant('TEXT')
      throw error
    }
  }

  async reportPlay(
    token: string,
    uid: number,
    trackId: string,
    albumId: string | null,
    durationSeconds: number,
    playedSeconds: number,
    from: string,
    endPositionSeconds = playedSeconds
  ): Promise<void> {
    const now = new Date().toISOString()
    const playId = `${randomInt(1000)}-${randomInt(1000)}-${randomInt(1000)}`
    const form: Array<[string, string]> = [
      ['track-id', trackId.trim().split(':')[0]],
      ['from-cache', 'false'],
      ['from', from.trim() || 'desktop_win-home'],
      ['play-id', playId],
      ['uid', String(uid)],
      ['timestamp', now],
      ['track-length-seconds', String(Math.max(0, Math.round(durationSeconds)))],
      ['total-played-seconds', String(Math.max(0, Math.round(playedSeconds)))],
      ['end-position-seconds', String(Math.max(0, Math.round(endPositionSeconds)))],
      ['album-id', albumId ?? ''],
      ['client-now', now]
    ]
    const result = await postForm(token, '/play-audio', form, true)
    if (result !== 'ok' && result !== true) {
      throw new ApiError('server', `Яндекс не подтвердил запись прослушивания: ${JSON.stringify(result)}`)
    }
  }
}

export async function oauthPost(url: string, fields: Record<string, string>, signal?: AbortSignal): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await rawRequest(url, {
    method: 'POST',
    body: new URLSearchParams(fields).toString(),
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    signal
  })
  return { status: response.status, body: await readJson(response) }
}
