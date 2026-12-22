import type {
  AttachmentMeta,
  AttachmentRecord,
  Collection,
  Note,
  NoteVersion,
  OwnerScope,
  SerializedAttachment,
  SessionInfo,
  StorageUsage,
  UserAccount,
  WorkspaceBackup,
} from '../../types/notepad'
import {
  base64ToBlob,
  blobToBase64,
  generateId,
  generateShortId,
  hashPassword,
  verifyPassword,
} from '../crypto'
import type { LoginInput, RegisterInput, StorageProvider } from './types'

const DB_NAME = 'anote_workspace_v1'
const DB_VERSION = 1

const ACTIVE_SESSION_KEY = 'anote_active_session_id'
const ACTIVE_USER_KEY = 'anote_active_user_id'
const MAX_VERSIONS_PER_NOTE = 50

interface StoredUser extends UserAccount {
  passwordHash: string
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains('sessions')) {
        db.createObjectStore('sessions', { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains('users')) {
        const users = db.createObjectStore('users', { keyPath: 'id' })
        users.createIndex('email', 'email', { unique: true })
      }
      if (!db.objectStoreNames.contains('collections')) {
        const collections = db.createObjectStore('collections', { keyPath: 'id' })
        collections.createIndex('owner', ['ownerType', 'ownerId'])
      }
      if (!db.objectStoreNames.contains('notes')) {
        const notes = db.createObjectStore('notes', { keyPath: 'id' })
        notes.createIndex('owner', ['ownerType', 'ownerId'])
      }
      if (!db.objectStoreNames.contains('versions')) {
        const versions = db.createObjectStore('versions', { keyPath: 'id' })
        versions.createIndex('noteId', 'noteId')
      }
      if (!db.objectStoreNames.contains('attachments')) {
        const attachments = db.createObjectStore('attachments', { keyPath: 'id' })
        attachments.createIndex('noteId', 'noteId')
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'))
  })
}

function reqToPromise<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'))
  })
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'))
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'))
  })
}

function toMeta(record: AttachmentRecord): AttachmentMeta {
  return {
    id: record.id,
    noteId: record.noteId,
    name: record.name,
    mimeType: record.mimeType,
    size: record.size,
    createdAt: record.createdAt,
    isAudio: record.isAudio,
  }
}

export class IndexedDBProvider implements StorageProvider {
  readonly driverName = 'local' as const
  private dbPromise: Promise<IDBDatabase> | null = null

  private getDb(): Promise<IDBDatabase> {
    if (!this.dbPromise) {
      this.dbPromise = openDatabase()
    }
    return this.dbPromise
  }

  async listSessions(): Promise<SessionInfo[]> {
    const db = await this.getDb()
    const tx = db.transaction('sessions', 'readonly')
    const all = await reqToPromise<SessionInfo[]>(tx.objectStore('sessions').getAll())
    return all.sort((a, b) => b.lastActiveAt - a.lastActiveAt)
  }

  async getOrCreateActiveSession(): Promise<SessionInfo> {
    const db = await this.getDb()
    const savedId = localStorage.getItem(ACTIVE_SESSION_KEY)
    if (savedId) {
      const tx = db.transaction('sessions', 'readwrite')
      const existing = await reqToPromise<SessionInfo | undefined>(
        tx.objectStore('sessions').get(savedId),
      )
      if (existing) {
        existing.lastActiveAt = Date.now()
        tx.objectStore('sessions').put(existing)
        await txDone(tx)
        return existing
      }
    }
    const sessions = await this.listSessions()
    if (sessions.length > 0) {
      const first = sessions[0]
      localStorage.setItem(ACTIVE_SESSION_KEY, first.id)
      return first
    }
    return this.createSession()
  }

