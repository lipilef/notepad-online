import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import cors from 'cors'
import express from 'express'
import multer from 'multer'

/**
 * Migration-ready reference backend for aNote.
 * Implements the exact REST contract expected by src/services/providers/remoteApiProvider.ts.
 *
 * By default stores metadata in DATA_DIR/db.json and binary attachments in DATA_DIR/uploads/
 * so you can run it immediately via Docker on any VPS, Railway, Render, Fly.io, or Cloud Run.
 * See server/schema.sql to swap persistence to PostgreSQL/MySQL + S3/R2/GCS when scaling.
 */

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT || 4000)
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'))
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads')
const DB_FILE = path.join(DATA_DIR, 'db.json')
const STATIC_DIR = process.env.STATIC_DIR ? path.resolve(process.env.STATIC_DIR) : null
const AUTH_SECRET = process.env.AUTH_SECRET || crypto.randomBytes(32).toString('hex')

fs.mkdirSync(UPLOADS_DIR, { recursive: true })

function loadDb() {
  if (!fs.existsSync(DB_FILE)) {
    return { sessions: [], users: [], collections: [], notes: [], versions: [], attachments: [] }
  }
  return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'))
}

const db = loadDb()
function saveDb() {
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2))
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex')
  const derived = crypto.scryptSync(password, salt, 64).toString('hex')
  return `${salt}:${derived}`
}

function verifyPassword(password, stored) {
  const [salt, expected] = String(stored || '').split(':')
  if (!salt || !expected) return false
  const actual = crypto.scryptSync(password, salt, 64).toString('hex')
  return crypto.timingSafeEqual(Buffer.from(actual, 'hex'), Buffer.from(expected, 'hex'))
}

function signToken(userId) {
  const payload = Buffer.from(JSON.stringify({ sub: userId, iat: Date.now() })).toString('base64url')
  const sig = crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest('base64url')
  return `${payload}.${sig}`
}

function verifyToken(token) {
  if (!token) return null
  const [payload, sig] = token.split('.')
  if (!payload || !sig) return null
  const expected = crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest('base64url')
  if (sig !== expected) return null
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'))
    return parsed.sub || null
  } catch {
    return null
  }
}

function getAuthUser(req) {
  const auth = req.headers.authorization || ''
  if (!auth.startsWith('Bearer ')) return null
  const userId = verifyToken(auth.slice(7))
  if (!userId) return null
  return db.users.find((u) => u.id === userId) || null
}

function makeId(prefix) {
  return `${prefix}_${crypto.randomBytes(10).toString('hex')}`
}

const upload = multer({
  dest: UPLOADS_DIR,
  limits: { fileSize: Number(process.env.MAX_UPLOAD_BYTES || 50 * 1024 * 1024) },
})

const app = express()
app.use(cors())
app.use(express.json({ limit: '50mb' }))

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, driver: 'api', notes: db.notes.length, attachments: db.attachments.length })
})

// --- Sessions ---
app.get('/api/sessions', (_req, res) => {
  res.json([...db.sessions].sort((a, b) => b.lastActiveAt - a.lastActiveAt))
})

app.get('/api/sessions/:id', (req, res) => {
  const session = db.sessions.find((s) => s.id === req.params.id)
  if (!session) return res.status(404).json({ error: 'SESSION_NOT_FOUND' })
  session.lastActiveAt = Date.now()
  saveDb()
  res.json(session)
})

