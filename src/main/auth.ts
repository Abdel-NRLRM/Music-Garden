import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { safeStorage } from 'electron'
import type { Account, AuthEvent, AuthState, DeviceLogin } from '../shared/contract'
import { ApiError, YandexMusicApi, oauthPost } from './api/yandex'

const CLIENT_ID = '23cabbbdc6cd418abb4b39c32c41195d'
const CLIENT_SECRET = '53bc75238f0c4d08a118e51fe9203300'
const DEVICE_CODE_URL = 'https://oauth.yandex.ru/device/code'
const TOKEN_URL = 'https://oauth.yandex.ru/token'

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function describeOauthError(body: Record<string, unknown>, fallback: string): string {
  const text = body.error_description ?? body.error ?? body.message
  return typeof text === 'string' && text.trim() ? text : fallback
}

/**
 * Авторизация через device flow Яндекса. Токен живёт только в main-процессе:
 * на диск он попадает зашифрованным через DPAPI (Electron safeStorage).
 */
export class AuthService {
  private token: string | null = null
  private allowSavedToken = true
  private generation = 0
  private controller = new AbortController()

  private newGeneration(): number {
    this.controller.abort()
    this.controller = new AbortController()
    return ++this.generation
  }
  private state: AuthState = { status: 'loading' }
  private restoring: Promise<void> | null = null
  private readonly tokenFile: string
  private readonly api = new YandexMusicApi()

  constructor(
    userDataDir: string,
    private readonly emit: (event: AuthEvent) => void
  ) {
    this.tokenFile = join(userDataDir, 'auth.bin')
  }

  private publish(next: AuthState): void {
    this.state = next
    this.emit(next)
  }

  private get secureStorage(): boolean {
    try {
      return safeStorage.isEncryptionAvailable()
    } catch {
      return false
    }
  }

  private saveToken(token: string): void {
    if (!this.secureStorage) return
    try {
      mkdirSync(dirname(this.tokenFile), { recursive: true })
      writeFileSync(this.tokenFile, safeStorage.encryptString(token))
    } catch {
      // Токен останется только в памяти: приложение продолжит работать до перезапуска.
    }
  }

  private loadToken(): string | null {
    if (!existsSync(this.tokenFile) || !this.secureStorage) return null
    try {
      const token = safeStorage.decryptString(readFileSync(this.tokenFile)).trim()
      return token || null
    } catch {
      this.clearTokenFile()
      return null
    }
  }

  private clearTokenFile(): void {
    try {
      if (existsSync(this.tokenFile)) unlinkSync(this.tokenFile)
    } catch {
      // Файл мог быть занят антивирусом — не критично для текущего запуска.
    }
  }

  private async restore(): Promise<void> {
    if (this.restoring) return this.restoring
    const generation = this.generation
    const signal = this.controller.signal
    this.restoring = (async () => {
      if (!this.token && this.allowSavedToken) this.token = this.loadToken()
      if (!this.token) {
        this.publish({ status: 'idle', secureStorage: this.secureStorage })
        return
      }
      try {
        const account = await this.api.accountStatus(this.token, signal)
        if (generation !== this.generation) return
        this.publish({
          status: 'authenticated',
          account,
          secureStorage: this.secureStorage
        })
      } catch (cause) {
        if (generation !== this.generation) return
        if (cause instanceof ApiError && cause.code === 'unauthorized') {
          this.token = null
          this.clearTokenFile()
          this.publish({ status: 'idle', secureStorage: this.secureStorage })
          return
        }
        this.publish({
          status: 'error',
          error:
            cause instanceof Error
              ? cause.message
              : 'Не удалось проверить сохранённую сессию Яндекса.',
          secureStorage: this.secureStorage
        })
      }
    })()
    try {
      await this.restoring
    } finally {
      this.restoring = null
    }
  }

  async getState(): Promise<AuthState> {
    if (!this.token && this.allowSavedToken) this.token = this.loadToken()
    if (
      this.state.status === 'loading' ||
      (this.token && this.state.status !== 'authenticated' && this.state.status !== 'pending')
    ) {
      await this.restore()
    }
    return this.state
  }