  async createSession(name?: string): Promise<SessionInfo> {
    const db = await this.getDb()
    const now = Date.now()
    const code = generateShortId(4).toUpperCase()
    const session: SessionInfo = {
      id: generateId('ses'),
      name: name?.trim() || `Sessão #${code}`,
      createdAt: now,
      lastActiveAt: now,
    }
    const tx = db.transaction('sessions', 'readwrite')
    tx.objectStore('sessions').put(session)
    await txDone(tx)
    localStorage.setItem(ACTIVE_SESSION_KEY, session.id)
    return session
  }

  async renameSession(sessionId: string, name: string): Promise<SessionInfo> {
    const db = await this.getDb()
    const tx = db.transaction('sessions', 'readwrite')
    const store = tx.objectStore('sessions')
    const existing = await reqToPromise<SessionInfo | undefined>(store.get(sessionId))
    if (!existing) throw new Error('Session not found')
    const updated: SessionInfo = {
      ...existing,
      name: name.trim() || existing.name,
      lastActiveAt: Date.now(),
    }
    store.put(updated)
    await txDone(tx)
    return updated
  }

  async setActiveSession(sessionId: string): Promise<void> {
    const db = await this.getDb()
    const tx = db.transaction('sessions', 'readwrite')
    const store = tx.objectStore('sessions')
    const existing = await reqToPromise<SessionInfo | undefined>(store.get(sessionId))
    if (existing) {
      existing.lastActiveAt = Date.now()
      store.put(existing)
      await txDone(tx)
      localStorage.setItem(ACTIVE_SESSION_KEY, sessionId)
    }
  }

  async deleteSession(sessionId: string): Promise<void> {
    const scope: OwnerScope = { ownerType: 'session', ownerId: sessionId }
    const notes = await this.listNotes(scope)
    for (const note of notes) {
      await this.deleteNote(note.id)
    }
    const collections = await this.listCollections(scope)
    for (const col of collections) {
      await this.deleteCollection(col.id)
    }
    const db = await this.getDb()
    const tx = db.transaction('sessions', 'readwrite')
    tx.objectStore('sessions').delete(sessionId)
    await txDone(tx)
    if (localStorage.getItem(ACTIVE_SESSION_KEY) === sessionId) {
      localStorage.removeItem(ACTIVE_SESSION_KEY)
    }
  }

  async getCurrentUser(): Promise<UserAccount | null> {
    const userId = localStorage.getItem(ACTIVE_USER_KEY)
    if (!userId) return null
    const db = await this.getDb()
    const tx = db.transaction('users', 'readonly')
    const found = await reqToPromise<StoredUser | undefined>(tx.objectStore('users').get(userId))
    if (!found) {
      localStorage.removeItem(ACTIVE_USER_KEY)
      return null
    }
    return {
      id: found.id,
      name: found.name,
      email: found.email,
      createdAt: found.createdAt,
    }
  }

  async register(input: RegisterInput): Promise<UserAccount> {
    const email = input.email.trim().toLowerCase()
    const name = input.name.trim()
    if (!name || !email || input.password.length < 4) {
      throw new Error('INVALID_REGISTRATION')
    }
    const db = await this.getDb()
    const checkTx = db.transaction('users', 'readonly')
    const existing = await reqToPromise<StoredUser | undefined>(
      checkTx.objectStore('users').index('email').get(email),
    )
    if (existing) {
      throw new Error('EMAIL_ALREADY_EXISTS')
    }

    const passwordHash = await hashPassword(input.password)
    const user: StoredUser = {
      id: generateId('usr'),
      name,
      email,
      passwordHash,
      createdAt: Date.now(),
    }

    const tx = db.transaction('users', 'readwrite')
    tx.objectStore('users').put(user)
    await txDone(tx)

    localStorage.setItem(ACTIVE_USER_KEY, user.id)
    if (input.migrateSessionId) {
      await this.migrateSessionToUser(input.migrateSessionId, user.id)
    }

    return {
      id: user.id,
      name: user.name,
      email: user.email,
      createdAt: user.createdAt,
    }
  }

