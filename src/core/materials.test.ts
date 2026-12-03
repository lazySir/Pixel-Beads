import { describe, expect, it } from 'vitest'
import { PALETTES } from '../data/palettes'
import type { BeadColor, Project } from '../types'
import { materialIdentity, planMaterials, validateMaterialIdentity } from './materials'

const mard = PALETTES.find((palette) => palette.id === 'mard-221')!.colors[0]
const studio = PALETTES[0].colors[0]
const options = { scope: 'whole', copies: 1, sparePercent: 10 } as const
function project(color: BeadColor = studio, count = 50, paletteId = 'studio-48'): Project {
  return {
    id: 'project-one',
    name: '备料测试',
    width: 8,
    height: 8,
    cells: Array.from({ length: 64 }, (_, index) => (index < count ? color.id : null)),
    palette: [color],
    paletteId,
    completed: [],
    beadSize: 5,
    createdAt: '2026-12-03T00:00:00.000Z',
    updatedAt: '2026-12-03T00:00:00.000Z',
  }
}

describe('material identities', () => {
  it('shares verified MARD references across projects and aliases without depending on names', () => {
    const source = project(mard, 1, 'mard-221')
    const base = materialIdentity(source, mard)
    const alias = {
      ...mard,
      id: `clip_2_${mard.id}`,
      name: '用户备注名称',
      hex: mard.hex.toLowerCase(),
    }
    expect(materialIdentity({ ...source, id: 'other', paletteId: 'mixed-mard' }, alias).key).toBe(
      base.key,
    )
    expect(base.source).toBe('mard')
    expect(base.code).toBe(mard.id)
    expect(validateMaterialIdentity(base)).toEqual(base)
  })

  it('shares Studio references across collection sizes but keeps uncertain lineage private', () => {
    const source = project()
    const base = materialIdentity(source, studio)
    for (const paletteId of ['studio-64', 'studio-96']) {
      expect(
        materialIdentity(
          { ...source, id: 'other', paletteId },
          { ...studio, id: `clip_1_${studio.id}` },
        ).key,
      ).toBe(base.key)
    }
    for (const paletteId of ['custom', 'mixed-mard', 'other-brand']) {
      expect(materialIdentity({ ...source, paletteId }, studio).source).toBe('custom')
    }
    expect(materialIdentity({ ...source, paletteId: 'custom' }, mard).source).toBe('custom')
  })

  it('isolates custom projects, changed RGB, identifiers and bead sizes', () => {
    const source = project(mard, 1, 'mard-221')
    const changed = { ...mard, hex: '#123456' }
    const custom = materialIdentity(source, changed)
    expect(custom.source).toBe('custom')
    expect(custom.key).not.toBe(materialIdentity(source, mard).key)
    expect(custom.key).not.toBe(materialIdentity({ ...source, id: 'other' }, changed).key)
    expect(custom.key).not.toBe(materialIdentity(source, { ...changed, hex: '#654321' }).key)
    expect(materialIdentity(source, mard).key).not.toBe(
      materialIdentity({ ...source, beadSize: 2.6 }, mard).key,
    )
    expect(materialIdentity({ ...source, beadSize: 2.6000000000000005 }, mard).key).not.toBe(
      materialIdentity({ ...source, beadSize: 2.6 }, mard).key,
    )
    expect(materialIdentity({ ...source, name: '改名' }, changed).key).toBe(custom.key)
  })

  it('rejects forged material identities, invalid fields and unsafe sizes', () => {
    const base = materialIdentity(project(), studio)
    for (const patch of [
      { key: 'forged' },
      { source: 'brand' },
      { hex: '#123' },
      { beadSize: NaN },
      { beadSize: 1 },
      { extra: true },
      { projectId: 'unexpected' },
    ]) {
      expect(() => validateMaterialIdentity({ ...base, ...patch })).toThrow()
    }
    expect(() => validateMaterialIdentity({ ...base, code: 'PB999' })).toThrow()
  })
})

