import { aiMarked } from './wave-options'
import { createHash } from 'node:crypto'
import type {
  Account,
  AlbumBrief,
  ArtistBrief,
  LyricLine,
  LyricsResult,
  PlaylistSummary,
  Quality,
  SearchResult,
  Track,
  TrackArtist,
  WaveBatch
} from '../../shared/contract'

/**
 * Чистые функции разбора ответов Яндекс Музыки и сборки CDN-ссылки.
 * Здесь нет Electron и сети: модуль легко тестировать и обновлять отдельно.
 */

export const SIGN_SALT = 'XGRlBW9FXlekgbPrRHuSiA'

type Json = Record<string, unknown>

function asObject(value: unknown): Json {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : {}
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function asString(value: unknown, fallback = ''): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number') return String(value)
  return fallback
}

function idOf(value: unknown): string {
  const raw = asObject(value)
  return asString(raw.id ?? raw.realId ?? value)
}

export function makeCoverUrl(uri: unknown, size = '400x400'): string | null {
  if (typeof uri !== 'string' || !uri.trim()) return null
  const withSize = uri.replace('%%', size)
  if (withSize.startsWith('https://')) return withSize
  if (withSize.startsWith('//')) return `https:${withSize}`
  if (withSize.startsWith('http://')) return withSize.replace('http://', 'https://')
  return `https://${withSize}`
}

function mapArtist(value: unknown): TrackArtist {
  const raw = asObject(value)
  return { id: idOf(raw.id), name: asString(raw.name, 'Неизвестный исполнитель') }
}

export function mapTrack(value: unknown): Track {
  const raw = asObject(value)
  const album = asObject(asArray(raw.albums)[0])
  const coverUri = raw.coverUri ?? album.coverUri ?? asObject(raw.cover).uri
  return {
    id: idOf(raw),
    title: asString(raw.title, 'Без названия'),
    artists: asArray(raw.artists).map(mapArtist),
    albumId: album.id !== undefined ? idOf(album.id) : null,
    albumTitle: typeof album.title === 'string' ? album.title : null,
    coverUrl: makeCoverUrl(coverUri),
    durationMs: Number(raw.durationMs ?? 0) || 0,
    available: raw.available !== false,
    explicit: raw.explicit === true || raw.contentWarning === 'explicit'
  }
}

export function mapAlbum(value: unknown): AlbumBrief {
  const raw = asObject(value)
  return {
    id: idOf(raw),
    title: asString(raw.title, 'Без названия'),
    artists: asArray(raw.artists).map(mapArtist),
    coverUrl: makeCoverUrl(raw.coverUri ?? asObject(raw.cover).uri),
    year: typeof raw.year === 'number' ? raw.year : null
  }
}

export function mapArtistBrief(value: unknown): ArtistBrief {
  const raw = asObject(value)
  return {
    id: idOf(raw),
    name: asString(raw.name, 'Неизвестный исполнитель'),
    coverUrl: makeCoverUrl(raw.coverUri ?? asObject(raw.cover).uri ?? raw.ogImage ?? asObject(raw.cover).items, '400x400')
  }
}

export function parseSearchResult(result: unknown): SearchResult {
  const root = asObject(result)
  const tracksRoot = asObject(root.tracks)
  const albumsRoot = asObject(root.albums)
  const artistsRoot = asObject(root.artists)
  return {
    tracks: asArray(tracksRoot.results).map(mapTrack).filter((t) => t.id),
    albums: asArray(albumsRoot.results).map(mapAlbum).filter((a) => a.id).slice(0, 12),
    artists: asArray(artistsRoot.results).map(mapArtistBrief).filter((a) => a.id).slice(0, 12)
  }
}

export function parseAlbumTracks(result: unknown): Track[] {
  return asArray(asObject(result).volumes).flatMap(volume => asArray(volume)).map(mapTrack).filter(track => track.id)
}

export function parseArtistTracks(result: unknown): Track[] {
  return asArray(asObject(result).tracks).map(mapTrack).filter(track => track.id)
}

export interface TrackShortRef {
  id: string
  albumId: string | null
}

