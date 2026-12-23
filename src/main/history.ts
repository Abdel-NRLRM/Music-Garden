import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { HistoryDay, HistoryResult, Track, TrackArtist } from '../shared/contract'

interface HistoryEntry {
  playedAt: string
  track: Track
}

const MAX_ENTRIES = 5000
const MAX_DAYS = 180

function asString(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

export function normalizeTrack(value: unknown): Track | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const raw = value as Record<string, unknown>
  const id = asString(raw.id, 80)
  if (!id) return null
  const title = asString(raw.title, 500) || 'Без названия'
  const artists: TrackArtist[] = Array.isArray(raw.artists)
    ? raw.artists
        .slice(0, 20)
        .map((item) => {
          const artist = item && typeof item === 'object' ? (item as Record<string, unknown>) : {}
          return { id: asString(artist.id, 80), name: asString(artist.name, 200) }
        })
        .filter((artist) => artist.name.length > 0)
    : []
  const coverRaw = asString(raw.coverUrl, 1000)
  const durationRaw = Number(raw.durationMs)
  return {
    id,
    title,
    artists,
    albumId: asString(raw.albumId, 80) || null,
    albumTitle: asString(raw.albumTitle, 500) || null,
    coverUrl: /^https?:\/\//i.test(coverRaw) ? coverRaw : null,
    durationMs: Number.isFinite(durationRaw) && durationRaw > 0 ? Math.min(durationRaw, 24 * 60 * 60 * 1000) : 0,
    available: raw.available !== false,
    explicit: raw.explicit === true
  }
}

function localDateKey(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/**
 * Локальная история прослушиваний. Хранится по файлу на аккаунт в userData
 * и не зависит от ручки Яндекс Музыки: приложение пишет её само при старте трека.
 */
export class HistoryStore {
  constructor(private readonly userDataDir: string) {}

  private fileFor(uid: number): string {
    return join(this.userDataDir, `history-${uid}.json`)
  }

  private read(uid: number): HistoryEntry[] {
    try {
      const file = this.fileFor(uid)
      if (!existsSync(file)) return []
      const parsed = JSON.parse(readFileSync(file, 'utf8')) as unknown
      if (!Array.isArray(parsed)) return []
      const entries: HistoryEntry[] = []
      for (const item of parsed.slice(0, MAX_ENTRIES)) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) continue
        const raw = item as Record<string, unknown>
        const playedRaw = asString(raw.playedAt, 64)
        if (!playedRaw) continue
        const date = new Date(playedRaw)
        if (Number.isNaN(date.getTime())) continue
        const track = normalizeTrack(raw.track)
        if (!track) continue
        entries.push({ playedAt: date.toISOString(), track })
      }
      entries.sort((a, b) => b.playedAt.localeCompare(a.playedAt))
      return entries
    } catch {
      return []
    }
  }

  private write(uid: number, entries: HistoryEntry[]): void {
    try {
      mkdirSync(this.userDataDir, { recursive: true })
      writeFileSync(this.fileFor(uid), JSON.stringify(entries), 'utf8')
    } catch {
      // Если диск недоступен, история останется доступной только в памяти текущего кадра.
    }
  }

  add(uid: number, rawTrack: unknown, playedAt = new Date()): void {
    const track = normalizeTrack(rawTrack)
    if (!track) return
    const dayKey = localDateKey(playedAt)
    const entries = this.read(uid).filter(
      (entry) => !(entry.track.id === track.id && localDateKey(new Date(entry.playedAt)) === dayKey)
    )
    entries.unshift({ playedAt: playedAt.toISOString(), track })
    entries.sort((a, b) => b.playedAt.localeCompare(a.playedAt))
    this.write(uid, entries.slice(0, MAX_ENTRIES))
  }

  get(uid: number): HistoryResult {
    const entries = this.read(uid)
    const groups = new Map<string, Track[]>()
    for (const entry of entries) {
      const dateKey = localDateKey(new Date(entry.playedAt))
      let tracks = groups.get(dateKey)
      if (!tracks) {
        tracks = []
        groups.set(dateKey, tracks)
      }
      if (!tracks.some((track) => track.id === entry.track.id)) tracks.push(entry.track)
    }
    const days: HistoryDay[] = [...groups.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .slice(0, MAX_DAYS)
      .map(([date, tracks]) => ({ date, tracks }))
    return { days }
  }
}
