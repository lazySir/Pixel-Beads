import type { BeadColor, Project, RenderMode } from '../types'
import { parseProject } from './storage'
import { attributionLines } from './attribution'

const escapeXML = (value: string): string =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character]!,
  )
const safeProject = (project: Project): Project => parseProject(JSON.stringify(project))
const filename = (name: string): string =>
  name
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/[. ]+$/, '')
    .slice(0, 100) || 'Pixel-Beads'

function materials(project: Project): { color: BeadColor; count: number }[] {
  const counts = new Map<string, number>()
  for (const id of project.cells) if (id !== null) counts.set(id, (counts.get(id) ?? 0) + 1)
  return project.palette
    .filter((color) => counts.has(color.id))
    .map((color) => ({ color, count: counts.get(color.id)! }))
    .sort((a, b) => b.count - a.count)
}

export function downloadFile(
  content: Blob | string,
  name: string,
  mime = 'application/octet-stream',
): void {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.style.display = 'none'
  document.body.append(anchor)
  try {
    anchor.click()
  } finally {
    anchor.remove()
    // Keep the URL alive long enough for browsers to begin consuming the download.
    setTimeout(() => URL.revokeObjectURL(url), 30_000)
  }
}

export function buildSVG(input: Project): string {
  const project = safeProject(input)
  const size = 24
  const colors = new Map(project.palette.map((color) => [color.id, color]))
  const rects = project.cells
    .flatMap((id, index) => {
      if (id === null) return []
      return `<rect x="${(index % project.width) * size}" y="${Math.floor(index / project.width) * size}" width="${size}" height="${size}" fill="${colors.get(id)!.hex}"><title>${escapeXML(id)}</title></rect>`
    })
    .join('')
  const attribution = attributionLines(project).join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${project.width * size}" height="${project.height * size}" viewBox="0 0 ${project.width * size} ${project.height * size}" role="img" aria-labelledby="title description"><title id="title">${escapeXML(project.name)}</title><desc id="description">${project.width} × ${project.height} 格拼豆图纸，${project.cells.filter(Boolean).length} 颗拼豆。空白格透明。${attribution ? `\n${escapeXML(attribution)}` : ''}</desc><g shape-rendering="crispEdges">${rects}</g></svg>`
}

export function exportSVG(project: Project): void {
  downloadFile(buildSVG(project), `${filename(project.name)}.svg`, 'image/svg+xml;charset=utf-8')
}

function csvText(value: string): string {
  const trimmed = value.trim()
  const neutralized = /^[=+\-@]/.test(trimmed) ? `'${trimmed}` : trimmed
  return `"${neutralized.replace(/"/g, '""')}"`
}

export function buildCSV(input: Project): string {
  const project = safeProject(input)
  const counts = materials(project)
  const total = counts.reduce((sum, entry) => sum + entry.count, 0)
  const rows = [
    ['作品', project.name].map(csvText).join(','),
    ['网格', `${project.width} × ${project.height}`].map(csvText).join(','),
    ['拼豆直径（毫米）', String(project.beadSize)].map(csvText).join(','),
    '',
    ['色号', '颜色', '屏幕参考色', '数量（颗）', '占比'].map(csvText).join(','),
    ...counts.map(({ color, count }) =>
      [
        csvText(color.id),
        csvText(color.name),
        csvText(color.hex),
        count,
        `${((count / total) * 100).toFixed(2)}%`,
      ].join(','),
    ),
    [csvText('合计'), '', '', total, total ? '100%' : '0%'].join(','),
  ]
  const attribution = attributionLines(project)
  if (attribution.length)
    rows.push('', ...attribution.map((line) => [csvText('色卡数据署名'), csvText(line)].join(',')))
  return `\uFEFF${rows.join('\r\n')}\r\n`
}

export function exportCSV(project: Project): void {
  downloadFile(
    buildCSV(project),
    `${filename(project.name)}-材料清单.csv`,
    'text/csv;charset=utf-8',
  )
}

function contrastColor(hex: string): string {
  const rgb = [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16))
  return rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114 > 155 ? '#26211D' : '#FFFFFF'
}

