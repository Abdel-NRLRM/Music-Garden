import type { CollectionData, CollectionIndex } from '../shared/contract'
import type { YandexMusicApi } from './api/yandex'

type Index = Awaited<ReturnType<YandexMusicApi['getLibraryIndex']>>
type Entry = { expires: number; index: Promise<Index>; collection?: Promise<CollectionData> }

// Both IPC and HTTP share one request/cache per account. Invalidation removes the entry,
// rather than letting an older in-flight request overwrite newer data.
export class LibraryService {
  private entries = new Map<number, Entry>()
  constructor(private readonly api: Pick<YandexMusicApi, 'getLibraryIndex' | 'getLikedTracks'>, private readonly ttlMs = 60_000) {}
  invalidate(uid?: number): void {
    if (uid === undefined) this.entries.clear()
    else this.entries.delete(uid)
  }
  private entry(token: string, uid: number, force = false): Entry {
    const previous = this.entries.get(uid)
    if (!force && previous && previous.expires > Date.now()) return previous
    const entry: Entry = { expires: Date.now() + this.ttlMs, index: this.api.getLibraryIndex(token, uid) }
    this.entries.set(uid, entry)
    void entry.index.catch(() => { if (this.entries.get(uid) === entry) this.entries.delete(uid) })
    return entry
  }
  async index(token: string, uid: number, force = false): Promise<CollectionIndex> {
    const raw = await this.entry(token, uid, force).index
    return { likedIds: raw.likedRefs.map(ref => ref.id), dislikedIds: raw.dislikedIds, playlists: raw.playlists }
  }
  async full(token: string, uid: number, force = false): Promise<CollectionData> {
    const entry = this.entry(token, uid, force)
    if (!entry.collection) {
      entry.collection = entry.index.then(async index => ({
        likedTracks: await this.api.getLikedTracks(token, index.likedRefs),
        dislikedIds: index.dislikedIds, playlists: index.playlists
      }))
      void entry.collection.catch(() => { entry.collection = undefined })
    }
    return entry.collection
  }
  async page(token: string, uid: number, offset: number, limit: number, force = false) {
    const index = await this.entry(token, uid, force).index
    return { total: index.likedRefs.length, tracks: await this.api.getLikedTracks(token, index.likedRefs.slice(offset, offset + limit)) }
  }
}
