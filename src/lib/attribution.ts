import type { Project } from '../types'
import { MARD_ATTRIBUTION, PALETTES } from '../data/palettes'

const mardColors = new Map(
  PALETTES.find((palette) => palette.id === 'mard-221')!.colors.map((color) => [color.id, color]),
)

/** Attribute the source data separately from the user's original pattern design. */
export function projectAttribution(project: Project) {
  const usesMard =
    project.paletteId === 'mard-221' ||
    project.palette.some((color) => {
      const original = mardColors.get(color.id)
      return (
        original &&
        original.name === color.name &&
        original.hex.toLowerCase() === color.hex.toLowerCase()
      )
    })
  if (!usesMard) return null
  const changed = project.palette.some((color) => {
    const original = mardColors.get(color.id)
    return (
      original &&
      (original.name !== color.name || original.hex.toLowerCase() !== color.hex.toLowerCase())
    )
  })
  const custom = project.palette.some((color) => !mardColors.has(color.id))
  const changes =
    (changed
      ? '导入时仅将 code 映射为 id；项目已修改部分源颜色名称或 RGB 色值。'
      : '导入时仅将 code 映射为 id；源色号、名称及 RGB 色值未改动。') +
    (custom ? '项目另含用户自定义颜色。' : '') +
    '图纸排列为用户创作，署名适用于色卡数据。'
  return { ...MARD_ATTRIBUTION, changes }
}

export function attributionLines(project: Project): string[] {
  const source = projectAttribution(project)
  if (!source) return []
  return [
    `色卡数据：${source.title} · ${source.author} · ${source.license}`,
    `作者：${source.authorUrl}`,
    `来源：${source.sourceUrl}`,
    `许可：${source.licenseUrl}`,
    source.changes,
    source.notice,
  ]
}
