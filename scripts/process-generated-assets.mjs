#!/usr/bin/env node
/**
 * Готовит уменьшенные ассеты для «Сада за стеклом» из оригиналов nano-banana.
 *
 * Ожидаемые оригиналы в assets/generated/originals/ (любой из .png/.jpg/.jpeg/.webp):
 *   garden-bg    — фон сада (лучше 1920×1200 или больше, 16:10)
 *   logo         — логотип (квадрат, лучше от 1024×1024; подойдёт и 180×180)
 *   empty-state  — иллюстрация пустого состояния (520×360 или больше, 13:9)
 *
 * Запуск: npm run assets:process
 * Проверка пайплайна без реальных картинок: npm run assets:selftest
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, extname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DEFAULTS = {
  input: join(ROOT, 'assets', 'generated', 'originals'),
  output: join(ROOT, 'assets', 'generated', 'app'),
  bgBlur: 14,
  quality: 78
}
const EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp']
const ICO_SIZES = [16, 24, 32, 48, 64, 128, 256]
const LOGO_WEBP_SIZES = [128, 64, 32]
const SOURCES = ['garden-bg', 'logo', 'empty-state']

function usage() {
  console.log(`Использование: node scripts/process-generated-assets.mjs [опции]

  --input <dir>      папка с оригиналами (по умолчанию assets/generated/originals)
  --output <dir>     папка для готовых ассетов (по умолчанию assets/generated/app)
  --bg-blur <sigma>  размытие фона, 0 — без размытия (по умолчанию ${DEFAULTS.bgBlur})
  --quality <1-100>  качество WebP (по умолчанию ${DEFAULTS.quality})
  --selftest         проверить пайплайн на синтетических картинках во временной папке
  --help             показать эту справку
`)
}

function parseArgs(argv) {
  const opts = { ...DEFAULTS, selftest: false, help: false }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--help' || arg === '-h') opts.help = true
    else if (arg === '--selftest') opts.selftest = true
    else if (arg === '--no-bg-blur') opts.bgBlur = 0
    else if (arg === '--input' || arg === '--output' || arg === '--bg-blur' || arg === '--quality') {
      const value = argv[i + 1]
      if (value === undefined) throw new Error(`Для ${arg} не указано значение`)
      i += 1
      if (arg === '--input') opts.input = resolve(value)
      else if (arg === '--output') opts.output = resolve(value)
      else if (arg === '--bg-blur') opts.bgBlur = parseNumber(value, '--bg-blur', 0, 100)
      else opts.quality = parseNumber(value, '--quality', 1, 100)
    } else throw new Error(`Неизвестная опция: ${arg}`)
  }
  return opts
}

function parseNumber(value, name, min, max) {
  const num = Number(value)
  if (!Number.isFinite(num) || num < min || num > max) throw new Error(`${name}: ожидается число от ${min} до ${max}`)
  return num
}

function findSource(dir, base) {
  for (const ext of EXTENSIONS) {
    const file = join(dir, `${base}${ext}`)
    if (existsSync(file)) return file
  }
  return null
}

function kb(bytes) {
  return `${(bytes / 1024).toFixed(1)} КБ`
}

/** Собирает многоразмерный .ico из PNG-буферов (Vista+ допускает PNG внутри ICO). */
export function buildIco(entries) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(entries.length, 4)
  const dir = Buffer.alloc(16 * entries.length)
  let offset = 6 + dir.length
  entries.forEach((entry, index) => {
    const at = index * 16
    dir.writeUInt8(entry.size >= 256 ? 0 : entry.size, at)
    dir.writeUInt8(entry.size >= 256 ? 0 : entry.size, at + 1)
    dir.writeUInt8(0, at + 2)
    dir.writeUInt8(0, at + 3)
    dir.writeUInt16LE(1, at + 4)
    dir.writeUInt16LE(32, at + 6)
    dir.writeUInt32LE(entry.png.length, at + 8)
    dir.writeUInt32LE(offset, at + 12)
    offset += entry.png.length
  })
  return Buffer.concat([header, dir, ...entries.map((entry) => entry.png)])
}

export function inspectIco(buffer) {
  if (buffer.length < 6 || buffer.readUInt16LE(0) !== 0 || buffer.readUInt16LE(2) !== 1) throw new Error('Некорректный ICO')
  const count = buffer.readUInt16LE(4)
  const entries = []
  for (let i = 0; i < count; i += 1) {
    const at = 6 + i * 16
    const width = buffer.readUInt8(at) || 256
    const height = buffer.readUInt8(at + 1) || 256
    const bytes = buffer.readUInt32LE(at + 8)
    const offset = buffer.readUInt32LE(at + 12)
    if (offset + bytes > buffer.length) throw new Error('ICO обрезан')
    entries.push({ width, height, bytes })
  }
  return entries
}

async function renderLogo(source, size, format) {
  const pipeline = sharp(source).rotate().resize(size, size, {
    fit: 'contain',
    background: { r: 0, g: 0, b: 0, alpha: 0 }
  })
  if (format === 'ico') return pipeline.png({ compressionLevel: 9 }).toBuffer()
  if (format === 'png') return pipeline.png({ compressionLevel: 9 }).toBuffer()
  return pipeline.webp({ quality: 88, alphaQuality: 100, effort: 6 }).toBuffer()
}

