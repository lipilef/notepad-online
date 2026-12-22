export type NoteType =
  | 'plain'
  | 'richtext'
  | 'markdown'
  | 'task'
  | 'spreadsheet'
  | 'whiteboard'

export type NotePermission = 'private' | 'public' | 'password'

export type ThemeMode = 'light' | 'warm' | 'dark'

export type Locale = 'pt-BR' | 'en'

export type OwnerType = 'session' | 'user'

export interface OwnerScope {
  ownerType: OwnerType
  ownerId: string
}

export interface SessionInfo {
  id: string
  name: string
  createdAt: number
  lastActiveAt: number
}

export interface UserAccount {
  id: string
  name: string
  email: string
  createdAt: number
}

export interface Collection {
  id: string
  ownerType: OwnerType
  ownerId: string
  name: string
  color: string
  createdAt: number
}

export interface AttachmentMeta {
  id: string
  noteId: string
  name: string
  mimeType: string
  size: number
  createdAt: number
  isAudio?: boolean
}

export interface AttachmentRecord extends AttachmentMeta {
  blob: Blob
}

export interface NoteVersion {
  id: string
  noteId: string
  title: string
  content: string
  noteType: NoteType
  savedAt: number
}

export interface TaskItem {
  id: string
  text: string
  done: boolean
}

export interface SpreadsheetData {
  columns: string[]
  rows: string[][]
}

export interface WhiteboardData {
  dataUrl: string
  width: number
  height: number
}

export interface Note {
  id: string
  shortId: string
  ownerType: OwnerType
  ownerId: string
  collectionId: string | null
  title: string
  noteType: NoteType
  content: string
  monospace?: boolean
  pinned?: boolean
  permission: NotePermission
  readPasswordHash?: string
  readPasswordPlainHint?: string
  allowGuestEdit?: boolean
  editPasswordHash?: string
  createdAt: number
  updatedAt: number
}

export interface StorageUsage {
  attachmentBytes: number
  attachmentCount: number
  noteCount: number
  quotaBytes?: number
  usageBytes?: number
}

export interface SerializedAttachment extends AttachmentMeta {
  dataBase64: string
}

export interface WorkspaceBackup {
  schemaVersion: 1
  exportedAt: number
  appName: 'aNote'
  scope: OwnerScope
  collections: Collection[]
  notes: Note[]
  versions: NoteVersion[]
  attachments: SerializedAttachment[]
}

export interface SharedNotePayload {
  v: 1
  title: string
  noteType: NoteType
  content: string
  monospace?: boolean
  updatedAt: number
  attachments?: Array<{
    name: string
    mimeType: string
    size: number
    dataBase64: string
  }>
}
