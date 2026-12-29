import { join } from 'node:path'
import type { HistoryDay, HistoryResult, Track, TrackArtist } from '../shared/contract'
import type { ListeningEvent } from '../shared/listening'
import { readJsonFile, writeJsonFile } from './json-store'

interface HistoryEntry {
  playedAt: string
  track: Track
  playedSeconds?: number
  completed?: boolean
  endPositionSeconds?: number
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
 * и не зависит от ручки Яндекс Музыки: приложение пишет завершённые события воспроизведения.
 */
export class HistoryStore {
  private cache = new Map<number, HistoryEntry[]>()
  constructor(private readonly userDataDir: string) {}

  private fileFor(uid: number): string {
    return join(this.userDataDir, `history-${uid}.json`)
  }

  private read(uid: number): HistoryEntry[] {
    try {
      const cached = this.cache.get(uid)
      if (cached) return cached
      const parsed = readJsonFile(this.fileFor(uid))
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
        entries.push({ playedAt: date.toISOString(), track,
          ...(typeof raw.playedSeconds === 'number' && Number.isFinite(raw.playedSeconds) ? { playedSeconds: Math.max(0, raw.playedSeconds), completed: raw.completed === true,
            endPositionSeconds: typeof raw.endPositionSeconds === 'number' ? Math.max(0, raw.endPositionSeconds) : 0 } : {}) })
      }
      entries.sort((a, b) => b.playedAt.localeCompare(a.playedAt))
      this.cache.set(uid, entries)
      return entries
    } catch {
      return []
    }
  }

  record(uid: number, value: unknown): void {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return
    const raw = value as Partial<ListeningEvent>
    const track = normalizeTrack(raw.track)
    const date = new Date(raw.playedAt ?? '')
    if (!track || !Number.isFinite(date.getTime()) || !Number.isFinite(raw.playedSeconds) ||
        (raw.playedSeconds ?? 0) < 0 || !Number.isFinite(raw.endPositionSeconds)) return
    const entry: HistoryEntry = { track, playedAt: date.toISOString(),
      playedSeconds: Math.min(86400, Math.max(0, raw.playedSeconds!)),
      completed: raw.completed === true, endPositionSeconds: Math.max(0, raw.endPositionSeconds!) }
    const entries = [entry, ...this.read(uid)].sort((a,b) => b.playedAt.localeCompare(a.playedAt)).slice(0, MAX_ENTRIES)
    this.cache.set(uid, entries)
    writeJsonFile(this.fileFor(uid), entries)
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
      tracks.push(entry.track)
    }
    const days: HistoryDay[] = [...groups.entries()]
      .sort((a, b) => b[0].localeCompare(a[0]))
      .slice(0, MAX_DAYS)
      .map(([date, tracks]) => ({ date, tracks }))
    return { days, statistics: {
      plays: entries.length,
      completed: entries.filter(entry => entry.completed).length,
      playedSeconds: entries.reduce((sum, entry) => sum + (entry.playedSeconds ?? 0), 0)
    } }
  }
}
