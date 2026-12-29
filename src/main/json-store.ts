import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { randomUUID } from 'node:crypto'

export function readJsonFile(file: string): unknown {
  for (const candidate of [file, file + '.bak']) {
    try { if (existsSync(candidate)) return JSON.parse(readFileSync(candidate, 'utf8')) }
    catch { /* try last valid backup */ }
  }
  return null
}

export function writeJsonFile(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = file + '.' + randomUUID() + '.tmp'
  try {
    writeFileSync(tmp, JSON.stringify(value), { encoding: 'utf8', flush: true })
    if (existsSync(file)) {
      try {
        JSON.parse(readFileSync(file, 'utf8'))
        copyFileSync(file, file + '.bak')
      } catch { /* preserve previous backup if current file is invalid */ }
    }
    renameSync(tmp, file)
  } finally {
    try { if (existsSync(tmp)) unlinkSync(tmp) } catch { /* temporary file is harmless */ }
  }
}
