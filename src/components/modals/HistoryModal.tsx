import { History, RotateCcw, X } from 'lucide-react'
import { useState } from 'react'
import { t } from '../../services/i18n'
import { formatRelativeDate, getPlainTextFromNote } from '../../services/noteHelpers'
import type { Locale, NoteVersion } from '../../types/notepad'

interface HistoryModalProps {
  versions: NoteVersion[]
  locale: Locale
  onRestore: (version: NoteVersion) => Promise<void>
  onClose: () => void
}

export function HistoryModal({ versions, locale, onRestore, onClose }: HistoryModalProps) {
  const [selectedId, setSelectedId] = useState<string | null>(versions[0]?.id ?? null)
  const selected = versions.find((v) => v.id === selectedId) ?? versions[0] ?? null

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">
            <History size={17} />
            {t(locale, 'versionHistory')} ({versions.length})
          </h3>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          {versions.length === 0 ? (
            <div className="notice-box">{t(locale, 'noVersions')}</div>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: '220px 1fr', gap: 14, minHeight: 320 }}>
              <div
                style={{
                  borderRight: '1px solid var(--border-subtle)',
                  paddingRight: 10,
                  overflowY: 'auto',
                  maxHeight: 380,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                {versions.map((ver, idx) => (
                  <button
                    key={ver.id}
                    type="button"
                    className={`filter-item ${selected?.id === ver.id ? 'active' : ''}`}
                    onClick={() => setSelectedId(ver.id)}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <span style={{ fontSize: 12.5, fontWeight: 600 }}>
                        {new Intl.DateTimeFormat(locale, {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        }).format(new Date(ver.savedAt))}
                      </span>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        {idx === 0 ? t(locale, 'currentVersion') : formatRelativeDate(ver.savedAt, locale)}
                      </span>
                    </div>
                  </button>
                ))}
              </div>

              {selected && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <strong style={{ fontSize: 15 }}>{selected.title || t(locale, 'untitledNote')}</strong>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={async () => {
                        await onRestore(selected)
                        onClose()
                      }}
                    >
                      <RotateCcw size={13} />
                      {t(locale, 'restoreVersion')}
                    </button>
                  </div>
                  <pre
                    style={{
                      flex: 1,
                      margin: 0,
                      padding: 14,
                      borderRadius: 8,
                      background: 'var(--bg-subtle)',
                      overflow: 'auto',
                      maxHeight: 320,
                      whiteSpace: 'pre-wrap',
                      fontSize: 13,
                      fontFamily: 'var(--font-mono)',
                    }}
                  >
                    {getPlainTextFromNote({ noteType: selected.noteType, content: selected.content }) || '—'}
                  </pre>
                </div>
              )}
            </div>
          )}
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
