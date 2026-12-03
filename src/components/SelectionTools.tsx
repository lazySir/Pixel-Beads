import { useEffect, useState } from 'react'
import { Copy, Scissors, ClipboardPaste, Trash2, Check, X } from 'lucide-react'
import type { useSelectionEditor } from '../hooks/useSelectionEditor'

function PositionInput({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  onChange: (value: number) => void
}) {
  const [draft, setDraft] = useState(String(value))
  useEffect(() => setDraft(String(value)), [value])
  const apply = () => {
    const parsed = Number(draft)
    const next =
      draft.trim() && Number.isFinite(parsed)
        ? Math.max(min, Math.min(max, Math.round(parsed)))
        : value
    setDraft(String(next))
    onChange(next)
  }
  return (
    <label>
      {label}
      <input
        aria-label={label}
        type="number"
        step="1"
        min={min}
        max={max}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={apply}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            apply()
          }
        }}
      />
    </label>
  )
}

export function SelectionTools({
  editor,
  width,
  height,
  onPasteStart,
}: {
  editor: ReturnType<typeof useSelectionEditor>
  width: number
  height: number
  onPasteStart: () => void
}) {
  const e = editor
  return (
    <div className="selection-tools" aria-label="选区编辑">
      <div className="selection-actions">
        <button
          className="text-button"
          disabled={!e.selection || e.pasting}
          onClick={() => e.copy()}
        >
          <Copy size={14} />
          复制选区
        </button>
        <button
          className="text-button"
          disabled={!e.selection || e.pasting}
          onClick={() => e.copy(true)}
        >
          <Scissors size={14} />
          剪切选区
        </button>
        <button className="text-button" disabled={!e.selection || e.pasting} onClick={e.remove}>
          <Trash2 size={14} />
          删除选区
        </button>
        <button className="text-button" disabled={!e.clipboard || e.pasting} onClick={onPasteStart}>
          <ClipboardPaste size={14} />
          粘贴选区
        </button>
        {!e.pasting && e.selection && (
          <button className="text-button" onClick={() => e.setSelection(null)}>
            <X size={14} />
            取消选区
          </button>
        )}
      </div>
      <p data-testid="selection-status" role="status">
        {e.pasting
          ? `待粘贴 ${e.clipboard!.width} × ${e.clipboard!.height} 格 · 点击画布定位，确认后才写入`
          : e.selection
            ? `已选 ${e.selection.width} × ${e.selection.height} 格 · 第 ${e.selection.y + 1} 行，第 ${e.selection.x + 1} 列`
            : '拖动框选；键盘可用 Shift + 方向键扩展选区。'}
      </p>
      {e.pasting && (
        <>
          <div className="paste-position">
            <PositionInput
              label="粘贴起始列"
              value={e.origin.x + 1}
              min={2 - e.clipboard!.width}
              max={width}
              onChange={(value) => e.position(value - 1, e.origin.y)}
            />
            <PositionInput
              label="粘贴起始行"
              value={e.origin.y + 1}
              min={2 - e.clipboard!.height}
              max={height}
              onChange={(value) => e.position(e.origin.x, value - 1)}
            />
            <label className="paste-transparent">
              <input
                type="checkbox"
                checked={e.pasteMode === 'replace'}
                onChange={(event) => e.setPasteMode(event.target.checked ? 'replace' : 'overlay')}
              />
              透明格覆盖目标
            </label>
          </div>
          <p className="form-note">
            {e.pasteMode === 'overlay' ? '透明格不改变原图。' : '透明格会擦除目标格。'}
            方向键移动位置，Enter 确认，Esc 取消。取消粘贴不会恢复已剪切的内容，可用撤销恢复。
          </p>
          {e.preview?.ok && e.preview.clipped > 0 && (
            <p className="form-note">超出画布的 {e.preview.clipped} 格不会写入。</p>
          )}
          {e.preview && !e.preview.ok && <p role="alert">{e.preview.error}</p>}
          <div className="selection-actions">
            <button
              className="button primary"
              disabled={!e.preview?.ok || !e.preview.rect}
              onClick={e.commit}
            >
              <Check size={14} />
              确认粘贴
            </button>
            <button className="button secondary" onClick={e.cancel}>
              <X size={14} />
              取消粘贴
            </button>
          </div>
        </>
      )}
    </div>
  )
}
