import type { Project } from '../types'
import { planMaterials, type MaterialOptions, type MaterialSource } from '../core/materials'
import type { InventoryEntry } from './inventory'
import { attributionLines } from './attribution'

export const materialSourceLabel: Record<MaterialSource, string> = {
  mard: 'MARD 社区色卡',
  studio: 'Studio 参考色',
  custom: '此作品专属色',
}

function cell(value: string | number): string {
  const text = String(value).trim()
  return `"${(/^[=+\-@]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`
}

/** Recompute from the current project and snapshot; export never changes stock. */
export function buildMaterialsCSV(
  project: Project,
  options: MaterialOptions,
  inventory: InventoryEntry[],
): string {
  const plan = planMaterials(project, options, inventory)
  const rows: (string | number)[][] = [
    ['作品', project.name],
    ['计算范围', options.scope === 'whole' ? '整幅图纸' : '未完成部分'],
    ['份数', options.copies],
    ['损耗', `${options.sparePercent}%`],
    ['豆子直径（毫米）', project.beadSize],
    ['说明', '库存为盒内可用量，不含底板上的豆；导出不会扣减库存。'],
    ['说明', '未知库存不能当作零；缺豆合计只包含已盘点的颜色。'],
    [],
    [
      '来源',
      '采购核对编号',
      '图纸色号',
      '图例',
      '颜色',
      '参考RGB',
      '直径mm',
      '单份总量',
      '单份已完成',
      '计划净用量',
      '含损耗需求',
      '盒内库存',
      '缺豆数量',
    ],
    ...plan.rows.map((row) => [
      materialSourceLabel[row.identity.source],
      row.identity.code,
      row.colorIds.join(' / '),
      row.symbols.join(' / '),
      row.identity.name,
      row.identity.hex,
      row.identity.beadSize,
      row.total,
      row.completed,
      row.base,
      row.required,
      row.stock ?? '未盘点',
      row.shortage ?? '待盘点',
    ]),
    [],
    ['含损耗需求合计', plan.totalRequired],
    ['已知缺豆合计', plan.knownShortage],
    ['需盘点颜色数', plan.unknownCount],
    ...attributionLines(project).map((line) => ['色卡说明', line]),
  ]
  return `\uFEFF${rows.map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`
}