app.post('/api/sessions', (req, res) => {
  const now = Date.now()
  const session = {
    id: makeId('ses'),
    name: req.body?.name?.trim() || `Sessão #${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
    createdAt: now,
    lastActiveAt: now,
  }
  db.sessions.push(session)
  saveDb()
  res.status(201).json(session)
})

app.patch('/api/sessions/:id', (req, res) => {
  const session = db.sessions.find((s) => s.id === req.params.id)
  if (!session) return res.status(404).json({ error: 'SESSION_NOT_FOUND' })
  if (req.body?.name) session.name = String(req.body.name).trim()
  session.lastActiveAt = Date.now()
  saveDb()
  res.json(session)
})

app.delete('/api/sessions/:id', (req, res) => {
  const sid = req.params.id
  db.sessions = db.sessions.filter((s) => s.id !== sid)
  const noteIds = new Set(db.notes.filter((n) => n.ownerType === 'session' && n.ownerId === sid).map((n) => n.id))
  db.notes = db.notes.filter((n) => !noteIds.has(n.id))
  db.collections = db.collections.filter((c) => !(c.ownerType === 'session' && c.ownerId === sid))
  db.versions = db.versions.filter((v) => !noteIds.has(v.noteId))
  db.attachments = db.attachments.filter((a) => !noteIds.has(a.noteId))
  saveDb()
  res.status(204).end()
})

// --- Auth ---
function migrateSessionNotes(sessionId, userId) {
  let migrated = 0
  for (const col of db.collections) {
    if (col.ownerType === 'session' && col.ownerId === sessionId) {
      col.ownerType = 'user'
      col.ownerId = userId
    }
  }
  for (const note of db.notes) {
    if (note.ownerType === 'session' && note.ownerId === sessionId) {
      note.ownerType = 'user'
      note.ownerId = userId
      migrated++
    }
  }
  return migrated
}

app.get('/api/auth/me', (req, res) => {
  const user = getAuthUser(req)
  if (!user) return res.status(401).json({ error: 'UNAUTHORIZED' })
  res.json({ id: user.id, name: user.name, email: user.email, createdAt: user.createdAt })
})

app.post('/api/auth/register', (req, res) => {
  const name = String(req.body?.name || '').trim()
  const email = String(req.body?.email || '').trim().toLowerCase()
  const password = String(req.body?.password || '')
  if (!name || !email || password.length < 4) {
    return res.status(400).json({ error: 'INVALID_REGISTRATION' })
  }
  if (db.users.some((u) => u.email === email)) {
    return res.status(409).json({ error: 'EMAIL_ALREADY_EXISTS' })
  }
  const user = { id: makeId('usr'), name, email, passwordHash: hashPassword(password), createdAt: Date.now() }
  db.users.push(user)
  if (req.body?.migrateSessionId) migrateSessionNotes(req.body.migrateSessionId, user.id)
  saveDb()
  res.status(201).json({
    token: signToken(user.id),
    user: { id: user.id, name: user.name, email: user.email, createdAt: user.createdAt },
  })
})

app.post('/api/auth/login', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase()
  const password = String(req.body?.password || '')
  const user = db.users.find((u) => u.email === email)
  if (!user || !verifyPassword(password, user.passwordHash)) {
    return res.status(401).json({ error: 'INVALID_CREDENTIALS' })
  }
  if (req.body?.migrateSessionId) {
    migrateSessionNotes(req.body.migrateSessionId, user.id)
    saveDb()
  }
  res.json({
    token: signToken(user.id),
    user: { id: user.id, name: user.name, email: user.email, createdAt: user.createdAt },
  })
})

app.post('/api/auth/migrate-session', (req, res) => {
  const user = getAuthUser(req)
  if (!user) return res.status(401).json({ error: 'UNAUTHORIZED' })
  const migrated = migrateSessionNotes(req.body?.sessionId, user.id)
  saveDb()
  res.json({ migrated })
})

// --- Collections ---
app.get('/api/collections', (req, res) => {
  const { ownerType, ownerId } = req.query
  res.json(db.collections.filter((c) => c.ownerType === ownerType && c.ownerId === ownerId))
})

app.put('/api/collections/:id', (req, res) => {
  const col = { ...req.body, id: req.params.id }
  const idx = db.collections.findIndex((c) => c.id === col.id)
  if (idx >= 0) db.collections[idx] = col
  else db.collections.push(col)
  saveDb()
  res.json(col)
})

app.delete('/api/collections/:id', (req, res) => {
  db.collections = db.collections.filter((c) => c.id !== req.params.id)
  for (const n of db.notes) {
    if (n.collectionId === req.params.id) n.collectionId = null
  }
  saveDb()
  res.status(204).end()
})

// --- Notes & Versions ---
app.get('/api/notes', (req, res) => {
  const { ownerType, ownerId } = req.query
  const list = db.notes
    .filter((n) => n.ownerType === ownerType && n.ownerId === ownerId)
    .sort((a, b) => b.updatedAt - a.updatedAt)
  res.json(list)
})

app.get('/api/notes/:id', (req, res) => {
  const note = db.notes.find((n) => n.id === req.params.id)
  res.json(note || null)
})

app.put('/api/notes/:id', (req, res) => {
  const note = { ...req.body, id: req.params.id }
  const idx = db.notes.findIndex((n) => n.id === note.id)
  if (idx >= 0) db.notes[idx] = note
  else db.notes.push(note)
  saveDb()
  res.json(note)
})

app.delete('/api/notes/:id', (req, res) => {
  const nid = req.params.id
  db.notes = db.notes.filter((n) => n.id !== nid)
  db.versions = db.versions.filter((v) => v.noteId !== nid)
  for (const att of db.attachments.filter((a) => a.noteId === nid)) {
    const filePath = path.join(UPLOADS_DIR, att.storageKey)
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath)
  }
  db.attachments = db.attachments.filter((a) => a.noteId !== nid)
  saveDb()
  res.status(204).end()
})

app.get('/api/notes/:id/versions', (req, res) => {
  res.json(db.versions.filter((v) => v.noteId === req.params.id).sort((a, b) => b.savedAt - a.savedAt))
})

app.post('/api/notes/:id/versions', (req, res) => {
  const ver = { ...req.body, noteId: req.params.id, id: req.body?.id || makeId('ver') }
  db.versions.push(ver)
  saveDb()
  res.status(201).json(ver)
})

// --- Attachments ---
app.get('/api/notes/:id/attachments', (req, res) => {
  res.json(
    db.attachments
      .filter((a) => a.noteId === req.params.id)
      .map(({ storageKey: _k, ...meta }) => meta),
  )
})

app.get('/api/attachments', (req, res) => {
  const { ownerType, ownerId } = req.query
  const noteIds = new Set(db.notes.filter((n) => n.ownerType === ownerType && n.ownerId === ownerId).map((n) => n.id))
  res.json(
    db.attachments
      .filter((a) => noteIds.has(a.noteId))
      .map(({ storageKey: _k, ...meta }) => meta),
  )
})

app.post('/api/notes/:id/attachments', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'FILE_REQUIRED' })
  const record = {
    id: makeId('att'),
    noteId: req.params.id,
    name: req.file.originalname,
    mimeType: req.file.mimetype || 'application/octet-stream',
    size: req.file.size,
    createdAt: Date.now(),
    isAudio: req.body?.isAudio === 'true',
    storageKey: req.file.filename,
  }
  db.attachments.push(record)
  saveDb()
  const { storageKey: _k, ...meta } = record
  res.status(201).json(meta)
})

app.get('/api/attachments/:id/download', (req, res) => {
  const att = db.attachments.find((a) => a.id === req.params.id)
  if (!att) return res.status(404).json({ error: 'ATTACHMENT_NOT_FOUND' })
  const filePath = path.join(UPLOADS_DIR, att.storageKey)
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'FILE_MISSING' })
  res.type(att.mimeType)
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(att.name)}"`)
  fs.createReadStream(filePath).pipe(res)
})

