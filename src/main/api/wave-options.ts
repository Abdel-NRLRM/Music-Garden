import type { WaveOption } from '../../shared/wave-engine'

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}
function list(value: unknown): unknown[] { return Array.isArray(value) ? value : [] }

export function waveOptions(settings: unknown, stations: unknown): WaveOption[] {
  const result = new Map<string, WaveOption>()
  function add(seed: unknown, name: unknown, category = '') {
    if (typeof seed !== 'string' || !/^[a-zA-Z][\w-]*:[^\s,]{1,170}$/.test(seed) ||
        typeof name !== 'string' || !name.trim() || result.has(seed)) return
    const type = (category + ' ' + seed.split(':')[0]).toLowerCase()
    const group = /epoch|era\b|decade|period/.test(type) ? 'Эпохи'
      : /mood|energy/.test(type) ? 'Настроение' : /activ|occupation|context/.test(type) ? 'Занятия'
      : /genre/.test(type) ? 'Жанры' : 'Другие подборки'
    if (/^(user|settingLanguage|settingDiversity):/.test(seed)) return
    result.set(seed, { seed, title: name.trim().slice(0, 300), group })
  }
  function station(raw: unknown, group = '') {
    const item = object(raw)
    const s = object(item.station ?? item)
    const id = object(s.id)
    const seed = id.type && id.tag ? String(id.type) + ':' + String(id.tag) : s.id
    add(s.serializedSeed ?? seed, s.name ?? s.title, group)
  }
  const root = object(settings)
  for (const raw of list(root.blocks)) {
    const block = object(raw)
    for (const item of list(block.items)) station(item, String(block.type ?? ''))
  }
  const restrictions = object(root.settingRestrictions)
  for (const key of ['moodEnergy','mood','energy','activity']) {
    for (const item of list(object(restrictions[key]).possibleValues ?? object(restrictions[key]).values)) {
      const value = object(item)
      if (!value.unspecified) add(value.serializedSeed, value.name, key)
    }
  }
  for (const row of list(stations)) station(row)
  return [...result.values()].sort((a,b) => a.title.localeCompare(b.title, 'ru'))
}

// Only use structured labels. Titles, lyrics and artist names are never evidence.
function marked(value: unknown): boolean {
  const row = object(value)
  const text = typeof value === 'string' ? value : [row.id,row.type,row.reason,row.title,row.description].filter(Boolean).join(' ')
  return /(?:^|[^a-z])(?:ai[-_ ]?(?:generated|assisted|partial|possible|suspected|content)|(?:generated|created)[-_ ]?(?:by|with)[-_ ]?ai)(?:$|[^a-z])|создан[а-яё]*.{0,32}использованием ии|сгенерирован[а-яё]* (?:с помощью )?(?:ии|нейросет)/i.test(text)
}
export function aiLabels(raw: unknown): Set<string> {
  return new Set(list(raw).filter(marked).map(x => String(object(x).id ?? '')).filter(Boolean))
}
export function aiMarked(raw: unknown, labels: Set<string>): boolean {
  const t = object(raw)
  return t.aiGenerated === true || t.isAiGenerated === true || marked(t.aiGeneration) ||
    list(t.disclaimers).some(item => marked(item) || labels.has(String(object(item).id ?? item)))
}
