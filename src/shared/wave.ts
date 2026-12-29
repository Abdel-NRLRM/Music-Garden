import type { Track } from './contract'

export const WAVE_PREFETCH_THRESHOLD = 2
export const WAVE_RECENT_LIMIT = 500
export const WAVE_HISTORY_LIMIT = 100

export function waveTrackRef(track: Track): string {
  return track.albumId ? `${track.id}:${track.albumId}` : track.id
}

export function sameWaveQueue(queue: Track[], waveTracks: Track[]): boolean {
  return queue.length > 0 && queue.length === waveTracks.length &&
    queue.every((track, i) => waveTrackRef(track) === waveTrackRef(waveTracks[i]))
}

export function recentWaveIds(ids: string[]): string[] {
  return [...new Set(ids.slice().reverse())].reverse().slice(-WAVE_RECENT_LIMIT)
}

export function unplayedWaveIndices(tracks: Track[], playedIds: string[]): number[] {
  const played = new Set(playedIds)
  return tracks.flatMap((track, i) => track.available && !played.has(waveTrackRef(track)) ? [i] : [])
}

export function nextWaveIndex(tracks: Track[], playedIds: string[], shuffle: boolean, random = Math.random): number {
  const candidates = unplayedWaveIndices(tracks, playedIds)
  if (candidates.length === 0) return -1
  return shuffle ? candidates[Math.floor(random() * candidates.length)] : candidates[0]
}

export function newWaveTracks(tracks: Track[], seenIds: string[]): Track[] {
  const seen = new Set(seenIds)
  return tracks.filter((track) => {
    const id = waveTrackRef(track)
    if (!track.available || seen.has(id)) return false
    seen.add(id)
    return true
  })
}

// Keep the current track and every unplayed recommendation; only trim old history.
export function trimWaveTracks(tracks: Track[], playedIds: string[], currentId: string | null): Track[] {
  const played = new Set(playedIds)
  const history = tracks.filter((track) => played.has(waveTrackRef(track)) && waveTrackRef(track) !== currentId)
  const remove = new Set(history.slice(0, Math.max(0, history.length - WAVE_HISTORY_LIMIT)).map(waveTrackRef))
  return tracks.filter((track) => !remove.has(waveTrackRef(track)))
}