app.delete('/api/attachments/:id', (req, res) => {
  const att = db.attachments.find((a) => a.id === req.params.id)
  if (att) {
    const filePath = path.join(UPLOADS_DIR, att.storageKey)
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath)
    db.attachments = db.attachments.filter((a) => a.id !== req.params.id)
    saveDb()
  }
  res.status(204).end()
})

// --- Storage & Backup ---
app.get('/api/storage/usage', (req, res) => {
  const { ownerType, ownerId } = req.query
  const notes = db.notes.filter((n) => n.ownerType === ownerType && n.ownerId === ownerId)
  const noteIds = new Set(notes.map((n) => n.id))
  const atts = db.attachments.filter((a) => noteIds.has(a.noteId))
  res.json({
    noteCount: notes.length,
    attachmentCount: atts.length,
    attachmentBytes: atts.reduce((sum, a) => sum + a.size, 0),
  })
})

app.get('/api/workspace/export', (req, res) => {
  const { ownerType, ownerId } = req.query
  const collections = db.collections.filter((c) => c.ownerType === ownerType && c.ownerId === ownerId)
  const notes = db.notes.filter((n) => n.ownerType === ownerType && n.ownerId === ownerId)
  const noteIds = new Set(notes.map((n) => n.id))
  const versions = db.versions.filter((v) => noteIds.has(v.noteId))
  const attachments = db.attachments
    .filter((a) => noteIds.has(a.noteId))
    .map(({ storageKey, ...meta }) => {
      const filePath = path.join(UPLOADS_DIR, storageKey)
      const dataBase64 = fs.existsSync(filePath) ? fs.readFileSync(filePath).toString('base64') : ''
      return { ...meta, dataBase64 }
    })
  res.json({
    schemaVersion: 1,
    exportedAt: Date.now(),
    appName: 'aNote',
    scope: { ownerType, ownerId },
    collections,
    notes,
    versions,
    attachments,
  })
})

