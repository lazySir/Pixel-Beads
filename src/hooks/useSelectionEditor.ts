import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Pattern, Project } from '../types'
import {
  copySelection,
  deleteSelection,
  pasteSelection,
  type PasteMode,
  type SelectionClipboard,
  type SelectionRect,
} from '../core/selection'

export function useSelectionEditor(
  project: Project,
  change: (pattern: Pattern, paletteId?: string) => void,
  notice: (message: string) => void,
) {
  const [selection, setSelection] = useState<SelectionRect | null>(null)
  const [clipboard, setClipboard] = useState<SelectionClipboard | null>(null)
  const [pasting, setPasting] = useState(false)
  const [origin, setOrigin] = useState({ x: 0, y: 0 })
  const [pasteMode, setPasteMode] = useState<PasteMode>('overlay')
  useEffect(() => {
    setSelection(null)
  }, [project.id, project.width, project.height])
  useEffect(() => {
    setPasting(false)
  }, [project])
  const preview = useMemo(
    () =>
      pasting && clipboard
        ? pasteSelection(project, clipboard, origin.x, origin.y, pasteMode)
        : null,
    [project, pasting, clipboard, origin, pasteMode],
  )
  const copy = useCallback(
    (cut = false) => {
      if (!selection) return
      const next = copySelection(project, selection, project.paletteId)
      if (!next) return
      setClipboard(next)
      setPasting(false)
      if (cut) change(deleteSelection(project, selection))
      notice(
        cut
          ? '已剪切选区，可粘贴到其它位置；撤销可恢复剪切。'
          : '选区已复制，可在本页其它作品中粘贴。',
      )
    },
    [project, selection, change, notice],
  )
  const remove = useCallback(() => {
    if (!selection) return
    change(deleteSelection(project, selection))
    notice('选区内容已删除，可撤销恢复。')
  }, [project, selection, change, notice])
  const beginPaste = useCallback(() => {
    if (!clipboard) return
    setOrigin({ x: selection?.x ?? 0, y: selection?.y ?? 0 })
    setPasting(true)
  }, [clipboard, selection])
  const position = useCallback(
    (x: number, y: number) => {
      if (!clipboard || !Number.isFinite(x) || !Number.isFinite(y)) return
      setOrigin({
        x: Math.max(1 - clipboard.width, Math.min(project.width - 1, Math.round(x))),
        y: Math.max(1 - clipboard.height, Math.min(project.height - 1, Math.round(y))),
      })
    },
    [clipboard, project.width, project.height],
  )
  const commit = useCallback(() => {
    if (!preview || !preview.ok || !preview.rect || !clipboard) return
    if (preview.changedIndices.length) {
      const hasMard = ['mard-221', 'mixed-mard'].includes(clipboard.sourcePaletteId ?? '')
      const paletteId =
        hasMard && project.paletteId !== 'mard-221' ? 'mixed-mard' : project.paletteId
      change(preview.pattern, paletteId)
    }
    setSelection(preview.rect)
    setPasting(false)
    notice(
      preview.changedIndices.length
        ? `已粘贴 ${preview.changedIndices.length} 格${preview.clipped ? `，边缘裁去 ${preview.clipped} 格` : ''}${preview.renamedColors.length ? '；冲突色号已分配本地别名' : ''}。可撤销恢复。`
        : '此位置的内容没有变化。',
    )
  }, [preview, clipboard, project.paletteId, change, notice])
  const cancel = useCallback(() => setPasting(false), [])
  return {
    selection,
    setSelection,
    clipboard,
    pasting,
    origin,
    pasteMode,
    setPasteMode,
    preview,
    copy,
    remove,
    beginPaste,
    position,
    commit,
    cancel,
  }
}
