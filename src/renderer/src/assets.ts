import type { AccentId, Quality } from '../../shared/contract'
import gardenBg from '../../../assets/generated/app/garden-bg-1600x1000.webp'
import logo128 from '../../../assets/generated/app/logo-128.webp'
import logo64 from '../../../assets/generated/app/logo-64.webp'
import emptyState from '../../../assets/generated/app/empty-state-360x250.webp'

export { gardenBg, logo128, logo64, emptyState }

export interface AccentPreset {
  label: string
  accent: string
  deep: string
  soft: string
  ink: string
}

/** Пресеты акцента из утверждённого борда «Сад за стеклом». Красят только UI, не ассеты. */
export const ACCENTS: Record<AccentId, AccentPreset> = {
  peach: { label: 'Персиковый свет', accent: '#d88b67', deep: '#b06646', soft: 'rgba(216, 139, 103, 0.16)', ink: '#fffaf5' },
  sage: { label: 'Шалфей', accent: '#6f8e79', deep: '#4f6e5b', soft: 'rgba(111, 142, 121, 0.17)', ink: '#f7fbf8' },
  blue: { label: 'Туманный василёк', accent: '#7e97b5', deep: '#587292', soft: 'rgba(126, 151, 181, 0.17)', ink: '#f7fafd' },
  rose: { label: 'Сухая роза', accent: '#b97588', deep: '#915268', soft: 'rgba(185, 117, 136, 0.16)', ink: '#fff8fa' }
}

export const QUALITY_LABELS: Record<Quality, string> = {
  low: 'Экономно · ~128 кбит/с',
  normal: 'Стандарт · до 256 кбит/с',
  high: 'Высокое · без lossless',
  lossless: 'Максимум · включая lossless'
}

export interface EqBand {
  freq: number
  label: string
}

export const EQ_BANDS: EqBand[] = [
  { freq: 60, label: '60 Гц' },
  { freq: 250, label: '250 Гц' },
  { freq: 1000, label: '1 кГц' },
  { freq: 4000, label: '4 кГц' },
  { freq: 8000, label: '8 кГц' },
  { freq: 12000, label: '12 кГц' }
]

export interface EqPreset {
  id: string
  label: string
  gains: number[]
}

export const EQ_PRESETS: EqPreset[] = [
  { id: 'flat', label: 'Ровно', gains: [0, 0, 0, 0, 0, 0] },
  { id: 'warm', label: 'Тёплый', gains: [3, 2, 1, 0, 1, 2] },
  { id: 'bass', label: 'Бас', gains: [7, 5, 2, 0, -1, -1] },
  { id: 'vocal', label: 'Голос', gains: [-2, 0, 3, 4, 2, 0] },
  { id: 'bright', label: 'Яркий', gains: [1, 0, 0, 2, 4, 5] }
]
