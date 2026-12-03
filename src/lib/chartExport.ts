import type { BeadColor, Project } from '../types'
import { parseProject } from './storage'
import { attributionLines } from './attribution'
import { colorSymbol } from '../core/symbols'

export interface ChartExportOptions {
  showCompleted?: boolean
  focusColor?: string | null
}

export interface ChartMaterial {
  color: BeadColor
  symbol: string
  count: number
  completed: number
  remaining: number
}

export interface ChartBoard {
  number: number
  column: number
  row: number
  startX: number
  startY: number
  width: number
  height: number
  count: number
  completed: number
  remaining: number
}

export const chartEscape = (value: string): string =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character]!,
  )

export function chartData(input: Project) {
  const project = parseProject(JSON.stringify(input))
  const completed = new Set(project.completed)
  const counts = new Map<string, { count: number; completed: number }>()
  const columns = Math.ceil(project.width / 29)
  const rows = Math.ceil(project.height / 29)
  const boards: ChartBoard[] = Array.from({ length: columns * rows }, (_, index) => {
    const column = index % columns
    const row = Math.floor(index / columns)
    return {
      number: index + 1,
      column: column + 1,
      row: row + 1,
      startX: column * 29,
      startY: row * 29,
      width: Math.min(29, project.width - column * 29),
      height: Math.min(29, project.height - row * 29),
      count: 0,
      completed: 0,
      remaining: 0,
    }
  })
  project.cells.forEach((id, index) => {
    if (id === null) return
    const count = counts.get(id) ?? { count: 0, completed: 0 }
    count.count++
    if (completed.has(index)) count.completed++
    counts.set(id, count)
    const x = index % project.width
    const y = Math.floor(index / project.width)
    const board = boards[Math.floor(y / 29) * columns + Math.floor(x / 29)]
    board.count++
    if (completed.has(index)) board.completed++
    else board.remaining++
  })
  // Palette positions stay stable when counts, completion or the focus color change.
  const materials: ChartMaterial[] = project.palette.flatMap((color) => {
    const count = counts.get(color.id)
    return count
      ? [
          {
            color,
            symbol: colorSymbol(project.palette, color.id),
            ...count,
            remaining: count.count - count.completed,
          },
        ]
      : []
  })
  return {
    project,
    materials,
    boards,
    completed,
    byId: new Map(materials.map((entry) => [entry.color.id, entry])),
    total: materials.reduce((sum, entry) => sum + entry.count, 0),
  }
}

export type ChartData = ReturnType<typeof chartData>

export function chartContrast(hex: string): string {
  const rgb = [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16))
  return rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114 > 155 ? '#26211D' : '#FFFFFF'
}

function text(value: string | number, x: number, y: number, size = 15, extra = ''): string {
  return `<text x="${x}" y="${y}" font-size="${size}" ${extra}>${chartEscape(String(value))}</text>`
}

// Use a conservative em per character so even unbroken IDs and wide CJK text fit.
function wrap(value: string, width: number, size: number): string[] {
  const characters = [...value]
  const limit = Math.max(1, Math.floor(width / size))
  const lines: string[] = []
  for (let start = 0; start < characters.length; start += limit)
    lines.push(characters.slice(start, start + limit).join(''))
  return lines.length ? lines : ['']
}

export function chartBoardRange(board: ChartBoard): string {
  return `列 ${board.startX + 1}–${board.startX + board.width} · 行 ${board.startY + 1}–${board.startY + board.height}`
}

