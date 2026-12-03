import type { Project } from '../types'
import {
  copyProject,
  MAX_BACKUP_BYTES,
  MAX_BACKUP_PROJECTS,
  parseProject,
  safeDisplayName,
  serializeProject,
} from './storage'

export { MAX_BACKUP_BYTES, MAX_BACKUP_PROJECTS } from './storage'

const FORMAT = 'pixel-beads-library'
const FIELDS = ['format', 'version', 'exportedAt', 'projects']

function invalid(detail: string): never {
  throw new Error(`作品库备份无效：${detail}。`)
}

function checkSize(json: string): void {
  if (
    json.length > MAX_BACKUP_BYTES ||
    new TextEncoder().encode(json).byteLength > MAX_BACKUP_BYTES
  )
    invalid('文件过大，请使用 20 MB 以内的备份')
}

function checkCount(count: number): void {
  if (!count) invalid('没有可备份或导入的作品')
  if (count > MAX_BACKUP_PROJECTS) invalid('每份备份最多包含 100 件作品')
}

export function serializeBackup(projects: Project[], draft?: Project | null): string {
  if (!Array.isArray(projects)) invalid('作品列表格式错误')
  if (projects.length > MAX_BACKUP_PROJECTS) checkCount(projects.length)
  const byId = new Map<string, string>()
  for (const project of projects) {
    const json = serializeProject(project)
    const previous = byId.get(project.id)
    if (previous && previous !== json) invalid('作品编号重复且内容不同')
    byId.set(project.id, json)
  }
  if (draft) {
    const json = serializeProject(draft)
    const previous = byId.get(draft.id)
    if (!previous) byId.set(draft.id, json)
    else if (previous !== json) {
      const suffix = ' · 当前草稿'
      let copy = copyProject(
        draft,
        safeDisplayName(draft.name, '未命名作品', 120 - suffix.length) + suffix,
      )
      let attempts = 0
      while (byId.has(copy.id)) {
        if (++attempts > 10) invalid('无法生成独立的草稿编号，请重试')
        copy = copyProject(copy)
      }
      byId.set(copy.id, serializeProject(copy))
    }
  }
  checkCount(byId.size)
  const json = JSON.stringify({
    format: FORMAT,
    version: 1,
    exportedAt: new Date().toISOString(),
    projects: [...byId.values()].map((item) => JSON.parse(item)),
  })
  checkSize(json)
  return json
}

export function parseBackup(json: string): { projects: Project[]; exportedAt: string } {
  if (typeof json !== 'string') invalid('请导入 JSON 备份文件')
  checkSize(json)
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    invalid('无法读取 JSON')
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) invalid('文件格式错误')
  const raw = parsed as Record<string, unknown>
  if (
    Object.keys(raw).some((key) => !FIELDS.includes(key)) ||
    FIELDS.some((key) => !Object.hasOwn(raw, key))
  )
    invalid('字段不完整或包含未知字段')
  if (raw.format !== FORMAT) invalid('这不是 Pixel Beads 作品库备份')
  if (raw.version !== 1) invalid('暂不支持此备份版本')
  const exportedAt = raw.exportedAt
  if (
    typeof exportedAt !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(exportedAt)
  )
    invalid('导出时间格式错误')
  const time = new Date(exportedAt)
  if (!Number.isFinite(time.getTime()) || time.toISOString() !== exportedAt) invalid('导出时间无效')
  if (!Array.isArray(raw.projects)) invalid('作品列表格式错误')
  checkCount(raw.projects.length)
  const seen = new Set<string>()
  const projects = raw.projects.map((item: unknown, index: number) => {
    if (!item || typeof item !== 'object' || Array.isArray(item) || !Object.hasOwn(item, 'format'))
      invalid(`第 ${index + 1} 件作品缺少项目文件容器`)
    let project: Project
    try {
      project = parseProject(JSON.stringify(item))
    } catch (error) {
      invalid(
        `第 ${index + 1} 件作品无法读取：${error instanceof Error ? error.message : '内容无效'}`,
      )
    }
    if (seen.has(project.id)) invalid('作品编号重复')
    seen.add(project.id)
    return project
  })
  return { projects, exportedAt }
}
