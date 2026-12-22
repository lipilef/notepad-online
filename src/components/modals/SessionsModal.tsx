import { Check, Layers, Pencil, Plus, Trash2, X } from 'lucide-react'
import { useState } from 'react'
import { t } from '../../services/i18n'
import { formatRelativeDate } from '../../services/noteHelpers'
import type { Locale, SessionInfo } from '../../types/notepad'

interface SessionsModalProps {
  sessions: SessionInfo[]
  activeSessionId: string
  locale: Locale
  onCreateSession: (name?: string) => Promise<void>
  onSwitchSession: (sessionId: string) => Promise<void>
  onRenameSession: (sessionId: string, name: string) => Promise<void>
  onDeleteSession: (sessionId: string) => Promise<void>
  onClose: () => void
}

export function SessionsModal({
  sessions,
  activeSessionId,
  locale,
  onCreateSession,
  onSwitchSession,
  onRenameSession,
  onDeleteSession,
  onClose,
}: SessionsModalProps) {
  const [newName, setNewName] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState('')

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    await onCreateSession(newName.trim() || undefined)
    setNewName('')
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">
            <Layers size={17} />
            {t(locale, 'manageSessions')}
          </h3>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="notice-box">{t(locale, 'sessionDescription')}</div>

          <form onSubmit={(e) => void handleCreate(e)} style={{ display: 'flex', gap: 8 }}>
            <input
              className="input"
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={locale === 'pt-BR' ? 'Nome da nova sessão (ex.: Trabalho, Estudos)...' : 'New session name (e.g. Work, Study)...'}
            />
            <button type="submit" className="btn btn-primary">
              <Plus size={15} />
              {t(locale, 'newSession')}
            </button>
          </form>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {sessions.map((ses) => {
              const isActive = ses.id === activeSessionId
              const isEditing = editingId === ses.id
              return (
                <div
                  key={ses.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    padding: '10px 12px',
                    borderRadius: 'var(--radius-sm)',
                    border: `1px solid ${isActive ? 'var(--accent)' : 'var(--border-subtle)'}`,
                    background: isActive ? 'var(--accent-soft)' : 'var(--bg-app)',
                  }}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    {isEditing ? (
                      <div style={{ display: 'flex', gap: 6 }}>
                        <input
                          className="input"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          autoFocus
                        />
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={async () => {
                            await onRenameSession(ses.id, editingName)
                            setEditingId(null)
                          }}
                        >
                          <Check size={14} />
                        </button>
                      </div>
                    ) : (
                      <>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 13.5 }}>
                          <span>{ses.name}</span>
                          {isActive && <span className="mini-pill accent">{t(locale, 'activeSessionBadge')}</span>}
                        </div>
                        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                          {formatRelativeDate(ses.lastActiveAt, locale)}
                        </div>
                      </>
                    )}
                  </div>

                  {!isEditing && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      {!isActive && (
                        <button
                          type="button"
                          className="btn btn-soft btn-sm"
                          onClick={async () => {
                            await onSwitchSession(ses.id)
                            onClose()
                          }}
                        >
                          {t(locale, 'switchSession')}
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-ghost btn-icon"
                        title={t(locale, 'renameSession')}
                        onClick={() => {
                          setEditingId(ses.id)
                          setEditingName(ses.name)
                        }}
                      >
                        <Pencil size={14} />
                      </button>
                      {sessions.length > 1 && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          title={t(locale, 'deleteSession')}
                          onClick={() => void onDeleteSession(ses.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose}>
            {t(locale, 'close')}
          </button>
        </div>
      </div>
    </div>
  )
}