export function chartGrid(
  data: ChartData,
  options: ChartExportOptions,
  region: { startX: number; startY: number; width: number; height: number },
  cell = 36,
  padding = 38,
): string {
  const { project, byId, completed } = data
  const { startX, startY, width, height } = region
  const gridWidth = width * cell
  const gridHeight = height * cell
  const fragments = [
    `<rect x="${padding}" y="${padding}" width="${gridWidth}" height="${gridHeight}" fill="#FFFFFF"/>`,
  ]
  const focus = options.focusColor && byId.has(options.focusColor) ? options.focusColor : null
  const middle = 'text-anchor="middle" dominant-baseline="central"'
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = (startY + y) * project.width + startX + x
      const id = project.cells[index]
      if (id === null) continue
      const material = byId.get(id)!
      const muted = Boolean(focus && id !== focus)
      const left = padding + x * cell
      const top = padding + y * cell
      fragments.push(
        `<g data-cell="${index}" data-symbol="${material.symbol}"${muted ? ' data-muted="true"' : ''}><title>${chartEscape(`${id} · 列 ${startX + x + 1}，行 ${startY + y + 1}`)}</title><rect x="${left}" y="${top}" width="${cell}" height="${cell}" fill="${material.color.hex}"${muted ? ' fill-opacity="0.12"' : ''}/>`,
      )
      fragments.push(
        text(
          material.symbol,
          left + cell / 2,
          top + cell / 2,
          cell * 0.44,
          `${middle} font-weight="600" fill="${muted ? '#8B867D' : chartContrast(material.color.hex)}"`,
        ),
      )
      if (options.showCompleted && completed.has(index)) {
        const cx = left + cell - cell * 0.19
        const cy = top + cell * 0.19
        const radius = cell * 0.15
        fragments.push(
          `<g data-completed="true"><circle cx="${cx}" cy="${cy}" r="${radius}" fill="#FFFFFF" stroke="#264F40" stroke-width="0.7"/><path d="M ${cx - radius * 0.55} ${cy} l ${radius * 0.35} ${radius * 0.4} l ${radius * 0.75} ${-radius * 0.85}" fill="none" stroke="#264F40" stroke-width="${cell * 0.045}" stroke-linecap="round" stroke-linejoin="round"/></g>`,
        )
      }
      fragments.push('</g>')
    }
  }
  const line = (position: number, maximum: number, global: number, vertical: boolean) => {
    const edge = position === 0 || position === maximum
    const board = !edge && global % 29 === 0
    const major = global % 5 === 0
    const style = edge || board ? ['#376B57', 2.3] : major ? ['#6A655D', 1.4] : ['#AFA99E', 0.55]
    const point = padding + position * cell
    fragments.push(
      `<line data-grid="${edge ? 'edge' : board ? 'board' : major ? 'major' : 'minor'}" x1="${vertical ? point : padding}" y1="${vertical ? padding : point}" x2="${vertical ? point : padding + gridWidth}" y2="${vertical ? padding + gridHeight : point}" stroke="${style[0]}" stroke-width="${style[1]}"/>`,
    )
  }
  for (let x = 0; x <= width; x++) line(x, width, startX + x, true)
  for (let y = 0; y <= height; y++) line(y, height, startY + y, false)
  for (let x = 0; x < width; x++) {
    const center = padding + (x + 0.5) * cell
    fragments.push(
      text(startX + x + 1, center, padding / 2, cell * 0.34, `${middle} data-coordinate="top"`),
    )
    fragments.push(
      text(
        startX + x + 1,
        center,
        padding + gridHeight + padding / 2,
        cell * 0.34,
        `${middle} data-coordinate="bottom"`,
      ),
    )
  }
  for (let y = 0; y < height; y++) {
    const center = padding + (y + 0.5) * cell
    fragments.push(
      text(startY + y + 1, padding / 2, center, cell * 0.34, `${middle} data-coordinate="left"`),
    )
    fragments.push(
      text(
        startY + y + 1,
        padding + gridWidth + padding / 2,
        center,
        cell * 0.34,
        `${middle} data-coordinate="right"`,
      ),
    )
  }
  return fragments.join('')
}

