import DOMPurify from 'dompurify'
import { Bold, Code, Columns2, Eye, Heading2, Italic, Link as LinkIcon, List, PenLine, Quote } from 'lucide-react'
import { marked } from 'marked'
import { useMemo, useRef, useState } from 'react'
import { t } from '../../services/i18n'
import type { Locale } from '../../types/notepad'

interface MarkdownEditorProps {
  value: string
  locale: Locale
  placeholder: string
  onChange: (value: string) => void
}

type MdViewMode = 'edit' | 'split' | 'preview'

export function MarkdownEditor({ value, locale, placeholder, onChange }: MarkdownEditorProps) {
  const [mode, setMode] = useState<MdViewMode>('split')
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  const renderedHtml = useMemo(() => {
    const raw = marked.parse(value || '', { async: false }) as string
    return DOMPurify.sanitize(raw)
  }, [value])

  const wrapSelection = (before: string, after = '') => {
    const el = textareaRef.current
    if (!el) return
    const start = el.selectionStart
    const end = el.selectionEnd
    const selected = value.slice(start, end)
    const next = `${value.slice(0, start)}${before}${selected || 'texto'}${after}${value.slice(end)}`
    onChange(next)
    requestAnimationFrame(() => {
      el.focus()
      const cursorStart = start + before.length
      const cursorEnd = cursorStart + (selected || 'texto').length
      el.setSelectionRange(cursorStart, cursorEnd)
    })
  }

  return (
    <div className="editor-body">
      <div className="editor-toolbar">
        <button type="button" className="toolbar-btn" title="Título" onClick={() => wrapSelection('## ', '')}>
          <Heading2 size={15} />
        </button>
        <button type="button" className="toolbar-btn" title="Negrito" onClick={() => wrapSelection('**', '**')}>
          <Bold size={15} />
        </button>
        <button type="button" className="toolbar-btn" title="Itálico" onClick={() => wrapSelection('_', '_')}>
          <Italic size={15} />
        </button>
        <button type="button" className="toolbar-btn" title="Lista" onClick={() => wrapSelection('- ', '')}>
          <List size={15} />
        </button>
        <button type="button" className="toolbar-btn" title="Citação" onClick={() => wrapSelection('> ', '')}>
          <Quote size={15} />
        </button>
        <button type="button" className="toolbar-btn" title="Código" onClick={() => wrapSelection('```\n', '\n```')}>
          <Code size={15} />
        </button>
        <button type="button" className="toolbar-btn" title="Link" onClick={() => wrapSelection('[', '](https://)')}>
          <LinkIcon size={15} />
        </button>
        <div style={{ flex: 1 }} />
        <div className="type-tabs">
          <button
            type="button"
            className={`type-tab ${mode === 'edit' ? 'active' : ''}`}
            onClick={() => setMode('edit')}
          >
            <PenLine size={13} />
            {t(locale, 'mdEdit')}
          </button>
          <button
            type="button"
            className={`type-tab ${mode === 'split' ? 'active' : ''}`}
            onClick={() => setMode('split')}
          >
            <Columns2 size={13} />
            {t(locale, 'mdSplit')}
          </button>
          <button
            type="button"
            className={`type-tab ${mode === 'preview' ? 'active' : ''}`}
            onClick={() => setMode('preview')}
          >
            <Eye size={13} />
            {t(locale, 'mdPreview')}
          </button>
        </div>
      </div>

      <div className={`markdown-workspace ${mode === 'split' ? 'split' : ''}`}>
        {mode !== 'preview' && (
          <textarea
            ref={textareaRef}
            id="markdown-editor-textarea"
            className="markdown-source"
            value={value}
            placeholder={placeholder}
            onChange={(e) => onChange(e.target.value)}
          />
        )}
        {mode !== 'edit' && (
          <div
            className="markdown-preview"
            dangerouslySetInnerHTML={{ __html: renderedHtml }}
          />
        )}
      </div>
    </div>
  )
}
