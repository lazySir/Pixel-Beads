import { describe, expect, it } from 'vitest'
import { buildMaterialsCSV } from './materialsExport'
import { createProject } from './storage'
import { PALETTES } from '../data/palettes'

function fixture() {
  const color = PALETTES[0].colors[0]
  return createProject(
    { width: 8, height: 8, cells: Array(64).fill(color.id), palette: [color] },
    '=我的作品',
    'studio-48',
  )
}

describe('materials shopping CSV', () => {
  it('distinguishes uncounted stock from zero and carries planning assumptions', () => {
    const csv = buildMaterialsCSV(
      fixture(),
      { scope: 'remaining', copies: 2, sparePercent: 10 },
      [],
    )
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv).toContain('未盘点')
    expect(csv).toContain('待盘点')
    expect(csv).toContain('未完成部分')
    expect(csv).toContain('141')
    expect(csv).toContain('导出不会扣减库存')
    expect(csv).toContain('不是品牌实物色号')
    expect(csv).toContain('"\'=我的作品"')
  })

  it('keeps complete source attribution with MARD procurement codes', () => {
    const project = fixture()
    const color = PALETTES.find((p) => p.id === 'mard-221')!.colors[0]
    project.palette = [color]
    project.cells = Array(64).fill(color.id)
    project.paletteId = 'mard-221'
    const csv = buildMaterialsCSV(project, { scope: 'whole', copies: 1, sparePercent: 0 }, [])
    expect(csv).toContain('MARD 社区色卡')
    expect(csv).toContain(color.id)
    expect(csv).toContain('MakeBead')
    expect(csv).toContain('CC BY 4.0')
  })
})
