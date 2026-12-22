import { Circle, Download, Eraser, Highlighter, Minus, Paperclip, Pen, Square, Trash2, Undo2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { triggerDownload } from '../../services/exporters'
import { t } from '../../services/i18n'
import type { Locale } from '../../types/notepad'

interface WhiteboardEditorProps {
  noteId: string
  value: string
  locale: Locale
  onChange: (dataUrl: string) => void
  onAttachSnapshot?: (blob: Blob) => void
}

type DrawTool = 'pen' | 'highlighter' | 'line' | 'rect' | 'circle' | 'eraser'

const PALETTE = ['#171a1c', '#0f766e', '#2563eb', '#dc2626', '#d97706', '#16a34a']

export function WhiteboardEditor({
  noteId,
  value,
  locale,
  onChange,
  onAttachSnapshot,
}: WhiteboardEditorProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [tool, setTool] = useState<DrawTool>('pen')
  const [color, setColor] = useState('#171a1c')
  const [strokeWidth, setStrokeWidth] = useState(3)
  const [history, setHistory] = useState<string[]>([])
  const isDrawing = useRef(false)
  const startPt = useRef<{ x: number; y: number }>({ x: 0, y: 0 })
  const snapshotBeforeShape = useRef<ImageData | null>(null)
  const loadedNoteId = useRef<string>('')

  const fillWhite = (ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement) => {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    if (loadedNoteId.current === noteId && !value) return
    loadedNoteId.current = noteId
    fillWhite(ctx, canvas)

    if (value && value.startsWith('data:image')) {
      const img = new Image()
      img.onload = () => {
        fillWhite(ctx, canvas)
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      }
      img.src = value
    }
    setHistory([])
  }, [noteId, value])

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!
    const rect = canvas.getBoundingClientRect()
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    }
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    canvas.setPointerCapture(e.pointerId)
    isDrawing.current = true
    const pt = getPoint(e)
    startPt.current = pt
    setHistory((prev) => [...prev.slice(-19), canvas.toDataURL('image/png')])

    if (tool === 'line' || tool === 'rect' || tool === 'circle') {
      snapshotBeforeShape.current = ctx.getImageData(0, 0, canvas.width, canvas.height)
    } else {
      ctx.beginPath()
      ctx.moveTo(pt.x, pt.y)
    }
  }

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing.current) return
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const pt = getPoint(e)

    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    if (tool === 'pen' || tool === 'highlighter' || tool === 'eraser') {
      ctx.globalAlpha = tool === 'highlighter' ? 0.3 : 1
      ctx.strokeStyle = tool === 'eraser' ? '#ffffff' : color
      ctx.lineWidth = tool === 'highlighter' ? strokeWidth * 4 : tool === 'eraser' ? strokeWidth * 5 : strokeWidth
      ctx.lineTo(pt.x, pt.y)
      ctx.stroke()
      ctx.globalAlpha = 1
      return
    }

    if (snapshotBeforeShape.current) {
      ctx.putImageData(snapshotBeforeShape.current, 0, 0)
      ctx.strokeStyle = color
      ctx.lineWidth = strokeWidth
      ctx.beginPath()
      if (tool === 'line') {
        ctx.moveTo(startPt.current.x, startPt.current.y)
        ctx.lineTo(pt.x, pt.y)
      } else if (tool === 'rect') {
        ctx.rect(
          startPt.current.x,
          startPt.current.y,
          pt.x - startPt.current.x,
          pt.y - startPt.current.y,
        )
      } else if (tool === 'circle') {
        const rx = Math.abs(pt.x - startPt.current.x)
        const ry = Math.abs(pt.y - startPt.current.y)
        ctx.ellipse(startPt.current.x, startPt.current.y, rx, ry, 0, 0, Math.PI * 2)
      }
      ctx.stroke()
    }
  }

  const finishStroke = () => {
    if (!isDrawing.current) return
    isDrawing.current = false
    snapshotBeforeShape.current = null
    const canvas = canvasRef.current
    if (canvas) {
      onChange(canvas.toDataURL('image/png'))
    }
  }

  const handleUndo = () => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx || history.length === 0) return
    const prev = history[history.length - 1]
    setHistory((h) => h.slice(0, -1))
    const img = new Image()
    img.onload = () => {
      fillWhite(ctx, canvas)
      ctx.drawImage(img, 0, 0)
      onChange(prev)
    }
    img.src = prev
  }

  const handleClear = () => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    setHistory((h) => [...h.slice(-19), canvas.toDataURL('image/png')])
    fillWhite(ctx, canvas)
    onChange(canvas.toDataURL('image/png'))
  }

  const handleDownloadPng = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    canvas.toBlob((blob) => {
      if (blob) triggerDownload(blob, 'quadro-branco.png')
    }, 'image/png')
  }

  const handleAttachPng = () => {
    const canvas = canvasRef.current
    if (!canvas || !onAttachSnapshot) return
    canvas.toBlob((blob) => {
      if (blob) onAttachSnapshot(blob)
    }, 'image/png')
  }

  return (
    <div className="whiteboard-wrapper">
      <div className="editor-toolbar">
        <button type="button" className={`toolbar-btn ${tool === 'pen' ? 'active' : ''}`} title={t(locale, 'wbPen')} onClick={() => setTool('pen')}>
          <Pen size={15} />
        </button>
        <button type="button" className={`toolbar-btn ${tool === 'highlighter' ? 'active' : ''}`} title={t(locale, 'wbHighlighter')} onClick={() => setTool('highlighter')}>
          <Highlighter size={15} />
        </button>
        <button type="button" className={`toolbar-btn ${tool === 'line' ? 'active' : ''}`} title={t(locale, 'wbLine')} onClick={() => setTool('line')}>
          <Minus size={15} />
        </button>
        <button type="button" className={`toolbar-btn ${tool === 'rect' ? 'active' : ''}`} title={t(locale, 'wbRect')} onClick={() => setTool('rect')}>
          <Square size={15} />
        </button>
        <button type="button" className={`toolbar-btn ${tool === 'circle' ? 'active' : ''}`} title={t(locale, 'wbCircle')} onClick={() => setTool('circle')}>
          <Circle size={15} />
        </button>
        <button type="button" className={`toolbar-btn ${tool === 'eraser' ? 'active' : ''}`} title={t(locale, 'wbEraser')} onClick={() => setTool('eraser')}>
          <Eraser size={15} />
        </button>

        <span className="toolbar-sep" />
        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
          {PALETTE.map((swatch) => (
            <button
              key={swatch}
              type="button"
              className={`color-swatch ${color === swatch ? 'active' : ''}`}
              style={{ background: swatch }}
              onClick={() => setColor(swatch)}
              aria-label={`Cor ${swatch}`}
            />
          ))}
        </div>

        <span className="toolbar-sep" />
        <input
          type="range"
          min={1}
          max={14}
          value={strokeWidth}
          onChange={(e) => setStrokeWidth(Number(e.target.value))}
          style={{ width: 80, accentColor: 'var(--accent)' }}
          aria-label="Espessura do traço"
        />

        <span className="toolbar-sep" />
        <button type="button" className="toolbar-btn" title={t(locale, 'wbUndo')} disabled={history.length === 0} onClick={handleUndo}>
          <Undo2 size={15} />
        </button>
        <button type="button" className="toolbar-btn" title={t(locale, 'wbClear')} onClick={handleClear}>
          <Trash2 size={15} />
        </button>

        <div style={{ flex: 1 }} />
        <button type="button" className="btn btn-sm" onClick={handleDownloadPng}>
          <Download size={13} />
          {t(locale, 'wbSavePng')}
        </button>
        {onAttachSnapshot && (
          <button type="button" className="btn btn-soft btn-sm" onClick={handleAttachPng}>
            <Paperclip size={13} />
            {t(locale, 'wbAttachPng')}
          </button>
        )}
      </div>

      <div className="whiteboard-stage">
        <canvas
          ref={canvasRef}
          width={980}
          height={560}
          className="whiteboard-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
        />
      </div>
    </div>
  )
}