app.post('/api/workspace/import', (req, res) => {
  const { scope, backup } = req.body || {}
  if (!scope || !backup || !Array.isArray(backup.notes)) {
    return res.status(400).json({ error: 'INVALID_BACKUP_FORMAT' })
  }
  const colMap = new Map()
  const noteMap = new Map()
  let importedCols = 0
  let importedNotes = 0
  let importedAtts = 0

  for (const col of backup.collections || []) {
    const id = makeId('col')
    colMap.set(col.id, id)
    db.collections.push({ ...col, id, ownerType: scope.ownerType, ownerId: scope.ownerId })
    importedCols++
  }
  for (const note of backup.notes) {
    const id = makeId('note')
    noteMap.set(note.id, id)
    db.notes.push({
      ...note,
      id,
      ownerType: scope.ownerType,
      ownerId: scope.ownerId,
      collectionId: note.collectionId ? (colMap.get(note.collectionId) ?? null) : null,
    })
    importedNotes++
  }
  for (const ver of backup.versions || []) {
    const mapped = noteMap.get(ver.noteId)
    if (mapped) db.versions.push({ ...ver, id: makeId('ver'), noteId: mapped })
  }
  for (const att of backup.attachments || []) {
    const mapped = noteMap.get(att.noteId)
    if (!mapped) continue
    const key = makeId('file')
    const buf = Buffer.from(att.dataBase64 || '', 'base64')
    fs.writeFileSync(path.join(UPLOADS_DIR, key), buf)
    db.attachments.push({
      id: makeId('att'),
      noteId: mapped,
      name: att.name,
      mimeType: att.mimeType,
      size: buf.length,
      createdAt: att.createdAt || Date.now(),
      isAudio: Boolean(att.isAudio),
      storageKey: key,
    })
    importedAtts++
  }
  saveDb()
  res.json({ notes: importedNotes, collections: importedCols, attachments: importedAtts })
})

// Optionally serve the built Vite frontend from the same container
if (STATIC_DIR && fs.existsSync(STATIC_DIR)) {
  app.use(express.static(STATIC_DIR))
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(STATIC_DIR, 'index.html'))
  })
}

app.listen(PORT, () => {
  console.log(`aNote API server running on http://localhost:${PORT}`)
})