export function buildLikeId(trackId: string, albumId?: string | null): string {
  const id = trackId.trim()
  if (!id) return ''
  if (id.includes(':')) return id
  const album = typeof albumId === 'string' ? albumId.trim() : ''
  return album ? `${id}:${album}` : id
}

export function parseTrackShortRef(value: unknown): TrackShortRef | null {
  const raw = asObject(value)
  const nested = asObject(raw.track)
  const rawId = asString(raw.id ?? nested.id ?? raw.realId)
  const id = rawId.trim()
  if (!id) return null
  const [baseId, embeddedAlbum] = id.split(':')
  const albumSource =
    raw.albumId ??
    raw.album_id ??
    nested.albumId ??
    nested.album_id ??
    asObject(asArray(nested.albums)[0]).id
  const albumRaw = albumSource !== undefined && albumSource !== null ? asString(albumSource).trim() : ''
  const albumId = albumRaw || embeddedAlbum?.trim() || null
  return { id: baseId.trim(), albumId }
}

export function parseTrackShortRefs(value: unknown): TrackShortRef[] {
  const root = asObject(value)
  const library = asObject(root.library)
  const list = Array.isArray(value)
    ? value
    : asArray(library.tracks).length > 0
      ? asArray(library.tracks)
      : asArray(root.tracks)
  return list
    .map(parseTrackShortRef)
    .filter((ref): ref is TrackShortRef => ref !== null)
}

export function parseDislikedIds(result: unknown): string[] {
  const ids: string[] = []
  const seen = new Set<string>()
  for (const ref of parseTrackShortRefs(result)) {
    const id = ref.id.split(':')[0].trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    ids.push(id)
  }
  return ids
}

function firstString(...values: unknown[]): string | null {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return null
}

export function parsePlaylistSummary(value: unknown, ownUid: number | null): PlaylistSummary | null {
  const raw = asObject(value)
  const kind = asString(raw.kind ?? raw.kindId).trim()
  const title = asString(raw.title).trim()
  if (!kind || !title) return null
  const owner = asObject(raw.owner)
  const uuid = firstString(raw.playlistUuid, raw.playlist_uuid, raw.uuid)
  const ownerName = firstString(owner.name, owner.login, owner.displayName, owner.fullName, raw.ownerName)
  const ownerUidNum = Number(owner.uid ?? raw.ownerUid ?? raw.owner_uid ?? raw.uid)
  const ownerUid = Number.isFinite(ownerUidNum) && ownerUidNum > 0 ? ownerUidNum : null
  const coverSource = firstString(
    asObject(raw.cover).uri,
    asObject(raw.coverWithoutText).uri,
    raw.coverUri,
    raw.cover_uri,
    raw.ogImage,
    raw.og_image,
    raw.image
  )
  const coverUrl = makeCoverUrl(coverSource)
  const trackCountRaw = raw.trackCount ?? raw.track_count ?? asArray(raw.tracks).length
  const trackCountNum = Number(trackCountRaw)
  const trackCount = Number.isFinite(trackCountNum) ? Math.max(0, Math.trunc(trackCountNum)) : 0
  const description = firstString(raw.description, raw.descriptionFormatted, raw.description_formatted)
  return {
    kind,
    uuid,
    title,
    trackCount,
    coverUrl,
    ownerName,
    ownerUid,
    isOwn: ownerUid !== null && ownUid !== null && ownerUid === ownUid,
    description
  }
}

export function parsePlaylistsList(result: unknown, ownUid: number | null): PlaylistSummary[] {
  const items = Array.isArray(result) ? result : asArray(asObject(result).playlists)
  return items
    .map((item) => parsePlaylistSummary(item, ownUid))
    .filter((summary): summary is PlaylistSummary => summary !== null)
}

export interface ParsedWaveBatch extends WaveBatch {
  unknownSession: boolean
}

export function parseWaveBatch(result: unknown, labels?: Set<string>): ParsedWaveBatch {
  const root = asObject(result)
  const sessionId = asString(root.radioSessionId ?? root.radio_session_id ?? '').trim()
  const batchIdRaw = asString(root.batchId ?? root.batch_id ?? '').trim()
  const tracks: Track[] = []
  for (const rawItem of asArray(root.sequence)) {
    const item = asObject(rawItem)
    if (item.type !== undefined && item.type !== 'track') continue
    if (!item.track) continue
    const track = mapTrack(item.track)
    if (labels && aiMarked(item.track, labels)) track.aiMarked = true
    if (track.id) tracks.push(track)
  }
  return {
    sessionId,
    batchId: batchIdRaw || null,
    tracks,
    terminated: root.terminated === true,
    unknownSession: root.unknownSession === true || root.unknown_session === true
  }
}

