import { join } from 'node:path'
import { readJsonFile, writeJsonFile } from './json-store'
import type { PlaybackState, Track, WaveSessionState } from '../shared/contract'
import { normalizeTrack } from './history'
import { validConfig } from '../shared/wave-engine'
import { recentWaveIds } from '../shared/wave'

const MAX_ITEMS = 2000
const REPEAT_MODES: PlaybackState['repeat'][] = ['off', 'all', 'one']

function normalizeStringArray(value: unknown, maxItems: number, maxLength: number): string[] {
  if (!Array.isArray(value)) return []
  return value
    .slice(0, maxItems)
    .map((item) => (typeof item === 'string' ? item.trim().slice(0, maxLength) : ''))
    .filter((item) => item.length > 0)
}

function normalizeWaveSession(value: unknown): WaveSessionState | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const raw = value as Record<string, unknown>
  const sessionId = typeof raw.sessionId === 'string' ? raw.sessionId.trim().slice(0, 300) : ''
  if (!sessionId) return null
  const batchId = typeof raw.batchId === 'string' ? raw.batchId.trim().slice(0, 300) || null : null
  return {
    sessionId,
    batchId,
    ...(validConfig(raw.config) ? { config: raw.config } : {}),
    seeds: normalizeStringArray(raw.seeds, 30, 200),
    usedIds: recentWaveIds(normalizeStringArray(raw.usedIds, MAX_ITEMS, 120)),
    ...(Array.isArray(raw.playedIds) ? { playedIds: recentWaveIds(normalizeStringArray(raw.playedIds, MAX_ITEMS, 120)) } : {}),
    ...(raw.trackBatches && typeof raw.trackBatches === 'object' && !Array.isArray(raw.trackBatches)
      ? { trackBatches: Object.fromEntries(Object.entries(raw.trackBatches).slice(-MAX_ITEMS)
        .filter(([id, batch]) => id.length <= 120 && (batch === null || typeof batch === 'string'))
        .map(([id, batch]) => [id, typeof batch === 'string' ? batch.slice(0, 200) : null])) }
      : {})
  }
}

function normalizeTracks(value: unknown): Track[] {
  if (!Array.isArray(value)) return []
  const tracks: Track[] = []
  for (const item of value.slice(0, MAX_ITEMS)) {
    const track = normalizeTrack(item)
    if (track) tracks.push(track)
  }
  return tracks
}

/**
 * Состояние плеера между запусками: очередь, позиция, режимы, сессия волны.
 * Файл на аккаунт, без токенов и секретов.
 */
export class PlaybackStore {
  constructor(private readonly userDataDir: string) {}

  private fileFor(uid: number): string {
    return join(this.userDataDir, `playback-${uid}.json`)
  }

  private normalize(raw: unknown): PlaybackState {
    const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}
    const queue = normalizeTracks(source.queue)
    const indexRaw = Number(source.currentIndex)
    const currentIndex = queue.length === 0
      ? -1
      : Number.isFinite(indexRaw)
        ? Math.min(queue.length - 1, Math.max(0, Math.trunc(indexRaw)))
        : 0
    const timeRaw = Number(source.currentTime)
    const currentTime = Number.isFinite(timeRaw) && timeRaw >= 0 ? Math.min(timeRaw, 24 * 60 * 60) : 0
    const repeat = REPEAT_MODES.includes(source.repeat as PlaybackState['repeat'])
      ? (source.repeat as PlaybackState['repeat'])
      : 'off'
    const rawNavigation = source.navigation && typeof source.navigation === 'object'
      ? source.navigation as Record<string, unknown> : null
    const validIndex = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < queue.length
    const navigation = rawNavigation && Array.isArray(rawNavigation.visited) && Array.isArray(rawNavigation.history) &&
      rawNavigation.history.length <= 2000 && rawNavigation.history.every(validIndex) && typeof rawNavigation.cursor === 'number' && Number.isInteger(rawNavigation.cursor) && rawNavigation.cursor >= 0 && rawNavigation.cursor < rawNavigation.history.length &&
      rawNavigation.history[rawNavigation.cursor] === currentIndex
      ? { visited: rawNavigation.visited.filter(validIndex).slice(0, MAX_ITEMS), history: rawNavigation.history, cursor: rawNavigation.cursor } : undefined
    return {
      queue,
      currentIndex,
      currentTime,
      shuffle: source.shuffle === true,
      ...(navigation ? { navigation } : {}),
      repeat,
      waveSession: normalizeWaveSession(source.waveSession),
      waveTracks: normalizeTracks(source.waveTracks)
    }
  }

  get(uid: number): PlaybackState | null {
    try {
      const file = this.fileFor(uid)
      const parsed = readJsonFile(file)
      return parsed === null ? null : this.normalize(parsed)
    } catch {
      return null
    }
  }

  save(uid: number, raw: unknown): void {
    try {
      const state = this.normalize(raw)
      writeJsonFile(this.fileFor(uid), state)
    } catch {
      // Если запись не удалась, плеер продолжит работать с состоянием в памяти.
    }
  }
}
