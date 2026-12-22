import DOMPurify from 'dompurify'
import { ArrowLeft, Copy, Download, KeyRound, Lock, Paperclip } from 'lucide-react'
import { marked } from 'marked'
import { useEffect, useState } from 'react'
import {
  base64ToBlob,
  decodeEncryptedShare,
  decodePublicShare,
  isEncryptedShareToken,
} from '../services/crypto'
import { triggerDownload } from '../services/exporters'
import { t } from '../services/i18n'
import { evaluateFormula, formatBytes, parseSpreadsheet, parseTasks } from '../services/noteHelpers'
import type { Locale, SharedNotePayload } from '../types/notepad'

interface SharedNoteViewProps {
  token: string
  locale: Locale
  onSaveCopy: (payload: SharedNotePayload) => Promise<void>
  onExit: () => void
}

export function SharedNoteView({ token, locale, onSaveCopy, onExit }: SharedNoteViewProps) {
  const encrypted = isEncryptedShareToken(token)
  const [password, setPassword] = useState('')
  const [payload, setPayload] = useState<SharedNotePayload | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (encrypted) return
    let active = true
    void decodePublicShare(token)
      .then((json) => {
        if (active) setPayload(JSON.parse(json) as SharedNotePayload)
      })
      .catch(() => {
        if (active) setError(t(locale, 'wrongPassword'))
      })
    return () => {
      active = false
    }
  }, [token, encrypted, locale])

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    try {
      const json = await decodeEncryptedShare(token, password)
      setPayload(JSON.parse(json) as SharedNotePayload)
    } catch {
      setError(t(locale, 'wrongPassword'))
    }
  }

  const renderBody = (note: SharedNotePayload) => {
    switch (note.noteType) {
      case 'richtext':
        return (
          <div
            className="markdown-preview"
            style={{ padding: 0 }}
            dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(note.content) }}
          />
        )
      case 'markdown': {
        const html = DOMPurify.sanitize(marked.parse(note.content || '', { async: false }) as string)
        return <div className="markdown-preview" style={{ padding: 0 }} dangerouslySetInnerHTML={{ __html: html }} />
      }
      case 'task': {
        const items = parseTasks(note.content)
        return (
          <div className="task-items">
            {items.map((item) => (
              <div key={item.id} className={`task-row ${item.done ? 'done' : ''}`}>
                <input type="checkbox" checked={item.done} readOnly />
                <span className="task-text-input">{item.text}</span>
              </div>
            ))}
          </div>
        )
      }
      case 'spreadsheet': {
        const sheet = parseSpreadsheet(note.content)
        return (
          <div style={{ overflowX: 'auto' }}>
            <table className="sheet-table">
              <thead>
                <tr>
                  {sheet.columns.map((c, i) => (
                    <th key={i} style={{ padding: '8px 10px' }}>
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sheet.rows.map((r, ri) => (
                  <tr key={ri}>
                    {r.map((cell, ci) => (
                      <td key={ci} style={{ padding: '8px 10px' }}>
                        {evaluateFormula(cell, sheet.rows)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      }
      case 'whiteboard':
        return note.content ? (
          <img
            src={note.content}
            alt={note.title}
            style={{ maxWidth: '100%', borderRadius: 8, border: '1px solid var(--border-subtle)' }}
          />
        ) : null
      default:
        return (
          <pre
            style={{
              whiteSpace: 'pre-wrap',
              fontFamily: note.monospace ? 'var(--font-mono)' : 'var(--font-sans)',
              fontSize: 15,
              lineHeight: 1.7,
              margin: 0,
            }}
          >
            {note.content}
          </pre>
        )
    }
  }

  return (
    <div className="shared-page">
      <div className="shared-card">
        <div className="shared-banner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Lock size={15} />
            <span>{t(locale, 'sharedNoteBanner')}</span>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            {payload && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={saving}
                onClick={async () => {
                  setSaving(true)
                  await onSaveCopy(payload)
                  setSaving(false)
                }}
              >
                <Copy size={13} />
                {t(locale, 'importSharedToWorkspace')}
              </button>
            )}
            <button type="button" className="btn btn-sm" onClick={onExit}>
              <ArrowLeft size={13} />
              {t(locale, 'backToMyNotes')}
            </button>
          </div>
        </div>

        <div className="shared-content">
          {!payload && encrypted && (
            <form
              onSubmit={(e) => void handleUnlock(e)}
              style={{ maxWidth: 420, margin: '32px auto', display: 'flex', flexDirection: 'column', gap: 14 }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <KeyRound size={22} color="var(--accent)" />
                <h2 style={{ margin: 0, fontSize: 20 }}>{t(locale, 'unlockTitle')}</h2>
              </div>
              <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 14 }}>
                {t(locale, 'unlockSubtitle')}
              </p>
              {error && <div className="notice-box error">{error}</div>}
              <input
                className="input"
                type="password"
                autoFocus
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t(locale, 'password')}
              />
              <button type="submit" className="btn btn-primary">
                {t(locale, 'unlockButton')}
              </button>
            </form>
          )}

          {!payload && !encrypted && error && <div className="notice-box error">{error}</div>}

          {payload && (
            <>
              <h1 style={{ marginTop: 0, marginBottom: 18, fontSize: 26, letterSpacing: '-0.025em' }}>
                {payload.title || t(locale, 'untitledNote')}
              </h1>
              {renderBody(payload)}

              {payload.attachments && payload.attachments.length > 0 && (
                <div style={{ marginTop: 28, paddingTop: 18, borderTop: '1px solid var(--border-subtle)' }}>
                  <h3 style={{ margin: '0 0 10px', fontSize: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Paperclip size={15} />
                    {t(locale, 'attachments')} ({payload.attachments.length})
                  </h3>
                  <div className="attachments-list">
                    {payload.attachments.map((att, idx) => (
                      <div key={idx} className="attachment-card">
                        <div className="attachment-info">
                          <div className="attachment-name">{att.name}</div>
                          <div className="attachment-size">{formatBytes(att.size)}</div>
                        </div>
                        <button
                          type="button"
                          className="btn btn-soft btn-sm"
                          onClick={() => triggerDownload(base64ToBlob(att.dataBase64, att.mimeType), att.name)}
                        >
                          <Download size={13} />
                          {t(locale, 'downloadAttachment')}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  )
}
