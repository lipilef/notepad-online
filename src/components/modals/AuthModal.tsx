import { LogIn, UserPlus, X } from 'lucide-react'
import { useState } from 'react'
import { t } from '../../services/i18n'
import type { StorageProvider } from '../../services/providers'
import type { Locale, UserAccount } from '../../types/notepad'

interface AuthModalProps {
  provider: StorageProvider
  locale: Locale
  activeSessionId: string
  sessionNotesCount: number
  onSuccess: (user: UserAccount, migrated: boolean) => void
  onClose: () => void
}

export function AuthModal({
  provider,
  locale,
  activeSessionId,
  sessionNotesCount,
  onSuccess,
  onClose,
}: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [migrateSession, setMigrateSession] = useState(sessionNotesCount > 0)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      const migrateSessionId = migrateSession ? activeSessionId : undefined
      const user =
        mode === 'register'
          ? await provider.register({ name, email, password, migrateSessionId })
          : await provider.login({ email, password, migrateSessionId })
      onSuccess(user, Boolean(migrateSessionId && sessionNotesCount > 0))
    } catch (err) {
      const code = err instanceof Error ? err.message : ''
      if (code === 'EMAIL_ALREADY_EXISTS') setError(t(locale, 'authErrorExists'))
      else if (code === 'INVALID_CREDENTIALS') setError(t(locale, 'authErrorInvalid'))
      else setError(t(locale, 'authErrorValidation'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">
            {mode === 'login' ? <LogIn size={17} /> : <UserPlus size={17} />}
            {mode === 'login' ? t(locale, 'login') : t(locale, 'register')}
          </h3>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="modal-body">
            <div className="type-tabs" style={{ alignSelf: 'flex-start' }}>
              <button
                type="button"
                className={`type-tab ${mode === 'login' ? 'active' : ''}`}
                onClick={() => {
                  setMode('login')
                  setError(null)
                }}
              >
                {t(locale, 'login')}
              </button>
              <button
                type="button"
                className={`type-tab ${mode === 'register' ? 'active' : ''}`}
                onClick={() => {
                  setMode('register')
                  setError(null)
                }}
              >
                {t(locale, 'register')}
              </button>
            </div>

            {error && <div className="notice-box error">{error}</div>}

            {mode === 'register' && (
              <div className="field">
                <label htmlFor="auth-name">{t(locale, 'name')}</label>
                <input
                  id="auth-name"
                  className="input"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Felipe Silva"
                />
              </div>
            )}

            <div className="field">
              <label htmlFor="auth-email">{t(locale, 'email')}</label>
              <input
                id="auth-email"
                className="input"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="voce@exemplo.com"
              />
            </div>

            <div className="field">
              <label htmlFor="auth-password">{t(locale, 'password')}</label>
              <input
                id="auth-password"
                className="input"
                type="password"
                required
                minLength={4}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </div>

            {sessionNotesCount > 0 && (
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={migrateSession}
                  onChange={(e) => setMigrateSession(e.target.checked)}
                />
                <span>
                  {t(locale, 'migrateSessionCheckbox')} ({sessionNotesCount})
                </span>
              </label>
            )}

            {provider.driverName === 'local' && (
              <div className="notice-box">{t(locale, 'authLocalNotice')}</div>
            )}
          </div>

          <div className="modal-footer">
            <button type="button" className="btn" onClick={onClose}>
              {t(locale, 'cancel')}
            </button>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {mode === 'login' ? t(locale, 'login') : t(locale, 'register')}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
