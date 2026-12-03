import { describe, expect, it } from 'vitest'
import type { Project } from '../types'
import { buildChartSVG } from './chartExport'
import { PALETTES } from '../data/palettes'

function fixture(): Project {
  return {
    id: 'chart',
    name: '拼制 <&> 图',
    paletteId: 'custom',
    width: 30,
    height: 30,
    palette: [
      { id: 'CUSTOM_COLOR_WITH_A_LONG_ID', name: '暖色', hex: '#E88844' },
      { id: 'PB002', name: '深色', hex: '#223344' },
    ],
    cells: Array.from({ length: 900 }, (_, index) =>
      index === 0 || index === 899 ? 'CUSTOM_COLOR_WITH_A_LONG_ID' : index === 29 ? 'PB002' : null,
    ),
    completed: [0],
    beadSize: 5,
    createdAt: '2026-12-03T00:00:00.000Z',
    updatedAt: '2026-12-03T00:00:00.000Z',
  }
}

describe('usable crafting charts', () => {
  it('keeps short cell symbols stable across progress, focus and material count changes', () => {
    const project = fixture()
    const svg = buildChartSVG(project)
    const filtered = buildChartSVG(project, { showCompleted: true, focusColor: 'PB002' })
    for (const output of [svg, filtered]) {
      expect(output).toMatch(/data-cell="0"[^>]*data-symbol="1"/)
      expect(output).toMatch(/data-cell="29"[^>]*data-symbol="2"/)
      expect(output).toContain('CUSTOM_COLOR_WITH_A_LONG_ID')
      expect(output).not.toContain('textLength=')
    }
    expect(svg).not.toContain('data-completed="true"')
    expect(filtered.match(/data-completed="true"/g)).toHaveLength(1)
    expect(filtered.match(/data-muted="true"/g)).toHaveLength(2)
    const edited = {
      ...project,
      cells: project.cells.map((cell, index) => (index === 1 ? 'PB002' : cell)),
    }
    expect(buildChartSVG(edited)).toMatch(/data-cell="0"[^>]*data-symbol="1"/)
  })

  it('includes all four coordinate rulers, five-cell guides and 29-cell board boundaries', () => {
    const svg = buildChartSVG(fixture())
    for (const edge of ['top', 'bottom', 'left', 'right'])
      expect(svg.match(new RegExp(`data-coordinate="${edge}"`, 'g'))).toHaveLength(30)
    expect(svg).toContain('data-grid="major"')
    expect(svg.match(/data-grid="board"/g)).toHaveLength(2)
    expect(svg).toContain('共 3 颗')
    expect(svg).toContain('已完成 1')
    expect(svg).toContain('待拼 2')
    expect(svg).toContain('底板 4')
    expect(svg).toContain('列 30–30 · 行 30–30')
  })

  it('escapes text and includes source attribution in the visible legend', () => {
    const color = PALETTES.find((palette) => palette.id === 'mard-221')!.colors[0]
    const project = {
      ...fixture(),
      paletteId: 'mard-221',
      palette: [color],
      cells: Array(900).fill(color.id),
    }
    const svg = buildChartSVG(project)
    expect(svg).toContain('拼制 &lt;&amp;&gt; 图')
    expect(svg).toContain('MakeBead')
    expect(svg).toContain('CC BY 4.0')
    expect(svg).toContain('https://creativecommons.org/licenses/by/4.0/')
    expect(svg).not.toContain('<script')
  })

  it('bounds maximum-size projects and long labels without dropping materials', () => {
    const palette = Array.from({ length: 256 }, (_, index) => ({
      id: `C${String(index).padStart(39, '0')}`,
      name: '名称'.repeat(40),
      hex: '#336699',
    }))
    const project = {
      ...fixture(),
      name: 'W'.repeat(120),
      width: 128,
      height: 128,
      palette,
      cells: Array.from({ length: 16384 }, (_, index) => palette[index % 256].id),
    }
    const svg = buildChartSVG(project)
    const dimensions = svg.match(/<svg[^>]*width="(\d+)" height="(\d+)"/)!
    expect(Number(dimensions[1])).toBeLessThanOrEqual(8192)
    expect(Number(dimensions[2])).toBeLessThanOrEqual(8192)
    expect(svg.match(/data-material=/g)).toHaveLength(256)
    expect(svg.match(/data-board-summary=/g)).toHaveLength(25)
    expect(svg.match(/data-cell=/g)).toHaveLength(16384)
  })
})