  async startDevice(): Promise<DeviceLogin> {
    const generation = this.newGeneration()
    const signal = this.controller.signal
    try {
      const { status, body } = await oauthPost(DEVICE_CODE_URL, {
        client_id: CLIENT_ID,
        device_id: 'music-garden-desktop-client',
        device_name: 'Музыкальный Сад'
      }, signal)
      if (generation !== this.generation) throw new Error('Вход отменён.')
      if (status < 200 || status >= 300 || !body.device_code || !body.user_code) {
        throw new ApiError('unknown', describeOauthError(body, 'Яндекс не выдал код для входа.'), status)
      }
      const device: DeviceLogin = {
        userCode: String(body.user_code),
        verificationUrl: String(body.verification_url || 'https://ya.ru/device'),
        expiresIn: Number(body.expires_in) || 300
      }
      const intervalMs = Math.max(Number(body.interval) || 5, 2) * 1000
      this.publish({ status: 'pending', device, secureStorage: this.secureStorage })
      void this.poll(generation, String(body.device_code), intervalMs, device.expiresIn * 1000)
      return device
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : 'Не удалось начать вход в Яндекс.'
      if (generation === this.generation) this.publish({ status: 'error', error: message, secureStorage: this.secureStorage })
      throw cause
    }
  }

  private async poll(generation: number, deviceCode: string, initialIntervalMs: number, expiresInMs: number): Promise<void> {
    const startedAt = Date.now()
    const signal = this.controller.signal
    let intervalMs = initialIntervalMs
    while (generation === this.generation) {
      await delay(intervalMs)
      if (generation !== this.generation) return
      if (Date.now() - startedAt > expiresInMs) {
        this.publish({
          status: 'error',
          error: 'Код для входа устарел. Нажмите «Войти» ещё раз.',
          secureStorage: this.secureStorage
        })
        return
      }
      try {
        const { body } = await oauthPost(TOKEN_URL, {
          grant_type: 'device_code',
          code: deviceCode,
          client_id: CLIENT_ID,
          client_secret: CLIENT_SECRET
        }, signal)
        if (generation !== this.generation) return
        const error = typeof body.error === 'string' ? body.error : ''
        if (typeof body.access_token === 'string' && body.access_token) {
          const token = body.access_token
          const account: Account = await this.api.accountStatus(token, signal)
          if (generation !== this.generation) return
          this.token = token
          this.allowSavedToken = true
          this.saveToken(token)
          this.publish({
            status: 'authenticated',
            account,
            secureStorage: this.secureStorage
          })
          return
        }
        if (error === 'authorization_pending') continue
        if (error === 'slow_down') {
          intervalMs += 5000
          continue
        }
        this.publish({
          status: 'error',
          error: describeOauthError(body, 'Яндекс отклонил вход. Попробуйте ещё раз.'),
          secureStorage: this.secureStorage
        })
        return
      } catch (cause) {
        if (generation !== this.generation) return
        this.publish({
          status: 'error',
          error: cause instanceof Error ? cause.message : 'Не удалось завершить вход.',
          secureStorage: this.secureStorage
        })
        return
      }
    }
  }

  async cancel(): Promise<void> {
    this.newGeneration()
    this.publish({
      status: this.token ? 'authenticated' : 'idle',
      account: this.state.account,
      secureStorage: this.secureStorage
    })
  }

  async logout(): Promise<void> {
    this.newGeneration()
    this.token = null
    this.allowSavedToken = false
    this.clearTokenFile()
    this.publish({ status: 'idle', secureStorage: this.secureStorage })
  }

  async requireToken(): Promise<string> {
    if (!this.token && this.allowSavedToken) this.token = this.loadToken()
    if (!this.token) throw new ApiError('unauthorized', 'Вы не вошли в аккаунт Яндекса.', 401)
    return this.token
  }
}
