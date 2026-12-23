import type { ReactNode } from 'react'
import type { AuthState } from '../../../shared/contract'
import { gardenBg, logo64, logo128 } from '../assets'
import { Icon } from './Icon'

interface AuthScreenProps {
  auth: AuthState
  busy: boolean
  error: string | null
  onStart: () => void
  onCancel: () => void
  onRetry: () => void
}

export function AuthScreen({ auth, busy, error, onStart, onCancel, onRetry }: AuthScreenProps): ReactNode {
  const pending = auth.status === 'pending' && auth.device

  return (
    <div className="gg-auth">
      <div className="gg-bg-wrap" aria-hidden="true">
        <div className="gg-bg-fallback" />
        <img className="gg-bg-img gg-auth-bg" src={gardenBg} alt="" draggable={false} />
        <div className="gg-bg-shade" />
      </div>
      <div className="gg-auth-drag" onDoubleClick={() => window.musicGarden.windowAction('maximize')} />

      <section className="gg-auth-card" aria-label="Вход в Музыкальный Сад">
        <img
          className="gg-auth-logo"
          src={logo64}
          srcSet={`${logo64} 1x, ${logo128} 2x`}
          width={92}
          height={92}
          alt="Логотип «Музыкальный Сад» — красная панда"
          draggable={false}
        />
        <p className="gg-eyebrow">персональный плеер · сад за стеклом</p>
        <h1>Музыкальный Сад</h1>
        <p className="gg-auth-lead">
          Войдите в аккаунт Яндекса — плеер откроет вашу подписку, поиск и любимые треки.
        </p>

        {auth.status === 'loading' && (
          <div className="gg-auth-status"><span className="gg-spinner" /> Проверяем сохранённую сессию…</div>
        )}

        {auth.status === 'idle' && (
          <>
            <button className="gg-btn primary gg-auth-submit" type="button" onClick={onStart} disabled={busy}>
              {busy ? 'Открываем Яндекс…' : 'Войти через Яндекс'}
            </button>
            <p className="gg-auth-fine">
              <Icon name="shield" size={15} /> Токен хранится только на этом компьютере и шифруется средствами Windows.
            </p>
          </>
        )}

        {pending && auth.device && (
          <div className="gg-device-panel">
            <p className="gg-device-step">1. Мы открыли страницу Яндекса в браузере. Введите на ней код:</p>
            <div className="gg-device-code" aria-label={`Код для входа: ${auth.device.userCode}`}>{auth.device.userCode}</div>
            <p className="gg-device-step">2. Подтвердите доступ — окно обновится само.</p>
            <div className="gg-auth-actions">
              <button
                className="gg-btn primary"
                type="button"
                onClick={() => window.open(auth.device?.verificationUrl, '_blank', 'noopener')}
              >
                Открыть страницу ещё раз
              </button>
              <button className="gg-btn ghost" type="button" onClick={onCancel}>Отмена</button>
            </div>
            <div className="gg-auth-status subtle"><span className="gg-spinner small" /> Ждём подтверждения…</div>
          </div>
        )}

        {auth.status === 'error' && (
          <>
            <p className="gg-auth-error" role="alert">{auth.error ?? error ?? 'Не удалось войти. Попробуйте ещё раз.'}</p>
            <button className="gg-btn primary" type="button" onClick={onRetry} disabled={busy}>Попробовать снова</button>
          </>
        )}

        <div className="gg-auth-footer">
          <span>Музыкальный Сад 0.2 · Сад за стеклом</span>
          <span>Неофициальный клиент</span>
        </div>
      </section>
      <span className="gg-credit" title="Автор: NRLRM">NRLRM</span>
    </div>
  )
}
