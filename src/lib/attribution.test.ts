import { describe, expect, it } from 'vitest'
import { attributionLines, projectAttribution } from './attribution'
import { createProject, parseProject, serializeProject } from './storage'
import { PALETTES } from '../data/palettes'
import { buildCSV, buildPrintHTML, buildSVG } from './export'
import { buildChartSVG } from './chartExport'

describe('portable color meaning', () => {
  it('keeps Studio reference codes distinct from real bead codes in shared files', () => {
    const palette = PALETTES[0].colors
    const project = createProject(
      { width: 8, height: 8, cells: Array(64).fill('PB001'), palette },
      '配色',
      PALETTES[0].id,
    )
    expect(attributionLines(project).join('\n')).toContain('不是品牌实物色号')
    for (const output of [
      buildCSV(project),
      buildSVG(project),
      buildChartSVG(project),
      buildPrintHTML(project),
    ])
      expect(output).toContain('不是品牌实物色号')
  })
  it('preserves attribution after a MARD color is renamed or recolored in a mixed palette', () => {
    const color = PALETTES.find((p) => p.id === 'mard-221')!.colors[0]
    const alias = { ...color, id: `clip_1_${color.id}`, hex: '#123456', name: '修改后的源颜色' }
    const project = createProject(
      { width: 8, height: 8, cells: Array(64).fill(alias.id), palette: [alias] },
      '混合图纸',
      'mixed-mard',
    )
    expect(projectAttribution(project)?.license).toBe('CC BY 4.0')
    expect(projectAttribution(project)?.changes).toContain('重新编号')
    expect(projectAttribution(project)?.changes).toContain('RGB')
    expect(attributionLines(project).join('\n')).toContain('clip_')
    expect(parseProject(serializeProject(project))).toEqual(project)
  })
})
