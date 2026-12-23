import type { CSSProperties, ReactNode } from 'react'
import type { AccentId, Account, AppSettings, Quality, StreamInfo } from '../../../shared/contract'
import { ACCENTS, EQ_BANDS, EQ_PRESETS, QUALITY_LABELS } from '../assets'
import { Icon } from './Icon'

interface SettingsDrawerProps {
  account: Account
  settings: AppSettings
  settingsError: string | null
  streamInfo: StreamInfo | null
  onAccent: (accent: AccentId) => void
  onCalm: (calm: boolean) => void
  onQuality: (quality: Quality) => void
  onVolume: (volume: number) => void
  onVisualizer: (visualizer: boolean) => void
  onEqualizerEnabled: (enabled: boolean) => void
  onEqualizerBands: (bands: number[]) => void
  onLogout: () => void
  onClose: () => void
}

export function SettingsDrawer({
  account,
  settings,
  settingsError,
  streamInfo,
  onAccent,
  onCalm,
  onQuality,
  onVolume,
  onVisualizer,
  onEqualizerEnabled,
  onEqualizerBands,
  onLogout,
  onClose
}: SettingsDrawerProps): ReactNode {
  return (
    <>
      <div className="gg-drawer-scrim" onClick={onClose} />
      <aside className="gg-drawer gg-drawer-settings" role="dialog" aria-modal="true" aria-label="Настройки">
        <header className="gg-drawer-head">
          <div>
            <p className="gg-eyebrow">настройки</p>
            <h2>Настройки</h2>
            <p className="gg-drawer-sub">акцент, фон и звук</p>
          </div>
          <button className="gg-sheet-close" type="button" onClick={onClose} aria-label="Закрыть настройки">
            <Icon name="close" size={18} />
          </button>
        </header>

        <div className="gg-drawer-body">
          <section className="gg-settings-section">
            <span className="gg-settings-title">Акцент</span>
            <div className="gg-accent-grid">
              {(Object.keys(ACCENTS) as AccentId[]).map((id) => {
                const preset = ACCENTS[id]
                return (
                  <button
                    key={id}
                    type="button"
                    className="gg-accent-option"
                    aria-pressed={settings.accent === id}
                    onClick={() => onAccent(id)}
                    style={{ '--dot': preset.accent } as CSSProperties}
                  >
                    <i aria-hidden="true" />
                    <span>{preset.label}</span>
                  </button>
                )
              })}
            </div>
            <p className="gg-settings-note">
              Меняет капсулу, кнопку play, прогресс и активные пилюли. Фон, логотип и иллюстрации не перекрашиваются.
            </p>
          </section>

          <section className="gg-settings-section">
            <span className="gg-settings-title">Фон</span>
            <div className="gg-toggle-row">
              <div>
                <b>Спокойный фон</b>
                <span>Однотонный туман вместо сада за стеклом</span>
              </div>
              <button
                type="button"
                className="gg-switch"
                aria-pressed={settings.calmBackground}
                aria-label="Спокойный фон"
                onClick={() => onCalm(!settings.calmBackground)}
              >
                <i />
              </button>
            </div>
          </section>

          <section className="gg-settings-section">
            <span className="gg-settings-title">Звук</span>
            <label className="gg-field">
              <span>Качество потока</span>
              <select
                className="gg-select"
                value={settings.quality}
                onChange={(event) => onQuality(event.target.value as Quality)}
              >
                {(Object.keys(QUALITY_LABELS) as Quality[]).map((quality) => (
                  <option key={quality} value={quality}>{QUALITY_LABELS[quality]}</option>
                ))}
              </select>
            </label>
            <p className="gg-settings-note">
              Применится к следующему запуску трека.
              {streamInfo ? ` Сейчас: ${streamInfo.codec} · ${streamInfo.bitrateKbps || '—'} кбит/с.` : ''}
            </p>
            <label className="gg-volume-field">
              <span>Громкость</span>
              <span className="gg-volume-control">
                <Icon name="volume" size={17} />
                <input
                  type="range"
                  className="gg-range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={settings.volume}
                  onChange={(event) => onVolume(Number(event.target.value))}
                  aria-label="Громкость"
                  style={{ '--fill': `${Math.round(settings.volume * 100)}%` } as CSSProperties}
                />
                <b>{Math.round(settings.volume * 100)}%</b>
              </span>
            </label>
          </section>

          <section className="gg-settings-section">
            <span className="gg-settings-title">Эквалайзер и визуализатор</span>
            <div className="gg-toggle-row">
              <div>
                <b>Эквалайзер</b>
                <span>Шесть полос, от 60 Гц до 12 кГц</span>
              </div>
              <button
                type="button"
                className="gg-switch"
                aria-pressed={settings.equalizerEnabled}
                aria-label="Включить эквалайзер"
                onClick={() => onEqualizerEnabled(!settings.equalizerEnabled)}
              >
                <i />
              </button>
            </div>
            <div className="gg-eq-presets" role="group" aria-label="Пресеты эквалайзера">
              {EQ_PRESETS.map((preset) => {
                const active = settings.equalizerBands.every((value, index) => value === preset.gains[index])
                return (
                  <button
                    key={preset.id}
                    type="button"
                    className={`gg-choice${active ? ' active' : ''}`}
                    aria-pressed={active}
                    onClick={() => {
                      onEqualizerBands([...preset.gains])
                      if (!settings.equalizerEnabled) onEqualizerEnabled(true)
                    }}
                  >
                    {preset.label}
                  </button>
                )
              })}
            </div>
            <div className={`gg-eq-bands${settings.equalizerEnabled ? '' : ' is-off'}`}>
              {EQ_BANDS.map((band, index) => {
                const gain = settings.equalizerBands[index] ?? 0
                return (
                  <label className="gg-eq-band" key={band.freq}>
                    <span>{band.label}</span>
                    <input
                      type="range"
                      className="gg-range"
                      min={-12}
                      max={12}
                      step={1}
                      value={gain}
                      aria-label={`${band.label}: ${gain} дБ`}
                      onChange={(event) => {
                        const next = [...settings.equalizerBands]
                        while (next.length < EQ_BANDS.length) next.push(0)
                        next[index] = Number(event.target.value)
                        onEqualizerBands(next)
                      }}
                    />
                    <b>{gain > 0 ? '+' : ''}{gain} дБ</b>
                  </label>
                )
              })}
            </div>
            <div className="gg-toggle-row gg-visualizer-toggle">
              <div>
                <b>Визуализатор</b>
                <span>Заменяет обложку на экране «Сейчас»</span>
              </div>
              <button
                type="button"
                className="gg-switch"
                aria-pressed={settings.visualizer}
                aria-label="Визуализатор"
                onClick={() => onVisualizer(!settings.visualizer)}
              >
                <i />
              </button>
            </div>
          </section>

          {settingsError && <p className="gg-settings-error" role="alert">{settingsError}</p>}

          <section className="gg-settings-section">
            <span className="gg-settings-title">Аккаунт</span>
            <div className="gg-account-box">
              {account.avatarUrl ? (
                <img className="gg-account-avatar" src={account.avatarUrl} alt="" />
              ) : (
                <span className="gg-account-avatar gg-avatar-fallback">{account.displayName.slice(0, 1).toUpperCase()}</span>
              )}
              <div className="gg-account-info">
                <strong>{account.displayName}</strong>
                <span className={`gg-plus${account.hasPlus ? '' : ' muted'}`}>
                  {account.hasPlus ? 'Плюс активен' : 'Без Плюса'}
                </span>
              </div>
              <button type="button" className="gg-logout" onClick={onLogout}>
                <Icon name="logout" size={15} /> Выйти
              </button>
            </div>
          </section>
        </div>
      </aside>
    </>
  )
}
