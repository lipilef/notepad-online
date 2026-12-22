import { Download, Plus, Trash2, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { t } from '../../services/i18n'
import { evaluateFormula, parseSpreadsheet } from '../../services/noteHelpers'
import type { Locale, SpreadsheetData } from '../../types/notepad'

interface SpreadsheetEditorProps {
  value: string
  locale: Locale
  onChange: (serialized: string) => void
  onExportCsv: () => void
}

function indexToColLetter(idx: number): string {
  let result = ''
  let n = idx
  while (n >= 0) {
    result = String.fromCharCode((n % 26) + 65) + result
    n = Math.floor(n / 26) - 1
  }
  return result
}

export function SpreadsheetEditor({
  value,
  locale,
  onChange,
  onExportCsv,
}: SpreadsheetEditorProps) {
  const sheet = parseSpreadsheet(value)
  const [focusedCell, setFocusedCell] = useState<string | null>(null)
  const csvInputRef = useRef<HTMLInputElement>(null)

  const commit = (next: SpreadsheetData) => {
    onChange(JSON.stringify(next))
  }

  const updateColumn = (colIdx: number, name: string) => {
    const columns = [...sheet.columns]
    columns[colIdx] = name
    commit({ ...sheet, columns })
  }

  const updateCell = (rowIdx: number, colIdx: number, val: string) => {
    const rows = sheet.rows.map((r, ri) =>
      ri === rowIdx ? r.map((c, ci) => (ci === colIdx ? val : c)) : r,
    )
    commit({ ...sheet, rows })
  }

  const addRow = () => {
    commit({ ...sheet, rows: [...sheet.rows, sheet.columns.map(() => '')] })
  }

  const addColumn = () => {
    const nextLetter = indexToColLetter(sheet.columns.length)
    commit({
      columns: [...sheet.columns, nextLetter],
      rows: sheet.rows.map((r) => [...r, '']),
    })
  }

  const removeRow = (rowIdx: number) => {
    if (sheet.rows.length <= 1) return
    commit({ ...sheet, rows: sheet.rows.filter((_, i) => i !== rowIdx) })
  }

  const handleCsvUpload = async (file: File) => {
    const text = await file.text()
    const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0)
    if (lines.length === 0) return
    const sep = lines[0].includes(';') && !lines[0].includes(',') ? ';' : ','
    const parsed = lines.map((line) => line.split(sep).map((cell) => cell.replace(/^"|"$/g, '').trim()))
    const maxCols = Math.max(...parsed.map((r) => r.length), 1)
    const columns = parsed[0].map((c, idx) => c || indexToColLetter(idx))
    while (columns.length < maxCols) columns.push(indexToColLetter(columns.length))
    const rows = parsed.slice(1).map((r) => {
      const padded = [...r]
      while (padded.length < maxCols) padded.push('')
      return padded
    })
    commit({ columns, rows: rows.length > 0 ? rows : [columns.map(() => '')] })
  }

  return (
    <div className="sheet-wrapper">
      <div className="editor-toolbar">
        <button type="button" className="btn btn-sm" onClick={addRow}>
          <Plus size={13} />
          {t(locale, 'addRow')}
        </button>
        <button type="button" className="btn btn-sm" onClick={addColumn}>
          <Plus size={13} />
          {t(locale, 'addColumn')}
        </button>
        <button type="button" className="btn btn-sm" onClick={onExportCsv}>
          <Download size={13} />
          {t(locale, 'exportCsv')}
        </button>
        <button type="button" className="btn btn-sm" onClick={() => csvInputRef.current?.click()}>
          <Upload size={13} />
          {t(locale, 'importCsv')}
        </button>
        <input
          ref={csvInputRef}
          type="file"
          accept=".csv,text/csv"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) void handleCsvUpload(file)
            e.target.value = ''
          }}
        />
        <span style={{ marginLeft: 'auto', fontSize: 12, color: 'var(--text-muted)' }}>
          {t(locale, 'spreadsheetHint')}
        </span>
      </div>

      <div className="sheet-scroll">
        <table className="sheet-table">
          <thead>
            <tr>
              <th className="sheet-row-num">#</th>
              {sheet.columns.map((col, ci) => (
                <th key={ci}>
                  <input
                    type="text"
                    className="sheet-cell-input sheet-header-input"
                    value={col}
                    onChange={(e) => updateColumn(ci, e.target.value)}
                    aria-label={`Column ${ci + 1}`}
                  />
                </th>
              ))}
              <th className="sheet-row-num" />
            </tr>
          </thead>
          <tbody>
            {sheet.rows.map((row, ri) => (
              <tr key={ri}>
                <td className="sheet-row-num">{ri + 1}</td>
                {sheet.columns.map((_, ci) => {
                  const key = `${ri}:${ci}`
                  const raw = row[ci] ?? ''
                  const isFocused = focusedCell === key
                  const display = isFocused ? raw : evaluateFormula(raw, sheet.rows)
                  return (
                    <td key={ci}>
                      <input
                        type="text"
                        className="sheet-cell-input"
                        value={display}
                        onFocus={() => setFocusedCell(key)}
                        onBlur={() => setFocusedCell(null)}
                        onChange={(e) => updateCell(ri, ci, e.target.value)}
                        aria-label={`Cell ${indexToColLetter(ci)}${ri + 1}`}
                      />
                    </td>
                  )
                })}
                <td className="sheet-row-num">
                  <button
                    type="button"
                    className="btn btn-ghost btn-icon"
                    onClick={() => removeRow(ri)}
                    disabled={sheet.rows.length <= 1}
                    title={t(locale, 'delete')}
                  >
                    <Trash2 size={13} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