  async login(input: LoginInput): Promise<UserAccount> {
    const email = input.email.trim().toLowerCase()
    const db = await this.getDb()
    const tx = db.transaction('users', 'readonly')
    const user = await reqToPromise<StoredUser | undefined>(
      tx.objectStore('users').index('email').get(email),
    )
    if (!user) {
      throw new Error('INVALID_CREDENTIALS')
    }
    const valid = await verifyPassword(input.password, user.passwordHash)
    if (!valid) {
      throw new Error('INVALID_CREDENTIALS')
    }
    localStorage.setItem(ACTIVE_USER_KEY, user.id)
    if (input.migrateSessionId) {
      await this.migrateSessionToUser(input.migrateSessionId, user.id)
    }
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      createdAt: user.createdAt,
    }
  }

  async logout(): Promise<void> {
    localStorage.removeItem(ACTIVE_USER_KEY)
  }

  async migrateSessionToUser(sessionId: string, userId: string): Promise<number> {
    const sessionScope: OwnerScope = { ownerType: 'session', ownerId: sessionId }
    const [notes, collections] = await Promise.all([
      this.listNotes(sessionScope),
      this.listCollections(sessionScope),
    ])
    if (notes.length === 0 && collections.length === 0) return 0

    const db = await this.getDb()
    const tx = db.transaction(['notes', 'collections'], 'readwrite')
    const colStore = tx.objectStore('collections')
    const noteStore = tx.objectStore('notes')

    for (const col of collections) {
      colStore.put({ ...col, ownerType: 'user', ownerId: userId })
    }
    for (const note of notes) {
      noteStore.put({ ...note, ownerType: 'user', ownerId: userId })
    }
    await txDone(tx)
    return notes.length
  }

  async listCollections(scope: OwnerScope): Promise<Collection[]> {
    const db = await this.getDb()
    const tx = db.transaction('collections', 'readonly')
    const list = await reqToPromise<Collection[]>(
      tx.objectStore('collections').index('owner').getAll([scope.ownerType, scope.ownerId]),
    )
    return list.sort((a, b) => a.name.localeCompare(b.name))
  }

  async saveCollection(collection: Collection): Promise<Collection> {
    const db = await this.getDb()
    const tx = db.transaction('collections', 'readwrite')
    tx.objectStore('collections').put(collection)
    await txDone(tx)
    return collection
  }

  async deleteCollection(collectionId: string): Promise<void> {
    const db = await this.getDb()
    const tx = db.transaction(['collections', 'notes'], 'readwrite')
    tx.objectStore('collections').delete(collectionId)
    const allNotes = await reqToPromise<Note[]>(tx.objectStore('notes').getAll())
    for (const note of allNotes) {
      if (note.collectionId === collectionId) {
        tx.objectStore('notes').put({ ...note, collectionId: null })
      }
    }
    await txDone(tx)
  }

  async listNotes(scope: OwnerScope): Promise<Note[]> {
    const db = await this.getDb()
    const tx = db.transaction('notes', 'readonly')
    const list = await reqToPromise<Note[]>(
      tx.objectStore('notes').index('owner').getAll([scope.ownerType, scope.ownerId]),
    )
    return list.sort((a, b) => {
      if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1
      return b.updatedAt - a.updatedAt
    })
  }

  async getNote(noteId: string): Promise<Note | null> {
    const db = await this.getDb()
    const tx = db.transaction('notes', 'readonly')
    const note = await reqToPromise<Note | undefined>(tx.objectStore('notes').get(noteId))
    return note ?? null
  }

  async saveNote(note: Note): Promise<Note> {
    const db = await this.getDb()
    const tx = db.transaction('notes', 'readwrite')
    tx.objectStore('notes').put(note)
    await txDone(tx)
    return note
  }

  async deleteNote(noteId: string): Promise<void> {
    const db = await this.getDb()
    const tx = db.transaction(['notes', 'versions', 'attachments'], 'readwrite')
    tx.objectStore('notes').delete(noteId)

    const versions = await reqToPromise<NoteVersion[]>(
      tx.objectStore('versions').index('noteId').getAll(noteId),
    )
    for (const v of versions) {
      tx.objectStore('versions').delete(v.id)
    }

    const attachments = await reqToPromise<AttachmentRecord[]>(
      tx.objectStore('attachments').index('noteId').getAll(noteId),
    )
    for (const a of attachments) {
      tx.objectStore('attachments').delete(a.id)
    }

    await txDone(tx)
  }

  async listVersions(noteId: string): Promise<NoteVersion[]> {
    const db = await this.getDb()
    const tx = db.transaction('versions', 'readonly')
    const list = await reqToPromise<NoteVersion[]>(
      tx.objectStore('versions').index('noteId').getAll(noteId),
    )
    return list.sort((a, b) => b.savedAt - a.savedAt)
  }

  async saveVersion(version: NoteVersion): Promise<NoteVersion> {
    const existing = await this.listVersions(version.noteId)
    if (
      existing.length > 0 &&
      existing[0].content === version.content &&
      existing[0].title === version.title &&
      existing[0].noteType === version.noteType
    ) {
      return existing[0]
    }
    const db = await this.getDb()
    const tx = db.transaction('versions', 'readwrite')
    const store = tx.objectStore('versions')
    store.put(version)
    if (existing.length >= MAX_VERSIONS_PER_NOTE) {
      const toRemove = existing.slice(MAX_VERSIONS_PER_NOTE - 1)
      for (const old of toRemove) {
        store.delete(old.id)
      }
    }
    await txDone(tx)
    return version
  }

  async listAttachments(noteId: string): Promise<AttachmentMeta[]> {
    const db = await this.getDb()
    const tx = db.transaction('attachments', 'readonly')
    const records = await reqToPromise<AttachmentRecord[]>(
      tx.objectStore('attachments').index('noteId').getAll(noteId),
    )
    return records.map(toMeta).sort((a, b) => b.createdAt - a.createdAt)
  }

  async listAllAttachmentsForScope(scope: OwnerScope): Promise<AttachmentMeta[]> {
    const notes = await this.listNotes(scope)
    const noteIds = new Set(notes.map((n) => n.id))
    const db = await this.getDb()
    const tx = db.transaction('attachments', 'readonly')
    const all = await reqToPromise<AttachmentRecord[]>(tx.objectStore('attachments').getAll())
    return all.filter((a) => noteIds.has(a.noteId)).map(toMeta)
  }

  async addAttachment(
    noteId: string,
    file: File | Blob,
    fileName: string,
    isAudio = false,
  ): Promise<AttachmentMeta> {
    const record: AttachmentRecord = {
      id: generateId('att'),
      noteId,
      name: fileName || 'arquivo',
      mimeType: file.type || 'application/octet-stream',
      size: file.size,
      createdAt: Date.now(),
      isAudio,
      blob: file,
    }
    const db = await this.getDb()
    const tx = db.transaction('attachments', 'readwrite')
    tx.objectStore('attachments').put(record)
    await txDone(tx)
    return toMeta(record)
  }

  async getAttachmentBlob(attachmentId: string): Promise<Blob | null> {
    const db = await this.getDb()
    const tx = db.transaction('attachments', 'readonly')
    const record = await reqToPromise<AttachmentRecord | undefined>(
      tx.objectStore('attachments').get(attachmentId),
    )
    return record?.blob ?? null
  }

  async deleteAttachment(attachmentId: string): Promise<void> {
    const db = await this.getDb()
    const tx = db.transaction('attachments', 'readwrite')
    tx.objectStore('attachments').delete(attachmentId)
    await txDone(tx)
  }

  async getStorageUsage(scope: OwnerScope): Promise<StorageUsage> {
    const [notes, attachments] = await Promise.all([
      this.listNotes(scope),
      this.listAllAttachmentsForScope(scope),
    ])
    const attachmentBytes = attachments.reduce((sum, a) => sum + a.size, 0)
    let quotaBytes: number | undefined
    let usageBytes: number | undefined
    if (navigator.storage?.estimate) {
      try {
        const estimate = await navigator.storage.estimate()
        quotaBytes = estimate.quota
        usageBytes = estimate.usage
      } catch {
        // Ignore storage estimate errors on restricted browsers
      }
    }
    return {
      attachmentBytes,
      attachmentCount: attachments.length,
      noteCount: notes.length,
      quotaBytes,
      usageBytes,
    }
  }

  async exportWorkspace(scope: OwnerScope): Promise<WorkspaceBackup> {
    const [collections, notes] = await Promise.all([
      this.listCollections(scope),
      this.listNotes(scope),
    ])
    const versions: NoteVersion[] = []
    const attachments: SerializedAttachment[] = []

    for (const note of notes) {
      const noteVersions = await this.listVersions(note.id)
      versions.push(...noteVersions)

      const noteAttachments = await this.listAttachments(note.id)
      for (const att of noteAttachments) {
        const blob = await this.getAttachmentBlob(att.id)
        if (blob) {
          const dataBase64 = await blobToBase64(blob)
          attachments.push({ ...att, dataBase64 })
        }
      }
    }

    return {
      schemaVersion: 1,
      exportedAt: Date.now(),
      appName: 'aNote',
      scope,
      collections,
      notes,
      versions,
      attachments,
    }
  }

  async importWorkspace(
    scope: OwnerScope,
    backup: WorkspaceBackup,
  ): Promise<{ notes: number; collections: number; attachments: number }> {
    if (!backup || backup.schemaVersion !== 1 || !Array.isArray(backup.notes)) {
      throw new Error('INVALID_BACKUP_FORMAT')
    }

    const colIdMap = new Map<string, string>()
    const noteIdMap = new Map<string, string>()

    const db = await this.getDb()
    const tx = db.transaction(['collections', 'notes', 'versions', 'attachments'], 'readwrite')

    let importedCols = 0
    for (const col of backup.collections || []) {
      const newId = generateId('col')
      colIdMap.set(col.id, newId)
      tx.objectStore('collections').put({
        ...col,
        id: newId,
        ownerType: scope.ownerType,
        ownerId: scope.ownerId,
      })
      importedCols++
    }

    let importedNotes = 0
    for (const note of backup.notes) {
      const newId = generateId('note')
      noteIdMap.set(note.id, newId)
      tx.objectStore('notes').put({
        ...note,
        id: newId,
        shortId: generateShortId(),
        ownerType: scope.ownerType,
        ownerId: scope.ownerId,
        collectionId: note.collectionId ? (colIdMap.get(note.collectionId) ?? null) : null,
      })
      importedNotes++
    }

    for (const ver of backup.versions || []) {
      const mappedNoteId = noteIdMap.get(ver.noteId)
      if (!mappedNoteId) continue
      tx.objectStore('versions').put({
        ...ver,
        id: generateId('ver'),
        noteId: mappedNoteId,
      })
    }

    let importedAtts = 0
    for (const att of backup.attachments || []) {
      const mappedNoteId = noteIdMap.get(att.noteId)
      if (!mappedNoteId) continue
      const blob = base64ToBlob(att.dataBase64, att.mimeType)
      const record: AttachmentRecord = {
        id: generateId('att'),
        noteId: mappedNoteId,
        name: att.name,
        mimeType: att.mimeType,
        size: blob.size,
        createdAt: att.createdAt || Date.now(),
        isAudio: att.isAudio,
        blob,
      }
      tx.objectStore('attachments').put(record)
      importedAtts++
    }

    await txDone(tx)
    return {
      notes: importedNotes,
      collections: importedCols,
      attachments: importedAtts,
    }
  }
}
