const textEncoder = new TextEncoder()
const textDecoder = new TextDecoder()

export function generateId(prefix = ''): string {
  const bytes = new Uint8Array(12)
  crypto.getRandomValues(bytes)
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return prefix ? `${prefix}_${hex}` : hex
}

export function generateShortId(length = 8): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789'
  const bytes = new Uint8Array(length)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('')
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = ''
  const chunkSize = 0x8000
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize))
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function base64UrlToBytes(base64Url: string): Uint8Array {
  const padded = base64Url
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(base64Url.length / 4) * 4, '=')
  const binary = atob(padded)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i)
  }
  return out
}

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : ''
      const commaIdx = result.indexOf(',')
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result)
    }
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read blob'))
    reader.readAsDataURL(blob)
  })
}

export function base64ToBlob(base64: string, mimeType: string): Blob {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new Blob([bytes], { type: mimeType || 'application/octet-stream' })
}

async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits', 'deriveKey'],
  )
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: 120000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt'],
  )
}

export async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(16)
  crypto.getRandomValues(salt)
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: 120000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256,
  )
  return `pbkdf2$${bytesToBase64Url(salt)}$${bytesToBase64Url(new Uint8Array(derived))}`
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split('$')
  if (parts.length !== 3 || parts[0] !== 'pbkdf2') return false
  const salt = base64UrlToBytes(parts[1])
  const expected = parts[2]
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  const derived = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: 120000,
      hash: 'SHA-256',
    },
    keyMaterial,
    256,
  )
  const actual = bytesToBase64Url(new Uint8Array(derived))
  return actual === expected
}

async function compressBytes(input: Uint8Array): Promise<{ compressed: boolean; data: Uint8Array }> {
  if (typeof CompressionStream === 'undefined') {
    return { compressed: false, data: input }
  }
  try {
    const stream = new Blob([input as BlobPart])
      .stream()
      .pipeThrough(new CompressionStream('deflate-raw'))
    const buf = await new Response(stream).arrayBuffer()
    return { compressed: true, data: new Uint8Array(buf) }
  } catch {
    return { compressed: false, data: input }
  }
}

async function decompressBytes(input: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([input as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'))
  const buf = await new Response(stream).arrayBuffer()
  return new Uint8Array(buf)
}

export async function encodePublicShare(jsonText: string): Promise<string> {
  const raw = textEncoder.encode(jsonText)
  const { compressed, data } = await compressBytes(raw)
  return `${compressed ? 'z' : 'u'}.${bytesToBase64Url(data)}`
}

export async function decodePublicShare(token: string): Promise<string> {
  const dot = token.indexOf('.')
  if (dot < 0) throw new Error('Invalid share token')
  const mode = token.slice(0, dot)
  const bytes = base64UrlToBytes(token.slice(dot + 1))
  if (mode === 'z') {
    const plain = await decompressBytes(bytes)
    return textDecoder.decode(plain)
  }
  if (mode === 'u') {
    return textDecoder.decode(bytes)
  }
  throw new Error('Unsupported share token format')
}

export async function encodeEncryptedShare(jsonText: string, password: string): Promise<string> {
  const raw = textEncoder.encode(jsonText)
  const { compressed, data } = await compressBytes(raw)
  const salt = new Uint8Array(16)
  const iv = new Uint8Array(12)
  crypto.getRandomValues(salt)
  crypto.getRandomValues(iv)
  const key = await deriveKey(password, salt)
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    data as BufferSource,
  )
  const mode = compressed ? 'ez' : 'eu'
  return `${mode}.${bytesToBase64Url(salt)}.${bytesToBase64Url(iv)}.${bytesToBase64Url(new Uint8Array(cipher))}`
}

export async function decodeEncryptedShare(token: string, password: string): Promise<string> {
  const parts = token.split('.')
  if (parts.length !== 4) throw new Error('Invalid encrypted share token')
  const [mode, saltStr, ivStr, cipherStr] = parts
  const salt = base64UrlToBytes(saltStr)
  const iv = base64UrlToBytes(ivStr)
  const cipher = base64UrlToBytes(cipherStr)
  const key = await deriveKey(password, salt)
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    cipher as BufferSource,
  )
  const bytes = new Uint8Array(decrypted)
  if (mode === 'ez') {
    const plain = await decompressBytes(bytes)
    return textDecoder.decode(plain)
  }
  return textDecoder.decode(bytes)
}

export function isEncryptedShareToken(token: string): boolean {
  return token.startsWith('ez.') || token.startsWith('eu.')
}
