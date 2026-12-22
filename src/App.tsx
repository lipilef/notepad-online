import {
  CheckCircle2,
  CheckSquare,
  Database,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  FileType,
  Folder,
  FolderPlus,
  Globe,
  History,
  KeyRound,
  Languages,
  Layers,
  Lock,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Paperclip,
  PenTool,
  Pin,
  PinOff,
  Plus,
  Printer,
  Save,
  Search,
  Share2,
  Sun,
  Sunset,
  Trash2,
  Upload,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AttachmentsTray } from './components/AttachmentsTray'
import { SharedNoteView } from './components/SharedNoteView'
import { MarkdownEditor } from './components/editors/MarkdownEditor'
import { RichTextEditor } from './components/editors/RichTextEditor'
import { SpreadsheetEditor } from './components/editors/SpreadsheetEditor'
import { TaskListEditor } from './components/editors/TaskListEditor'
import { WhiteboardEditor } from './components/editors/WhiteboardEditor'
import { AuthModal } from './components/modals/AuthModal'
import { BackupModal } from './components/modals/BackupModal'
import { HistoryModal } from './components/modals/HistoryModal'
import { SessionsModal } from './components/modals/SessionsModal'
import { ShareModal } from './components/modals/ShareModal'
import { base64ToBlob, generateId, generateShortId } from './services/crypto'
import {
  exportNoteAsCsv,
  exportNoteAsHtml,
  exportNoteAsMarkdown,
  exportNoteAsTxt,
  exportNoteAsWord,
  parseImportedFile,
  printNoteAsPdf,
} from './services/exporters'
import { t } from './services/i18n'
import {
  formatBytes,
  formatRelativeDate,
  getDefaultContentForType,
  getNoteSnippet,
  getTextStats,
} from './services/noteHelpers'
import { getStorageProvider } from './services/providers'
import type {
  AttachmentMeta,
  Collection,
  Locale,
  Note,
  NoteType,
  NoteVersion,
  OwnerScope,
  SessionInfo,
  SharedNotePayload,
  StorageUsage,
  ThemeMode,
  UserAccount,
} from './types/notepad'

type FilterMode = 'all' | 'pinned' | 'attachments' | `col:${string}`
type SortMode = 'updated' | 'created' | 'title'

const COLLECTION_COLORS = ['#0f766e', '#2563eb', '#d97706', '#dc2626', '#16a34a', '#475569']

function readShareHash(): string | null {
  const hash = window.location.hash
  if (hash.startsWith('#share=')) {
    return decodeURIComponent(hash.slice('#share='.length))
  }
  return null
}

function getNoteTypeIcon(type: NoteType, size = 14) {
  switch (type) {
    case 'richtext':
      return <FileType size={size} />
    case 'markdown':
      return <FileCode2 size={size} />
    case 'task':
      return <CheckSquare size={size} />
    case 'spreadsheet':
      return <FileSpreadsheet size={size} />
    case 'whiteboard':
      return <PenTool size={size} />
    case 'plain':
    default:
      return <FileText size={size} />
  }
}

