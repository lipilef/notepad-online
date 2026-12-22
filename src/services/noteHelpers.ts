import type { Note, NoteType, SpreadsheetData, TaskItem } from '../types/notepad'

export function parseTasks(content: string): TaskItem[] {
  try {
    const parsed = JSON.parse(content)
    if (Array.isArray(parsed)) {
      return parsed.map((item, idx) => ({
        id: String(item.id || `task_${idx}`),
        text: String(item.text ?? ''),
        done: Boolean(item.done),
      }))
    }
  } catch {
    // Convert plain text lines into checklist items
  }
  const lines = content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  return lines.map((line, idx) => {
    const checked = /^\[[xX]\]\s*/.test(line)
    const clean = line.replace(/^(\[[ xX]\]|[-*])\s*/, '')
    return { id: `task_${Date.now()}_${idx}`, text: clean, done: checked }
  })
}

export function parseSpreadsheet(content: string): SpreadsheetData {
  try {
    const parsed = JSON.parse(content)
    if (parsed && Array.isArray(parsed.columns) && Array.isArray(parsed.rows)) {
      return parsed as SpreadsheetData
    }
  } catch {
    // Fallback to empty 5x4 grid
  }
  return {
    columns: ['A', 'B', 'C', 'D'],
    rows: [
      ['', '', '', ''],
      ['', '', '', ''],
      ['', '', '', ''],
      ['', '', '', ''],
      ['', '', '', ''],
    ],
  }
}

export function getDefaultContentForType(type: NoteType): string {
  switch (type) {
    case 'task':
      return JSON.stringify([])
    case 'spreadsheet':
      return JSON.stringify(parseSpreadsheet(''))
    case 'whiteboard':
      return ''
    case 'richtext':
      return ''
    case 'markdown':
      return ''
    case 'plain':
    default:
      return ''
  }
}

export function stripHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  return doc.body.textContent ?? ''
}

export function getPlainTextFromNote(note: Pick<Note, 'noteType' | 'content'>): string {
  if (!note.content) return ''
  switch (note.noteType) {
    case 'richtext':
      return stripHtml(note.content).trim()
    case 'task': {
      const items = parseTasks(note.content)
      return items.map((item) => `[${item.done ? 'x' : ' '}] ${item.text}`).join('\n')
    }
    case 'spreadsheet': {
      const sheet = parseSpreadsheet(note.content)
      const header = sheet.columns.join('\t')
      const rows = sheet.rows.map((r) => r.join('\t')).join('\n')
      return `${header}\n${rows}`
    }
    case 'whiteboard':
      return note.content ? '[Desenho no Quadro Branco]' : ''
    default:
      return note.content
  }
}

export function getNoteSnippet(note: Note): string {
  const text = getPlainTextFromNote(note).replace(/\s+/g, ' ').trim()
  if (!text) return '—'
  return text.length > 90 ? `${text.slice(0, 90)}…` : text
}

export function getTextStats(note: Pick<Note, 'noteType' | 'content'>): {
  words: number
  chars: number
  lines: number
} {
  const plain = getPlainTextFromNote(note)
  const trimmed = plain.trim()
  const words = trimmed ? trimmed.split(/\s+/).length : 0
  const chars = plain.length
  const lines = plain ? plain.split(/\r?\n/).length : 0
  return { words, chars, lines }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

export function formatRelativeDate(timestamp: number, locale: 'pt-BR' | 'en'): string {
  const diffSec = Math.floor((Date.now() - timestamp) / 1000)
  if (diffSec < 60) return locale === 'pt-BR' ? 'agora' : 'just now'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return locale === 'pt-BR' ? `${diffMin} min` : `${diffMin}m ago`
  const diffHour = Math.floor(diffMin / 60)
  if (diffHour < 24) return locale === 'pt-BR' ? `${diffHour} h` : `${diffHour}h ago`
  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestamp))
}

export function evaluateFormula(expr: string, rows: string[][]): string {
  const trimmed = expr.trim()
  if (!trimmed.startsWith('=')) return expr
  const upper = trimmed.slice(1).toUpperCase().trim()

  const colToIndex = (letters: string): number => {
    let idx = 0
    for (let i = 0; i < letters.length; i++) {
      idx = idx * 26 + (letters.charCodeAt(i) - 64)
    }
    return idx - 1
  }

  const getCellNumber = (colStr: string, rowStr: string): number => {
    const c = colToIndex(colStr)
    const r = Number.parseInt(rowStr, 10) - 1
    if (r < 0 || r >= rows.length || c < 0 || c >= (rows[r]?.length ?? 0)) return 0
    const raw = rows[r][c]?.trim() ?? ''
    if (raw.startsWith('=')) return 0
    const num = Number.parseFloat(raw.replace(',', '.'))
    return Number.isFinite(num) ? num : 0
  }

  const rangeMatch = upper.match(/^(SUM|AVG|MIN|MAX|COUNT)\(([A-Z]+)(\d+):([A-Z]+)(\d+)\)$/)
  if (rangeMatch) {
    const [, fn, c1, r1, c2, r2] = rangeMatch
    const startC = Math.min(colToIndex(c1), colToIndex(c2))
    const endC = Math.max(colToIndex(c1), colToIndex(c2))
    const startR = Math.min(Number.parseInt(r1, 10) - 1, Number.parseInt(r2, 10) - 1)
    const endR = Math.max(Number.parseInt(r1, 10) - 1, Number.parseInt(r2, 10) - 1)
    const values: number[] = []
    for (let r = startR; r <= endR; r++) {
      for (let c = startC; c <= endC; c++) {
        const raw = rows[r]?.[c]?.trim() ?? ''
        if (!raw || raw.startsWith('=')) continue
        const n = Number.parseFloat(raw.replace(',', '.'))
        if (Number.isFinite(n)) values.push(n)
      }
    }
    if (fn === 'COUNT') return String(values.length)
    if (values.length === 0) return '0'
    if (fn === 'SUM') return String(Number(values.reduce((a, b) => a + b, 0).toFixed(4)))
    if (fn === 'AVG') return String(Number((values.reduce((a, b) => a + b, 0) / values.length).toFixed(4)))
    if (fn === 'MIN') return String(Math.min(...values))
    if (fn === 'MAX') return String(Math.max(...values))
  }

  // Simple cell arithmetic like =A1+B1
  const replaced = upper.replace(/([A-Z]+)(\d+)/g, (_, c, r) => String(getCellNumber(c, r)))
  if (/^[0-9+\-*/().\s]+$/.test(replaced)) {
    try {
      const result = Function(`"use strict"; return (${replaced})`)()
      if (typeof result === 'number' && Number.isFinite(result)) {
        return String(Number(result.toFixed(4)))
      }
    } catch {
      return '#ERR'
    }
  }
  return '#ERR'
}
