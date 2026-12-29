import { describe, expect, it, vi } from 'vitest'
import { LibraryService } from '../src/main/library-service'
import type { Track } from '../src/shared/contract'
import type { TrackShortRef } from '../src/main/api/yandex-pure'

function setup() {
  const refs = Array.from({length: 5}, (_, i) => ({ id: String(i), albumId: 'album' }))
  const api = {
    getLibraryIndex: vi.fn(async () => ({ likedRefs: refs, dislikedIds: [], playlists: [] })),
    getLikedTracks: vi.fn(async (token: string, values: TrackShortRef[]): Promise<Track[]> => {
      void token
      return values.map(ref => ({ ...ref, title: ref.id, artists: [], albumTitle: null, coverUrl: null, durationMs: 1000, explicit: false, available: true }))
    })
  }
  return { api, service: new LibraryService(api) }
}
describe('медиатека', () => {
  it('получает только индексы при входе и запрашивает метаданные страницами', async () => {
    const { api, service } = setup()
    expect((await service.index('token', 1)).likedIds).toHaveLength(5)
    expect(api.getLikedTracks).not.toHaveBeenCalled()
    const page = await service.page('token', 1, 2, 2)
    expect(page.tracks.map(track => track.id)).toEqual(['2', '3'])
    expect(page.total).toBe(5)
    expect(api.getLibraryIndex).toHaveBeenCalledTimes(1)
  })
  it('объединяет параллельные загрузки и инвалидирует кэш', async () => {
    const { api, service } = setup()
    await Promise.all([service.index('token', 1), service.full('token', 1), service.full('token', 1)])
    expect(api.getLibraryIndex).toHaveBeenCalledTimes(1)
    expect(api.getLikedTracks).toHaveBeenCalledTimes(1)
    service.invalidate(1)
    await service.full('token', 1)
    expect(api.getLibraryIndex).toHaveBeenCalledTimes(2)
    expect(api.getLikedTracks).toHaveBeenCalledTimes(2)
  })
})
