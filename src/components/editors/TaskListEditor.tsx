import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { generateId } from '../../services/crypto'
import { t } from '../../services/i18n'
import { parseTasks } from '../../services/noteHelpers'
import type { Locale, TaskItem } from '../../types/notepad'

interface TaskListEditorProps {
  value: string
  locale: Locale
  onChange: (serialized: string) => void
}

export function TaskListEditor({ value, locale, onChange }: TaskListEditorProps) {
  const [draft, setDraft] = useState('')
  const items = parseTasks(value)

  const commit = (next: TaskItem[]) => {
    onChange(JSON.stringify(next))
  }

  const addTask = () => {
    const clean = draft.trim()
    if (!clean) return
    commit([...items, { id: generateId('tsk'), text: clean, done: false }])
    setDraft('')
  }

  const toggleTask = (id: string) => {
    commit(items.map((item) => (item.id === id ? { ...item, done: !item.done } : item)))
  }

  const updateText = (id: string, text: string) => {
    commit(items.map((item) => (item.id === id ? { ...item, text } : item)))
  }

  const removeTask = (id: string) => {
    commit(items.filter((item) => item.id !== id))
  }

  const moveTask = (index: number, direction: -1 | 1) => {
    const target = index + direction
    if (target < 0 || target >= items.length) return
    const copy = [...items]
    const [moved] = copy.splice(index, 1)
    copy.splice(target, 0, moved)
    commit(copy)
  }

  const clearCompleted = () => {
    commit(items.filter((i) => !i.done))
  }

  const completed = items.filter((i) => i.done).length
  const pct = items.length > 0 ? Math.round((completed / items.length) * 100) : 0

  return (
    <div className="task-editor">
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 8,
          fontSize: 13,
          color: 'var(--text-secondary)',
        }}
      >
        <span>
          {completed} / {items.length} {t(locale, 'completedCount')} ({pct}%)
        </span>
        {completed > 0 && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={clearCompleted}>
            {t(locale, 'clearCompleted')}
          </button>
        )}
      </div>

      <div className="task-progress-bar">
        <div className="task-progress-fill" style={{ width: `${pct}%` }} />
      </div>

      <div className="task-input-row">
        <input
          id="new-task-input"
          type="text"
          value={draft}
          placeholder={t(locale, 'addTaskPlaceholder')}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              addTask()
            }
          }}
        />
        <button type="button" className="btn btn-primary" onClick={addTask}>
          <Plus size={15} />
          {t(locale, 'addTask')}
        </button>
      </div>

      <div className="task-items">
        {items.map((item, idx) => (
          <div key={item.id} className={`task-row ${item.done ? 'done' : ''}`}>
            <input
              type="checkbox"
              checked={item.done}
              onChange={() => toggleTask(item.id)}
              aria-label={item.text}
            />
            <input
              type="text"
              className="task-text-input"
              value={item.text}
              onChange={(e) => updateText(item.id, e.target.value)}
            />
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              disabled={idx === 0}
              onClick={() => moveTask(idx, -1)}
              title="Subir"
            >
              <ArrowUp size={14} />
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              disabled={idx === items.length - 1}
              onClick={() => moveTask(idx, 1)}
              title="Descer"
            >
              <ArrowDown size={14} />
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              onClick={() => removeTask(item.id)}
              title={t(locale, 'delete')}
            >
              <Trash2 size={14} />
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}
