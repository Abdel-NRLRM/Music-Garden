import { appendFileSync, existsSync, renameSync, statSync } from 'node:fs'
import { join } from 'node:path'

const MAX_LOG_BYTES = 256 * 1024
let logFile: string | null = null

export function configureDiagnostics(dir: string): void {
  logFile = join(dir, 'diagnostics.log')
}

// Only fixed event identifiers and HTTP status codes. Never write URLs, tokens,
// request/response payloads, track titles or account identifiers.
export function diagnostic(event: string, status?: number): void {
  if (!logFile || !/^[a-z0-9._-]{1,60}$/i.test(event)) return
  try {
    if (existsSync(logFile) && statSync(logFile).size >= MAX_LOG_BYTES) renameSync(logFile, logFile + '.1')
    appendFileSync(logFile, `${new Date().toISOString()} ${event}${Number.isInteger(status) ? ` http=${status}` : ''}\n`, 'utf8')
  } catch { /* diagnostic logging never interrupts playback */ }
}
