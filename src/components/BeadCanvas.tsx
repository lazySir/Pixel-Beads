import { useEffect, useRef, useState, useCallback } from 'react'
import type { PointerEvent as ReactPointerEvent, KeyboardEvent } from 'react'
import type { Pattern, Project, RenderMode, Tool } from '../types'
import { floodFill, lineIndices, rectangleIndices, paintCells } from '../core/pattern'
import { contrastText } from '../core/color'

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
  const [cursor, setCursor] = useState<[number, number]>([0, 0])
  useEffect(() => {
    setCursor(([x, y]) => [Math.min(x, p.project.width - 1), Math.min(y, p.project.height - 1)])
    setDraft(null)
    stroke.current = null
  }, [p.project.id, p.project.width, p.project.height])
  const stroke = useRef<{
    start: [number, number]
    last: [number, number]
    pattern: Pattern
    moved: boolean
    panX: number
    panY: number
    scrollX: number
    scrollY: number
  } | null>(null)
  const pattern = draft || p.project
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
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    el.width = Math.ceil(width * dpr)
    el.height = Math.ceil(height * dpr)
    const ctx = el.getContext('2d')!
    ctx.scale(dpr, dpr)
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
          ctx.fillText(c.id.replace(/^PB0?/, ''), (x + 0.5) * cell, (y + 0.52) * cell, cell - 1)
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
  ])

  const position = (e: ReactPointerEvent): [number, number] => {
    const r = canvas.current!.getBoundingClientRect()
    return [
      Math.max(
        0,
        Math.min(pattern.width - 1, Math.floor(((e.clientX - r.left) / r.width) * pattern.width)),
      ),
      Math.max(
        0,
        Math.min(pattern.height - 1, Math.floor(((e.clientY - r.top) / r.height) * pattern.height)),
      ),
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
  const finish = useCallback(() => {
    const s = stroke.current
    if (!s) return
    if (p.tool !== 'hand' && p.tool !== 'picker' && !p.crafting) p.onChange(s.pattern)
    stroke.current = null
    setDraft(null)
  }, [p])
  const down = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.currentTarget.focus({ preventScroll: true })
    e.currentTarget.setPointerCapture(e.pointerId)
    const pos = position(e)
    setCursor(pos)
    if (p.crafting) {
      const index = pos[1] * pattern.width + pos[0]
      if (!p.focusColor || pattern.cells[index] === p.focusColor) p.onComplete([index])
      return
    }
    if (p.tool === 'picker') {
      const c = pattern.cells[pos[1] * pattern.width + pos[0]]
      if (c) p.onPick(c)
      return
    }
    const next = p.tool === 'hand' ? p.project : apply(p.project, pos, pos)
    stroke.current = {
      start: pos,
      last: pos,
      pattern: next,
      moved: false,
      panX: e.clientX,
      panY: e.clientY,
      scrollX: viewport.current!.scrollLeft,
      scrollY: viewport.current!.scrollTop,
    }
    setDraft(next)
  }
  const move = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const pos = position(e)
    p.onHover(...pos)
    const s = stroke.current
    if (!s) return
    if (p.tool === 'hand') {
      viewport.current!.scrollLeft = s.scrollX - e.clientX + s.panX
      viewport.current!.scrollTop = s.scrollY - e.clientY + s.panY
      return
    }
    if (p.tool === 'fill' || p.tool === 'picker') return
    const shape = p.tool === 'line' || p.tool === 'rectangle'
    const next = apply(shape ? p.project : s.pattern, shape ? s.start : s.last, pos)
    s.pattern = next
    s.last = pos
    s.moved = true
    setDraft(next)
  }
  const keyboard = (e: KeyboardEvent<HTMLCanvasElement>) => {
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    }
    if (moves[e.key]) {
      e.preventDefault()
      const [dx, dy] = moves[e.key]
      setCursor(([x, y]) => [
        Math.max(0, Math.min(pattern.width - 1, x + dx)),
        Math.max(0, Math.min(pattern.height - 1, y + dy)),
      ])
      return
    }
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault()
      if (p.crafting) p.onComplete([cursor[1] * pattern.width + cursor[0]])
      else if (p.tool === 'picker') {
        const c = pattern.cells[cursor[1] * pattern.width + cursor[0]]
        if (c) p.onPick(c)
      } else if (p.tool !== 'hand') p.onChange(apply(p.project, cursor, cursor))
    }
  }
  return (
    <div className="canvas-viewport" ref={viewport}>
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
            aria-label={`拼豆画布，${pattern.width}乘${pattern.height}格。方向键移动，空格绘制，当前第${cursor[1] + 1}行第${cursor[0] + 1}列`}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={finish}
            onPointerCancel={finish}
            onLostPointerCapture={finish}
            onKeyDown={keyboard}
            onFocus={() => setCursor((c) => [...c])}
          />
        </div>
      </div>
    </div>
  )
}
