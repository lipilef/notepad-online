import { Database, Download, Server, Upload, X } from 'lucide-react'
import { useRef, useState } from 'react'
import { triggerDownload } from '../../services/exporters'
import { t } from '../../services/i18n'
import { formatBytes } from '../../services/noteHelpers'
import type { StorageProvider } from '../../services/providers'
import type { Locale, OwnerScope, StorageUsage, WorkspaceBackup } from '../../types/notepad'

interface BackupModalProps {
  provider: StorageProvider
  scope: OwnerScope
  usage: StorageUsage
  locale: Locale
  onImported: () => Promise<void>
  onToast: (msg: string) => void
  onClose: () => void
}

export function BackupModal({
  provider,
  scope,
  usage,
  locale,
  onImported,
  onToast,
  onClose,
}: BackupModalProps) {
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const handleExport = async () => {
    setBusy(true)
    try {
      const backup = await provider.exportWorkspace(scope)
      const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' })
      const stamp = new Date().toISOString().slice(0, 10)
      triggerDownload(blob, `anote-backup-${stamp}.json`)
      onToast(locale === 'pt-BR' ? 'Backup completo exportado!' : 'Full backup exported!')
    } finally {
      setBusy(false)
    }
  }

  const handleImport = async (file: File) => {
    setBusy(true)
    try {
      const text = await file.text()
      const parsed = JSON.parse(text) as WorkspaceBackup
      const stats = await provider.importWorkspace(scope, parsed)
      await onImported()
      onToast(
        locale === 'pt-BR'
          ? `Importado: ${stats.notes} notas, ${stats.collections} coleções e ${stats.attachments} anexos.`
          : `Imported: ${stats.notes} notes, ${stats.collections} collections, ${stats.attachments} attachments.`,
      )
      onClose()
    } catch {
      onToast(locale === 'pt-BR' ? 'Arquivo de backup inválido.' : 'Invalid backup file.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title">
            <Database size={17} />
            {t(locale, 'backupAndMigration')}
          </h3>
          <button type="button" className="btn btn-ghost btn-icon" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="modal-body">
          <div className="notice-box" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
              <Server size={14} />
              {provider.driverName === 'local'
                ? t(locale, 'driverLocalBadge')
                : t(locale, 'driverApiBadge')}
            </div>
            <div>
              {locale === 'pt-BR'
                ? `Notas: ${usage.noteCount} • Anexos: ${usage.attachmentCount} (${formatBytes(usage.attachmentBytes)})`
                : `Notes: ${usage.noteCount} • Attachments: ${usage.attachmentCount} (${formatBytes(usage.attachmentBytes)})`}
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void handleExport()}>
              <Download size={15} />
              {t(locale, 'exportWorkspaceBtn')}
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => fileRef.current?.click()}>
              <Upload size={15} />
              {t(locale, 'importWorkspaceBtn')}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0]
                if (file) void handleImport(file)
                e.target.value = ''
              }}
            />
          </div>

          <div className="notice-box">
            {locale === 'pt-BR'
              ? 'Pronto para migração: este projeto usa uma camada desacoplada (StorageProvider). Para migrar do GitHub Pages para VPS, Railway, Render, Fly.io ou Cloud Run, suba o servidor em /server com Docker, defina VITE_STORAGE_DRIVER=api e importe seu backup JSON acima.'
              : 'Migration ready: this app uses a decoupled StorageProvider layer. To move from GitHub Pages to a VPS, Railway, Render, Fly.io, or Cloud Run, deploy /server with Docker, set VITE_STORAGE_DRIVER=api, and import your JSON backup above.'}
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