export function buildChartSVG(input: Project, options: ChartExportOptions = {}): string {
  const data = chartData(input)
  const { project, materials, boards, total } = data
  const cell = 36
  const padding = 38
  const margin = 40
  const gridWidth = project.width * cell + padding * 2
  const gridHeight = project.height * cell + padding * 2
  const width = Math.ceil(Math.max(1100, gridWidth + margin * 2, Math.sqrt(materials.length) * 300))
  const available = width - margin * 2
  const fragments: string[] = []
  let y = 42
  fragments.push(
    text('PIXEL BEADS · 拼制加工图', margin, y, 15, 'fill="#376B57" letter-spacing="2"'),
  )
  y += 42
  for (const line of wrap(project.name, available, 28)) {
    fragments.push(text(line, margin, y, 28, 'font-weight="700"'))
    y += 36
  }
  fragments.push(
    text(
      `${project.width} × ${project.height} 格 · 共 ${total} 颗 · 已完成 ${project.completed.length} · 待拼 ${total - project.completed.length} · ${materials.length} 色 · ${project.beadSize} mm 拼豆`,
      margin,
      y + 3,
      17,
    ),
  )
  y += 33
  fragments.push(
    text(
      '格内数字为图例符号；每 5 格加粗，绿色线为 29 格底板边界。空白格不放豆。',
      margin,
      y,
      15,
      'fill="#62594E"',
    ),
  )
  y += 27
  const focus = options.focusColor && data.byId.has(options.focusColor) ? options.focusColor : null
  const mode = `${focus ? `聚焦色号 ${focus}，其余颜色淡化。` : '显示全部颜色。'}${options.showCompleted ? '圆圈对勾表示已完成。' : '未显示完成标记。'}图纸已缩放，非实物尺寸。`
  for (const line of wrap(mode, available, 15)) {
    fragments.push(text(line, margin, y, 15, 'fill="#62594E"'))
    y += 23
  }
  y += 15
  fragments.push(
    `<g transform="translate(${Math.round((width - gridWidth) / 2)} ${y})">${chartGrid(data, options, { startX: 0, startY: 0, width: project.width, height: project.height }, cell, padding)}</g>`,
  )
  y += gridHeight + 39
  fragments.push(text('符号图例与材料用量', margin, y, 23, 'font-weight="700"'))
  y += 29
  fragments.push(
    text(
      '按完整色号选豆；总量包含已完成部分，剩余为尚未标记完成的数量。',
      margin,
      y,
      15,
      'fill="#62594E"',
    ),
  )
  y += 23
  const columns = Math.max(1, Math.floor(available / 620))
  const columnWidth = available / columns
  const labelWidth = columnWidth - 80
  const rows = Math.ceil(materials.length / columns)
  let legendBottom = y
  for (let row = 0; row < rows; row++) {
    const entries = materials.slice(row * columns, (row + 1) * columns)
    const wrapped = entries.map((entry) => ({
      entry,
      ids: wrap(entry.color.id, labelWidth, 16),
      names: wrap(entry.color.name, labelWidth, 14),
    }))
    const rowHeight = Math.max(
      ...wrapped.map((entry) => 36 + entry.ids.length * 21 + entry.names.length * 19),
    )
    wrapped.forEach(({ entry, ids, names }, column) => {
      const x = margin + column * columnWidth
      fragments.push(
        `<g data-material="${chartEscape(entry.color.id)}"><rect x="${x}" y="${y + 4}" width="42" height="36" rx="4" fill="${entry.color.hex}" stroke="#928879"/>`,
      )
      fragments.push(
        text(
          entry.symbol,
          x + 21,
          y + 23,
          17,
          `text-anchor="middle" dominant-baseline="central" fill="${chartContrast(entry.color.hex)}" font-weight="700"`,
        ),
      )
      let lineY = y + 18
      for (const line of ids) {
        fragments.push(text(line, x + 54, lineY, 16, 'font-weight="700"'))
        lineY += 21
      }
      for (const line of names) {
        fragments.push(text(line, x + 54, lineY, 14, 'fill="#62594E"'))
        lineY += 19
      }
      fragments.push(
        text(
          `总量 ${entry.count} · 已完成 ${entry.completed} · 剩余 ${entry.remaining}`,
          x + 54,
          lineY + 1,
          14,
        ),
      )
      fragments.push(
        `<line x1="${x}" y1="${y + rowHeight - 5}" x2="${x + columnWidth - 24}" y2="${y + rowHeight - 5}" stroke="#DDD6CA"/></g>`,
      )
    })
    y += rowHeight
    legendBottom = y
  }
  y = legendBottom + 33
  fragments.push(text('底板用量与拼接位置', margin, y, 23, 'font-weight="700"'))
  y += 31
  for (const board of boards) {
    const label = `底板 ${board.number} · 第 ${board.row} 行，第 ${board.column} 列 · ${chartBoardRange(board)} · 共 ${board.count} 颗 · 已完成 ${board.completed} · 剩余 ${board.remaining}`
    fragments.push(`<g data-board-summary="${board.number}">`)
    for (const line of wrap(label, available, 15)) {
      fragments.push(text(line, margin, y, 15))
      y += 24
    }
    fragments.push('</g>')
  }
  y += 18
  for (const paragraph of [
    '屏幕与打印颜色仅供参考，请以实物色卡为准。',
    ...attributionLines(project),
  ]) {
    for (const line of wrap(paragraph, available, 13)) {
      fragments.push(text(line, margin, y, 13, 'fill="#62594E"'))
      y += 20
    }
  }
  const height = Math.ceil(y + margin)
  const scale = Math.min(1, 8192 / width, 8192 / height)
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${Math.max(1, Math.floor(width * scale))}" height="${Math.max(1, Math.floor(height * scale))}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="chart-title chart-description"><title id="chart-title">${chartEscape(project.name)} · 拼制加工图</title><desc id="chart-description">含四边坐标、符号图例、材料用量、底板统计。${chartEscape(attributionLines(project).join('\n'))}</desc><rect width="${width}" height="${height}" fill="#FFFCF6"/><g font-family="Arial,Microsoft YaHei,sans-serif" fill="#30291F">${fragments.join('')}</g></svg>`
}
