import DOMPurify from 'dompurify'
import { marked } from 'marked'
import type { Note, NoteType } from '../types/notepad'
import { evaluateFormula, getPlainTextFromNote, parseSpreadsheet, parseTasks } from './noteHelpers'

function sanitizeFilename(title: string, fallback = 'nota'): string {
  const clean = (title || fallback)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return clean || fallback
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function noteToHtmlBody(note: Note): string {
  switch (note.noteType) {
    case 'richtext':
      return DOMPurify.sanitize(note.content || '')
    case 'markdown': {
      const rendered = marked.parse(note.content || '', { async: false }) as string
      return DOMPurify.sanitize(rendered)
    }
    case 'task': {
      const tasks = parseTasks(note.content)
      const items = tasks
        .map(
          (t) =>
            `<li style="margin:6px 0;${t.done ? 'text-decoration:line-through;color:#64748b;' : ''}">${t.done ? '☑' : '☐'} ${escapeHtml(t.text)}</li>`,
        )
        .join('')
      return `<ul style="list-style:none;padding-left:0;">${items}</ul>`
    }
    case 'spreadsheet': {
      const sheet = parseSpreadsheet(note.content)
      const head = sheet.columns
        .map((c) => `<th style="border:1px solid #cbd5e1;padding:6px 10px;background:#f1f5f9;">${escapeHtml(c)}</th>`)
        .join('')
      const body = sheet.rows
        .map(
          (row) =>
            `<tr>${row
              .map(
                (cell) =>
                  `<td style="border:1px solid #cbd5e1;padding:6px 10px;">${escapeHtml(evaluateFormula(cell, sheet.rows))}</td>`,
              )
              .join('')}</tr>`,
        )
        .join('')
      return `<table style="border-collapse:collapse;width:100%;"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`
    }
    case 'whiteboard':
      return note.content
        ? `<img src="${note.content}" alt="${escapeHtml(note.title)}" style="max-width:100%;border:1px solid #e2e8f0;" />`
        : '<p>(Quadro branco vazio)</p>'
    case 'plain':
    default:
      return `<pre style="white-space:pre-wrap;font-family:${note.monospace ? 'monospace' : 'inherit'};">${escapeHtml(note.content || '')}</pre>`
  }
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

export function exportNoteAsTxt(note: Note): void {
  const text = `${note.title || 'Nota sem título'}\n${'='.repeat(40)}\n\n${getPlainTextFromNote(note)}`
  triggerDownload(new Blob([text], { type: 'text/plain;charset=utf-8' }), `${sanitizeFilename(note.title)}.txt`)
}

export function exportNoteAsMarkdown(note: Note): void {
  const body =
    note.noteType === 'markdown' ? note.content : getPlainTextFromNote(note)
  const md = `# ${note.title || 'Nota sem título'}\n\n${body}`
  triggerDownload(new Blob([md], { type: 'text/markdown;charset=utf-8' }), `${sanitizeFilename(note.title)}.md`)
}

export function exportNoteAsHtml(note: Note): void {
  const html = `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(note.title || 'Nota')}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 800px; margin: 40px auto; padding: 0 24px; color: #1e293b; line-height: 1.65; }
  h1 { border-bottom: 1px solid #e2e8f0; padding-bottom: 12px; }
  pre { background: #f8fafc; padding: 14px; border-radius: 8px; overflow-x: auto; }
</style>
</head>
<body>
  <h1>${escapeHtml(note.title || 'Nota sem título')}</h1>
  ${noteToHtmlBody(note)}
</body>
</html>`
  triggerDownload(new Blob([html], { type: 'text/html;charset=utf-8' }), `${sanitizeFilename(note.title)}.html`)
}

export function exportNoteAsWord(note: Note): void {
  const docHtml = `<html xmlns:o="urn:schemas-microsoft-com:office:office"
xmlns:w="urn:schemas-microsoft-com:office:word"
xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"><title>${escapeHtml(note.title || 'Nota')}</title></head>
<body style="font-family:Calibri,Arial,sans-serif;font-size:11pt;line-height:1.5;">
  <h1>${escapeHtml(note.title || 'Nota sem título')}</h1>
  ${noteToHtmlBody(note)}
</body>
</html>`
  triggerDownload(
    new Blob(['\ufeff', docHtml], { type: 'application/msword;charset=utf-8' }),
    `${sanitizeFilename(note.title)}.doc`,
  )
}

export function exportNoteAsCsv(note: Note): void {
  const sheet = parseSpreadsheet(note.content)
  const esc = (val: string) => `"${val.replace(/"/g, '""')}"`
  const lines = [
    sheet.columns.map(esc).join(','),
    ...sheet.rows.map((row) => row.map(esc).join(',')),
  ]
  triggerDownload(
    new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' }),
    `${sanitizeFilename(note.title)}.csv`,
  )
}

export function printNoteAsPdf(note: Note): void {
  const win = window.open('', '_blank', 'width=900,height=720')
  if (!win) {
    window.print()
    return
  }
  win.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(note.title || 'Nota')}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 780px; margin: 32px auto; padding: 0 24px; color: #111827; line-height: 1.6; }
    h1 { font-size: 24px; margin-bottom: 18px; border-bottom: 1px solid #d1d5db; padding-bottom: 8px; }
    pre { white-space: pre-wrap; font-family: ui-monospace, monospace; background: #f8fafc; padding: 12px; border-radius: 6px; }
    table { border-collapse: collapse; width: 100%; }
    td, th { border: 1px solid #cbd5e1; padding: 6px 8px; }
    @media print { body { margin: 0; } }
  </style>
</head>
<body>
  <h1>${escapeHtml(note.title || 'Nota sem título')}</h1>
  ${noteToHtmlBody(note)}
</body>
</html>`)
  win.document.close()
  win.focus()
  setTimeout(() => {
    win.print()
  }, 250)
}

export async function parseImportedFile(
  file: File,
): Promise<{ title: string; noteType: NoteType; content: string }> {
  const name = file.name
  const baseTitle = name.replace(/\.[^.]+$/, '') || 'Nota Importada'
  const lower = name.toLowerCase()

  if (lower.endsWith('.csv')) {
    const text = await file.text()
    const parsedRows = parseCsv(text)
    if (parsedRows.length > 0) {
      const columns = parsedRows[0].map((c, idx) => c || String.fromCharCode(65 + idx))
      const rows = parsedRows.slice(1).map((r) => {
        const padded = [...r]
        while (padded.length < columns.length) padded.push('')
        return padded.slice(0, columns.length)
      })
      return {
        title: baseTitle,
        noteType: 'spreadsheet',
        content: JSON.stringify({ columns, rows: rows.length > 0 ? rows : [columns.map(() => '')] }),
      }
    }
  }

  if (lower.endsWith('.md') || lower.endsWith('.markdown')) {
    return { title: baseTitle, noteType: 'markdown', content: await file.text() }
  }

  if (lower.endsWith('.html') || lower.endsWith('.htm')) {
    const raw = await file.text()
    const doc = new DOMParser().parseFromString(raw, 'text/html')
    const bodyHtml = DOMPurify.sanitize(doc.body?.innerHTML || raw)
    return { title: baseTitle, noteType: 'richtext', content: bodyHtml }
  }

  if (lower.endsWith('.docx')) {
    const text = await extractDocxText(file)
    return { title: baseTitle, noteType: 'plain', content: text }
  }

  return { title: baseTitle, noteType: 'plain', content: await file.text() }
}

function parseCsv(csv: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  for (let i = 0; i < csv.length; i++) {
    const ch = csv[i]
    const next = csv[i + 1]
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        field += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === ',' || ch === ';') {
      row.push(field)
      field = ''
    } else if (ch === '\n' || (ch === '\r' && next === '\n')) {
      if (ch === '\r') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else {
      field += ch
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows
}

/**
 * Lightweight client-side DOCX XML extractor using browser DecompressionStream.
 */
async function extractDocxText(file: File): Promise<string> {
  try {
    const buf = new Uint8Array(await file.arrayBuffer())
    const view = new DataView(buf.buffer)
    let offset = 0
    while (offset + 30 < buf.length) {
      if (view.getUint32(offset, true) !== 0x04034b50) break
      const method = view.getUint16(offset + 8, true)
      const compSize = view.getUint32(offset + 18, true)
      const nameLen = view.getUint16(offset + 26, true)
      const extraLen = view.getUint16(offset + 28, true)
      const nameBytes = buf.subarray(offset + 30, offset + 30 + nameLen)
      const entryName = new TextDecoder().decode(nameBytes)
      const dataStart = offset + 30 + nameLen + extraLen
      const dataEnd = dataStart + compSize
      if (entryName === 'word/document.xml') {
        const entryData = buf.subarray(dataStart, dataEnd)
        let xmlBytes = entryData
        if (method === 8 && typeof DecompressionStream !== 'undefined') {
          const stream = new Blob([entryData as BlobPart])
            .stream()
            .pipeThrough(new DecompressionStream('deflate-raw'))
          xmlBytes = new Uint8Array(await new Response(stream).arrayBuffer())
        }
        const xml = new TextDecoder().decode(xmlBytes)
        const paragraphs = xml.split(/<\/w:p>/g).map((p) =>
          p
            .replace(/<w:tab\/>/g, '\t')
            .replace(/<w:br[^>]*\/>/g, '\n')
            .replace(/<[^>]+>/g, '')
            .replace(/&amp;/g, '&')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .trim(),
        )
        return paragraphs.filter(Boolean).join('\n\n')
      }
      if (compSize === 0) break
      offset = dataEnd
    }
  } catch {
    // Fallback if DOCX uses data descriptors
  }
  return `[Documento ${file.name} importado — para manter o arquivo original completo, use também o botão Anexar Arquivo.]`
}
