import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Code,
  Heading1,
  Heading2,
  Image as ImageIcon,
  Italic,
  Link as LinkIcon,
  List,
  ListOrdered,
  Quote,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  Table,
  Underline,
  Undo2,
} from 'lucide-react'
import { useEffect, useRef } from 'react'

interface RichTextEditorProps {
  noteId: string
  value: string
  placeholder: string
  onChange: (html: string) => void
  onPasteFiles?: (files: File[]) => void
}

export function RichTextEditor({
  noteId,
  value,
  placeholder,
  onChange,
  onPasteFiles,
}: RichTextEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null)
  const lastNoteId = useRef<string>('')

  useEffect(() => {
    const el = editorRef.current
    if (!el) return
    if (lastNoteId.current !== noteId || el.innerHTML !== value) {
      el.innerHTML = value || ''
      lastNoteId.current = noteId
    }
  }, [noteId, value])

  const runCmd = (command: string, arg?: string) => {
    editorRef.current?.focus()
    document.execCommand(command, false, arg)
    if (editorRef.current) {
      onChange(editorRef.current.innerHTML)
    }
  }

  const insertLink = () => {
    const url = window.prompt('URL do link (https://...):', 'https://')
    if (url && url.trim()) {
      runCmd('createLink', url.trim())
    }
  }

  const insertImage = () => {
    const url = window.prompt('URL da imagem (ou use o botão Anexar Arquivo abaixo):', 'https://')
    if (url && url.trim()) {
      runCmd('insertImage', url.trim())
    }
  }

  const insertTable = () => {
    const html = `<table><thead><tr><th>Coluna 1</th><th>Coluna 2</th><th>Coluna 3</th></tr></thead><tbody><tr><td>Dado 1</td><td>Dado 2</td><td>Dado 3</td></tr><tr><td>&nbsp;</td><td>&nbsp;</td><td>&nbsp;</td></tr></tbody></table><p><br></p>`
    runCmd('insertHTML', html)
  }

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (!onPasteFiles) return
    const files: File[] = []
    for (const item of Array.from(e.clipboardData.items)) {
      if (item.kind === 'file') {
        const f = item.getAsFile()
        if (f) files.push(f)
      }
    }
    if (files.length > 0) {
      e.preventDefault()
      onPasteFiles(files)
    }
  }

  return (
    <div className="editor-body">
      <div className="editor-toolbar" role="toolbar" aria-label="Formatação de texto rico">
        <button type="button" className="toolbar-btn" title="Desfazer" onClick={() => runCmd('undo')}>
          <Undo2 size={15} />
        </button>
        <button type="button" className="toolbar-btn" title="Refazer" onClick={() => runCmd('redo')}>
          <Redo2 size={15} />
        </button>
        <span className="toolbar-sep" />
        <button type="button" className="toolbar-btn" title="Título 1" onClick={() => runCmd('formatBlock', 'H1')}>
          <Heading1 size={15} />
        </button>
        <button type="button" className="toolbar-btn" title="Título 2" onClick={() => runCmd('formatBlock', 'H2')}>
          <Heading2 size={15} />
        </button>
        <button type="button" className="toolbar-btn" title="Parágrafo" onClick={() => runCmd('formatBlock', 'P')}>
          P
        </button>
        <span className="toolbar-sep" />
        <button type="button" className="toolbar-btn" title="Negrito (Ctrl+B)" onClick={() => runCmd('bold')}>
          <Bold size={15} />
        </button>
        <button type="button" className="toolbar-btn" title="Itálico (Ctrl+I)" onClick={() => runCmd('italic')}>
          <Italic size={15} />
        </button>
        <button type="button" className="toolbar-btn" title="Sublinhado (Ctrl+U)" onClick={() => runCmd('underline')}>
          <Underline size={15} />
        </button>
        <button type="button" className="toolbar-btn" title="Tachado" onClick={() => runCmd('strikeThrough')}>
          <Strikethrough size={15} />
        </button>
        <span className="toolbar-sep" />
        <button type="button" className="toolbar-btn" title="Lista com marcadores" onClick={() => runCmd('insertUnorderedList')}>
          <List size={15} />
        </button>
        <button type="button" className="toolbar-btn" title="Lista numerada" onClick={() => runCmd('insertOrderedList')}>
          <ListOrdered size={15} />
        </button>
        <button type="button" className="toolbar-btn" title="Citação" onClick={() => runCmd('formatBlock', 'BLOCKQUOTE')}>
          <Quote size={15} />
        </button>
        <button type="button" className="toolbar-btn" title="Bloco de código" onClick={() => runCmd('formatBlock', 'PRE')}>
          <Code size={15} />
        </button>
        <span className="toolbar-sep" />
        <button type="button" className="toolbar-btn" title="Alinhar à esquerda" onClick={() => runCmd('justifyLeft')}>
          <AlignLeft size={15} />
        </button>
        <button type="button" className="toolbar-btn" title="Centralizar" onClick={() => runCmd('justifyCenter')}>
          <AlignCenter size={15} />
        </button>
        <button type="button" className="toolbar-btn" title="Alinhar à direita" onClick={() => runCmd('justifyRight')}>
          <AlignRight size={15} />
        </button>
        <span className="toolbar-sep" />
        <button type="button" className="toolbar-btn" title="Inserir link" onClick={insertLink}>
          <LinkIcon size={15} />
        </button>
        <button type="button" className="toolbar-btn" title="Inserir imagem por URL" onClick={insertImage}>
          <ImageIcon size={15} />
        </button>
        <button type="button" className="toolbar-btn" title="Inserir tabela" onClick={insertTable}>
          <Table size={15} />
        </button>
        <button type="button" className="toolbar-btn" title="Limpar formatação" onClick={() => runCmd('removeFormat')}>
          <RemoveFormatting size={15} />
        </button>
      </div>
      <div
        ref={editorRef}
        id="richtext-editor-surface"
        className="richtext-editable"
        contentEditable
        suppressContentEditableWarning
        data-placeholder={placeholder}
        onInput={(e) => onChange(e.currentTarget.innerHTML)}
        onPaste={handlePaste}
      />
    </div>
  )
}
