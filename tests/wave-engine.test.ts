import { describe, expect, it, vi } from 'vitest'
import { aiLabels, waveOptions } from '../src/main/api/wave-options'
import { parseWaveBatch } from '../src/main/api/yandex-pure'
import { fetchWave, mergeWave, personal, seedsFor, validConfig } from '../src/shared/wave-engine'

const config = { ...personal, waveDiversity: 'discover', waveLanguage: 'russian', excludeAI: true } as const
const live = { sessionId: 'old', seeds: ['genre:rock'], usedIds: ['1'], batchId: 'old-batch',
  playedIds: ['1'], trackBatches: { '1': 'old-batch' } }
function batch(...ids: number[]) {
  return parseWaveBatch({ radioSessionId: 'new', batchId: 'b', sequence: ids.map(id => ({ track: { id } })) })
}

describe('параметры и пополнение волны', () => {
  it('отделяет персональные настройки от конкретных источников', () => {
    expect(seedsFor(config)).toEqual(['user:onyourwave','settingDiversity:discover','settingLanguage:russian'])
    for (const seed of ['artist:3','track:4','album:5','playlist:abc-123','genre:rock','epoch:90s']) {
      expect(seedsFor({ ...config, seed })).toEqual([seed])
    }
    expect(validConfig({ ...config, seed: 'track:' })).toBe(false)
    expect(validConfig({ ...config, excludeAI: 'false' })).toBe(false)
  })
  it('использует идентификаторы сервиса и объединяет дубли из двух каталогов', () => {
    const rock = { name: 'Рок', id: { type: 'genre', tag: 'rock' } }
    const options = waveOptions({blocks:[{type:'contexts',items:[{name:'Работа',id:{type:'activity',tag:'work'}}]}],
      settingRestrictions:{moodEnergy:{possibleValues:[{name:'Бодрое',serializedSeed:'settingMoodEnergy:active'}]}}},
      [{station:rock},{station:rock},{station:{name:'Без ID'}}])
    expect(options.map(o=>o.group).sort()).toEqual(['Жанры','Занятия','Настроение'])
    expect(seedsFor({ ...config, seed: 'settingMoodEnergy:active' })[1]).toBe('settingMoodEnergy:active')
  })
  it('отсекает три категории ИИ по справочнику, не анализируя название песни', () => {
    const labels = aiLabels(['Трек полностью создан с использованием ИИ','Трек частично создан с использованием ИИ',
      'Возможно, трек создан с использованием ИИ','Чувствительный контент'].map((title,id)=>({title,id})))
    const items = [0,1,2,3].map(id=>({track:{id,disclaimers:[String(id)],title:'AI generated'}}))
    expect(parseWaveBatch({sequence:items},labels).tracks.map(t=>!!t.aiMarked)).toEqual([true,true,true,false])
    expect(parseWaveBatch({sequence:items}).tracks.every(t=>!t.aiMarked)).toBe(true)
  })
  it('пополняет отфильтрованную порцию без повторной выдачи отклонённых треков', async () => {
    const blocked = batch(2)
    blocked.tracks[0].aiMarked = true
    const api = {waveStart:vi.fn().mockResolvedValue(blocked),waveNext:vi.fn().mockResolvedValue(batch(2,3))}
    const result = await fetchWave(api,live.seeds,true,null,[],()=>true)
    expect(api.waveNext).toHaveBeenCalledWith('new',['2'],true)
    expect(result?.fresh.map(t=>t.id)).toEqual(['3'])
    expect(result?.usedIds).toEqual(['2','3'])
  })
  it('восстанавливает исходную станцию и сохраняет проигрываемый трек', async () => {
    const api = {waveStart:vi.fn().mockResolvedValue(batch(1,2)),waveNext:vi.fn().mockResolvedValue({...batch(),unknownSession:true})}
    const old = batch(1).tracks
    const result = await fetchWave(api,live.seeds,true,live,old,()=>true)
    expect(api.waveStart).toHaveBeenCalledWith(live.seeds,true)
    const merged = mergeWave(result!,live,old,old[0])
    expect(merged.tracks.map(t=>t.id)).toEqual(['1','2'])
    expect(merged.session.trackBatches).toEqual({'2':'b'})
  })
  it('ограничивает пустые ответы и отбрасывает запоздалый результат', async () => {
    const api = {waveStart:vi.fn(),waveNext:vi.fn().mockResolvedValue(batch(1))}
    await expect(fetchWave(api,live.seeds,false,live,[],()=>true)).rejects.toThrow('Нет новых')
    expect(api.waveNext).toHaveBeenCalledTimes(4)
    let active = true
    api.waveNext.mockImplementationOnce(async()=>{ active = false; return batch(2) })
    expect(await fetchWave(api,live.seeds,false,live,[],()=>active)).toBeNull()
  })
})
