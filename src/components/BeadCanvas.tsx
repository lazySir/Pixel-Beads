import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, KeyboardEvent } from 'react'
import type { Pattern, Project, RenderMode, Tool } from '../types'
import { floodFill, lineIndices, rectangleIndices, paintCells } from '../core/pattern'
import { contrastText } from '../core/color'
import { normalizeSelection, type SelectionRect } from '../core/selection'
import { colorSymbol } from '../core/symbols'

interface Props {
  project: Project
  tool: Tool
  color: string
  mode: RenderMode
  grid: boolean
  boards: boolean
  zoom: number
  brush: number
  mirror: boolean
  crafting: boolean
  focusColor: string | null
  navigationTarget?: { index: number; token: number; focus?: boolean }
  selection?: SelectionRect | null
  onSelectionChange?: (rect: SelectionRect | null) => void
  pastePreview?: Pattern | null
  pasteOrigin?: { x: number; y: number }
  pasteSize?: { width: number; height: number } | null
  onPastePosition?: (x: number, y: number) => void
  onPasteCommit?: () => void
  onZoom?: (zoom: number) => void
  onChange: (pattern: Pattern) => void
  onPick: (color: string) => void
  onComplete: (indices: number[]) => void
  onHover: (x: number, y: number) => void
}

export function BeadCanvas(p: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const [available, setAvailable] = useState({ width: 640, height: 480 })
  const [draft, setDraft] = useState<Pattern | null>(null)
  const [selectionDraft, setSelectionDraft] = useState<SelectionRect | null>(null)
  const selectionAnchor = useRef<[number, number] | null>(null)
  const overlayId = useId().replace(/:/g, '')
  const [cursor, setCursor] = useState<[number, number]>([0, 0])
  const [targetMarker, setTargetMarker] = useState<number | null>(null)
  const followCursor = useRef(false)
  const lastNavigation = useRef<Props['navigationTarget']>(undefined)
  const lastFocusedNavigation = useRef<{ projectId: string; token: number } | null>(null)
  const navigationActive = useRef(false)
  const stroke = useRef<{
    pointerId: number
    action: Tool | 'complete' | 'paste'
    start: [number, number]
    last: [number, number]
    pattern: Pattern
    moved: boolean
    panX: number
    panY: number
    scrollX: number
    scrollY: number
  } | null>(null)
  const touches = useRef(new Map<number, { x: number; y: number }>())
  const multitouch = useRef(false)
  const gesture = useRef<{
    ids: [number, number]
    distance: number
    zoom: number
    anchorX: number
    anchorY: number
  } | null>(null)
  const pendingAnchor = useRef<{ x: number; y: number; clientX: number; clientY: number } | null>(
    null,
  )
  useEffect(() => {
    setCursor(([x, y]) => [Math.min(x, p.project.width - 1), Math.min(y, p.project.height - 1)])
    setTargetMarker(null)
  }, [p.project.id, p.project.width, p.project.height])
  useEffect(() => {
    // A project or tool change must never commit a preview from the previous state.
    stroke.current = null
    touches.current.clear()
    gesture.current = null
    pendingAnchor.current = null
    multitouch.current = false
    setDraft(null)
    setSelectionDraft(null)
    selectionAnchor.current = null
  }, [p.project, p.tool, p.crafting, p.color, p.brush, p.mirror, p.focusColor, !!p.pasteSize])
  useEffect(() => {
    if (!p.selection) selectionAnchor.current = null
  }, [p.selection])
  const pasting = !!(p.pasteSize && p.pasteOrigin)
  const pattern = draft || p.pastePreview || p.project
  const selectedArea = selectionDraft || p.selection
  const pasteArea = pasting ? { ...p.pasteOrigin!, ...p.pasteSize! } : null
  const visiblePaste = pasteArea
    ? normalizeSelection(
        pattern.width,
        pattern.height,
        pasteArea.x,
        pasteArea.y,
        pasteArea.x + pasteArea.width - 1,
        pasteArea.y + pasteArea.height - 1,
      )
    : null
  const clippedPaste = pasteArea
    ? pasteArea.width * pasteArea.height -
      (visiblePaste ? visiblePaste.width * visiblePaste.height : 0)
    : 0
  const cell =
    Math.max(
      1,
      Math.min(
        22,
        (available.width - 64) / pattern.width,
        (available.height - 64) / pattern.height,
      ),
    ) * p.zoom
  const width = pattern.width * cell
  const height = pattern.height * cell
  const placeAnchor = () => {
    const anchor = pendingAnchor.current
    const view = viewport.current
    const board = canvas.current
    if (!anchor || !view || !board) return
    const bounds = board.getBoundingClientRect()
    view.scrollLeft += bounds.left + bounds.width * anchor.x - anchor.clientX
    view.scrollTop += bounds.top + bounds.height * anchor.y - anchor.clientY
    pendingAnchor.current = null
  }
  useLayoutEffect(placeAnchor, [width, height])
  useLayoutEffect(() => {
    if (!followCursor.current || !viewport.current || !canvas.current) return
    followCursor.current = false
    const view = viewport.current
    const bounds = canvas.current.getBoundingClientRect()
    const area = view.getBoundingClientRect()
    const x = bounds.left + cursor[0] * cell - area.left
    const y = bounds.top + cursor[1] * cell - area.top
    if (x < 8) view.scrollLeft += x - 8
    else if (x + cell > view.clientWidth - 8) view.scrollLeft += x + cell - view.clientWidth + 8
    if (y < 8) view.scrollTop += y - 8
    else if (y + cell > view.clientHeight - 8) view.scrollTop += y + cell - view.clientHeight + 8
  }, [cursor])
  useLayoutEffect(() => {
    const target = p.navigationTarget
    const view = viewport.current
    const board = canvas.current
    if (
      !target ||
      !view ||
      !board ||
      !Number.isInteger(target.index) ||
      target.index < 0 ||
      target.index >= p.project.cells.length
    )
      return
    if (lastNavigation.current !== target) {
      lastNavigation.current = target
      navigationActive.current = true
    }
    if (!navigationActive.current) return
    const x = target.index % p.project.width
    const y = Math.floor(target.index / p.project.width)
    const bounds = board.getBoundingClientRect()
    if (!bounds.width || !bounds.height) return
    const area = view.getBoundingClientRect()
    view.scrollLeft += bounds.left + (x + 0.5) * cell - area.left - view.clientWidth / 2
    view.scrollTop += bounds.top + (y + 0.5) * cell - area.top - view.clientHeight / 2
    setCursor([x, y])
    setTargetMarker(target.index)
    if (
      target.focus &&
      (lastFocusedNavigation.current?.token !== target.token ||
        lastFocusedNavigation.current.projectId !== p.project.id)
    ) {
      board.focus({ preventScroll: true })
      lastFocusedNavigation.current = { projectId: p.project.id, token: target.token }
    }
  }, [
    p.navigationTarget?.index,
    p.navigationTarget?.token,
    p.navigationTarget?.focus,
    p.project.id,
    p.project.width,
    p.project.height,
    available.width,
    available.height,
  ])
  useEffect(() => {
    const observer = new ResizeObserver((entries) =>
      setAvailable({
        width: Math.max(240, entries[0].contentRect.width),
        height: Math.max(240, entries[0].contentRect.height),
      }),
    )
    if (viewport.current) observer.observe(viewport.current)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const el = canvas.current
    if (!el) return
    // Keep large, highly zoomed patterns within a predictable bitmap budget.
    const dpr = Math.min(
      window.devicePixelRatio || 1,
      2,
      8192 / width,
      8192 / height,
      Math.sqrt((16 * 1024 * 1024) / (width * height)),
    )
    el.width = Math.max(1, Math.floor(width * dpr))
    el.height = Math.max(1, Math.floor(height * dpr))
    const ctx = el.getContext('2d')!
    ctx.scale(el.width / width, el.height / height)
    const colors = new Map(pattern.palette.map((c) => [c.id, c]))
    const done = new Set(p.project.completed)
    for (let y = 0; y < pattern.height; y++)
      for (let x = 0; x < pattern.width; x++) {
        const i = y * pattern.width + x
        const id = pattern.cells[i]
        const c = id ? colors.get(id) : undefined
        ctx.globalAlpha = 1
        ctx.fillStyle = (x + y) % 2 === 0 ? '#fffefa' : '#f5f1eb'
        ctx.fillRect(x * cell, y * cell, cell, cell)
        if (!c) continue
        if (p.crafting && p.focusColor && id !== p.focusColor) ctx.globalAlpha = 0.16
        ctx.fillStyle = c.hex
        if (p.mode === 'beads') {
          ctx.beginPath()
          ctx.arc((x + 0.5) * cell, (y + 0.5) * cell, cell * 0.465, 0, Math.PI * 2)
          ctx.fill()
          ctx.fillStyle = '#00000015'
          ctx.beginPath()
          ctx.arc((x + 0.5) * cell, (y + 0.53) * cell, cell * 0.19, 0, Math.PI * 2)
          ctx.fill()
          ctx.fillStyle = '#fffdf5'
          ctx.beginPath()
          ctx.arc((x + 0.5) * cell, (y + 0.49) * cell, cell * 0.14, 0, Math.PI * 2)
          ctx.fill()
        } else {
          ctx.fillRect(x * cell, y * cell, cell, cell)
        }
        if (p.mode === 'symbols' && cell >= 10) {
          ctx.fillStyle = contrastText(c.hex)
          ctx.font = `600 ${Math.max(6, cell * 0.3)}px system-ui`
          ctx.textAlign = 'center'
          ctx.textBaseline = 'middle'
          ctx.fillText(
            colorSymbol(pattern.palette, c.id),
            (x + 0.5) * cell,
            (y + 0.52) * cell,
            cell - 1,
          )
        }
        if (p.crafting && done.has(i)) {
          ctx.globalAlpha = 0.72
          ctx.fillStyle = '#fff'
          ctx.fillRect(x * cell, y * cell, cell, cell)
          ctx.globalAlpha = 1
          ctx.strokeStyle = '#487561'
          ctx.lineWidth = Math.max(1, cell / 10)
          ctx.beginPath()
          ctx.moveTo((x + 0.23) * cell, (y + 0.5) * cell)
          ctx.lineTo((x + 0.43) * cell, (y + 0.7) * cell)
          ctx.lineTo((x + 0.78) * cell, (y + 0.27) * cell)
          ctx.stroke()
        }
      }
    ctx.globalAlpha = 1
    if (p.grid && cell >= 7) {
      ctx.strokeStyle = '#554f4820'
      ctx.lineWidth = 0.5
      ctx.beginPath()
      for (let x = 0; x <= pattern.width; x++) {
        ctx.moveTo(x * cell, 0)
        ctx.lineTo(x * cell, height)
      }
      for (let y = 0; y <= pattern.height; y++) {
        ctx.moveTo(0, y * cell)
        ctx.lineTo(width, y * cell)
      }
      ctx.stroke()
    }
    if (p.boards) {
      ctx.strokeStyle = '#d26343'
      ctx.lineWidth = 1.5
      ctx.setLineDash([5, 4])
      ctx.beginPath()
      for (let x = 29; x < pattern.width; x += 29) {
        ctx.moveTo(x * cell, 0)
        ctx.lineTo(x * cell, height)
      }
      for (let y = 29; y < pattern.height; y += 29) {
        ctx.moveTo(0, y * cell)
        ctx.lineTo(width, y * cell)
      }
      ctx.stroke()
      ctx.setLineDash([])
    }
    if (document.activeElement === el) {
      ctx.strokeStyle = '#be5638'
      ctx.lineWidth = 2
      ctx.strokeRect(cursor[0] * cell + 1, cursor[1] * cell + 1, cell - 2, cell - 2)
    }
    if (targetMarker !== null) {
      const x = (targetMarker % pattern.width) * cell
      const y = Math.floor(targetMarker / pattern.width) * cell
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = 5
      ctx.strokeRect(x + 1, y + 1, cell - 2, cell - 2)
      ctx.strokeStyle = '#be5638'
      ctx.lineWidth = 2
      ctx.strokeRect(x + 1, y + 1, cell - 2, cell - 2)
    }
  }, [
    pattern,
    width,
    height,
    cell,
    p.mode,
    p.grid,
    p.boards,
    p.crafting,
    p.focusColor,
    p.project.completed,
    cursor,
    targetMarker,
  ])

  const rawPosition = (e: ReactPointerEvent): [number, number] => {
    const r = canvas.current!.getBoundingClientRect()
    return [
      Math.floor(((e.clientX - r.left) / r.width) * pattern.width),
      Math.floor(((e.clientY - r.top) / r.height) * pattern.height),
    ]
  }
  const position = (e: ReactPointerEvent): [number, number] => {
    const [x, y] = rawPosition(e)
    return [
      Math.max(0, Math.min(pattern.width - 1, x)),
      Math.max(0, Math.min(pattern.height - 1, y)),
    ]
  }
  const expand = (indices: number[]) => {
    const all = new Set<number>()
    for (const i of indices) {
      const x = i % pattern.width
      const y = Math.floor(i / pattern.width)
      for (let dy = -Math.floor((p.brush - 1) / 2); dy <= Math.ceil((p.brush - 1) / 2); dy++)
        for (let dx = -Math.floor((p.brush - 1) / 2); dx <= Math.ceil((p.brush - 1) / 2); dx++) {
          const nx = x + dx,
            ny = y + dy
          if (nx >= 0 && ny >= 0 && nx < pattern.width && ny < pattern.height) {
            all.add(ny * pattern.width + nx)
            if (p.mirror) all.add(ny * pattern.width + pattern.width - 1 - nx)
          }
        }
    }
    return [...all]
  }
  const apply = (base: Pattern, from: [number, number], to: [number, number]) => {
    if (p.tool === 'fill') return floodFill(base, to[0], to[1], p.color)
    const indices =
      p.tool === 'rectangle'
        ? rectangleIndices(base.width, base.height, ...from, ...to)
        : lineIndices(base.width, base.height, ...from, ...to)
    return paintCells(base, expand(indices), p.tool === 'eraser' ? null : p.color)
  }
  const discardStroke = () => {
    stroke.current = null
    setDraft(null)
    setSelectionDraft(null)
  }
  const beginGesture = () => {
    const entries = [...touches.current.entries()]
    if (entries.length < 2 || !canvas.current) {
      gesture.current = null
      return
    }
    const [[idA, a], [idB, b]] = entries
    const bounds = canvas.current.getBoundingClientRect()
    gesture.current = {
      ids: [idA, idB],
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      zoom: p.zoom,
      anchorX: ((a.x + b.x) / 2 - bounds.left) / bounds.width,
      anchorY: ((a.y + b.y) / 2 - bounds.top) / bounds.height,
    }
  }
  const moveGesture = () => {
    const active = gesture.current
    if (!active) return
    const a = touches.current.get(active.ids[0])
    const b = touches.current.get(active.ids[1])
    if (!a || !b) return
    const zoom = p.onZoom
      ? Math.max(
          0.5,
          Math.min(16, (active.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / active.distance),
        )
      : p.zoom
    pendingAnchor.current = {
      x: active.anchorX,
      y: active.anchorY,
      clientX: (a.x + b.x) / 2,
      clientY: (a.y + b.y) / 2,
    }
    if (Math.abs(zoom - p.zoom) < 0.0001) placeAnchor()
    else p.onZoom?.(zoom)
  }
  const finish = (e: ReactPointerEvent<HTMLCanvasElement>, cancelled = false) => {
    if (e.pointerType === 'touch') touches.current.delete(e.pointerId)
    if (multitouch.current) {
      if (touches.current.size >= 2 && gesture.current?.ids.includes(e.pointerId)) beginGesture()
      if (touches.current.size < 2) gesture.current = null
      if (touches.current.size === 0) multitouch.current = false
      return
    }
    const active = stroke.current
    if (!active || active.pointerId !== e.pointerId) return
    discardStroke()
    if (cancelled) return
    if (active.action === 'select') {
      p.onSelectionChange?.(
        normalizeSelection(pattern.width, pattern.height, ...active.start, ...position(e)),
      )
    } else if (active.action === 'paste') {
      p.onPastePosition?.(...rawPosition(e))
    } else if (active.action === 'complete') {
      const index = active.start[1] * pattern.width + active.start[0]
      if (!p.focusColor || p.project.cells[index] === p.focusColor) p.onComplete([index])
    } else if (active.action === 'picker') {
      const selected = p.project.cells[active.start[1] * pattern.width + active.start[0]]
      if (selected) p.onPick(selected)
    } else if (active.action !== 'hand') p.onChange(active.pattern)
  }
  const down = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    navigationActive.current = false
    e.currentTarget.focus({ preventScroll: true })
    e.currentTarget.setPointerCapture(e.pointerId)
    if (e.pointerType === 'touch') {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (touches.current.size > 1 || multitouch.current) {
        discardStroke()
        multitouch.current = true
        beginGesture()
        return
      }
    }
    if (stroke.current || multitouch.current) return
    const pos = position(e)
    selectionAnchor.current = null
    setCursor(pos)
    setTargetMarker(null)
    const action = pasting ? 'paste' : p.crafting ? 'complete' : p.tool
    const edits =
      action !== 'complete' &&
      action !== 'picker' &&
      action !== 'hand' &&
      action !== 'select' &&
      action !== 'paste'
    const next = edits ? apply(p.project, pos, pos) : p.project
    stroke.current = {
      pointerId: e.pointerId,
      action,
      start: pos,
      last: pos,
      pattern: next,
      moved: false,
      panX: e.clientX,
      panY: e.clientY,
      scrollX: viewport.current!.scrollLeft,
      scrollY: viewport.current!.scrollTop,
    }
    if (edits) setDraft(next)
    if (action === 'select')
      setSelectionDraft(normalizeSelection(pattern.width, pattern.height, ...pos, ...pos))
  }
  const move = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'touch' && touches.current.has(e.pointerId)) {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      if (multitouch.current) {
        moveGesture()
        return
      }
    }
    const pos = position(e)
    p.onHover(...pos)
    const s = stroke.current
    if (!s || s.pointerId !== e.pointerId) return
    if (s.action === 'select') {
      s.last = pos
      setSelectionDraft(normalizeSelection(pattern.width, pattern.height, ...s.start, ...pos))
      return
    }
    if (s.action === 'paste') return
    if (s.action === 'hand') {
      viewport.current!.scrollLeft = s.scrollX - e.clientX + s.panX
      viewport.current!.scrollTop = s.scrollY - e.clientY + s.panY
      return
    }
    if (s.action === 'fill' || s.action === 'picker' || s.action === 'complete') return
    const shape = p.tool === 'line' || p.tool === 'rectangle'
    const next = apply(shape ? p.project : s.pattern, shape ? s.start : s.last, pos)
    s.pattern = next
    s.last = pos
    s.moved = true
    setDraft(next)
  }
  const keyboard = (e: KeyboardEvent<HTMLCanvasElement>) => {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    }
    if (moves[e.key]) {
      e.preventDefault()
      const [dx, dy] = moves[e.key]
      followCursor.current = true
      navigationActive.current = false
      setTargetMarker(null)
      if (pasting) {
        const x = p.pasteOrigin!.x + dx
        const y = p.pasteOrigin!.y + dy
        p.onPastePosition?.(x, y)
        setCursor([
          Math.max(0, Math.min(pattern.width - 1, x)),
          Math.max(0, Math.min(pattern.height - 1, y)),
        ])
      } else {
        const next: [number, number] = [
          Math.max(0, Math.min(pattern.width - 1, cursor[0] + dx)),
          Math.max(0, Math.min(pattern.height - 1, cursor[1] + dy)),
        ]
        if (p.tool === 'select' && !p.crafting && e.shiftKey) {
          selectionAnchor.current ??= cursor
          p.onSelectionChange?.(
            normalizeSelection(pattern.width, pattern.height, ...selectionAnchor.current, ...next),
          )
        } else selectionAnchor.current = null
        setCursor(next)
      }
      return
    }
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault()
      if (pasting) {
        if (e.key === 'Enter' && !e.repeat) p.onPasteCommit?.()
      } else if (p.crafting) {
        const index = cursor[1] * pattern.width + cursor[0]
        if (!p.focusColor || p.project.cells[index] === p.focusColor) p.onComplete([index])
      } else if (p.tool === 'picker') {
        const c = pattern.cells[cursor[1] * pattern.width + cursor[0]]
        if (c) p.onPick(c)
      } else if (p.tool === 'select') {
        selectionAnchor.current = cursor
        p.onSelectionChange?.(
          normalizeSelection(pattern.width, pattern.height, ...cursor, ...cursor),
        )
      } else if (p.tool !== 'hand') p.onChange(apply(p.project, cursor, cursor))
    }
  }
  return (
    <div
      className="canvas-viewport"
      ref={viewport}
      onWheel={() => {
        navigationActive.current = false
      }}
    >
      <div className="canvas-center" style={{ minWidth: width + 64, minHeight: height + 64 }}>
        <div className="canvas-frame">
          <span className="ruler-top">{pattern.width} 格</span>
          <span className="ruler-left">{pattern.height} 格</span>
          <canvas
            data-testid="bead-canvas"
            ref={canvas}
            style={{
              width,
              height,
              cursor: p.tool === 'hand' ? 'grab' : p.tool === 'picker' ? 'copy' : 'crosshair',
            }}
            tabIndex={0}
            role="img"
            aria-label={`拼豆画布，${pattern.width}乘${pattern.height}格。${pasting ? `粘贴预览，方向键移动，Enter确认，Esc取消，越界${clippedPaste}格。` : p.tool === 'select' && !p.crafting ? '方向键移动，Shift加方向键框选，空格选择当前格。' : '方向键移动，空格绘制。'}当前第${cursor[1] + 1}行第${cursor[0] + 1}列`}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={(e) => finish(e)}
            onPointerCancel={(e) => finish(e, true)}
            onLostPointerCapture={(e) => finish(e, true)}
            onKeyDown={keyboard}
            onFocus={() => setCursor((c) => [...c])}
          />
          <svg
            width={width}
            height={height}
            viewBox={`0 0 ${width} ${height}`}
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              overflow: 'visible',
              pointerEvents: 'none',
            }}
          >
            <defs>
              <pattern
                id={`paste-overflow-${overlayId}`}
                width="8"
                height="8"
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(45)"
              >
                <rect width="8" height="8" fill="#be56381a" />
                <line x1="0" y1="0" x2="0" y2="8" stroke="#be5638" strokeWidth="2" />
              </pattern>
              <mask
                id={`paste-outside-${overlayId}`}
                x={(pasteArea?.x ?? 0) * cell}
                y={(pasteArea?.y ?? 0) * cell}
                width={(pasteArea?.width ?? 1) * cell}
                height={(pasteArea?.height ?? 1) * cell}
                maskUnits="userSpaceOnUse"
              >
                <rect
                  x={(pasteArea?.x ?? 0) * cell}
                  y={(pasteArea?.y ?? 0) * cell}
                  width={(pasteArea?.width ?? 1) * cell}
                  height={(pasteArea?.height ?? 1) * cell}
                  fill="white"
                />
                <rect width={width} height={height} fill="black" />
              </mask>
            </defs>
            {selectedArea && !pasting && (
              <g data-testid="selection-outline">
                <rect
                  x={selectedArea.x * cell}
                  y={selectedArea.y * cell}
                  width={selectedArea.width * cell}
                  height={selectedArea.height * cell}
                  fill="#48756118"
                  stroke="white"
                  strokeWidth="3"
                />
                <rect
                  x={selectedArea.x * cell}
                  y={selectedArea.y * cell}
                  width={selectedArea.width * cell}
                  height={selectedArea.height * cell}
                  fill="none"
                  stroke="#254e3c"
                  strokeWidth="1.5"
                  strokeDasharray="6 4"
                />
              </g>
            )}
            {pasteArea && (
              <g data-testid="paste-outline">
                <rect
                  x={pasteArea.x * cell}
                  y={pasteArea.y * cell}
                  width={pasteArea.width * cell}
                  height={pasteArea.height * cell}
                  fill="#d27b2412"
                  stroke="white"
                  strokeWidth="3"
                />
                <rect
                  x={pasteArea.x * cell}
                  y={pasteArea.y * cell}
                  width={pasteArea.width * cell}
                  height={pasteArea.height * cell}
                  fill={`url(#paste-overflow-${overlayId})`}
                  mask={`url(#paste-outside-${overlayId})`}
                />
                <rect
                  x={pasteArea.x * cell}
                  y={pasteArea.y * cell}
                  width={pasteArea.width * cell}
                  height={pasteArea.height * cell}
                  fill="none"
                  stroke="#b85a2d"
                  strokeWidth="2"
                  strokeDasharray="6 4"
                />
              </g>
            )}
          </svg>
        </div>
      </div>
    </div>
  )
}
