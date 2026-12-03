import type { Project } from '../types'
import { MARD_ATTRIBUTION, PALETTES } from '../data/palettes'

const mardColors = new Map(
  PALETTES.find((palette) => palette.id === 'mard-221')!.colors.map((color) => [color.id, color]),
)
const originalId = (id: string) => id.replace(/^(?:clip_\d+_)+/, '')

/** Attribute the source data separately from the user's original pattern design. */
export function projectAttribution(project: Project) {
  const usesMard =
    ['mard-221', 'mixed-mard'].includes(project.paletteId) ||
    project.palette.some((color) => {
      const original = mardColors.get(originalId(color.id))
      return (
        original &&
        original.name === color.name &&
        original.hex.toLowerCase() === color.hex.toLowerCase()
      )
    })
  if (!usesMard) return null
  const changed = project.palette.some((color) => {
    const original = mardColors.get(originalId(color.id))
    return (
      original &&
      (original.name !== color.name || original.hex.toLowerCase() !== color.hex.toLowerCase())
    )
  })
  const custom = project.palette.some((color) => !mardColors.has(originalId(color.id)))
  const renamed = project.palette.some((color) => originalId(color.id) !== color.id)
  const changes =
    (changed
      ? '导入时仅将 code 映射为 id；项目已修改部分源颜色名称或 RGB 色值。'
      : '导入时仅将 code 映射为 id；源色号、名称及 RGB 色值未改动。') +
    (renamed ? '跨作品粘贴为避免色号冲突，已对部分颜色重新编号。' : '') +
    (custom ? '项目另含用户自定义颜色。' : '') +
    '图纸排列为用户创作，署名适用于色卡数据。'
  return { ...MARD_ATTRIBUTION, changes }
}

export function attributionLines(project: Project): string[] {
  const notes: string[] = []
  if (project.palette.some((color) => /^PB\d+$/.test(originalId(color.id))))
    notes.push('Studio 的 PB 编号是本工具配色编号，不是品牌实物色号；请先匹配实物色卡再采购。')
  if (project.palette.some((color) => /^clip_\d+_/.test(color.id)))
    notes.push(
      'clip_ 开头是跨作品粘贴产生的本地图纸别名，不是品牌色号；请核对颜色名称与参考色后选豆。',
    )
  const source = projectAttribution(project)
  if (!source) return notes
  return [
    ...notes,
    `色卡数据：${source.title} · ${source.author} · ${source.license}`,
    `作者：${source.authorUrl}`,
    `来源：${source.sourceUrl}`,
    `许可：${source.licenseUrl}`,
    source.changes,
    source.notice,
  ]
}
