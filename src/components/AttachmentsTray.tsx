import {
  ChevronDown,
  ChevronUp,
  Download,
  Eye,
  FileAudio,
  FileImage,
  FileText,
  ImagePlus,
  Mic,
  Paperclip,
  Square,
  Trash2,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { triggerDownload } from '../services/exporters'
import { t } from '../services/i18n'
import { formatBytes } from '../services/noteHelpers'
import type { StorageProvider } from '../services/providers'
import type { AttachmentMeta, Locale, NoteType } from '../types/notepad'

interface AttachmentsTrayProps {
  noteType: NoteType
  attachments: AttachmentMeta[]
  provider: StorageProvider
  locale: Locale
  onUploadFiles: (files: File[]) => Promise<void>
  onAttachAudio: (blob: Blob, filename: string) => Promise<void>
  onDeleteAttachment: (id: string) => Promise<void>
  onInsertImage?: (dataUrl: string, alt: string) => void
  onToast: (msg: string) => void
}

export function AttachmentsTray({
  noteType,
  attachments,
  provider,
  locale,
  onUploadFiles,
  onAttachAudio,
  onDeleteAttachment,
  onInsertImage,
  onToast,
}: AttachmentsTrayProps) {
  const [collapsed, setCollapsed] = useState(false)
  const [thumbs, setThumbs] = useState<Record<string, string>>({})
  const [preview, setPreview] = useState<{
    meta: AttachmentMeta
    url: string
    textContent?: string
  } | null>(null)
  const [isRecording, setIsRecording] = useState(false)
  const [recordingSeconds, setRecordingSeconds] = useState(0)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const audioChunksRef = useRef<Blob[]>([])
  const timerRef = useRef<number | null>(null)

  useEffect(() => {
    let active = true
    const createdUrls: string[] = []

    const loadThumbs = async () => {
      const next: Record<string, string> = {}
      for (const att of attachments) {
        if (att.mimeType.startsWith('image/')) {
          const blob = await provider.getAttachmentBlob(att.id)
          if (blob && active) {
            const url = URL.createObjectURL(blob)
            createdUrls.push(url)
            next[att.id] = url
          }
        }
      }
      if (active) setThumbs(next)
    }
    void loadThumbs()

    return () => {
      active = false
      for (const url of createdUrls) URL.revokeObjectURL(url)
    }
  }, [attachments, provider])

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current)
      if (preview?.url) URL.revokeObjectURL(preview.url)
    }
  }, [preview])

  const openPreview = async (meta: AttachmentMeta) => {
    const blob = await provider.getAttachmentBlob(meta.id)
    if (!blob) return
    const url = URL.createObjectURL(blob)
    let textContent: string | undefined
    if (
      meta.mimeType.startsWith('text/') ||
      meta.mimeType === 'application/json' ||
      meta.name.endsWith('.md') ||
      meta.name.endsWith('.csv')
    ) {
      textContent = await blob.text()
    }
    setPreview({ meta, url, textContent })
  }

  const handleDownload = async (meta: AttachmentMeta) => {
    const blob = await provider.getAttachmentBlob(meta.id)
    if (blob) triggerDownload(blob, meta.name)
  }

  const handleInsertImage = async (meta: AttachmentMeta) => {
    if (!onInsertImage) return
    const blob = await provider.getAttachmentBlob(meta.id)
    if (!blob) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onInsertImage(reader.result, meta.name)
      }
    }
    reader.readAsDataURL(blob)
  }

  const toggleRecording = async () => {
    if (isRecording) {
      mediaRecorderRef.current?.stop()
      setIsRecording(false)
      if (timerRef.current) {
        window.clearInterval(timerRef.current)
        timerRef.current = null
      }
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const recorder = new MediaRecorder(stream)
      audioChunksRef.current = []
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data)
      }
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop())
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        })
        const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '-')
        await onAttachAudio(blob, `audio-${stamp}.webm`)
        setRecordingSeconds(0)
      }
      recorder.start()
      mediaRecorderRef.current = recorder
      setIsRecording(true)
      setRecordingSeconds(0)
      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => s + 1)
      }, 1000)
    } catch {
      onToast(t(locale, 'audioUnavailable'))
    }
  }

  const totalSize = attachments.reduce((sum, a) => sum + a.size, 0)
  const canInsertInline = noteType === 'richtext' || noteType === 'markdown'

  return (
    <>
      <section className={`attachments-tray ${collapsed ? 'collapsed' : ''}`} aria-label={t(locale, 'attachments')}>
        <div className="attachments-header">
          <button
            type="button"
            className="attachments-title"
            onClick={() => setCollapsed((c) => !c)}
          >
            <Paperclip size={15} />
            <span>{t(locale, 'attachments')}</span>
            <span className="mini-pill accent">{attachments.length}</span>
            {totalSize > 0 && (
              <span style={{ fontSize: 11.5, fontWeight: 400, color: 'var(--text-muted)' }}>
                ({formatBytes(totalSize)})
              </span>
            )}
            {collapsed ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span className="hide-mobile" style={{ fontSize: 11.5, color: 'var(--text-muted)', marginRight: 6 }}>
              {t(locale, 'attachmentsAvailableHint')}
            </span>
            <button
              type="button"
              id="btn-attach-file-tray"
              className="btn btn-soft btn-sm"
              onClick={() => fileInputRef.current?.click()}
            >
              <Paperclip size={13} />
              {t(locale, 'attachFile')}
            </button>
            <button
              type="button"
              className={`btn btn-sm ${isRecording ? 'btn-danger' : ''}`}
              onClick={() => void toggleRecording()}
            >
              {isRecording ? <Square size={12} /> : <Mic size={13} />}
              {isRecording
                ? `${t(locale, 'stopRecording')} (${recordingSeconds}s)`
                : t(locale, 'recordAudio')}
            </button>
            <input
              ref={fileInputRef}
              id="attachment-file-input"
              type="file"
              multiple
              hidden
              onChange={(e) => {
                const list = Array.from(e.target.files ?? [])
                if (list.length > 0) void onUploadFiles(list)
                e.target.value = ''
              }}
            />
          </div>
        </div>

        {!collapsed && (
          <>
            {attachments.length === 0 ? (
              <div className="attachments-empty">
                <span>{t(locale, 'attachmentsEmpty')}</span>
              </div>
            ) : (
              <div className="attachments-list">
                {attachments.map((att) => {
                  const isImage = att.mimeType.startsWith('image/')
                  const isAudio = att.isAudio || att.mimeType.startsWith('audio/')
                  return (
                    <div key={att.id} className="attachment-card">
                      <div className="attachment-thumb">
                        {isImage && thumbs[att.id] ? (
                          <img src={thumbs[att.id]} alt={att.name} />
                        ) : isAudio ? (
                          <FileAudio size={18} />
                        ) : isImage ? (
                          <FileImage size={18} />
                        ) : (
                          <FileText size={18} />
                        )}
                      </div>
                      <div className="attachment-info">
                        <div className="attachment-name" title={att.name}>
                          {att.name}
                        </div>
                        <div className="attachment-size">{formatBytes(att.size)}</div>
                      </div>
                      <div className="attachment-actions">
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          title={t(locale, 'previewAttachment')}
                          onClick={() => void openPreview(att)}
                        >
                          <Eye size={14} />
                        </button>
                        {isImage && canInsertInline && onInsertImage && (
                          <button
                            type="button"
                            className="btn btn-ghost btn-icon"
                            title={t(locale, 'insertIntoNote')}
                            onClick={() => void handleInsertImage(att)}
                          >
                            <ImagePlus size={14} />
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          title={t(locale, 'downloadAttachment')}
                          onClick={() => void handleDownload(att)}
                        >
                          <Download size={14} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          title={t(locale, 'removeAttachment')}
                          onClick={() => void onDeleteAttachment(att.id)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </>
        )}
      </section>

      {preview && (
        <div
          className="modal-backdrop"
          onClick={() => {
            URL.revokeObjectURL(preview.url)
            setPreview(null)
          }}
        >
          <div className="modal-card wide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title">
                <Paperclip size={16} />
                {preview.meta.name}
                <span className="mini-pill">{formatBytes(preview.meta.size)}</span>
              </h3>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void handleDownload(preview.meta)}
                >
                  <Download size={14} />
                  {t(locale, 'downloadAttachment')}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon"
                  onClick={() => {
                    URL.revokeObjectURL(preview.url)
                    setPreview(null)
                  }}
                >
                  <X size={16} />
                </button>
              </div>
            </div>
            <div className="modal-body" style={{ alignItems: 'center' }}>
              {preview.meta.mimeType.startsWith('image/') && (
                <img
                  src={preview.url}
                  alt={preview.meta.name}
                  style={{ maxWidth: '100%', maxHeight: '65vh', borderRadius: 8 }}
                />
              )}
              {(preview.meta.isAudio || preview.meta.mimeType.startsWith('audio/')) && (
                <audio controls src={preview.url} style={{ width: '100%' }} />
              )}
              {preview.meta.mimeType.startsWith('video/') && (
                <video controls src={preview.url} style={{ maxWidth: '100%', maxHeight: '65vh' }} />
              )}
              {preview.meta.mimeType === 'application/pdf' && (
                <iframe
                  src={preview.url}
                  title={preview.meta.name}
                  style={{ width: '100%', height: '65vh', border: '1px solid var(--border-subtle)', borderRadius: 8 }}
                />
              )}
              {preview.textContent !== undefined && (
                <pre
                  style={{
                    width: '100%',
                    maxHeight: '60vh',
                    overflow: 'auto',
                    padding: 14,
                    background: 'var(--bg-subtle)',
                    borderRadius: 8,
                    fontSize: 13,
                    fontFamily: 'var(--font-mono)',
                    whiteSpace: 'pre-wrap',
                  }}
                >
                  {preview.textContent}
                </pre>
              )}
              {!preview.meta.mimeType.startsWith('image/') &&
                !preview.meta.mimeType.startsWith('audio/') &&
                !preview.meta.isAudio &&
                !preview.meta.mimeType.startsWith('video/') &&
                preview.meta.mimeType !== 'application/pdf' &&
                preview.textContent === undefined && (
                  <div className="notice-box" style={{ width: '100%', textAlign: 'center' }}>
                    Tipo: <strong>{preview.meta.mimeType}</strong> — clique em Baixar para abrir este arquivo no seu dispositivo.
                  </div>
                )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
