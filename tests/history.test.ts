import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { HistoryStore } from '../src/main/history'
import type { Track } from '../src/shared/contract'

const dirs: string[] = []

function makeDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'musicgarden-history-'))
  dirs.push(dir)
  return dir
}

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    try {
      rmSync(dir, { recursive: true, force: true })
    } catch {
      // На Windows временная папка может быть занята — на результат теста не влияет.
    }
  }
})

function makeTrack(id: string, title: string): Track {
  return {
    id,
    title,
    artists: [{ id: '1', name: 'Артист' }],
    albumId: '2',
    albumTitle: 'Альбом',
    coverUrl: 'https://avatars.yandex.net/example',
    durationMs: 180_000,
    available: true,
    explicit: false
  }
}

function record(store: HistoryStore, uid: number, track: unknown, date: Date): void {
  store.record(uid, { track, playedAt: date.toISOString(), playedSeconds: 30, completed: false, endPositionSeconds: 45 })
}

describe('локальная история прослушиваний', () => {
  it('пишет треки, группирует по дням и сохраняется между запусками', () => {
    const dir = makeDir()
    const store = new HistoryStore(dir)
    record(store, 7, makeTrack('1', 'Первый'), new Date(2026, 11, 22, 12, 0, 0))
    record(store, 7, makeTrack('2', 'Второй'), new Date(2026, 11, 23, 9, 0, 0))
    record(store, 7, makeTrack('3', 'Третий'), new Date(2026, 11, 23, 10, 0, 0))

    const result = new HistoryStore(dir).get(7)
    expect(result.days.map((day) => day.date)).toEqual(['2026-12-23', '2026-12-22'])
    expect(result.days[0].tracks.map((track) => track.title)).toEqual(['Третий', 'Второй'])
    expect(result.days[1].tracks[0].title).toBe('Первый')
  })

  it('сохраняет повторные прослушивания и разделяет аккаунты', () => {
    const dir = makeDir()
    const store = new HistoryStore(dir)
    record(store, 7, makeTrack('1', 'Утро'), new Date(2026, 11, 23, 8, 0, 0))
    record(store, 7, makeTrack('1', 'Утро'), new Date(2026, 11, 23, 20, 0, 0))
    record(store, 7, makeTrack('1', 'Утро'), new Date(2026, 11, 22, 20, 0, 0))

    const days = store.get(7).days
    expect(days.map((day) => day.date)).toEqual(['2026-12-23', '2026-12-22'])
    expect(days[0].tracks).toHaveLength(2)
    expect(store.get(7).statistics).toEqual({ plays: 3, completed: 0, playedSeconds: 90 })
    expect(store.get(8).days).toEqual([])
  })

  it('игнорирует повреждённые и неполные записи', () => {
    const dir = makeDir()
    const store = new HistoryStore(dir)
    record(store, 7, { id: '', title: 'Нет' }, new Date())
    record(store, 7, null, new Date())
    expect(store.get(7).days).toEqual([])
  })
})