export function parseLyricsMeta(result: unknown): { downloadUrl: string; writers: string[] } {
  const raw = asObject(result)
  const downloadUrl = asString(raw.downloadUrl ?? raw.download_url ?? '').trim()
  const writers = asArray(raw.writers)
    .map((writer) => asString(writer).trim())
    .filter(Boolean)
  return { downloadUrl, writers }
}

/** Разбирает LRC (при наличии временных меток) или обычный текст в строки для показа. */
export function parseLyricsText(rawText: string, trackId: string): LyricsResult {
  const text = rawText.replace(/\r\n?/g, '\n').trim()
  if (!text) return { trackId, text: '', synced: false, lines: [] }
  const timed: LyricLine[] = []
  const plain: LyricLine[] = []
  const tagPattern = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g

  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim()
    if (!line) continue
    const matches = Array.from(line.matchAll(tagPattern))
    if (matches.length > 0) {
      const lyric = line.replace(tagPattern, '').trim()
      if (!lyric) continue
      for (const match of matches) {
        const minutes = Number(match[1])
        const seconds = Number(match[2])
        const fractionRaw = match[3] ?? ''
        const fraction = fractionRaw ? Number(fractionRaw.padEnd(3, '0').slice(0, 3)) : 0
        const timeMs = minutes * 60_000 + seconds * 1000 + fraction
        timed.push({ timeMs, text: lyric })
      }
    } else {
      if (/^\[[a-zA-Z]+:.*\]$/.test(line)) continue
      plain.push({ timeMs: null, text: line })
    }
  }

  const synced = timed.length > 0
  const lines = synced ? timed.sort((a, b) => (a.timeMs ?? 0) - (b.timeMs ?? 0)) : plain
  return { trackId, text, synced, lines }
}

export interface ParsedPlaylistDetail {
  playlist: PlaylistSummary
  trackRefs: TrackShortRef[]
  positions: number[]
  rawTrackCount: number
  revision: number
}

export function parsePlaylistDetail(result: unknown, ownUid: number | null): ParsedPlaylistDetail | null {
  const raw = asObject(result)
  const playlist = parsePlaylistSummary(raw, ownUid)
  if (!playlist) return null
  const rawTracks = asArray(raw.tracks)
  const entries = rawTracks.flatMap((item, position) => {
    const ref = parseTrackShortRef(item)
    return ref ? [{ ref, position }] : []
  })
  const trackRefs = entries.map(({ ref }) => ref)
  const positions = entries.map(({ position }) => position)
  const revisionRaw = Number(raw.revision)
  const revision = Number.isFinite(revisionRaw) && revisionRaw >= 0 ? Math.trunc(revisionRaw) : 0
  return { playlist, trackRefs, positions, rawTrackCount: rawTracks.length, revision }
}

export function orderTracksByRefs(
  values: unknown[],
  refs: TrackShortRef[],
  options: { skipUnavailable?: boolean; preserveMissing?: boolean } = {}
): Track[] {
  const tracks = asArray(values)
    .map(mapTrack)
    .filter((track) => track.id)
  const exact = new Map<string, Track>()
  const byId = new Map<string, Track[]>()
  for (const track of tracks) {
    const simpleId = track.id.split(':')[0]
    const key = `${simpleId}:${track.albumId ?? ''}`
    if (!exact.has(key)) exact.set(key, track)
    const list = byId.get(simpleId) ?? []
    list.push(track)
    byId.set(simpleId, list)
  }
  const result: Track[] = []
  for (const ref of refs) {
    const simpleId = ref.id.split(':')[0]
    const track = exact.get(`${simpleId}:${ref.albumId ?? ''}`) ?? (options.preserveMissing && ref.albumId ? undefined : byId.get(simpleId)?.[0])
    if (!track) {
      if (options.preserveMissing) result.push({
        id: ref.id, albumId: ref.albumId, title: 'Недоступный трек', artists: [], albumTitle: null,
        coverUrl: null, durationMs: 0, available: false, explicit: false
      })
      continue
    }
    if (options.skipUnavailable && !track.available) continue
    result.push(track)
  }
  return result
}

