import { Check, Copy, Download, Globe, KeyRound, Link2, Lock, Mail, Share2, X } from 'lucide-react'
import { useState } from 'react'
import {
  blobToBase64,
  encodeEncryptedShare,
  encodePublicShare,
  hashPassword,
} from '../../services/crypto'
import { triggerDownload } from '../../services/exporters'
import { t } from '../../services/i18n'
import { getPlainTextFromNote } from '../../services/noteHelpers'
import type { StorageProvider } from '../../services/providers'
import type { AttachmentMeta, Locale, Note, NotePermission, SharedNotePayload } from '../../types/notepad'

interface ShareModalProps {
  note: Note
  attachments: AttachmentMeta[]
  provider: StorageProvider
  locale: Locale
  onUpdatePermissions: (patch: Partial<Note>) => Promise<void>
  onClose: () => void
  onToast: (msg: string) => void
}

const MAX_INLINE_ATTACHMENTS_BYTES = 1_500_000

export function ShareModal({
  note,
  attachments,
  provider,
  locale,
  onUpdatePermissions,
  onClose,
  onToast,
}: ShareModalProps) {
  const [permission, setPermission] = useState<NotePermission>(note.permission)
  const [readPassword, setReadPassword] = useState('')
  const [allowGuestEdit, setAllowGuestEdit] = useState(Boolean(note.allowGuestEdit))
  const [editPassword, setEditPassword] = useState('')
  const [includeAttachments, setIncludeAttachments] = useState(true)
  const [shareUrl, setShareUrl] = useState('')
  const [tooLarge, setTooLarge] = useState(false)
  const [copied, setCopied] = useState(false)
  const [generating, setGenerating] = useState(false)

  const buildPayload = async (withAttachments: boolean): Promise<SharedNotePayload> => {
    const payload: SharedNotePayload = {
      v: 1,
      title: note.title,
      noteType: note.noteType,
      content: note.content,
      monospace: note.monospace,
      updatedAt: note.updatedAt,
    }
    if (withAttachments && attachments.length > 0) {
      let runningBytes = 0
      const serialized: NonNullable<SharedNotePayload['attachments']> = []
      for (const att of attachments) {
        if (runningBytes + att.size > MAX_INLINE_ATTACHMENTS_BYTES) continue
        const blob = await provider.getAttachmentBlob(att.id)
        if (!blob) continue
        runningBytes += att.size
        serialized.push({
          name: att.name,
          mimeType: att.mimeType,
          size: att.size,
          dataBase64: await blobToBase64(blob),
        })
      }
      if (serialized.length > 0) payload.attachments = serialized
    }
    return payload
  }

  const handleSaveAndGenerate = async () => {
    setGenerating(true)
    setTooLarge(false)
    try {
      const patch: Partial<Note> = {
        permission,
        allowGuestEdit,
      }
      if (permission === 'password' && readPassword.trim()) {
        patch.readPasswordHash = await hashPassword(readPassword.trim())
      }
      if (allowGuestEdit && editPassword.trim()) {
        patch.editPasswordHash = await hashPassword(editPassword.trim())
      }
      await onUpdatePermissions(patch)

      if (permission === 'private') {
        setShareUrl('')
        onToast(locale === 'pt-BR' ? 'Permissão salva como Privada.' : 'Saved as Private.')
        return
      }

      if (permission === 'password' && !readPassword.trim()) {
        onToast(
          locale === 'pt-BR'
            ? 'Digite a senha de leitura para gerar o link criptografado.'
            : 'Enter a read password to generate the encrypted link.',
        )
        return
      }

      const payload = await buildPayload(includeAttachments)
      const json = JSON.stringify(payload)
      const token =
        permission === 'password'
          ? await encodeEncryptedShare(json, readPassword.trim())
          : await encodePublicShare(json)

      const base = `${window.location.origin}${window.location.pathname}`
      const url = `${base}#share=${token}`
      if (url.length > 32000) {
        setTooLarge(true)
      }
      setShareUrl(url)
    } finally {
      setGenerating(false)
    }
  }

  const handleCopyUrl = async () => {
    if (!shareUrl) return
    await navigator.clipboard.writeText(shareUrl)
    setCopied(true)
    onToast(t(locale, 'linkCopied'))
    setTimeout(() => setCopied(false), 2000)
  }

  const handleCopyPlain = async () => {
    const text = `${note.title}\n\n${getPlainTextFromNote(note)}`
    await navigator.clipboard.writeText(text)
    onToast(t(locale, 'textCopied'))
  }

  const handleEmail = () => {
    const subject = encodeURIComponent(note.title || t(locale, 'untitledNote'))
    const body = encodeURIComponent(
      shareUrl
        ? `${note.title}\n\n${shareUrl}`
        : `${note.title}\n\n${getPlainTextFromNote(note).slice(0, 1500)}`,
    )
    window.location.href = `mailto:?subject=${subject}&body=${body}`
  }

  const handleExportBundle = async () => {
    const payload = await buildPayload(true)
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    triggerDownload(blob, `${(note.title || 'nota').replace(/\s+/g, '-')}.anote.json`)
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">
            <Share2 size={17} />
            {t(locale, 'share')} &amp; {t(locale, 'permission')}
          </h3>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="permission-grid">
            <button
              type="button"
              className={`permission-option ${permission === 'private' ? 'active' : ''}`}
              onClick={() => setPermission('private')}
            >
              <strong>
                <Lock size={14} /> {t(locale, 'permPrivate')}
              </strong>
              <span>{t(locale, 'permPrivateDesc')}</span>
            </button>
            <button
              type="button"
              className={`permission-option ${permission === 'public' ? 'active' : ''}`}
              onClick={() => setPermission('public')}
            >
              <strong>
                <Globe size={14} /> {t(locale, 'permPublic')}
              </strong>
              <span>{t(locale, 'permPublicDesc')}</span>
            </button>
            <button
              type="button"
              className={`permission-option ${permission === 'password' ? 'active' : ''}`}
              onClick={() => setPermission('password')}
            >
              <strong>
                <KeyRound size={14} /> {t(locale, 'permPassword')}
              </strong>
              <span>{t(locale, 'permPasswordDesc')}</span>
            </button>
          </div>

          {permission === 'password' && (
            <div className="field">
              <label htmlFor="share-read-password">{t(locale, 'readPasswordLabel')}</label>
              <input
                id="share-read-password"
                className="input"
                type="password"
                value={readPassword}
                onChange={(e) => setReadPassword(e.target.value)}
                placeholder={t(locale, 'readPasswordPlaceholder')}
              />
            </div>
          )}

          {permission !== 'private' && (
            <>
              {attachments.length > 0 && (
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={includeAttachments}
                    onChange={(e) => setIncludeAttachments(e.target.checked)}
                  />
                  <span>{t(locale, 'includeAttachmentsInLink')}</span>
                </label>
              )}

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={allowGuestEdit}
                  onChange={(e) => setAllowGuestEdit(e.target.checked)}
                />
                <span>{t(locale, 'allowGuestEditLabel')}</span>
              </label>

              {allowGuestEdit && (
                <input
                  className="input"
                  type="password"
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                  placeholder={t(locale, 'editPasswordPlaceholder')}
                />
              )}
            </>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button
              type="button"
              id="btn-generate-share-link"
              className="btn btn-primary"
              disabled={generating}
              onClick={() => void handleSaveAndGenerate()}
            >
              <Link2 size={15} />
              {permission === 'private' ? t(locale, 'save') : t(locale, 'generateShareLink')}
            </button>
            <button type="button" className="btn" onClick={() => void handleCopyPlain()}>
              <Copy size={14} />
              {t(locale, 'copyPlainText')}
            </button>
            <button type="button" className="btn" onClick={handleEmail}>
              <Mail size={14} />
              {t(locale, 'sendByEmail')}
            </button>
            <button type="button" className="btn" onClick={() => void handleExportBundle()}>
              <Download size={14} />
              {t(locale, 'exportNoteBundle')}
            </button>
          </div>

          {shareUrl && (
            <div className="field">
              <div style={{ display: 'flex', gap: 8 }}>
                <input className="input" readOnly value={shareUrl} onFocus={(e) => e.target.select()} />
                <button type="button" className="btn btn-soft" onClick={() => void handleCopyUrl()}>
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  {t(locale, 'copyLink')}
                </button>
              </div>
            </div>
          )}

          {tooLarge && <div className="notice-box warn">{t(locale, 'shareTooLargeWarning')}</div>}
          <div className="notice-box">{t(locale, 'shareStaticHint')}</div>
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
