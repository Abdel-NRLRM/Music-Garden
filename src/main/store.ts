import { join } from 'node:path'
import { readJsonFile, writeJsonFile } from './json-store'
import type { AccentId, AppSettings, Quality, WaveDiversity, WaveLanguage } from '../shared/contract'

const EQ_BAND_COUNT = 6

const DEFAULTS: AppSettings = {
  volume: 0.8,
  quality: 'high',
  accent: 'peach',
  calmBackground: false,
  waveDiversity: 'default',
  waveLanguage: 'any',
  equalizerEnabled: false,
  equalizerBands: [0, 0, 0, 0, 0, 0]
}
const QUALITIES: Quality[] = ['low', 'normal', 'high', 'lossless']
const ACCENTS: AccentId[] = ['peach', 'sage', 'blue', 'rose']
const WAVE_DIVERSITIES: WaveDiversity[] = ['default', 'discover', 'favorite', 'popular']
const WAVE_LANGUAGES: WaveLanguage[] = ['any', 'russian', 'not-russian']

/** Простое JSON-хранилище настроек. Не содержит токенов и секретов. */
export class SettingsStore {
  private readonly file: string
  private data: AppSettings

  constructor(userDataDir: string) {
    this.file = join(userDataDir, 'settings.json')
    this.data = this.read()
  }

  private read(): AppSettings {
    try {
      const parsed = readJsonFile(this.file) as Partial<AppSettings> | null
      if (!parsed) return { ...DEFAULTS }
      const volume = Number(parsed.volume)
      return {
        volume: Number.isFinite(volume) ? Math.min(1, Math.max(0, volume)) : DEFAULTS.volume,
        quality: QUALITIES.includes(parsed.quality as Quality) ? (parsed.quality as Quality) : DEFAULTS.quality,
        accent: ACCENTS.includes(parsed.accent as AccentId) ? (parsed.accent as AccentId) : DEFAULTS.accent,
        calmBackground: typeof parsed.calmBackground === 'boolean' ? parsed.calmBackground : DEFAULTS.calmBackground,
        waveDiversity: WAVE_DIVERSITIES.includes(parsed.waveDiversity as WaveDiversity)
          ? (parsed.waveDiversity as WaveDiversity)
          : DEFAULTS.waveDiversity,
        waveLanguage: WAVE_LANGUAGES.includes(parsed.waveLanguage as WaveLanguage)
          ? (parsed.waveLanguage as WaveLanguage)
          : DEFAULTS.waveLanguage,
        equalizerEnabled: typeof parsed.equalizerEnabled === 'boolean' ? parsed.equalizerEnabled : DEFAULTS.equalizerEnabled,
        equalizerBands: Array.isArray(parsed.equalizerBands) && parsed.equalizerBands.length === EQ_BAND_COUNT
          ? parsed.equalizerBands.map((value) => {
              const gain = Number(value)
              return Number.isFinite(gain) ? Math.min(12, Math.max(-12, Math.round(gain))) : 0
            })
          : [...DEFAULTS.equalizerBands]
      }
    } catch {
      return { ...DEFAULTS }
    }
  }

  get(): AppSettings {
    return { ...this.data }
  }

  update(patch: Partial<AppSettings>): AppSettings {
    const next = { ...this.data }
    if (typeof patch.volume === 'number' && Number.isFinite(patch.volume)) {
      next.volume = Math.min(1, Math.max(0, patch.volume))
    }
    if (typeof patch.quality === 'string' && QUALITIES.includes(patch.quality as Quality)) {
      next.quality = patch.quality as Quality
    }
    if (typeof patch.accent === 'string' && ACCENTS.includes(patch.accent as AccentId)) {
      next.accent = patch.accent as AccentId
    }
    if (typeof patch.calmBackground === 'boolean') {
      next.calmBackground = patch.calmBackground
    }
    if (typeof patch.waveDiversity === 'string' && WAVE_DIVERSITIES.includes(patch.waveDiversity as WaveDiversity)) {
      next.waveDiversity = patch.waveDiversity as WaveDiversity
    }
    if (typeof patch.waveLanguage === 'string' && WAVE_LANGUAGES.includes(patch.waveLanguage as WaveLanguage)) {
      next.waveLanguage = patch.waveLanguage as WaveLanguage
    }
    if (typeof patch.equalizerEnabled === 'boolean') {
      next.equalizerEnabled = patch.equalizerEnabled
    }
    if (Array.isArray(patch.equalizerBands) && patch.equalizerBands.length === EQ_BAND_COUNT) {
      const bands = patch.equalizerBands.map((value) => Number(value))
      if (bands.every((value) => Number.isFinite(value))) {
        next.equalizerBands = bands.map((value) => Math.min(12, Math.max(-12, Math.round(value))))
      }
    }
    this.data = next
    try {
      writeJsonFile(this.file, next)
    } catch {
      // Настройки останутся в памяти до следующего изменения.
    }
    return this.get()
  }
}