/**
 * Иконка для панели задач и проводника: обрезает прозрачные поля логотипа,
 * чтобы зверёк занимал ~93% квадрата и не казался меньше соседних приложений.
 */
async function renderIcon(source, size) {
  const padding = Math.max(1, Math.round(size * 0.035))
  const inner = Math.max(1, size - padding * 2)
  const trimmed = sharp(source).rotate().trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 12 })
  const fitted = await trimmed
    .resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer()
  return sharp(fitted)
    .extend({
      top: padding,
      bottom: padding,
      left: padding,
      right: padding,
      background: { r: 0, g: 0, b: 0, alpha: 0 }
    })
    .png({ compressionLevel: 9 })
    .toBuffer()
}

export async function processAssets({ inputDir, outputDir, bgBlur = DEFAULTS.bgBlur, quality = DEFAULTS.quality, log = console.log }) {
  const missing = SOURCES.filter((base) => !findSource(inputDir, base))
  if (missing.length > 0) {
    throw new Error(
      `В ${inputDir} не хватает оригиналов: ${missing.join(', ')}. ` +
        'Положите файлы garden-bg, logo и empty-state с расширением .png, .jpg, .jpeg или .webp.'
    )
  }
  mkdirSync(outputDir, { recursive: true })
  const files = Object.fromEntries(SOURCES.map((base) => [base, findSource(inputDir, base)]))
  const warnings = []
  const outputs = []

  // 1. Фон сада: 1920×1200 (или больше) → 1600×1000 WebP, мягкое размытие, без оригинала в UI.
  const bgMeta = await sharp(files['garden-bg']).metadata()
  if ((bgMeta.width ?? 0) < 1600 || (bgMeta.height ?? 0) < 1000) {
    warnings.push(`Фон ${bgMeta.width}×${bgMeta.height} меньше 1600×1000 — будет увеличен. Лучше генерировать 1920×1200.`)
  }
  let bgPipe = sharp(files['garden-bg']).rotate().resize(1600, 1000, { fit: 'cover', position: 'centre' })
  if (bgBlur > 0) bgPipe = bgPipe.blur(bgBlur)
  const bgName = 'garden-bg-1600x1000.webp'
  const bgOut = await bgPipe.webp({ quality, effort: 5, smartSubsample: true }).toFile(join(outputDir, bgName))
  outputs.push({ role: 'фон сада', file: bgName, width: bgOut.width, height: bgOut.height, bytes: bgOut.size })

  // 2. Логотип: 256 PNG + 128/64/32 WebP + многоразмерный icon.ico (256×256 внутри).
  const logoMeta = await sharp(files.logo).metadata()
  if ((logoMeta.width ?? 0) < 256 || (logoMeta.height ?? 0) < 256) {
    warnings.push(`Логотип ${logoMeta.width}×${logoMeta.height} меньше 256×256 — для ICO лучше квадрат от 1024×1024.`)
  }
  const logo256Name = 'logo-256.png'
  const logo256 = await renderLogo(files.logo, 256, 'png')
  writeFileSync(join(outputDir, logo256Name), logo256)
  outputs.push({ role: 'логотип PNG', file: logo256Name, width: 256, height: 256, bytes: logo256.length })

  const logoWebp = {}
  for (const size of LOGO_WEBP_SIZES) {
    const name = `logo-${size}.webp`
    const buffer = await renderLogo(files.logo, size, 'webp')
    writeFileSync(join(outputDir, name), buffer)
    logoWebp[size] = name
    outputs.push({ role: `логотип WebP ${size}`, file: name, width: size, height: size, bytes: buffer.length })
  }
  const icoEntries = []
  for (const size of ICO_SIZES) {
    icoEntries.push({ size, png: await renderIcon(files.logo, size) })
  }
  const icoBuffer = buildIco(icoEntries)
  const icoName = 'icon.ico'
  writeFileSync(join(outputDir, icoName), icoBuffer)
  outputs.push({ role: 'иконка Windows', file: icoName, width: 256, height: 256, bytes: icoBuffer.length, detail: `размеры: ${ICO_SIZES.join(', ')}` })

  // 3. Пустое состояние: 520×360 (или больше) → 360×250 WebP.
  const emptyMeta = await sharp(files['empty-state']).metadata()
  if ((emptyMeta.width ?? 0) < 360 || (emptyMeta.height ?? 0) < 250) {
    warnings.push(`Иллюстрация ${emptyMeta.width}×${emptyMeta.height} меньше 360×250 — будет увеличена. Лучше генерировать 520×360.`)
  }
  const emptyName = 'empty-state-360x250.webp'
  const emptyOut = await sharp(files['empty-state'])
    .rotate()
    .resize(360, 250, { fit: 'cover', position: 'centre' })
    .webp({ quality: Math.min(quality + 4, 100), effort: 5 })
    .toFile(join(outputDir, emptyName))
  outputs.push({ role: 'пустое состояние', file: emptyName, width: emptyOut.width, height: emptyOut.height, bytes: emptyOut.size })

  const manifest = {
    generatedAt: new Date().toISOString(),
    source: Object.fromEntries(SOURCES.map((base) => [base, files[base].split(/[\\/]/).pop()])),
    background: { file: bgName, width: 1600, height: 1000, blurSigma: bgBlur },
    logo: { png256: logo256Name, webp: logoWebp, ico: icoName, icoSizes: ICO_SIZES },
    emptyState: { file: emptyName, width: 360, height: 250 }
  }
  writeFileSync(join(outputDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8')

  log(`Готово: ${outputDir}`)
  for (const row of outputs) {
    log(`  ${row.file.padEnd(32)} ${String(row.width).padStart(4)}×${String(row.height).padEnd(4)}  ${kb(row.bytes).padStart(9)}  ${row.role}${row.detail ? ` (${row.detail})` : ''}`)
  }
  for (const warning of warnings) log(`  ! ${warning}`)
  return { outputs, warnings, manifest }
}

/** Создаёт синтетические исходники (не иллюстрации приложения) и проверяет весь пайплайн. */
async function selftest(opts) {
  const tmp = mkdtempSync(join(tmpdir(), 'musicgarden-assets-'))
  const inputDir = join(tmp, 'originals')
  const outputDir = join(tmp, 'app')
  mkdirSync(inputDir, { recursive: true })
  try {
    const svg = (w, h, palette, label) => Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
        `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${palette[0]}"/><stop offset="1" stop-color="${palette[1]}"/></linearGradient></defs>` +
        `<rect width="${w}" height="${h}" fill="url(#g)"/><circle cx="${w * 0.68}" cy="${h * 0.35}" r="${Math.min(w, h) * 0.2}" fill="${palette[2]}"/>` +
        `<rect x="0" y="${h * 0.7}" width="${w}" height="${h * 0.3}" fill="${palette[3]}"/>` +
        `<text x="${w * 0.06}" y="${h * 0.16}" font-family="Arial" font-size="${Math.round(h * 0.08)}" fill="#334">${label}</text></svg>`
    )
    await sharp(svg(1920, 1200, ['#eef2ec', '#9fb79f', '#f4cdb7', '#2f4538'], 'TEST BACKGROUND')).png().toFile(join(inputDir, 'garden-bg.png'))
    await sharp(svg(1024, 1024, ['#f4ebe3', '#e4d3c5', '#d88b67', '#6f8e79'], 'TEST LOGO')).png().toFile(join(inputDir, 'logo.png'))
    await sharp(svg(1040, 720, ['#eef2ec', '#c9dde2', '#f4cdb7', '#9fb79f'], 'TEST EMPTY')).png().toFile(join(inputDir, 'empty-state.png'))

    await processAssets({ inputDir, outputDir, bgBlur: opts.bgBlur, quality: opts.quality, log: () => {} })

    const expect = [
      ['garden-bg-1600x1000.webp', 1600, 1000],
      ['logo-256.png', 256, 256],
      ['logo-128.webp', 128, 128],
      ['logo-64.webp', 64, 64],
      ['logo-32.webp', 32, 32],
      ['empty-state-360x250.webp', 360, 250]
    ]
    for (const [name, width, height] of expect) {
      const file = join(outputDir, name)
      if (!existsSync(file) || statSync(file).size === 0) throw new Error(`Не создан ${name}`)
      const meta = await sharp(file).metadata()
      if (meta.width !== width || meta.height !== height) throw new Error(`${name}: получено ${meta.width}×${meta.height}, ожидалось ${width}×${height}`)
    }
    const ico = readFileSync(join(outputDir, 'icon.ico'))
    const entries = inspectIco(ico)
    if (entries.length !== ICO_SIZES.length || !entries.some((e) => e.width === 256 && e.height === 256)) {
      throw new Error('icon.ico: неверный набор размеров')
    }
    const manifest = JSON.parse(readFileSync(join(outputDir, 'manifest.json'), 'utf8'))
    if (manifest.background.file !== 'garden-bg-1600x1000.webp' || manifest.logo.ico !== 'icon.ico') throw new Error('manifest.json не совпадает с выходами')
    console.log(`[selftest] OK: ${expect.length + 1} файлов + manifest.json; ICO содержит ${entries.map((e) => e.width).join(', ')}; фон ${opts.bgBlur ? `blur ${opts.bgBlur}` : 'без blur'}.`)
  } finally {
    // На Windows sharp/антивирус могут не сразу отпустить файлы: не валим успешный selftest из-за уборки.
    try {
      rmSync(tmp, { recursive: true, force: true })
    } catch {
      console.log(`[selftest] временная папка не удалена (Windows занял файлы): ${tmp}`)
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const opts = parseArgs(process.argv.slice(2))
    if (opts.help) usage()
    else if (opts.selftest) await selftest(opts)
    else await processAssets({ inputDir: opts.input, outputDir: opts.output, bgBlur: opts.bgBlur, quality: opts.quality })
  } catch (error) {
    console.error(`Ошибка: ${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
}
