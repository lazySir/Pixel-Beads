import { describe, expect, it } from 'vitest'
import type { Project } from '../types'
import { buildCSV, buildSVG, buildPrintHTML } from './export'
import { PALETTES } from '../data/palettes'

function fixture(): Project {
  return {
    id: 'exports',
    name: '狐狸 <&> "纸"',
    paletteId: 'studio',
    width: 8,
    height: 8,
    cells: ['A01', 'A01', 'A02', ...Array<string | null>(61).fill(null)],
    palette: [
      { id: 'A01', name: '=HYPERLINK("bad")', hex: '#EE7733' },
      { id: 'A02', name: '奶白,暖色', hex: '#FFF3DD' },
    ],
    createdAt: '2026-12-03T00:00:00.000Z',
    updatedAt: '2026-12-03T00:00:00.000Z',
    completed: [],
    beadSize: 5,
  }
}

describe('safe export text', () => {
  it('prints short readable symbols with a legend for long color IDs', () => {
    const project = fixture()
    project.palette[0].id = 'CMX6XRZ1J'
    project.cells = project.cells.map((id) => (id === 'A01' ? 'CMX6XRZ1J' : id))
    const html = buildPrintHTML(project)
    expect(html).toContain('CMX6XRZ1J')
    expect(html).not.toMatch(/<text[^>]*>CMX6XRZ1J<\/text>/)
    expect(html.match(/data-cell="[01]"[^>]*data-symbol="1"/g)).toHaveLength(2)
    expect(html).not.toContain('textLength=')
    expect(html).toContain('符号')
  })

  it('prints optional completion marks and remaining quantities', () => {
    const html = buildPrintHTML({ ...fixture(), completed: [0] }, { showCompleted: true })
    expect(html.match(/data-completed="true"/g)).toHaveLength(1)
    expect(html).toContain('待拼 2')
    expect(html).toContain('剩余')
  })

  it('carries MARD source and license attribution in SVG, CSV and print output', () => {
    const color = PALETTES.find((palette) => palette.id === 'mard-221')!.colors[0]
    const project = {
      ...fixture(),
      paletteId: 'mard-221',
      palette: [color],
      cells: Array(64).fill(color.id),
    }
    for (const exported of [buildSVG(project), buildCSV(project), buildPrintHTML(project)]) {
      expect(exported).toContain('MakeBead')
      expect(exported).toContain('CC BY 4.0')
      expect(exported).toContain('https://creativecommons.org/licenses/by/4.0/')
      expect(exported).toContain('https://github.com/makebead/craft-color-codes/blob/')
      expect(exported).toContain('RGB')
      expect(exported).toContain('未改动')
    }
    expect(buildSVG(fixture())).not.toContain('MakeBead')
  })

  it('does not claim modified imported RGB values are unchanged', () => {
    const source = PALETTES.find((palette) => palette.id === 'mard-221')!.colors[0]
    const project = {
      ...fixture(),
      paletteId: 'mard-221',
      palette: [{ ...source, hex: '#123456' }],
      cells: Array(64).fill(source.id),
    }
    expect(buildCSV(project)).toContain('项目已修改')
    expect(buildCSV(project)).not.toContain('源色号、名称及 RGB 色值未改动')
  })

  it('escapes user text in SVG and paints only occupied cells', () => {
    const svg = buildSVG({ ...fixture(), name: '</title><script>alert(1)</script>' })
    expect(svg).toContain('&lt;/title&gt;&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(svg).not.toContain('<script>')
    expect(svg.match(/fill="#EE7733"/g)).toHaveLength(2)
    expect(svg.match(/fill="#FFF3DD"/g)).toHaveLength(1)
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"')
  })

  it('rejects malicious SVG paint values even for direct in-memory projects', () => {
    const project = fixture()
    project.palette[0].hex = 'url(https://evil.invalid/pixel)'
    expect(() => buildSVG(project)).toThrow(/[\u4e00-\u9fff]/)
  })

  it('exports actual material counts and quotes commas and embedded quotes', () => {
    const csv = buildCSV(fixture())
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv).toContain('"A01","\'=HYPERLINK(""bad"")","#EE7733",2')
    expect(csv).toContain('"A02","奶白,暖色","#FFF3DD",1')
    expect(csv).toContain('66.67%')
    expect(csv).toContain('33.33%')
  })

  it.each(['+SUM(1)', '-1+1', '@SUM(1)', '  =1+1'])(
    'neutralizes spreadsheet formulas: %s',
    (name) => {
      const project = fixture()
      project.palette[0].name = name
      expect(buildCSV(project)).toContain(`"'${name.trim()}"`)
    },
  )
})
