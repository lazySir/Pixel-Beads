import { useEffect, useRef, useState } from 'react'
import { Download, Upload } from 'lucide-react'
import type { Project } from '../types'
import { MAX_BACKUP_BYTES, parseBackup, serializeBackup } from '../lib/backup'
import {
  importBackupProjects,
  listProjects,
  readLibraryBackupSources,
  readLegacyLibrarySource,
  serializeProject,
} from '../lib/storage'
import { downloadFile } from '../lib/export'
import { Modal } from './Modal'
import './LibraryBackup.css'

export function LibraryBackup({
  current,
  onImported,
  onClose,
}: {
  current: Project
  onImported: (projects: Project[]) => void
  onClose: () => void
}) {
  const [preview, setPreview] = useState<ReturnType<typeof parseBackup> & { filename: string }>()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [legacy, setLegacy] = useState(() => {
    try {
      return readLegacyLibrarySource()
    } catch {
      return null
    }
  })
  const [savedCount] = useState(() => {
    try {
      return readLibraryBackupSources().projects.length
    } catch {
      return null
    }
  })
  const request = useRef(0)
  const importing = useRef(false)
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (
        event.key !== null &&
        event.key !== 'pixel-beads:projects:v1' &&
        event.key !== 'pixel-beads:library:v2'
      )
        return
      try {
        setLegacy(readLegacyLibrarySource())
      } catch {
        setLegacy(null)
      }
    }
    addEventListener('storage', changed)
    return () => removeEventListener('storage', changed)
  }, [])
  useEffect(
    () => () => {
      request.current++
    },
    [],
  )

  const close = () => {
    if (importing.current) return
    request.current++
    onClose()
  }

  const exportAll = () => {
    setError('')
    setMessage('')
    try {
      const { projects: saved, draft } = readLibraryBackupSources()
      let json = serializeBackup(saved, draft ?? current)
      if (draft && serializeProject(draft) !== serializeProject(current)) {
        json = serializeBackup(parseBackup(json).projects, current)
      }
      const count = parseBackup(json).projects.length
      downloadFile(
        json,
        `Pixel-Beads-作品库-${new Date().toISOString().slice(0, 10)}.json`,
        'application/json',
      )
      setMessage(`已准备 ${count} 件作品的备份，请查看浏览器下载。`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '备份失败，请重试。')
    }
  }

  const readFile = async (file: File) => {
    if (importing.current) return
    const ownRequest = ++request.current
    setPreview(undefined)
    setLoading(true)
    setError('')
    setMessage('')
    try {
      if (file.size > MAX_BACKUP_BYTES) throw new Error('备份文件过大，最大支持 20 MB。')
      const text = await file.text()
      if (ownRequest !== request.current) return
      setPreview({ ...parseBackup(text), filename: file.name })
    } catch (cause) {
      if (ownRequest === request.current)
        setError(cause instanceof Error ? cause.message : '文件读取失败，请重新选择。')
    } finally {
      if (ownRequest === request.current) setLoading(false)
    }
  }

  const exportLegacy = (rawOnly: boolean) => {
    setError('')
    setMessage('')
    try {
      const source = readLegacyLibrarySource()
      setLegacy(source)
      if (!source.hasLegacy || source.raw === null)
        throw new Error('旧版数据已不存在，请重新读取。')
      if (rawOnly) {
        downloadFile(source.raw, 'Pixel-Beads-旧版原始数据.txt', 'text/plain;charset=utf-8')
      } else {
        if (!source.projects) throw new Error(source.error ?? '旧版作品无法读取。')
        downloadFile(
          serializeBackup(source.projects),
          'Pixel-Beads-旧版作品备份.json',
          'application/json',
        )
      }
      setMessage('已准备旧版数据下载，现有作品库未改变。需要合并时，可通过备份导入添加独立副本。')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '旧版数据导出失败，请重试。')
    }
  }

  const importAll = async () => {
    if (!preview || loading || importing.current) return
    importing.current = true
    setLoading(true)
    setError('')
    try {
      await importBackupProjects(preview.projects)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '导入失败，本页预览仍保留，可重试。')
      return
    } finally {
      importing.current = false
      setLoading(false)
    }
    setPreview(undefined)
    request.current++
    try {
      setLegacy(readLegacyLibrarySource())
    } catch {
      setLegacy(null)
    }
    try {
      onImported(listProjects())
    } catch {
      setError('作品已导入，但暂时无法刷新作品列表。请重新打开「我的作品」查看，无需再次导入。')
    }
  }

  return (
    <Modal title="作品库备份" subtitle="把本地作品一起带走，换设备后继续创作。" onClose={close}>
      <div className="library-backup">
        <section aria-labelledby="backup-export-heading">
          <h3 id="backup-export-heading">保存一份完整图纸合集</h3>
          <p>
            {savedCount === 0
              ? '还没有收藏作品，当前图纸仍可备份。'
              : savedCount === null
                ? '导出时将读取本地作品库。'
                : `收藏与回收站共 ${savedCount} 件作品。`}
            收藏、回收作品、浏览器存稿和当前画面的不同版本会一起保留。
          </p>
          <p className="library-backup-note">
            包含图纸、色卡、豆子直径和已拼进度；不含原图、会话撤销历史和偏好设置。回收作品会标注「回收作品」，导入时作为普通收藏副本。
          </p>
          <button className="button secondary" onClick={exportAll}>
            <Download size={16} />
            导出全部作品
          </button>
        </section>
        <section aria-labelledby="backup-import-heading">
          <h3 id="backup-import-heading">从备份恢复作品</h3>
          <p>先查看文件内容，再将每件作品作为新副本加入「我的作品」。本地原作和当前画面会保留。</p>
          <label className="library-backup-upload">
            <span>
              <Upload size={16} />
              选择备份文件
            </span>
            <input
              type="file"
              disabled={loading}
              accept=".json,application/json"
              aria-label="导入作品库备份"
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) void readFile(file)
              }}
            />
          </label>
          <p className="library-backup-note">
            每个文件最多 100 件作品、20 MB。单件项目 JSON 请使用「导入项目」。
          </p>
          {loading && (
            <p role="status">{importing.current ? '正在导入，请稍候…' : '正在读取备份…'}</p>
          )}
          {preview && (
            <div className="library-backup-preview">
              <p>
                <strong>待导入 {preview.projects.length} 件作品</strong>
                <br />
                <span>{preview.filename}</span>
              </p>
              <ul aria-label="待导入作品">
                {preview.projects.map((project) => (
                  <li key={project.id}>
                    <strong>{project.name}</strong>
                    <span>
                      {project.width} × {project.height} 格 · {project.cells.filter(Boolean).length}{' '}
                      颗 · 已完成 {project.completed.length}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <button className="button primary" disabled={!preview || loading} onClick={importAll}>
            作为新副本导入
          </button>
        </section>
        {legacy?.hasLegacy && (
          <details className="library-backup-legacy">
            <summary>旧版作品{legacy.count !== null ? `（${legacy.count} 件）` : ''}</summary>
            <p>
              升级前的数据仍单独保留，占用本地空间，不会自动清理或合并。旧版页面后续保存的内容也可能在这里；请关闭旧版页面后重新打开应用。
            </p>
            <p>
              需要找回时，先导出旧版备份，再通过上方入口作为新副本导入。常规备份与回收站只包含当前作品库。
            </p>
            {legacy.error ? (
              <>
                <p role="alert">{legacy.error}</p>
                <button className="button secondary" onClick={() => exportLegacy(true)}>
                  <Download size={16} />
                  下载旧版原始数据
                </button>
              </>
            ) : (
              <button
                className="button secondary"
                disabled={legacy.count === 0}
                onClick={() => exportLegacy(false)}
              >
                <Download size={16} />
                导出旧版作品备份
              </button>
            )}
          </details>
        )}
        {error && (
          <p className="library-backup-error" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="library-backup-message" role="status">
            {message}
          </p>
        )}
      </div>
    </Modal>
  )
}