export async function exportPNG(input: Project, mode: RenderMode = 'beads'): Promise<void> {
  const project = safeProject(input)
  const cell = 32
  const margin = 48
  const header = 76
  const canvas = document.createElement('canvas')
  canvas.width = project.width * cell + margin * 2
  const context = canvas.getContext('2d')
  if (!context) throw new Error('当前浏览器无法生成 PNG，请尝试导出 SVG。')
  context.font = '12px sans-serif'
  const footer: string[] = []
  for (const paragraph of attributionLines(project)) {
    let line = ''
    for (const character of paragraph) {
      if (line && context.measureText(line + character).width > canvas.width - margin * 2) {
        const wordBreak = line.lastIndexOf(' ')
        footer.push(wordBreak > 0 ? line.slice(0, wordBreak) : line)
        line = wordBreak > 0 ? line.slice(wordBreak + 1) : ''
      }
      line += character
    }
    if (line) footer.push(line)
  }
  canvas.height =
    project.height * cell + header + margin + (footer.length ? 20 + footer.length * 18 : 0)
  context.fillStyle = '#FFFCF6'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = '#30291F'
  context.font = 'bold 24px sans-serif'
  context.fillText(project.name, margin, 34, canvas.width - margin * 2)
  context.font = '14px sans-serif'
  context.fillStyle = '#736B61'
  context.fillText(
    `${project.width} × ${project.height} 格 · ${project.cells.filter(Boolean).length} 颗 · ${project.beadSize} mm 拼豆`,
    margin,
    57,
  )
  const colors = new Map(project.palette.map((color) => [color.id, color]))
  for (let index = 0; index < project.cells.length; index++) {
    const id = project.cells[index]
    const x = margin + (index % project.width) * cell
    const y = header + Math.floor(index / project.width) * cell
    if (id !== null) {
      const color = colors.get(id)!
      context.fillStyle = color.hex
      if (mode === 'beads') {
        context.beginPath()
        context.arc(x + cell / 2, y + cell / 2, cell * 0.43, 0, Math.PI * 2)
        context.fill()
        context.fillStyle = '#FFFCF6'
        context.beginPath()
        context.arc(x + cell / 2, y + cell / 2, cell * 0.13, 0, Math.PI * 2)
        context.fill()
      } else {
        context.fillRect(x, y, cell, cell)
        if (mode === 'symbols') {
          context.fillStyle = contrastColor(color.hex)
          context.font = 'bold 10px sans-serif'
          context.textAlign = 'center'
          context.textBaseline = 'middle'
          context.fillText(id, x + cell / 2, y + cell / 2, cell - 3)
        }
      }
    }
    context.strokeStyle = '#30291F18'
    context.lineWidth = 1
    context.strokeRect(x + 0.5, y + 0.5, cell, cell)
  }
  if (footer.length) {
    context.fillStyle = '#62594E'
    context.font = '12px sans-serif'
    context.textAlign = 'left'
    context.textBaseline = 'alphabetic'
    footer.forEach((line, index) =>
      context.fillText(line, margin, header + project.height * cell + 34 + index * 18),
    )
  }
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (value) =>
        value ? resolve(value) : reject(new Error('PNG 生成失败，请尝试较小的网格或导出 SVG。')),
      'image/png',
    ),
  )
  downloadFile(blob, `${filename(project.name)}.png`)
}

function boardSVG(project: Project, startX: number, startY: number): string {
  const width = Math.min(29, project.width - startX)
  const height = Math.min(29, project.height - startY)
  const cell = 24
  const offset = 30
  const colors = new Map(project.palette.map((color) => [color.id, color]))
  const fragments: string[] = []
  for (let x = 0; x < width; x++)
    fragments.push(
      `<text x="${offset + (x + 0.5) * cell}" y="19" text-anchor="middle" font-size="9">${startX + x + 1}</text>`,
    )
  for (let y = 0; y < height; y++) {
    fragments.push(
      `<text x="20" y="${offset + (y + 0.5) * cell + 3}" text-anchor="end" font-size="9">${startY + y + 1}</text>`,
    )
    for (let x = 0; x < width; x++) {
      const id = project.cells[(startY + y) * project.width + startX + x]
      const left = offset + x * cell
      const top = offset + y * cell
      fragments.push(
        `<rect x="${left}" y="${top}" width="${cell}" height="${cell}" fill="${id ? colors.get(id)!.hex : '#FFFFFF'}" stroke="#777" stroke-width="0.5"/>`,
      )
      if (id)
        fragments.push(
          `<text x="${left + cell / 2}" y="${top + cell / 2 + 2.8}" text-anchor="middle" font-size="${id.length > 4 ? 6 : 8}"${id.length > 4 ? ' textLength="22" lengthAdjust="spacingAndGlyphs"' : ''} fill="${contrastColor(colors.get(id)!.hex)}">${escapeXML(id)}</text>`,
        )
    }
  }
  // A fixed 29-cell viewBox keeps partial boards at the same printed scale.
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${offset + 29 * cell} ${offset + 29 * cell}" role="img" aria-label="坐标图纸" style="display:block;width:100%;font-family:Arial,sans-serif">${fragments.join('')}</svg>`
}

