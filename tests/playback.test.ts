import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { PlaybackStore } from '../src/main/playback'

const dirs: string[] = []

function makeStore(): { dir: string; db: PlaybackStore } {
  const dir = mkdtempSync(join(tmpdir(), 'musicgarden-playback-'))
  dirs.push(dir)
  return { dir, db: new PlaybackStore(dir) }
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function track(id: string) {
  return { id, title: `Трек ${id}`, durationMs: 180_000 }
}

describe('состояние плеера', () => {
  it('восстанавливает очередь, позицию и волну отдельно для каждого аккаунта', () => {
    const { dir, db } = makeStore()
    db.save(7, {
      queue: [track('1'), track('2')],
      currentIndex: 1,
      currentTime: 45,
      shuffle: true,
      repeat: 'all',
      waveSession: { sessionId: 'wave', batchId: 'batch', seeds: ['user:onyourwave'], usedIds: ['1'] },
      waveTracks: [track('3')]
    })

    const restored = new PlaybackStore(dir).get(7)
    expect(restored).toMatchObject({
      queue: [{ id: '1' }, { id: '2' }],
      currentIndex: 1,
      currentTime: 45,
      shuffle: true,
      repeat: 'all',
      waveSession: { sessionId: 'wave', batchId: 'batch', seeds: ['user:onyourwave'], usedIds: ['1'] },
      waveTracks: [{ id: '3' }]
    })
    expect(db.get(8)).toBeNull()
  })

  it('сохраняет сыгранные рекомендации и номера порций для восстановления волны', () => {
    const { db } = makeStore()
    db.save(7, {
      queue: [track('1'), track('2')],
      waveTracks: [track('1'), track('2')],
      waveSession: { sessionId: 'wave', batchId: 'batch2', seeds: ['user:onyourwave'],
        usedIds: ['1', '2'], playedIds: ['1'], trackBatches: { '1': 'batch1', '2': 'batch2' } }
    })
    expect(db.get(7)?.waveSession).toMatchObject({
      playedIds: ['1'], trackBatches: { '1': 'batch1', '2': 'batch2' }
    })
  })

  it('нормализует очередь, позицию и режимы', () => {
    const { db } = makeStore()
    db.save(7, {
      queue: [null, track('1')],
      currentIndex: 999,
      currentTime: -7,
      repeat: 'invalid',
      waveSession: { sessionId: '' }
    })
    expect(db.get(7)).toMatchObject({
      queue: [{ id: '1' }],
      currentIndex: 0,
      currentTime: 0,
      shuffle: false,
      repeat: 'off',
      waveSession: null
    })
  })

  it('восстанавливает последнюю целую резервную копию', () => {
    const { dir, db } = makeStore()
    db.save(7, { queue: [track('1')], currentIndex: 0 })
    db.save(7, { queue: [track('2')], currentIndex: 0 })
    writeFileSync(join(dir, 'playback-7.json'), '{damaged')
    expect(db.get(7)?.queue[0].id).toBe('1')
  })

  it('восстанавливает сохранение после повреждения файла', () => {
    const { dir, db } = makeStore()
    writeFileSync(join(dir, 'playback-7.json'), '{bad')
    expect(db.get(7)).toBeNull()

    db.save(7, { queue: [], currentIndex: 5 })
    expect(db.get(7)).toMatchObject({ queue: [], currentIndex: -1 })
  })
})
