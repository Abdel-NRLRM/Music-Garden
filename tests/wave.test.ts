import { describe, expect, it } from 'vitest'
import type { Track } from '../src/shared/contract'
import { newWaveTracks, nextWaveIndex, recentWaveIds, sameWaveQueue, trimWaveTracks, unplayedWaveIndices, waveTrackRef, WAVE_HISTORY_LIMIT, WAVE_RECENT_LIMIT } from '../src/shared/wave'

function track(n: number, available = true): Track {
  return { id: String(n), albumId: 'album', title: String(n), albumTitle: null, artists: [], coverUrl: null, durationMs: 180000, available, explicit: false }
}
function batch(offset: number): Track[] {
  return Array.from({ length: 5 }, (_, i) => track(offset + i))
}

describe('бесконечная волна', () => {
  it('случайный выбор исчерпывает порцию без повторов и переходит к новой', () => {
    let tracks = batch(0)
    const played: string[] = []
    for (let i = 0; i < 5; i++) {
      const index = nextWaveIndex(tracks, played, true, () => 0.8)
      played.push(waveTrackRef(tracks[index]))
    }
    expect(new Set(played).size).toBe(5)
    expect(nextWaveIndex(tracks, played, true)).toBe(-1)
    tracks = [...tracks, ...newWaveTracks([track(0), ...batch(5)], tracks.map(waveTrackRef))]
    expect(nextWaveIndex(tracks, played, true, () => 0)).toBe(5)
    expect(unplayedWaveIndices(tracks, played)).toHaveLength(5)
  })

  it('без перемешивания сохраняет порядок рекомендаций и пропускает недоступные', () => {
    const tracks = [track(0, false), track(1), track(2)]
    expect(nextWaveIndex(tracks, [], false)).toBe(1)
    expect(nextWaveIndex(tracks, [waveTrackRef(tracks[1])], false)).toBe(2)
    expect(newWaveTracks([track(0, false), track(1), track(1)], [])).toEqual([track(1)])
  })

  it('отличает очередь волны от обычного плейлиста', () => {
    const tracks = batch(0)
    expect(sameWaveQueue([...tracks], tracks)).toBe(true)
    expect(sameWaveQueue(batch(5), tracks)).toBe(false)
    expect(sameWaveQueue(tracks.slice().reverse(), tracks)).toBe(false)
    expect(sameWaveQueue([], [])).toBe(false)
  })

  it('после тысячи переходов сохраняет запас, ограничивает историю и входной запрос IPC', () => {
    let tracks = batch(0)
    let played: string[] = []
    let used = tracks.map(waveTrackRef)
    let offset = 5
    for (let i = 0; i < 1000; i++) {
      const index = nextWaveIndex(tracks, played, true, () => 0.5)
      expect(index).toBeGreaterThanOrEqual(0)
      const id = waveTrackRef(tracks[index])
      expect(played).not.toContain(id)
      played = recentWaveIds([...played, id])
      if (unplayedWaveIndices(tracks, played).length <= 2) {
        const fresh = newWaveTracks(batch(offset), used)
        offset += 5
        used = recentWaveIds([...used, ...fresh.map(waveTrackRef)])
        tracks = trimWaveTracks([...tracks, ...fresh], played, id)
        expect(tracks.some(t => waveTrackRef(t) === id)).toBe(true)
        expect(tracks.length).toBeLessThanOrEqual(WAVE_HISTORY_LIMIT + 1 + 7)
        expect(used.length).toBeLessThanOrEqual(WAVE_RECENT_LIMIT)
      }
    }
  })
})