export function buildPrintHTML(input: Project): string {
  const project = safeProject(input)
  const counts = materials(project)
  const total = counts.reduce((sum, entry) => sum + entry.count, 0)
  const columns = Math.ceil(project.width / 29)
  const rows = Math.ceil(project.height / 29)
  const sections: string[] = []
  const attribution = attributionLines(project)
    .map((line) => `<p class="note attribution">${escapeXML(line)}</p>`)
    .join('')
  const materialRows = counts
    .map(
      ({ color, count }) =>
        `<tr><td><span class="swatch" style="background:${color.hex}"></span>${escapeXML(color.id)}</td><td>${escapeXML(color.name)}</td><td>${count}</td></tr>`,
    )
    .join('')
  sections.push(
    `<section class="materials"><div class="eyebrow">PIXEL BEADS · 材料清单</div><h1>${escapeXML(project.name)}</h1><p>${project.width} × ${project.height} 格 · 共 ${total} 颗 · ${counts.length} 色 · ${project.beadSize} mm 拼豆</p><p>成品参考尺寸 ${((project.width * project.beadSize) / 10).toFixed(1)} × ${((project.height * project.beadSize) / 10).toFixed(1)} cm · 29 × 29 格底板 ${columns * rows} 块</p><p class="note">按页眉的行列范围拼接底板。每页图纸包含全局坐标和色号；空白格不放豆。屏幕与打印颜色仅供参考，请以实物色卡为准。</p>${attribution}<table><thead><tr><th>色号</th><th>颜色</th><th>数量（颗）</th></tr></thead><tbody>${materialRows || '<tr><td colspan="3">当前图纸为空白</td></tr>'}</tbody></table></section>`,
  )
  let page = 0
  for (let by = 0; by < rows; by++) {
    for (let bx = 0; bx < columns; bx++) {
      const startX = bx * 29
      const startY = by * 29
      page++
      sections.push(
        `<section class="board"><div class="eyebrow">PIXEL BEADS · 拼制图纸</div><h2>${escapeXML(project.name)}</h2><div class="page-meta"><span>底板 ${page} / ${columns * rows} · 第 ${by + 1} 行，第 ${bx + 1} 列</span><span>列 ${startX + 1}–${Math.min(startX + 29, project.width)} · 行 ${startY + 1}–${Math.min(startY + 29, project.height)}</span></div>${boardSVG(project, startX, startY)}<p class="note">按色号选豆 · 空白格留空 · 图纸已缩放，非实物尺寸</p></section>`,
      )
    }
  }
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeXML(project.name)} - 拼豆图纸</title><style>@page{size:A4 portrait;margin:12mm}*{box-sizing:border-box}body{margin:0;color:#29251f;font-family:Arial,"Microsoft YaHei",sans-serif;font-size:12px;-webkit-print-color-adjust:exact;print-color-adjust:exact}h1{font-size:26px;margin:12px 0}h2{font-size:20px;margin:10px 0}.eyebrow{font-size:10px;letter-spacing:2px;color:#756c60}.materials{break-after:page;page-break-after:always}table{border-collapse:collapse;width:100%;margin-top:18px}thead{display:table-header-group}tr{break-inside:avoid;page-break-inside:avoid}td,th{text-align:left;padding:7px 10px;border-bottom:1px solid #ddd}th{background:#f3efe8}.swatch{display:inline-block;width:12px;height:12px;border:1px solid #888;margin-right:8px;vertical-align:middle}.board{break-before:page;page-break-before:always;break-inside:avoid;page-break-inside:avoid}.page-meta{display:flex;justify-content:space-between;gap:12px;margin-bottom:14px;font-size:11px}.note{font-size:10px;color:#6d665d;line-height:1.7}.attribution{overflow-wrap:anywhere;margin:3px 0}.print-help{padding:12px;background:#fff3db;margin-bottom:20px}@media screen{body{max-width:800px;margin:24px auto;padding:20px}.board{margin-top:40px}}@media print{.print-help{display:none}}</style></head><body><div class="print-help">打印准备完成。若打印对话框未出现，请按 Ctrl / ⌘ + P。建议选择 A4 纸张并开启背景图形。</div>${sections.join('')}</body></html>`
}

export function printProject(input: Project): void {
  const html = buildPrintHTML(input)
  const popup = window.open('', '_blank')
  if (!popup) throw new Error('打印窗口被浏览器拦截，请允许本站弹出窗口后重试。')
  popup.opener = null
  popup.document.open()
  popup.document.write(html)
  popup.document.close()
  const ready = async () => {
    try {
      if (popup.document.fonts?.ready) await popup.document.fonts.ready
      if (popup.closed) return
      popup.requestAnimationFrame(() =>
        popup.requestAnimationFrame(() => {
          if (!popup.closed) {
            popup.focus()
            popup.print()
          }
        }),
      )
    } catch {
      /* Keep the complete document open for the browser's manual print command. */
    }
  }
  if (popup.document.readyState === 'complete') void ready()
  else
    popup.addEventListener(
      'load',
      () => {
        void ready()
      },
      { once: true },
    )
}
