-- Referência de schema SQL (PostgreSQL / SQLite / Supabase) para quando
-- você quiser evoluir o backend de arquivo JSON para um banco relacional.

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  last_active_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS collections (
  id TEXT PRIMARY KEY,
  owner_type TEXT NOT NULL CHECK (owner_type IN ('session', 'user')),
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  color TEXT NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_collections_owner ON collections (owner_type, owner_id);

CREATE TABLE IF NOT EXISTS notes (
  id TEXT PRIMARY KEY,
  short_id TEXT NOT NULL UNIQUE,
  owner_type TEXT NOT NULL CHECK (owner_type IN ('session', 'user')),
  owner_id TEXT NOT NULL,
  collection_id TEXT REFERENCES collections(id) ON DELETE SET NULL,
  title TEXT NOT NULL DEFAULT '',
  note_type TEXT NOT NULL DEFAULT 'plain',
  content TEXT NOT NULL DEFAULT '',
  monospace BOOLEAN NOT NULL DEFAULT FALSE,
  pinned BOOLEAN NOT NULL DEFAULT FALSE,
  permission TEXT NOT NULL DEFAULT 'private',
  read_password_hash TEXT,
  allow_guest_edit BOOLEAN NOT NULL DEFAULT FALSE,
  edit_password_hash TEXT,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notes_owner ON notes (owner_type, owner_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS note_versions (
  id TEXT PRIMARY KEY,
  note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  note_type TEXT NOT NULL,
  saved_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS attachments (
  id TEXT PRIMARY KEY,
  note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size BIGINT NOT NULL,
  is_audio BOOLEAN NOT NULL DEFAULT FALSE,
  storage_key TEXT NOT NULL, -- Caminho em disco ou chave no S3 / Cloudflare R2 / Cloud Storage
  created_at BIGINT NOT NULL
);
