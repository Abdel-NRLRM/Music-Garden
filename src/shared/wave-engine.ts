import type { AppSettings, MusicGardenApi, Track, WaveSessionState } from './contract'
import { newWaveTracks, recentWaveIds, trimWaveTracks, waveTrackRef } from './wave'

export interface WaveSource { seed: string; title: string }
export interface WaveOption extends WaveSource { group: string }
export interface WaveConfig extends WaveSource {
  waveDiversity: AppSettings['waveDiversity']
  waveLanguage: AppSettings['waveLanguage']
  excludeAI: boolean
}
export const personal = { seed: 'user:onyourwave', title: 'Для меня' }

export function validConfig(value: unknown): value is WaveConfig {
  if (!value || typeof value !== 'object') return false
  const c = value as WaveConfig
  return typeof c.seed === 'string' && /^[a-zA-Z][\w-]*:[^\s,]{1,170}$/.test(c.seed) &&
    typeof c.title === 'string' && !!c.title.trim() && c.title.length <= 300 &&
    ['default','discover','favorite','popular'].includes(c.waveDiversity) &&
    ['any','russian','not-russian'].includes(c.waveLanguage) && typeof c.excludeAI === 'boolean'
}

export function seedsFor(c: WaveConfig): string[] {
  if (!validConfig(c)) throw new Error('Проверьте параметры волны.')
  const setting = c.seed.startsWith('setting')
  const seeds = setting ? [personal.seed, c.seed] : [c.seed]
  if (setting || c.seed === personal.seed) {
    if (c.waveDiversity !== 'default') seeds.push('settingDiversity:' + c.waveDiversity)
    if (c.waveLanguage !== 'any') seeds.push('settingLanguage:' + c.waveLanguage)
  }
  return seeds
}

type Transport = Pick<MusicGardenApi, 'waveStart' | 'waveNext'>

export async function fetchWave(api: Transport, seeds: string[], excludeAI: boolean,
  previous: WaveSessionState | null, retained: Track[], current: () => boolean) {
  let session = previous?.sessionId
  let restarted = false
  let usedIds = previous?.usedIds ?? []
  const seen = [...usedIds, ...retained.map(waveTrackRef)]
  for (let attempt = 0; attempt < 4 && current(); attempt++) {
    const batch = session ? await api.waveNext(session, usedIds, excludeAI) : await api.waveStart(seeds, excludeAI)
    if (!current()) return null
    if (batch.unknownSession || batch.terminated) {
      if (!session || restarted) break
      session = undefined
      restarted = true
      continue
    }
    if (!batch.sessionId) break
    session = batch.sessionId
    usedIds = recentWaveIds([...usedIds, ...batch.tracks.map(waveTrackRef)])
    const fresh = newWaveTracks(batch.tracks.filter(t => !excludeAI || !t.aiMarked), seen)
    if (fresh.length) return { sessionId: session, batchId: batch.batchId, fresh, usedIds, restarted }
    seen.push(...batch.tracks.map(waveTrackRef))
  }
  if (!current()) return null
  throw new Error('Нет новых доступных треков. Попробуйте ещё раз или измените настройки волны.')
}

export function mergeWave(result: NonNullable<Awaited<ReturnType<typeof fetchWave>>>,
  live: WaveSessionState, previous: Track[], current: Track | undefined) {
  const { fresh, sessionId, batchId, usedIds, restarted } = result
  const playedIds = recentWaveIds(live.playedIds ?? [])
  const tracks = trimWaveTracks([...previous, ...fresh], playedIds, current ? waveTrackRef(current) : null)
  const batches = new Map(restarted ? [] : Object.entries(live.trackBatches ?? {}))
  for (const t of fresh) batches.set(waveTrackRef(t), batchId)
  const retained = new Set(tracks.map(waveTrackRef))
  for (const id of batches.keys()) if (!retained.has(id)) batches.delete(id)
  return { tracks, batches, session: { ...live, sessionId, batchId, usedIds, playedIds, trackBatches: Object.fromEntries(batches) } }
}
