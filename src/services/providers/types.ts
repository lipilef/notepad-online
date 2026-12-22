import type {
  AttachmentMeta,
  Collection,
  Note,
  NoteVersion,
  OwnerScope,
  SessionInfo,
  StorageUsage,
  UserAccount,
  WorkspaceBackup,
} from '../../types/notepad'

export type StorageDriverName = 'local' | 'api'

export interface RegisterInput {
  name: string
  email: string
  password: string
  migrateSessionId?: string
}

export interface LoginInput {
  email: string
  password: string
  migrateSessionId?: string
}

/**
 * Provider-agnostic storage & auth contract.
 * - IndexedDBProvider implements this 100% locally for GitHub Pages.
 * - RemoteApiProvider implements this against a REST backend when migrating
 *   to another hosting provider (VPS, Railway, Render, Cloud Run, etc.).
 */
export interface StorageProvider {
  readonly driverName: StorageDriverName

  // Sessions (anonymous workspaces)
  listSessions(): Promise<SessionInfo[]>
  getOrCreateActiveSession(): Promise<SessionInfo>
  createSession(name?: string): Promise<SessionInfo>
  renameSession(sessionId: string, name: string): Promise<SessionInfo>
  setActiveSession(sessionId: string): Promise<void>
  deleteSession(sessionId: string): Promise<void>

  // Accounts / Auth
  getCurrentUser(): Promise<UserAccount | null>
  register(input: RegisterInput): Promise<UserAccount>
  login(input: LoginInput): Promise<UserAccount>
  logout(): Promise<void>
  migrateSessionToUser(sessionId: string, userId: string): Promise<number>

  // Collections
  listCollections(scope: OwnerScope): Promise<Collection[]>
  saveCollection(collection: Collection): Promise<Collection>
  deleteCollection(collectionId: string): Promise<void>

  // Notes
  listNotes(scope: OwnerScope): Promise<Note[]>
  getNote(noteId: string): Promise<Note | null>
  saveNote(note: Note): Promise<Note>
  deleteNote(noteId: string): Promise<void>

  // Version history
  listVersions(noteId: string): Promise<NoteVersion[]>
  saveVersion(version: NoteVersion): Promise<NoteVersion>

  // Attachments (supports large binary files)
  listAttachments(noteId: string): Promise<AttachmentMeta[]>
  listAllAttachmentsForScope(scope: OwnerScope): Promise<AttachmentMeta[]>
  addAttachment(noteId: string, file: File | Blob, fileName: string, isAudio?: boolean): Promise<AttachmentMeta>
  getAttachmentBlob(attachmentId: string): Promise<Blob | null>
  deleteAttachment(attachmentId: string): Promise<void>
  getStorageUsage(scope: OwnerScope): Promise<StorageUsage>

  // Full backup / migration portability
  exportWorkspace(scope: OwnerScope): Promise<WorkspaceBackup>
  importWorkspace(scope: OwnerScope, backup: WorkspaceBackup): Promise<{ notes: number; collections: number; attachments: number }>
}
