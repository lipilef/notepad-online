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
import type { LoginInput, RegisterInput, StorageProvider } from './types'

const TOKEN_KEY = 'anote_api_token'
const SESSION_KEY = 'anote_api_session_id'

/**
 * Migration-ready REST API adapter.
 * Activate by setting VITE_STORAGE_DRIVER=api and VITE_API_BASE_URL in .env
 * when moving from GitHub Pages to a full-stack host (VPS, Railway, Render,
 * Cloud Run, Fly.io, etc.) using the reference server in /server.
 */
export class RemoteApiProvider implements StorageProvider {
  readonly driverName = 'api' as const
  private readonly baseUrl: string

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '')
  }

  private headers(extra?: Record<string, string>): HeadersInit {
    const headers: Record<string, string> = { ...extra }
    const token = localStorage.getItem(TOKEN_KEY)
    if (token) headers.Authorization = `Bearer ${token}`
    const sessionId = localStorage.getItem(SESSION_KEY)
    if (sessionId) headers['X-Session-Id'] = sessionId
    return headers
  }

  private async request<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: this.headers(
        init?.body instanceof FormData
          ? undefined
          : { 'Content-Type': 'application/json', ...(init?.headers as Record<string, string>) },
      ),
    })
    if (!res.ok) {
      const payload = await res.json().catch(() => ({}))
      throw new Error(payload.error || `HTTP_${res.status}`)
    }
    if (res.status === 204) return undefined as T
    return res.json() as Promise<T>
  }

  listSessions(): Promise<SessionInfo[]> {
    return this.request<SessionInfo[]>('/sessions')
  }

  async getOrCreateActiveSession(): Promise<SessionInfo> {
    const savedId = localStorage.getItem(SESSION_KEY)
    if (savedId) {
      try {
        const session = await this.request<SessionInfo>(`/sessions/${savedId}`)
        return session
      } catch {
        localStorage.removeItem(SESSION_KEY)
      }
    }
    return this.createSession()
  }

  async createSession(name?: string): Promise<SessionInfo> {
    const session = await this.request<SessionInfo>('/sessions', {
      method: 'POST',
      body: JSON.stringify({ name }),
    })
    localStorage.setItem(SESSION_KEY, session.id)
    return session
  }

  renameSession(sessionId: string, name: string): Promise<SessionInfo> {
    return this.request<SessionInfo>(`/sessions/${sessionId}`, {
      method: 'PATCH',
      body: JSON.stringify({ name }),
    })
  }

  async setActiveSession(sessionId: string): Promise<void> {
    localStorage.setItem(SESSION_KEY, sessionId)
  }

  async deleteSession(sessionId: string): Promise<void> {
    await this.request<void>(`/sessions/${sessionId}`, { method: 'DELETE' })
    if (localStorage.getItem(SESSION_KEY) === sessionId) {
      localStorage.removeItem(SESSION_KEY)
    }
  }

  async getCurrentUser(): Promise<UserAccount | null> {
    if (!localStorage.getItem(TOKEN_KEY)) return null
    try {
      return await this.request<UserAccount>('/auth/me')
    } catch {
      localStorage.removeItem(TOKEN_KEY)
      return null
    }
  }

  async register(input: RegisterInput): Promise<UserAccount> {
    const res = await this.request<{ token: string; user: UserAccount }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
    })
    localStorage.setItem(TOKEN_KEY, res.token)
    return res.user
  }

  async login(input: LoginInput): Promise<UserAccount> {
    const res = await this.request<{ token: string; user: UserAccount }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(input),
    })
    localStorage.setItem(TOKEN_KEY, res.token)
    return res.user
  }

  async logout(): Promise<void> {
    localStorage.removeItem(TOKEN_KEY)
  }

  async migrateSessionToUser(sessionId: string): Promise<number> {
    const res = await this.request<{ migrated: number }>('/auth/migrate-session', {
      method: 'POST',
      body: JSON.stringify({ sessionId }),
    })
    return res.migrated
  }

  listCollections(scope: OwnerScope): Promise<Collection[]> {
    return this.request<Collection[]>(
      `/collections?ownerType=${scope.ownerType}&ownerId=${encodeURIComponent(scope.ownerId)}`,
    )
  }

  saveCollection(collection: Collection): Promise<Collection> {
    return this.request<Collection>(`/collections/${collection.id}`, {
      method: 'PUT',
      body: JSON.stringify(collection),
    })
  }

  deleteCollection(collectionId: string): Promise<void> {
    return this.request<void>(`/collections/${collectionId}`, { method: 'DELETE' })
  }

  listNotes(scope: OwnerScope): Promise<Note[]> {
    return this.request<Note[]>(
      `/notes?ownerType=${scope.ownerType}&ownerId=${encodeURIComponent(scope.ownerId)}`,
    )
  }

  getNote(noteId: string): Promise<Note | null> {
    return this.request<Note | null>(`/notes/${noteId}`)
  }

  saveNote(note: Note): Promise<Note> {
    return this.request<Note>(`/notes/${note.id}`, {
      method: 'PUT',
      body: JSON.stringify(note),
    })
  }

  deleteNote(noteId: string): Promise<void> {
    return this.request<void>(`/notes/${noteId}`, { method: 'DELETE' })
  }

  listVersions(noteId: string): Promise<NoteVersion[]> {
    return this.request<NoteVersion[]>(`/notes/${noteId}/versions`)
  }

  saveVersion(version: NoteVersion): Promise<NoteVersion> {
    return this.request<NoteVersion>(`/notes/${version.noteId}/versions`, {
      method: 'POST',
      body: JSON.stringify(version),
    })
  }

  listAttachments(noteId: string): Promise<AttachmentMeta[]> {
    return this.request<AttachmentMeta[]>(`/notes/${noteId}/attachments`)
  }

  listAllAttachmentsForScope(scope: OwnerScope): Promise<AttachmentMeta[]> {
    return this.request<AttachmentMeta[]>(
      `/attachments?ownerType=${scope.ownerType}&ownerId=${encodeURIComponent(scope.ownerId)}`,
    )
  }

  async addAttachment(
    noteId: string,
    file: File | Blob,
    fileName: string,
    isAudio = false,
  ): Promise<AttachmentMeta> {
    const form = new FormData()
    form.append('file', file, fileName)
    form.append('isAudio', String(isAudio))
    return this.request<AttachmentMeta>(`/notes/${noteId}/attachments`, {
      method: 'POST',
      body: form,
    })
  }

  async getAttachmentBlob(attachmentId: string): Promise<Blob | null> {
    const res = await fetch(`${this.baseUrl}/attachments/${attachmentId}/download`, {
      headers: this.headers(),
    })
    if (!res.ok) return null
    return res.blob()
  }

  deleteAttachment(attachmentId: string): Promise<void> {
    return this.request<void>(`/attachments/${attachmentId}`, { method: 'DELETE' })
  }

  getStorageUsage(scope: OwnerScope): Promise<StorageUsage> {
    return this.request<StorageUsage>(
      `/storage/usage?ownerType=${scope.ownerType}&ownerId=${encodeURIComponent(scope.ownerId)}`,
    )
  }

  exportWorkspace(scope: OwnerScope): Promise<WorkspaceBackup> {
    return this.request<WorkspaceBackup>(
      `/workspace/export?ownerType=${scope.ownerType}&ownerId=${encodeURIComponent(scope.ownerId)}`,
    )
  }

  importWorkspace(
    scope: OwnerScope,
    backup: WorkspaceBackup,
  ): Promise<{ notes: number; collections: number; attachments: number }> {
    return this.request('/workspace/import', {
      method: 'POST',
      body: JSON.stringify({ scope, backup }),
    })
  }
}