export function parseAccountStatus(result: unknown): Account {
  const root = asObject(result)
  const account = asObject(root.account ?? root)
  const plus = asObject(root.plus ?? account.plus)
  const uid = Number(account.uid ?? 0)
  if (!uid) throw new Error('В ответе Яндекса нет данных аккаунта')
  const rawAvatar = asString(account.avatarUrl ?? account.avatarId)
  const avatarUrl = rawAvatar
    ? makeCoverUrl(
        rawAvatar.startsWith('http') || rawAvatar.includes('avatars.yandex.net')
          ? rawAvatar
          : `avatars.yandex.net/get-yapic/${rawAvatar}/islands-200`,
        '200x200'
      )
    : null
  return {
    uid,
    login: asString(account.login),
    displayName: asString(account.displayName ?? account.fullName ?? account.login ?? account.uid),
    avatarUrl,
    hasPlus: plus.hasPlus === true || plus.hasPlus === 'plus' || plus.hasPlus === 'family'
  }
}

export interface DownloadInfo {
  codec: string
  bitrateKbps: number
  downloadInfoUrl: string
}

export function parseDownloadInfo(result: unknown): DownloadInfo[] {
  return asArray(result)
    .map((item) => {
      const raw = asObject(item)
      const url = asString(raw.downloadInfoUrl ?? raw.download_info_url)
      if (!url) return null
      return {
        codec: asString(raw.codec, 'unknown').toLowerCase(),
        bitrateKbps: Number(raw.bitrateInKbps ?? raw.bitrate_in_kbps ?? 0) || 0,
        downloadInfoUrl: url.startsWith('//') ? `https:${url}` : url
      }
    })
    .filter((i): i is DownloadInfo => i !== null)
}

export function isLossless(codec: string): boolean {
  return /flac|alac|wav|aiff/.test(codec.toLowerCase())
}

export function pickDownloadInfo(items: DownloadInfo[], quality: Quality): DownloadInfo {
  if (items.length === 0) throw new Error('Яндекс не предложил ни одного потока для трека')
  const rank = (i: DownloadInfo): number => i.bitrateKbps + (isLossless(i.codec) ? 3000 : 0)
  const byBitrateDesc = (a: DownloadInfo, b: DownloadInfo): number => rank(b) - rank(a)
  const lossy = items.filter((i) => !isLossless(i.codec))

  if (quality === 'lossless') return [...items].sort(byBitrateDesc)[0]
  if (quality === 'low') {
    return (
      items
        .filter((i) => i.bitrateKbps > 0 && i.bitrateKbps <= 128)
        .sort(byBitrateDesc)[0] ??
      [...items].sort((a, b) => rank(a) - rank(b))[0]
    )
  }
  if (quality === 'normal') {
    return (
      lossy
        .filter((i) => i.bitrateKbps > 0 && i.bitrateKbps <= 256)
        .sort((a, b) => b.bitrateKbps - a.bitrateKbps)[0] ??
      lossy.sort(byBitrateDesc)[0] ??
      [...items].sort(byBitrateDesc)[0]
    )
  }
  return lossy.sort(byBitrateDesc)[0] ?? [...items].sort(byBitrateDesc)[0]
}

function between(xml: string, tag: string): string {
  const match = xml.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))
  return match?.[1]?.trim() ?? ''
}

export function buildStreamUrlFromXml(xml: string): string {
  const host = between(xml, 'host')
  const path = between(xml, 'path')
  const ts = between(xml, 'ts')
  const signature = between(xml, 's')
  if (!host || !path || !ts || !signature) {
    throw new Error('CDN вернул неполные данные для воспроизведения')
  }
  const signSource = `${SIGN_SALT}${path.startsWith('/') ? path.slice(1) : path}${signature}`
  const sign = createHash('md5').update(signSource).digest('hex')
  return `https://${host}/get-mp3/${sign}/${ts}${path}`
}