export default function App() {
  const provider = useMemo(() => getStorageProvider(), [])

  // Theme & Locale
  const [theme, setTheme] = useState<ThemeMode>(
    () => (localStorage.getItem('anote_theme') as ThemeMode) || 'light',
  )
  const [locale, setLocale] = useState<Locale>(
    () => (localStorage.getItem('anote_locale') as Locale) || 'pt-BR',
  )

  // Shared read-only view via URL hash
  const [shareToken, setShareToken] = useState<string | null>(() => readShareHash())

  // Workspace identity (sessions + optional user account)
  const [sessions, setSessions] = useState<SessionInfo[]>([])
  const [activeSession, setActiveSession] = useState<SessionInfo | null>(null)
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null)
  const [sessionNotesCount, setSessionNotesCount] = useState(0)

  // Workspace data
  const [collections, setCollections] = useState<Collection[]>([])
  const [notes, setNotes] = useState<Note[]>([])
  const [allScopeAttachments, setAllScopeAttachments] = useState<AttachmentMeta[]>([])
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null)
  const [activeAttachments, setActiveAttachments] = useState<AttachmentMeta[]>([])
  const [activeVersions, setActiveVersions] = useState<NoteVersion[]>([])
  const [storageUsage, setStorageUsage] = useState<StorageUsage>({
    attachmentBytes: 0,
    attachmentCount: 0,
    noteCount: 0,
  })

  // UI state
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth > 900)
  const [searchQuery, setSearchQuery] = useState('')
  const [filterMode, setFilterMode] = useState<FilterMode>('all')
  const [sortMode, setSortMode] = useState<SortMode>('updated')
  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved')
  const [dragActive, setDragActive] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [newCollectionOpen, setNewCollectionOpen] = useState(false)
  const [newCollectionName, setNewCollectionName] = useState('')
  const [exportMenuOpen, setExportMenuOpen] = useState(false)
  const [activeModal, setActiveModal] = useState<
    null | 'auth' | 'sessions' | 'share' | 'history' | 'backup'
  >(null)

  const importFileRef = useRef<HTMLInputElement>(null)
  const saveTimerRef = useRef<number | null>(null)
  const versionTimerRef = useRef<number | null>(null)
  const toastTimerRef = useRef<number | null>(null)

  const showToast = useCallback((msg: string) => {
    setToast(msg)
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200)
  }, [])

  // Apply theme & language to document
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme)
    localStorage.setItem('anote_theme', theme)
  }, [theme])

  useEffect(() => {
    document.documentElement.lang = locale
    localStorage.setItem('anote_locale', locale)
  }, [locale])

  // Listen for hash changes (#share=...)
  useEffect(() => {
    const onHashChange = () => setShareToken(readShareHash())
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  const scope: OwnerScope | null = useMemo(() => {
    if (currentUser) return { ownerType: 'user', ownerId: currentUser.id }
    if (activeSession) return { ownerType: 'session', ownerId: activeSession.id }
    return null
  }, [currentUser, activeSession])

  const loadWorkspace = useCallback(
    async (targetScope: OwnerScope, preferredNoteId?: string | null) => {
      const [cols, noteList, scopeAtts, usage] = await Promise.all([
        provider.listCollections(targetScope),
        provider.listNotes(targetScope),
        provider.listAllAttachmentsForScope(targetScope),
        provider.getStorageUsage(targetScope),
      ])

      // Create a helpful welcome note on brand-new session if empty
      let finalNotes = noteList
      if (finalNotes.length === 0 && targetScope.ownerType === 'session') {
        const now = Date.now()
        const welcome: Note = {
          id: generateId('note'),
          shortId: generateShortId(),
          ownerType: targetScope.ownerType,
          ownerId: targetScope.ownerId,
          collectionId: null,
          title: locale === 'pt-BR' ? 'Bem-vindo ao aNote' : 'Welcome to aNote',
          noteType: 'markdown',
          content:
            locale === 'pt-BR'
              ? `# Bem-vindo ao seu Bloco de Notas Online\n\nEste notepad foi feito para oferecer tudo do **aNotepad.com**, com **anexos liberados sem precisar de cadastro** e arquitetura pronta para migração.\n\n## O que você já pode fazer aqui:\n- **Sessões separadas**: crie e alterne entre sessões independentes na barra lateral, ou crie uma conta para centralizar suas notas.\n- **6 modos de nota**: Texto Simples, Texto Rico, Markdown com preview ao vivo, Lista de Tarefas, Planilha com fórmulas (\`=SUM\`, \`=AVG\`) e Quadro Branco.\n- **Anexar arquivos**: arraste qualquer arquivo (imagens, PDFs, documentos, áudios) para esta área ou clique em **Anexar arquivo** abaixo.\n- **Compartilhar com senha**: gere links públicos ou protegidos com criptografia **AES-GCM 256-bit** diretamente no GitHub Pages.\n- **Backup e Migração**: exporte todo o workspace em JSON ou conecte a API em \`/server\` quando migrar de provedor.\n`
              : `# Welcome to Your Online Notepad\n\nBuilt to match **aNotepad.com**, with **file attachments enabled even without signing up** and a migration-ready architecture.\n\n## Highlights:\n- **Isolated sessions**: create and switch sessions from the sidebar, or create an account to consolidate notes.\n- **6 note types**: Plain Text, Rich Text, Markdown with live preview, Task Lists, Spreadsheets with formulas (\`=SUM\`, \`=AVG\`), and Whiteboard.\n- **File attachments**: drag and drop any file (images, PDFs, docs, audio) here or click **Attach file** below.\n- **Password-protected sharing**: generate public or **AES-GCM 256-bit** encrypted links statically on GitHub Pages.\n- **Backup & Migration**: export your full workspace as JSON or plug in \`/server\` when moving hosts.\n`,
          permission: 'private',
          pinned: true,
          createdAt: now,
          updatedAt: now,
        }
        await provider.saveNote(welcome)
        await provider.saveVersion({
          id: generateId('ver'),
          noteId: welcome.id,
          title: welcome.title,
          content: welcome.content,
          noteType: welcome.noteType,
          savedAt: now,
        })
        finalNotes = [welcome]
      }

      setCollections(cols)
      setNotes(finalNotes)
      setAllScopeAttachments(scopeAtts)
      setStorageUsage({ ...usage, noteCount: finalNotes.length })

      setActiveNoteId((currentId) => {
        const candidate = preferredNoteId ?? currentId
        if (candidate && finalNotes.some((n) => n.id === candidate)) return candidate
        return finalNotes[0]?.id ?? null
      })
    },
    [provider, locale],
  )

  // Initial bootstrap
  useEffect(() => {
    let mounted = true
    const init = async () => {
      const [ses, user] = await Promise.all([
        provider.getOrCreateActiveSession(),
        provider.getCurrentUser(),
      ])
      const allSessions = await provider.listSessions()
      const sesNotes = await provider.listNotes({ ownerType: 'session', ownerId: ses.id })
      if (!mounted) return
      setActiveSession(ses)
      setSessions(allSessions)
      setCurrentUser(user)
      setSessionNotesCount(sesNotes.length)
      const initialScope: OwnerScope = user
        ? { ownerType: 'user', ownerId: user.id }
        : { ownerType: 'session', ownerId: ses.id }
      await loadWorkspace(initialScope)
    }
    void init()
    return () => {
      mounted = false
    }
  }, [provider, loadWorkspace])

  // Load active note's attachments & versions
  useEffect(() => {
    let mounted = true
    const loadDetails = async () => {
      if (!activeNoteId) {
        if (mounted) {
          setActiveAttachments([])
          setActiveVersions([])
        }
        return
      }
      const [atts, vers] = await Promise.all([
        provider.listAttachments(activeNoteId),
        provider.listVersions(activeNoteId),
      ])
      if (!mounted) return
      setActiveAttachments(atts)
      setActiveVersions(vers)
    }
    void loadDetails()
    return () => {
      mounted = false
    }
  }, [activeNoteId, provider])

  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeNoteId) ?? null,
    [notes, activeNoteId],
  )

  const attachmentsCountByNote = useMemo(() => {
    const map = new Map<string, number>()
    for (const att of allScopeAttachments) {
      map.set(att.noteId, (map.get(att.noteId) ?? 0) + 1)
    }
    return map
  }, [allScopeAttachments])

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const attachmentNamesByNote = new Map<string, string>()
    if (q) {
      for (const att of allScopeAttachments) {
        attachmentNamesByNote.set(
          att.noteId,
          `${attachmentNamesByNote.get(att.noteId) ?? ''} ${att.name.toLowerCase()}`,
        )
      }
    }

    const filtered = notes.filter((note) => {
      if (filterMode === 'pinned' && !note.pinned) return false
      if (filterMode === 'attachments' && (attachmentsCountByNote.get(note.id) ?? 0) === 0) {
        return false
      }
      if (filterMode.startsWith('col:')) {
        const colId = filterMode.slice(4)
        if (note.collectionId !== colId) return false
      }
      if (q) {
        const inTitle = note.title.toLowerCase().includes(q)
        const inContent = note.content.toLowerCase().includes(q)
        const inAtt = (attachmentNamesByNote.get(note.id) ?? '').includes(q)
        if (!inTitle && !inContent && !inAtt) return false
      }
      return true
    })

    return [...filtered].sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1
      if (sortMode === 'title') return (a.title || '').localeCompare(b.title || '')
      if (sortMode === 'created') return b.createdAt - a.createdAt
      return b.updatedAt - a.updatedAt
    })
  }, [notes, filterMode, searchQuery, sortMode, attachmentsCountByNote, allScopeAttachments])

  const refreshUsage = useCallback(async () => {
    if (!scope) return
    const [atts, usage] = await Promise.all([
      provider.listAllAttachmentsForScope(scope),
      provider.getStorageUsage(scope),
    ])
    setAllScopeAttachments(atts)
    setStorageUsage(usage)
  }, [provider, scope])

  const persistNoteChange = useCallback(
    (updated: Note, immediate = false) => {
      setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)))
      setSaveState('saving')

      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current)
      const delay = immediate ? 0 : 350
      saveTimerRef.current = window.setTimeout(async () => {
        await provider.saveNote(updated)
        setSaveState('saved')
      }, delay)

      // Periodic version snapshot every 6s of inactivity
      if (versionTimerRef.current) window.clearTimeout(versionTimerRef.current)
      versionTimerRef.current = window.setTimeout(async () => {
        await provider.saveVersion({
          id: generateId('ver'),
          noteId: updated.id,
          title: updated.title,
          content: updated.content,
          noteType: updated.noteType,
          savedAt: Date.now(),
        })
        if (activeNoteId === updated.id) {
          setActiveVersions(await provider.listVersions(updated.id))
        }
      }, 6000)
    },
    [provider, activeNoteId],
  )

  const handleCreateNote = async (type: NoteType = 'plain', initial?: Partial<Note>) => {
    if (!scope) return
    const now = Date.now()
    const colId = filterMode.startsWith('col:') ? filterMode.slice(4) : null
    const note: Note = {
      id: generateId('note'),
      shortId: generateShortId(),
      ownerType: scope.ownerType,
      ownerId: scope.ownerId,
      collectionId: initial?.collectionId !== undefined ? initial.collectionId : colId,
      title: initial?.title ?? '',
      noteType: type,
      content: initial?.content ?? getDefaultContentForType(type),
      monospace: initial?.monospace ?? false,
      pinned: initial?.pinned ?? false,
      permission: initial?.permission ?? 'private',
      createdAt: now,
      updatedAt: now,
    }
    await provider.saveNote(note)
    setNotes((prev) => [note, ...prev])
    setActiveNoteId(note.id)
    setActiveAttachments([])
    setActiveVersions([])
    if (!currentUser) setSessionNotesCount((c) => c + 1)
    await refreshUsage()
    if (window.innerWidth <= 900) setSidebarOpen(false)
    return note
  }

  const handleSaveManualVersion = useCallback(async () => {
    if (!activeNote) return
    await provider.saveNote(activeNote)
    await provider.saveVersion({
      id: generateId('ver'),
      noteId: activeNote.id,
      title: activeNote.title,
      content: activeNote.content,
      noteType: activeNote.noteType,
      savedAt: Date.now(),
    })
    setActiveVersions(await provider.listVersions(activeNote.id))
    setSaveState('saved')
    showToast(locale === 'pt-BR' ? 'Versão salva no histórico!' : 'Version saved to history!')
  }, [activeNote, provider, showToast, locale])

  // Keyboard shortcut Ctrl+S to save version snapshot
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        void handleSaveManualVersion()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleSaveManualVersion])

  const handleDeleteNote = async (noteId: string) => {
    if (!window.confirm(t(locale, 'confirmDeleteNote'))) return
    await provider.deleteNote(noteId)
    const remaining = notes.filter((n) => n.id !== noteId)
    setNotes(remaining)
    setActiveNoteId(remaining[0]?.id ?? null)
    if (!currentUser) setSessionNotesCount(remaining.length)
    await refreshUsage()
    showToast(locale === 'pt-BR' ? 'Nota excluída.' : 'Note deleted.')
  }

  const handleSwitchNoteType = useCallback(
    (nextType: NoteType) => {
      if (!activeNote || activeNote.noteType === nextType) return
      const nextContent =
        activeNote.content.trim() === '' ||
        activeNote.noteType === 'whiteboard' ||
        activeNote.noteType === 'spreadsheet' ||
        nextType === 'whiteboard' ||
        nextType === 'spreadsheet'
          ? getDefaultContentForType(nextType)
          : activeNote.content
      persistNoteChange(
        { ...activeNote, noteType: nextType, content: nextContent, updatedAt: Date.now() },
        true,
      )
    },
    [activeNote, persistNoteChange],
  )

  // Attachments handlers
  const handleUploadFiles = async (files: File[]) => {
    let targetNote = activeNote
    if (!targetNote) {
      targetNote = (await handleCreateNote('plain', { title: files[0]?.name || '' })) ?? null
    }
    if (!targetNote) return

    for (const file of files) {
      await provider.addAttachment(targetNote.id, file, file.name, file.type.startsWith('audio/'))
    }
    const updatedAtts = await provider.listAttachments(targetNote.id)
    setActiveAttachments(updatedAtts)
    await refreshUsage()
    showToast(
      locale === 'pt-BR'
        ? `${files.length} arquivo(s) anexado(s) com sucesso!`
        : `${files.length} file(s) attached!`,
    )
  }

  const handleAttachAudio = async (blob: Blob, filename: string) => {
    if (!activeNote) return
    await provider.addAttachment(activeNote.id, blob, filename, true)
    setActiveAttachments(await provider.listAttachments(activeNote.id))
    await refreshUsage()
    showToast(locale === 'pt-BR' ? 'Áudio gravado e anexado à nota!' : 'Audio recorded and attached!')
  }

  const handleDeleteAttachment = async (attId: string) => {
    if (!activeNote) return
    await provider.deleteAttachment(attId)
    setActiveAttachments(await provider.listAttachments(activeNote.id))
    await refreshUsage()
  }

  const handleInsertImageIntoNote = (dataUrl: string, alt: string) => {
    if (!activeNote) return
    if (activeNote.noteType === 'richtext') {
      const next = `${activeNote.content}<p><img src="${dataUrl}" alt="${alt.replace(/"/g, '')}" /></p>`
      persistNoteChange({ ...activeNote, content: next, updatedAt: Date.now() }, true)
    } else if (activeNote.noteType === 'markdown') {
      const next = `${activeNote.content}\n\n![${alt}](${dataUrl})\n`
      persistNoteChange({ ...activeNote, content: next, updatedAt: Date.now() }, true)
    }
    showToast(locale === 'pt-BR' ? 'Imagem inserida na nota.' : 'Image inserted into note.')
  }

  // Import document as a new note (including .anote.json bundles!)
  const handleImportDocument = async (file: File) => {
    if (file.name.endsWith('.anote.json')) {
      try {
        const payload = JSON.parse(await file.text()) as SharedNotePayload
        await importSharedPayload(payload)
        return
      } catch {
        // Fallback to plain file
      }
    }
    const parsed = await parseImportedFile(file)
    await handleCreateNote(parsed.noteType, {
      title: parsed.title,
      content: parsed.content,
    })
    showToast(locale === 'pt-BR' ? `Documento "${file.name}" importado!` : `Imported "${file.name}"!`)
  }

  const importSharedPayload = async (payload: SharedNotePayload) => {
    const created = await handleCreateNote(payload.noteType, {
      title: payload.title,
      content: payload.content,
      monospace: payload.monospace,
    })
    if (created && payload.attachments?.length) {
      for (const att of payload.attachments) {
        const blob = base64ToBlob(att.dataBase64, att.mimeType)
        await provider.addAttachment(created.id, blob, att.name, att.mimeType.startsWith('audio/'))
      }
      setActiveAttachments(await provider.listAttachments(created.id))
      await refreshUsage()
    }
    window.location.hash = ''
    setShareToken(null)
    showToast(locale === 'pt-BR' ? 'Nota salva no seu bloco de notas!' : 'Note saved to your workspace!')
  }

  // Collections
  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!scope || !newCollectionName.trim()) return
    const col: Collection = {
      id: generateId('col'),
      ownerType: scope.ownerType,
      ownerId: scope.ownerId,
      name: newCollectionName.trim(),
      color: COLLECTION_COLORS[collections.length % COLLECTION_COLORS.length],
      createdAt: Date.now(),
    }
    await provider.saveCollection(col)
    setCollections((prev) => [...prev, col].sort((a, b) => a.name.localeCompare(b.name)))
    setNewCollectionName('')
    setNewCollectionOpen(false)
  }

  const handleDeleteCollection = async (colId: string) => {
    await provider.deleteCollection(colId)
    setCollections((prev) => prev.filter((c) => c.id !== colId))
    setNotes((prev) => prev.map((n) => (n.collectionId === colId ? { ...n, collectionId: null } : n)))
    if (filterMode === `col:${colId}`) setFilterMode('all')
  }

  // Sessions & Auth handlers
  const handleCreateSession = async (name?: string) => {
    const created = await provider.createSession(name)
    const updatedSessions = await provider.listSessions()
    setSessions(updatedSessions)
    setActiveSession(created)
    if (!currentUser) {
      setFilterMode('all')
      await loadWorkspace({ ownerType: 'session', ownerId: created.id }, null)
    }
    showToast(`${locale === 'pt-BR' ? 'Nova sessão criada:' : 'New session created:'} ${created.name}`)
  }

  const handleSwitchSession = async (sessionId: string) => {
    await provider.setActiveSession(sessionId)
    const updatedSessions = await provider.listSessions()
    const target = updatedSessions.find((s) => s.id === sessionId) ?? null
    setSessions(updatedSessions)
    setActiveSession(target)
    if (target && !currentUser) {
      setFilterMode('all')
      await loadWorkspace({ ownerType: 'session', ownerId: target.id }, null)
    }
  }

  const handleRenameSession = async (sessionId: string, name: string) => {
    const updated = await provider.renameSession(sessionId, name)
    setSessions((prev) => prev.map((s) => (s.id === sessionId ? updated : s)))
    if (activeSession?.id === sessionId) setActiveSession(updated)
  }

  const handleDeleteSession = async (sessionId: string) => {
    await provider.deleteSession(sessionId)
    const nextActive = await provider.getOrCreateActiveSession()
    const updatedSessions = await provider.listSessions()
    setSessions(updatedSessions)
    setActiveSession(nextActive)
    if (!currentUser) {
      await loadWorkspace({ ownerType: 'session', ownerId: nextActive.id }, null)
    }
  }

  const handleAuthSuccess = async (user: UserAccount, migrated: boolean) => {
    setCurrentUser(user)
    setActiveModal(null)
    setFilterMode('all')
    await loadWorkspace({ ownerType: 'user', ownerId: user.id }, null)
    if (migrated) {
      setSessionNotesCount(0)
      showToast(`${sessionNotesCount} ${t(locale, 'migratedToast')}`)
    } else {
      showToast(`${locale === 'pt-BR' ? 'Bem-vindo,' : 'Welcome,'} ${user.name}!`)
    }
  }

  const handleLogout = async () => {
    await provider.logout()
    setCurrentUser(null)
    const ses = await provider.getOrCreateActiveSession()
    setActiveSession(ses)
    setFilterMode('all')
    await loadWorkspace({ ownerType: 'session', ownerId: ses.id }, null)
    const sesNotes = await provider.listNotes({ ownerType: 'session', ownerId: ses.id })
    setSessionNotesCount(sesNotes.length)
    showToast(locale === 'pt-BR' ? 'Você voltou para o modo Sessão.' : 'Switched back to Session mode.')
  }

  const cycleTheme = () => {
    const order: ThemeMode[] = ['light', 'warm', 'dark']
    setTheme(order[(order.indexOf(theme) + 1) % order.length])
  }

  // If URL contains #share=..., show the standalone SharedNoteView
  if (shareToken) {
    return (
      <SharedNoteView
        token={shareToken}
        locale={locale}
        onSaveCopy={importSharedPayload}
        onExit={() => {
          window.location.hash = ''
          setShareToken(null)
          setActiveModal(null)
        }}
      />
    )
  }

  const stats = activeNote ? getTextStats(activeNote) : { words: 0, chars: 0, lines: 0 }

  return (
    <div className="app-shell">
      {sidebarOpen && <div className="mobile-backdrop" onClick={() => setSidebarOpen(false)} />}

      <aside className={`sidebar ${sidebarOpen ? '' : 'collapsed'}`} aria-label="Navegação de notas">
        <div className="sidebar-header">
          <div className="brand">
            <div className="brand-mark">aN</div>
            <div>
              <h1 className="brand-title">{t(locale, 'appName')}</h1>
              <span className="brand-sub">{t(locale, 'appTagline')}</span>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={() => setLocale(locale === 'pt-BR' ? 'en' : 'pt-BR')}
            title="PT-BR / EN"
          >
            <Languages size={15} />
          </button>
        </div>

        {/* Session / Account identity card */}
        <div className="workspace-card">
          <div className="workspace-card-top">
            <div className="workspace-identity">
              <span className={`workspace-dot ${currentUser ? 'account' : ''}`} />
              <div style={{ minWidth: 0 }}>
                <div className="workspace-name">
                  {currentUser ? currentUser.name : (activeSession?.name ?? '...')}
                </div>
                <div className="workspace-role">
                  {currentUser ? currentUser.email : t(locale, 'sessionMode')}
                </div>
              </div>
            </div>
          </div>

          <div className="workspace-actions">
            {!currentUser ? (
              <>
                <button
                  type="button"
                  id="btn-manage-sessions"
                  className="btn"
                  onClick={() => setActiveModal('sessions')}
                >
                  <Layers size={13} />
                  {t(locale, 'sessions')} ({sessions.length})
                </button>
                <button
                  type="button"
                  id="btn-open-auth"
                  className="btn btn-soft"
                  onClick={() => setActiveModal('auth')}
                >
                  <LogIn size={13} />
                  {t(locale, 'login')}
                </button>
              </>
            ) : (
              <button type="button" className="btn" onClick={() => void handleLogout()}>
                <LogOut size={13} />
                {t(locale, 'logout')}
              </button>
            )}
          </div>
        </div>

        {/* Primary actions */}
        <div className="sidebar-actions">
          <button
            type="button"
            id="btn-new-note"
            className="btn btn-primary"
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => void handleCreateNote('plain')}
          >
            <Plus size={15} />
            {t(locale, 'newNote')}
          </button>
          <button
            type="button"
            id="btn-import-doc"
            className="btn"
            title={t(locale, 'importDoc')}
            onClick={() => importFileRef.current?.click()}
          >
            <Upload size={14} />
            {t(locale, 'importDoc')}
          </button>
          <input
            ref={importFileRef}
            type="file"
            accept=".txt,.md,.markdown,.html,.htm,.csv,.docx,.anote.json"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0]
              if (file) void handleImportDocument(file)
              e.target.value = ''
            }}
          />
        </div>

        {/* Search */}
        <div className="sidebar-search">
          <Search size={14} className="sidebar-search-icon" />
          <input
            id="search-notes-input"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t(locale, 'searchPlaceholder')}
          />
        </div>

        {/* Collections & Filters */}
        <div className="sidebar-section">
          <div className="sidebar-section-header">
            <span>{t(locale, 'collections')}</span>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              style={{ padding: 2 }}
              title={t(locale, 'newCollection')}
              onClick={() => setNewCollectionOpen((o) => !o)}
            >
              <FolderPlus size={14} />
            </button>
          </div>

          {newCollectionOpen && (
            <form onSubmit={(e) => void handleCreateCollection(e)} style={{ display: 'flex', gap: 4, marginBottom: 6 }}>
              <input
                className="input"
                style={{ padding: '5px 8px', fontSize: 12.5 }}
                value={newCollectionName}
                onChange={(e) => setNewCollectionName(e.target.value)}
                placeholder={t(locale, 'collectionNamePlaceholder')}
                autoFocus
              />
              <button type="submit" className="btn btn-primary btn-sm">
                <Plus size={13} />
              </button>
            </form>
          )}

          <div className="filter-list">
            <button
              type="button"
              className={`filter-item ${filterMode === 'all' ? 'active' : ''}`}
              onClick={() => setFilterMode('all')}
            >
              <span className="filter-item-left">
                <FileText size={14} />
                <span className="filter-item-name">{t(locale, 'allNotes')}</span>
              </span>
              <span className="filter-count">{notes.length}</span>
            </button>

            <button
              type="button"
              className={`filter-item ${filterMode === 'pinned' ? 'active' : ''}`}
              onClick={() => setFilterMode('pinned')}
            >
              <span className="filter-item-left">
                <Pin size={14} />
                <span className="filter-item-name">{t(locale, 'pinnedNotes')}</span>
              </span>
              <span className="filter-count">{notes.filter((n) => n.pinned).length}</span>
            </button>

            <button
              type="button"
              className={`filter-item ${filterMode === 'attachments' ? 'active' : ''}`}
              onClick={() => setFilterMode('attachments')}
            >
              <span className="filter-item-left">
                <Paperclip size={14} />
                <span className="filter-item-name">{t(locale, 'withAttachments')}</span>
              </span>
              <span className="filter-count">
                {notes.filter((n) => (attachmentsCountByNote.get(n.id) ?? 0) > 0).length}
              </span>
            </button>

            {collections.map((col) => (
              <div
                key={col.id}
                role="button"
                tabIndex={0}
                className={`filter-item ${filterMode === `col:${col.id}` ? 'active' : ''}`}
                onClick={() => setFilterMode(`col:${col.id}`)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') setFilterMode(`col:${col.id}`)
                }}
              >
                <span className="filter-item-left">
                  <span className="collection-dot" style={{ background: col.color }} />
                  <span className="filter-item-name">{col.name}</span>
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <span className="filter-count">
                    {notes.filter((n) => n.collectionId === col.id).length}
                  </span>
                  <button
                    type="button"
                    className="collection-delete-btn"
                    title={t(locale, 'delete')}
                    onClick={(e) => {
                      e.stopPropagation()
                      void handleDeleteCollection(col.id)
                    }}
                  >
                    <Trash2 size={12} />
                  </button>
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Notes list */}
        <div className="notes-list-header">
          <span>
            {filteredNotes.length} {filteredNotes.length === 1 ? 'nota' : 'notas'}
          </span>
          <select
            className="sort-select"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            aria-label="Ordenar notas"
          >
            <option value="updated">{t(locale, 'sortUpdated')}</option>
            <option value="created">{t(locale, 'sortCreated')}</option>
            <option value="title">{t(locale, 'sortTitle')}</option>
          </select>
        </div>

        <div className="notes-list">
          {filteredNotes.length === 0 ? (
            <div style={{ padding: '24px 12px', textAlign: 'center', fontSize: 12.5, color: 'var(--text-muted)' }}>
              {t(locale, 'emptyNotesTitle')}
            </div>
          ) : (
            filteredNotes.map((note) => {
              const attCount = attachmentsCountByNote.get(note.id) ?? 0
              return (
                <button
                  key={note.id}
                  type="button"
                  className={`note-card ${note.id === activeNoteId ? 'active' : ''}`}
                  onClick={() => {
                    setActiveNoteId(note.id)
                    if (window.innerWidth <= 900) setSidebarOpen(false)
                  }}
                >
                  <div className="note-card-top">
                    <span className="note-card-title">
                      {getNoteTypeIcon(note.noteType, 13)}
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {note.title || t(locale, 'untitledNote')}
                      </span>
                    </span>
                    {note.pinned && <Pin size={12} color="var(--accent)" />}
                  </div>
                  <div className="note-card-snippet">{getNoteSnippet(note)}</div>
                  <div className="note-card-meta">
                    <span>{formatRelativeDate(note.updatedAt, locale)}</span>
                    <span className="note-card-badges">
                      {attCount > 0 && (
                        <span className="mini-pill accent">
                          <Paperclip size={10} /> {attCount}
                        </span>
                      )}
                      {note.permission === 'public' && <Globe size={11} />}
                      {note.permission === 'password' && <KeyRound size={11} />}
                    </span>
                  </div>
                </button>
              )
            })
          )}
        </div>

        {/* Footer with storage & backup/migration */}
        <div className="sidebar-footer">
          <div className="storage-row">
            <span>{t(locale, 'storageLabel')}</span>
            <span>
              {storageUsage.attachmentCount} {t(locale, 'attachments').toLowerCase()} •{' '}
              {formatBytes(storageUsage.attachmentBytes)}
            </span>
          </div>
          <button
            type="button"
            id="btn-backup-migration"
            className="driver-badge"
            style={{ border: '1px solid var(--border-subtle)', width: '100%' }}
            onClick={() => setActiveModal('backup')}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Database size={12} />
              {provider.driverName === 'local'
                ? t(locale, 'driverLocalBadge')
                : t(locale, 'driverApiBadge')}
            </span>
          </button>
        </div>
      </aside>

      {/* Main Editor Column */}
      <main
        className="main-area"
        onDragOver={(e) => {
          e.preventDefault()
          if (e.dataTransfer.types.includes('Files')) setDragActive(true)
        }}
        onDragLeave={(e) => {
          if (e.currentTarget.contains(e.relatedTarget as Node)) return
          setDragActive(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          setDragActive(false)
          const files = Array.from(e.dataTransfer.files ?? [])
          if (files.length > 0) void handleUploadFiles(files)
        }}
      >
        {dragActive && (
          <div className="drop-overlay">
            <Paperclip size={32} />
            <span>{t(locale, 'dropFilesHere')}</span>
          </div>
        )}

        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={() => setSidebarOpen((o) => !o)}
              title="Alternar barra lateral"
            >
              <Menu size={18} />
            </button>

            {activeNote && (
              <div className="type-tabs" role="tablist" aria-label="Tipo de nota">
                {(
                  [
                    ['plain', 'typePlain'],
                    ['richtext', 'typeRichText'],
                    ['markdown', 'typeMarkdown'],
                    ['task', 'typeTask'],
                    ['spreadsheet', 'typeSpreadsheet'],
                    ['whiteboard', 'typeWhiteboard'],
                  ] as const
                ).map(([type, labelKey]) => (
                  <button
                    key={type}
                    type="button"
                    role="tab"
                    aria-selected={activeNote.noteType === type}
                    className={`type-tab ${activeNote.noteType === type ? 'active' : ''}`}
                    onClick={() => handleSwitchNoteType(type)}
                  >
                    {getNoteTypeIcon(type, 13)}
                    <span className="hide-mobile">{t(locale, labelKey)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="topbar-right">
            {activeNote && (
              <>
                <button
                  type="button"
                  id="btn-topbar-attach"
                  className="btn btn-soft btn-sm"
                  onClick={() => document.getElementById('attachment-file-input')?.click()}
                >
                  <Paperclip size={14} />
                  <span className="hide-mobile">{t(locale, 'attachFile')}</span>
                  {activeAttachments.length > 0 && (
                    <span className="mini-pill">{activeAttachments.length}</span>
                  )}
                </button>

                <button
                  type="button"
                  id="btn-share-note"
                  className="btn btn-sm"
                  onClick={() => setActiveModal('share')}
                >
                  {activeNote.permission === 'public' ? (
                    <Globe size={14} />
                  ) : activeNote.permission === 'password' ? (
                    <KeyRound size={14} />
                  ) : (
                    <Share2 size={14} />
                  )}
                  <span className="hide-mobile">{t(locale, 'share')}</span>
                </button>

                <button
                  type="button"
                  id="btn-history"
                  className="btn btn-ghost btn-icon"
                  title={t(locale, 'versionHistory')}
                  onClick={() => setActiveModal('history')}
                >
                  <History size={16} />
                </button>

                <div className="dropdown">
                  <button
                    type="button"
                    id="btn-export-menu"
                    className="btn btn-ghost btn-icon"
                    title={t(locale, 'exportMenu')}
                    onClick={() => setExportMenuOpen((o) => !o)}
                  >
                    <Download size={16} />
                  </button>
                  {exportMenuOpen && (
                    <div className="dropdown-menu" onMouseLeave={() => setExportMenuOpen(false)}>
                      <button
                        type="button"
                        className="dropdown-item"
                        onClick={() => {
                          exportNoteAsTxt(activeNote)
                          setExportMenuOpen(false)
                        }}
                      >
                        <FileText size={14} /> {t(locale, 'exportTxt')}
                      </button>
                      <button
                        type="button"
                        className="dropdown-item"
                        onClick={() => {
                          exportNoteAsMarkdown(activeNote)
                          setExportMenuOpen(false)
                        }}
                      >
                        <FileCode2 size={14} /> {t(locale, 'exportMd')}
                      </button>
                      <button
                        type="button"
                        className="dropdown-item"
                        onClick={() => {
                          exportNoteAsHtml(activeNote)
                          setExportMenuOpen(false)
                        }}
                      >
                        <Globe size={14} /> {t(locale, 'exportHtml')}
                      </button>
                      <button
                        type="button"
                        className="dropdown-item"
                        onClick={() => {
                          exportNoteAsWord(activeNote)
                          setExportMenuOpen(false)
                        }}
                      >
                        <FileType size={14} /> {t(locale, 'exportWord')}
                      </button>
                      {activeNote.noteType === 'spreadsheet' && (
                        <button
                          type="button"
                          className="dropdown-item"
                          onClick={() => {
                            exportNoteAsCsv(activeNote)
                            setExportMenuOpen(false)
                          }}
                        >
                          <FileSpreadsheet size={14} /> {t(locale, 'exportCsv')}
                        </button>
                      )}
                      <div className="dropdown-divider" />
                      <button
                        type="button"
                        className="dropdown-item"
                        onClick={() => {
                          printNoteAsPdf(activeNote)
                          setExportMenuOpen(false)
                        }}
                      >
                        <Printer size={14} /> {t(locale, 'exportPdf')}
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}

            <button
              type="button"
              id="btn-theme-toggle"
              className="btn btn-ghost btn-icon"
              onClick={cycleTheme}
              title={`Tema: ${theme === 'light' ? t(locale, 'themeLight') : theme === 'warm' ? t(locale, 'themeWarm') : t(locale, 'themeDark')}`}
            >
              {theme === 'light' ? <Sun size={16} /> : theme === 'warm' ? <Sunset size={16} /> : <Moon size={16} />}
            </button>
          </div>
        </header>

        {!activeNote ? (
          <div className="empty-workspace">
            <FileText size={40} strokeWidth={1.5} />
            <h2>{t(locale, 'emptyNotesTitle')}</h2>
            <p style={{ margin: 0, maxWidth: 360 }}>{t(locale, 'emptyNotesSubtitle')}</p>
            <button type="button" className="btn btn-primary" onClick={() => void handleCreateNote('plain')}>
              <Plus size={15} />
              {t(locale, 'newNote')}
            </button>
          </div>
        ) : (
          <div className="editor-container">
            <div className="editor-header">
              <input
                id="note-title-input"
                className="note-title-input"
                type="text"
                value={activeNote.title}
                placeholder={t(locale, 'titlePlaceholder')}
                onChange={(e) =>
                  persistNoteChange({ ...activeNote, title: e.target.value, updatedAt: Date.now() })
                }
              />

              <div className="editor-meta-bar">
                <div className="editor-meta-group">
                  <span className={`save-status ${saveState === 'saving' ? 'saving' : ''}`}>
                    <CheckCircle2 size={13} />
                    {saveState === 'saving' ? t(locale, 'saving') : t(locale, 'saved')}
                  </span>

                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Folder size={13} />
                    <select
                      className="meta-select"
                      value={activeNote.collectionId ?? ''}
                      onChange={(e) =>
                        persistNoteChange(
                          {
                            ...activeNote,
                            collectionId: e.target.value || null,
                            updatedAt: Date.now(),
                          },
                          true,
                        )
                      }
                      aria-label={t(locale, 'collections')}
                    >
                      <option value="">{t(locale, 'noCollection')}</option>
                      {collections.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </span>

                  <button
                    type="button"
                    className="mini-pill"
                    style={{ border: 'none', cursor: 'pointer' }}
                    onClick={() => setActiveModal('share')}
                  >
                    {activeNote.permission === 'private' && <Lock size={11} />}
                    {activeNote.permission === 'public' && <Globe size={11} />}
                    {activeNote.permission === 'password' && <KeyRound size={11} />}
                    {activeNote.permission === 'private'
                      ? t(locale, 'permPrivate')
                      : activeNote.permission === 'public'
                        ? t(locale, 'permPublic')
                        : t(locale, 'permPassword')}
                  </button>

                  {activeNote.noteType === 'plain' && (
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={Boolean(activeNote.monospace)}
                        onChange={(e) =>
                          persistNoteChange(
                            { ...activeNote, monospace: e.target.checked, updatedAt: Date.now() },
                            true,
                          )
                        }
                        style={{ accentColor: 'var(--accent)' }}
                      />
                      {t(locale, 'monospace')}
                    </label>
                  )}
                </div>

                <div className="editor-meta-group">
                  <span>
                    {stats.words} {t(locale, 'words')} • {stats.chars} {t(locale, 'chars')}
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => void handleSaveManualVersion()}
                    title="Ctrl+S"
                  >
                    <Save size={13} />
                    {t(locale, 'saveNow')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    title={activeNote.pinned ? t(locale, 'unpinNote') : t(locale, 'pinNote')}
                    onClick={() =>
                      persistNoteChange(
                        { ...activeNote, pinned: !activeNote.pinned, updatedAt: Date.now() },
                        true,
                      )
                    }
                  >
                    {activeNote.pinned ? <PinOff size={14} /> : <Pin size={14} />}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    title={t(locale, 'deleteNote')}
                    onClick={() => void handleDeleteNote(activeNote.id)}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </div>

            {/* Active Note Editor */}
            {activeNote.noteType === 'plain' && (
              <textarea
                id="plain-editor-textarea"
                className={`plain-textarea ${activeNote.monospace ? 'monospace' : ''}`}
                value={activeNote.content}
                placeholder={t(locale, 'plainPlaceholder')}
                onChange={(e) =>
                  persistNoteChange({ ...activeNote, content: e.target.value, updatedAt: Date.now() })
                }
                onPaste={(e) => {
                  const files: File[] = []
                  for (const item of Array.from(e.clipboardData.items)) {
                    if (item.kind === 'file') {
                      const f = item.getAsFile()
                      if (f) files.push(f)
                    }
                  }
                  if (files.length > 0) {
                    e.preventDefault()
                    void handleUploadFiles(files)
                  }
                }}
              />
            )}

            {activeNote.noteType === 'richtext' && (
              <RichTextEditor
                noteId={activeNote.id}
                value={activeNote.content}
                placeholder={t(locale, 'richPlaceholder')}
                onChange={(html) =>
                  persistNoteChange({ ...activeNote, content: html, updatedAt: Date.now() })
                }
                onPasteFiles={(files) => void handleUploadFiles(files)}
              />
            )}

            {activeNote.noteType === 'markdown' && (
              <MarkdownEditor
                value={activeNote.content}
                locale={locale}
                placeholder={t(locale, 'markdownPlaceholder')}
                onChange={(md) =>
                  persistNoteChange({ ...activeNote, content: md, updatedAt: Date.now() })
                }
              />
            )}

            {activeNote.noteType === 'task' && (
              <TaskListEditor
                value={activeNote.content}
                locale={locale}
                onChange={(val) =>
                  persistNoteChange({ ...activeNote, content: val, updatedAt: Date.now() })
                }
              />
            )}

            {activeNote.noteType === 'spreadsheet' && (
              <SpreadsheetEditor
                value={activeNote.content}
                locale={locale}
                onChange={(val) =>
                  persistNoteChange({ ...activeNote, content: val, updatedAt: Date.now() })
                }
                onExportCsv={() => exportNoteAsCsv(activeNote)}
              />
            )}

            {activeNote.noteType === 'whiteboard' && (
              <WhiteboardEditor
                noteId={activeNote.id}
                value={activeNote.content}
                locale={locale}
                onChange={(dataUrl) =>
                  persistNoteChange({ ...activeNote, content: dataUrl, updatedAt: Date.now() })
                }
                onAttachSnapshot={async (blob) => {
                  const stamp = new Date().toISOString().slice(11, 19).replace(/:/g, '-')
                  await provider.addAttachment(activeNote.id, blob, `desenho-${stamp}.png`)
                  setActiveAttachments(await provider.listAttachments(activeNote.id))
                  await refreshUsage()
                  showToast(
                    locale === 'pt-BR' ? 'Desenho anexado à nota!' : 'Whiteboard attached to note!',
                  )
                }}
              />
            )}

            {/* Attachments Tray (always available in Session AND Account mode!) */}
            <AttachmentsTray
              noteType={activeNote.noteType}
              attachments={activeAttachments}
              provider={provider}
              locale={locale}
              onUploadFiles={handleUploadFiles}
              onAttachAudio={handleAttachAudio}
              onDeleteAttachment={handleDeleteAttachment}
              onInsertImage={handleInsertImageIntoNote}
              onToast={showToast}
            />
          </div>
        )}
      </main>

      {/* Modals */}
      {activeModal === 'auth' && activeSession && (
        <AuthModal
          provider={provider}
          locale={locale}
          activeSessionId={activeSession.id}
          sessionNotesCount={sessionNotesCount}
          onSuccess={handleAuthSuccess}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'sessions' && activeSession && (
        <SessionsModal
          sessions={sessions}
          activeSessionId={activeSession.id}
          locale={locale}
          onCreateSession={handleCreateSession}
          onSwitchSession={handleSwitchSession}
          onRenameSession={handleRenameSession}
          onDeleteSession={handleDeleteSession}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'share' && activeNote && (
        <ShareModal
          note={activeNote}
          attachments={activeAttachments}
          provider={provider}
          locale={locale}
          onUpdatePermissions={async (patch) => {
            persistNoteChange({ ...activeNote, ...patch, updatedAt: Date.now() }, true)
          }}
          onClose={() => setActiveModal(null)}
          onToast={showToast}
        />
      )}

      {activeModal === 'history' && activeNote && (
        <HistoryModal
          versions={activeVersions}
          locale={locale}
          onRestore={async (ver) => {
            persistNoteChange(
              {
                ...activeNote,
                title: ver.title,
                content: ver.content,
                noteType: ver.noteType,
                updatedAt: Date.now(),
              },
              true,
            )
            showToast(t(locale, 'versionRestored'))
          }}
          onClose={() => setActiveModal(null)}
        />
      )}

      {activeModal === 'backup' && scope && (
        <BackupModal
          provider={provider}
          scope={scope}
          usage={storageUsage}
          locale={locale}
          onImported={() => loadWorkspace(scope)}
          onToast={showToast}
          onClose={() => setActiveModal(null)}
        />
      )}

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  )
}