describe('material planning', () => {
  it('rounds integer percentage once without floating-point overcount and distinguishes unknown from zero', () => {
    const source = project()
    const before = JSON.stringify(source)
    const unknown = planMaterials(source, options, [])
    expect(unknown.rows[0].required).toBe(55)
    expect(unknown.rows[0].stock).toBeNull()
    expect(unknown.rows[0].shortage).toBeNull()
    expect(unknown).toMatchObject({ totalRequired: 55, knownShortage: 0, unknownCount: 1 })
    const stock = { identity: materialIdentity(source, studio), quantity: 0 }
    expect(planMaterials(source, options, [stock]).rows[0].shortage).toBe(55)
    expect(planMaterials(source, options, [{ ...stock, quantity: 60 }]).rows[0].shortage).toBe(0)
    expect(JSON.stringify(source)).toBe(before)
  })

  it('aggregates aliases before rounding and subtracts shared stock once', () => {
    const alias = { ...mard, id: `clip_1_${mard.id}` }
    const source = { ...project(mard, 1, 'mixed-mard'), palette: [mard, alias] }
    source.cells[1] = alias.id
    const result = planMaterials(source, options, [
      { identity: materialIdentity(source, mard), quantity: 1 },
    ])
    expect(result.rows).toHaveLength(1)
    expect(result.rows[0]).toMatchObject({
      colorIds: [mard.id, alias.id],
      symbols: ['1', '2'],
      total: 2,
      base: 2,
      required: 3,
      stock: 1,
      shortage: 2,
    })
    expect(result.knownShortage).toBe(2)
  })

  it('uses remaining progress before multiplying copies and preserves inventory input', () => {
    const source = { ...project(studio, 10), completed: [0, 1, 2, 3] }
    const stock = [{ identity: materialIdentity(source, studio), quantity: 3 }]
    const before = JSON.stringify(stock)
    const result = planMaterials(source, { scope: 'remaining', copies: 3, sparePercent: 10 }, stock)
    expect(result.rows[0]).toMatchObject({
      total: 10,
      completed: 4,
      remaining: 6,
      base: 18,
      required: 20,
      stock: 3,
      shortage: 17,
    })
    expect(planMaterials(source, { ...options, copies: 3 }, stock).rows[0].required).toBe(33)
    expect(JSON.stringify(stock)).toBe(before)
  })

  it('does not invent shortages for a completed or empty project and ignores unrelated stock', () => {
    const source = { ...project(studio, 1), completed: [0] }
    const result = planMaterials(source, { ...options, scope: 'remaining' }, [])
    expect(result).toMatchObject({ totalRequired: 0, knownShortage: 0, unknownCount: 0 })
    expect(result.rows[0]).toMatchObject({ stock: null, shortage: 0 })
    expect(planMaterials(project(studio, 0), options, []).rows).toEqual([])
    const other = materialIdentity({ ...source, beadSize: 2.6 }, studio)
    expect(
      planMaterials(source, options, [{ identity: other, quantity: 999 }]).rows[0].stock,
    ).toBeNull()
  })

  it.each([
    { copies: 0 },
    { copies: 101 },
    { copies: 1.5 },
    { copies: NaN },
    { sparePercent: -1 },
    { sparePercent: 101 },
    { sparePercent: 2.5 },
    { sparePercent: Infinity },
    { scope: 'invalid' },
  ])('rejects invalid planning options %j', (patch) => {
    expect(() => planMaterials(project(), { ...options, ...patch } as typeof options, [])).toThrow()
  })

  it('rejects invalid quantities and duplicate stock keys instead of silently miscalculating', () => {
    const source = project()
    const identity = materialIdentity(source, studio)
    for (const quantity of [-1, 1.5, NaN, Infinity, 1000000]) {
      expect(() => planMaterials(source, options, [{ identity, quantity }])).toThrow()
    }
    expect(() =>
      planMaterials(source, options, [
        { identity, quantity: 1 },
        { identity, quantity: 2 },
      ]),
    ).toThrow()
  })
})
